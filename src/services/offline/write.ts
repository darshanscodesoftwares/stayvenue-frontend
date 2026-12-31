/** Saves changes directly, or queues them on this device. */
import { getConnection, markOffline } from './connection';
import { readMeta } from './db';
import {
  addEntry,
  currentUser,
  discard,
  holds,
  isBill,
  isCreate,
  isDelete,
  isDetails,
  isEdit,
  isPayment,
  myEntries,
  needs,
  reloadOutbox,
  removeEntries,
  type Entry,
} from './outbox';
import { formOf, isCancel } from './clash';
import { refresh, saved } from './snapshot';
import { sync } from './sync';
import {
  applyEntry,
  editBooking,
  billOf,
  current,
  findInvoice,
  findPayment,
  leaseMonth,
  localDay,
  nextMonth,
  targetOf,
  type World,
} from './world';

export type Change = Pick<
  Entry,
  'method' | 'path' | 'body' | 'entity' | 'entityId' | 'before'
>;
export type Send = (change: Change, key: string) => Promise<unknown>;
type Failure = (
  error: unknown,
) => 'offline' | 'signed-out' | 'clash' | undefined;

const noData =
  'This device has no saved data yet. Connect to the internet once first.';
/** An invoice's address changes when the server had already made it. */
export const realId = async (id: string) =>
  (await readMeta<string>('renamed:' + id)) ?? id;

/** Signing in and passwords stay with the server. All else can be queued. */
export const queueable = (
  method: Entry['method'],
  path: string,
  data: unknown,
) =>
  !path.startsWith('/auth/') &&
  !(path === '/staff' && method === 'post') &&
  !(path.startsWith('/staff/') && (data as { password?: string })?.password);

/** Says which record a change is about, so related changes sync in order. */
async function describe(
  method: Entry['method'],
  path: string,
  data: unknown,
): Promise<Change> {
  const body = { ...(data as Record<string, unknown>) };
  const [, first, second, third] = path.split('/');
  const world = await current();
  if (isCreate({ method, path })) {
    // The device picks the ID, so later changes can refer to it right away.
    const entityId = crypto.randomUUID();
    const kinds: Record<string, Entry['entity']> = {
      customers: 'customer',
      bookings: 'booking',
      invoices: 'invoice',
    };
    return {
      method,
      path,
      body: { ...body, id: entityId },
      entity: kinds[first!] ?? 'record',
      entityId,
    };
  }
  if (path === '/rentals/bills') {
    const entityId = crypto.randomUUID();
    return {
      method,
      path,
      body: { ...body, invoice_id: entityId },
      entity: 'invoice',
      entityId,
    };
  }
  // A booking, its invoice and its payments sync in one order.
  const about = (booking: unknown, invoice: unknown) =>
    booking
      ? { entity: 'booking' as const, entityId: String(booking) }
      : { entity: 'invoice' as const, entityId: String(invoice) };
  if (first === 'invoices') {
    if (second === 'from-booking')
      return { method, path, body, ...about(body.booking_id, null) };
    const id = await realId(second!);
    const invoice = world && findInvoice(world, id);
    return {
      method,
      path: path.replace(second!, invoice?.id ?? id),
      body,
      ...about(invoice?.booking_id ?? body.booking_id, invoice?.id ?? id),
    };
  }
  if (first === 'payments' && !second) {
    const id =
      body.parent_type === 'invoice'
        ? await realId(String(body.parent_id))
        : String(body.parent_id);
    const booking =
      body.parent_type === 'booking'
        ? id
        : world && findInvoice(world, id)?.booking_id;
    return {
      method,
      path,
      body: {
        ...body,
        parent_type: booking ? 'booking' : 'invoice',
        parent_id: booking ?? id,
      },
      ...about(booking, id),
    };
  }
  if (first === 'payments') {
    const found = world && findPayment(world, second!);
    return found
      ? { method, path, body, ...about(found.booking?.id, found.invoice?.id) }
      : { method, path, body, entity: 'record', entityId: second! };
  }
  return {
    method,
    path,
    body,
    entity:
      first === 'bookings'
        ? 'booking'
        : first === 'customers'
          ? 'customer'
          : 'record',
    entityId:
      first === 'settings'
        ? 'settings'
        : first === 'rentals'
          ? third!
          : second!,
  };
}

const canSend = () => navigator.onLine && getConnection().online;

