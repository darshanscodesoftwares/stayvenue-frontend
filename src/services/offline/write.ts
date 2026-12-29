/** Saves customers and bookings directly, or queues them on this device. */
import type { Booking, Customer } from '@/types/workspace';
import { getConnection, markOffline } from './connection';
import {
  applyQueued,
  checkAction,
  localBooking,
  localPayment,
  withPayment,
} from './local';
import {
  addEntry,
  currentUser,
  isCreate,
  isEdit,
  isPayment,
  myEntries,
  reloadOutbox,
  removeEntries,
  type Entry,
} from './outbox';
import { knownBooking, readSnapshot } from './overlay';

export type Change = {
  method: 'post' | 'put';
  path: string;
  body: Record<string, unknown>;
  entity: Entry['entity'];
  entityId: string;
};

/** The changes that can be made offline. Everything else needs the server. */
export function queueable(
  method: string,
  path: string,
  data: unknown,
): Change | undefined {
  const body = { ...(data as Record<string, unknown>) };
  if (method === 'post' && (path === '/customers' || path === '/bookings')) {
    // The device picks the ID, so later changes can refer to it right away.
    const entityId = crypto.randomUUID();
    return {
      method,
      path,
      body: { ...body, id: entityId },
      entity: path === '/customers' ? 'customer' : 'booking',
      entityId,
    };
  }
  const entityId = method === 'put' && /^\/bookings\/([^/]+)$/.exec(path)?.[1];
  if (method === 'put' && entityId)
    return { method, path, body, entity: 'booking', entityId };
  if (method !== 'post') return undefined;
  // Cancelling, and paying against an invoice, need the server's figures.
  const moving = /^\/bookings\/([^/]+)\/status$/.exec(path)?.[1];
  if (moving && body.status !== 'cancelled')
    return { method, path, body, entity: 'booking', entityId: moving };
  if (path === '/payments' && body.parent_type === 'booking')
    return {
      method,
      path,
      body,
      entity: 'booking',
      entityId: String(body.parent_id),
    };
  return undefined;
}

export async function saveChange<T>(
  change: Change,
  send: (change: Change, key: string) => Promise<T>,
  failure: (error: unknown) => 'offline' | 'signed-out' | undefined,
): Promise<T> {
  // Read now: an expired session signs the person out during the request.
  const userId = currentUser();
  const all = myEntries(await reloadOutbox());
  const own = all.filter((entry) => entry.entityId === change.entityId);
  // Saving the details again replaces the ones the server rejected. Payments
  // and status changes made since then stay, and follow in the same order.
  const failed = isEdit(change)
    ? own.find((entry) => isEdit(entry) && entry.state === 'attention')
    : undefined;
  const replaced = own.filter(
    (entry) => failed && isEdit(entry) && entry.seq! >= failed.seq!,
  );
  const kept = own.filter((entry) => !replaced.includes(entry));
  // A stale edit is redone from the latest version, so it keeps the new one.
  if (failed && !isCreate(failed) && failed.code !== 'BOOKING_CHANGED')
    change = {
      ...change,
      body: { ...change.body, base_updated_at: failed.body.base_updated_at },
    };
  // Later status changes start from the status first asked for.
  if (failed?.entity === 'booking' && kept.some((e) => e.seq! > failed.seq!))
    change = {
      ...change,
      body: { ...change.body, status: failed.body.status },
    };
  if (replaced.some(isCreate)) {
    change = {
      ...change,
      method: 'post',
      path: '/' + change.entity + 's',
      body: { ...change.body, id: change.entityId },
    };
    delete change.body.base_updated_at;
  }
  const waiting =
    // A refused payment holds nothing else up.
    kept.some((entry) => !isPayment(entry) || entry.state === 'pending') ||
    all.some(
      (entry) =>
        entry.entity === 'customer' &&
        entry.entityId === change.body.customer_id,
    );
  const key = crypto.randomUUID();
  if (!waiting && navigator.onLine && getConnection().online) {
    try {
      const result = await send(change, key);
      if (replaced.length)
        await removeEntries(replaced.map((entry) => entry.seq!));
      return result;
    } catch (error) {
      // A lost answer or an expired session: keep it and retry under the
      // same key, so it is still applied only once.
      const reason = failure(error);
      if (!reason) throw error;
      if (reason === 'offline') markOffline();
    }
  }
  // Keep the time the money changed hands, not the time it syncs.
  if (isPayment(change))
    change = {
      ...change,
      body: { ...change.body, received_at: new Date().toISOString() },
    };
  const record = await preview(
    change,
    all.filter((entry) => !replaced.includes(entry)),
    failed?.seq,
  );
  await addEntry(
    {
      ...(failed ? { seq: failed.seq } : {}),
      id: key,
      userId,
      ...change,
      record,
      createdAt: Date.now(),
      attempts: 0,
      state: 'pending',
    },
    replaced.map((entry) => entry.seq!),
  );
  return { ...record, sync: 'pending' } as T;
}

async function preview(
  change: Change,
  queued: Entry[],
  slot = Infinity,
): Promise<Booking | Customer> {
  const { body, entityId } = change;
  if (change.entity === 'customer') {
    const value = (key: string) => String(body[key] ?? '').trim();
    return {
      id: entityId,
      name: value('name'),
      mobile: value('mobile'),
      email: value('email'),
      address: value('address'),
      gstin: value('gstin'),
      kind: body.kind === 'tenant' ? 'tenant' : 'customer',
    };
  }
  const prior = applyQueued(
    await knownBooking(entityId),
    queued.filter((entry) => entry.entityId === entityId && entry.seq! < slot),
  );
  if (!isEdit(change)) {
    if (!prior) throw new Error('This is not saved for offline use.');
    checkAction(prior, change);
    if (!isPayment(change))
      return { ...prior, status: body.status as Booking['status'] };
    return withPayment(
      prior,
      localPayment({ body, state: 'pending' } as Entry, prior.currency),
    );
  }
  const snapshot = await readSnapshot();
  if (!snapshot)
    throw new Error(
      'This device has no saved data yet. Connect to the internet once first.',
    );
  if (change.method === 'put' && !prior)
    throw new Error('This is not saved for offline use.');
  const customer =
    (queued.find((entry) => entry.entityId === body.customer_id)?.record as
      Customer | undefined) ??
    snapshot.customers.find((entry) => entry.id === body.customer_id);
  return localBooking(entityId, body, snapshot, customer, queued, prior);
}
