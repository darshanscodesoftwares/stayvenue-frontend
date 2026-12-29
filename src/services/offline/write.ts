/** Saves customers and bookings directly, or queues them on this device. */
import type { Booking, Customer } from '@/types/workspace';
import { getConnection, markOffline } from './connection';
import { localBooking } from './local';
import {
  addEntry,
  currentUser,
  myEntries,
  reloadOutbox,
  removeEntries,
  type Entry,
} from './outbox';
import { overlay, readSnapshot } from './overlay';
import { readCache } from './db';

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
  const failedFrom = own.find((entry) => entry.state === 'attention')?.seq;
  // Saving again replaces what the server rejected.
  const replaced = own.filter(
    (entry) => failedFrom !== undefined && entry.seq! >= failedFrom,
  );
  if (replaced.some((entry) => entry.method === 'post')) {
    change = {
      ...change,
      method: 'post',
      path: '/' + change.entity + 's',
      body: { ...change.body, id: change.entityId },
    };
    delete change.body.base_updated_at;
  }
  const waiting =
    own.length > replaced.length ||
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
  const record = await preview(change, all);
  await addEntry(
    {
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
    };
  }
  const snapshot = await readSnapshot();
  if (!snapshot)
    throw new Error(
      'This device has no saved data yet. Connect to the internet once first.',
    );
  const path = '/bookings/' + entityId;
  const prior = (await overlay(
    path,
    (await readCache(path))?.data ??
      snapshot.bookings.find((booking) => booking.id === entityId),
  )) as Booking | undefined;
  if (change.method === 'put' && !prior)
    throw new Error('This is not saved for offline use.');
  const customer =
    (queued.find((entry) => entry.entityId === body.customer_id)?.record as
      Customer | undefined) ??
    snapshot.customers.find((entry) => entry.id === body.customer_id);
  return localBooking(entityId, body, snapshot, customer, queued, prior);
}