export async function saveChange(
  method: Entry['method'],
  path: string,
  data: unknown,
  send: Send,
  failure: Failure,
  opened?: object,
): Promise<unknown> {
  if (path === '/rentals/bills' && !(data as { lease_id?: string }).lease_id)
    return createBills(data as { month: string }, send, failure);
  const change = await describe(method, path, data);
  // What the person was looking at, so newer changes by others are noticed.
  if (opened) {
    const { updated_at, refunded } = opened as {
      updated_at?: string;
      refunded?: string | number;
    };
    change.before = formOf(change, opened);
    change.body = path.startsWith('/payments/')
      ? { ...change.body, base_refunded: Number(refunded) }
      : { base_updated_at: updated_at, ...change.body };
  }
  if (isDelete(change)) {
    // The server refused to add it, so there is nothing to delete there.
    const refused = myEntries(await reloadOutbox()).find(
      (entry) =>
        entry.state === 'attention' &&
        isCreate(entry) &&
        path.endsWith('/' + entry.entityId),
    );
    if (refused) return discard(refused);
  }
  const result = await store(change, send, failure);
  if (path === '/rentals/leases' && (result as { sync?: string }).sync)
    await draftFirstBill(change.entityId, send, failure);
  return result;
}

/** Bills every shop due that month, as the server does when it is reached. */
async function createBills(
  { month }: { month: string },
  send: Send,
  failure: Failure,
) {
  const waiting = myEntries(await reloadOutbox()).length;
  if (!waiting && canSend())
    try {
      const change: Change = {
        method: 'post',
        path: '/rentals/bills',
        body: { month },
        entity: 'invoice',
        entityId: '',
      };
      const result = await send(change, crypto.randomUUID());
      saved();
      return result;
    } catch (error) {
      const reason = failure(error);
      if (!reason) throw error;
      if (reason === 'offline') markOffline();
    }
  const world = await current();
  if (!world) throw new Error(noData);
  const today = localDay(world.settings);
  const due = world.leases.filter((lease) => {
    const { billable, starts } = leaseMonth(lease, month);
    return billable && starts <= today && !billOf(world, lease.id, month);
  });
  for (const lease of due)
    await store(
      await describe('post', '/rentals/bills', { month, lease_id: lease.id }),
      send,
      failure,
    );
  return { created: due.length };
}

/** The server drafts a new rental's current bill, so show it here as well. */
async function draftFirstBill(leaseId: string, send: Send, failure: Failure) {
  const world = await current();
  const lease = world?.leases.find((entry) => entry.id === leaseId);
  if (!world || !lease) return;
  const today = localDay(world.settings);
  const month = [today.slice(0, 7), nextMonth(today.slice(0, 7), -1)].find(
    (entry) => {
      const { billable, starts } = leaseMonth(lease, entry);
      return billable && starts <= today;
    },
  );
  if (month && !billOf(world, leaseId, month))
    await store(
      await describe('post', '/rentals/bills', { month, lease_id: leaseId }),
      send,
      failure,
    );
}

// Saves of the same form, whether it adds the record or changes it.
const form = ({ path, entityId }: Change) => path.replace('/' + entityId, '');

async function store(
  change: Change,
  send: Send,
  failure: Failure,
): Promise<unknown> {
  // Read now: an expired session signs the person out during the request.
  const userId = currentUser();
  const all = myEntries(await reloadOutbox());
  const same = (entry: Entry) =>
    entry.entityId === change.entityId &&
    isDetails(entry) &&
    form(entry) === form(change);
  // Saving the details again replaces the ones the server rejected. Payments
  // and status changes made since then stay, and follow in the same order.
  const failed = isDetails(change)
    ? all.find((entry) => same(entry) && entry.state === 'attention')
    : undefined;
  const replaced = all.filter(
    (entry) => failed && same(entry) && entry.seq! >= failed.seq!,
  );
  const kept = all.filter((entry) => !replaced.includes(entry));
  const after = (entry: Entry) =>
    entry.entityId === change.entityId && entry.seq! > failed!.seq!;
  const stale = ['BOOKING_CHANGED', 'RECORD_CHANGED'].includes(
    failed?.code ?? '',
  );
  // A stale edit is redone from the latest version, so it keeps the new one.
  if (failed && !isCreate(failed) && !stale)
    change = {
      ...change,
      body: { ...change.body, base_updated_at: failed.body.base_updated_at },
    };
  // Later status changes start from the status first asked for.
  if (failed?.entity === 'booking' && isEdit(change) && kept.some(after))
    change = {
      ...change,
      body: { ...change.body, status: failed.body.status },
    };
  const created = replaced.find(isCreate);
  if (created) {
    change = {
      ...change,
      method: 'post',
      path: created.path,
      body: { ...change.body, id: change.entityId },
    };
    delete change.body.base_updated_at;
    delete change.before;
  }
  const held = new Set(
    kept.flatMap((entry) => holds(entry, entry.state === 'attention')),
  );
  const key = crypto.randomUUID();
  let tried = false;
  let clashed = false;
  if (canSend() && !needs(change).some((need) => held.has(need))) {
    try {
      tried = true;
      const result = await send(change, key);
      saved();
      if (replaced.length)
        await removeEntries(replaced.map((entry) => entry.seq!));
      return result;
    } catch (error) {
      // A lost answer or an expired session: keep it and retry under the
      // same key, so it is still applied only once.
      const reason = failure(error);
      if (!reason) throw error;
      if (reason === 'offline') markOffline();
      if (reason === 'clash') clashed = await refresh();
    }
  }
  const world = await current(
    (entry) => replaced.includes(entry) || Boolean(failed && after(entry)),
  );
  if (!world) throw new Error(noData);
  const before = targetOf(world, change);
  const isPaymentPath = change.path.startsWith('/payments/');
  change.before ??=
    before && !isCreate(change) && !isPayment(change) && !isPaymentPath
      ? formOf(change, before)
      : undefined;
  const now = new Date().toISOString();
  // The time it happened, not the time it syncs.
  const body: Entry['body'] = {
    ...change.body,
    ...(isPayment(change) ? { received_at: now } : { made_at: now }),
  };
  // Lets the server refuse it if someone else changes the record first.
  const version = (before as { updated_at?: string } | undefined)?.updated_at;
  if (
    !tried &&
    (['put', 'patch'].includes(change.method) ||
      (isDelete(change) && !isPaymentPath) ||
      isCancel(change)) &&
    version &&
    !('base_updated_at' in body)
  )
    body.base_updated_at = version;
  const entry: Entry = {
    ...(failed ? { seq: failed.seq } : {}),
    id: key,
    userId,
    ...change,
    body,
    record: { id: change.entityId },
    createdAt: Date.now(),
    attempts: 0,
    state: 'pending',
  };
  if (entry.entity === 'booking' && isEdit(entry) && !isDelete(entry))
    try {
      entry.record = { ...editBooking(world, entry) };
    } catch (error) {
      if (!clashed) throw error;
      entry.record = { ...before, id: change.entityId };
    }
  const label = isDelete(entry) && name(world, entry);
  // Someone else was first: the sync below compares both and asks.
  if (!clashed) applyEntry(world, entry, true);
  if (!(entry.entity === 'booking' && isEdit(entry)))
    entry.record = {
      id: entry.entityId,
      name: label || name(world, entry),
      currency: world.settings.currency,
    };
  await addEntry(
    entry,
    replaced.map((other) => other.seq!),
  );
  if (isBill(entry)) return { created: 1, sync: 'pending' };
  if (clashed) {
    await sync();
    const kept = myEntries(await reloadOutbox()).find(({ id }) => id === key);
    return {
      id: entry.entityId,
      ...targetOf((await current()) ?? world, entry),
      sync: kept?.state,
    };
  }
  return {
    id: entry.entityId,
    ...targetOf(world, entry),
    sync: 'pending',
  };
}

/** What the sync list calls the record. */
function name(world: World, entry: Entry): string {
  const record = targetOf(world, entry) as Record<string, unknown> | undefined;
  if (!record) return '';
  if (entry.path.startsWith('/rentals/leases')) {
    const of = (list: { id: string }[], id: unknown) =>
      list.find((other) => other.id === id) as
        Record<string, unknown> | undefined;
    return [
      of(world.shops, record.shop_id)?.number,
      of(world.customers, record.customer_id)?.name,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const rental = record.rental as { shop?: string } | undefined;
  return [
    record.name ??
      record.number ??
      record.reference ??
      record.booking_reference ??
      rental?.shop ??
      record.description,
    record.customer_name,
  ]
    .filter(Boolean)
    .map(String)
    .join(' · ');
}
