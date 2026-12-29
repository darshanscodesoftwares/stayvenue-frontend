/** Fills reads from the snapshot, and adds unsynced records to server data. */
import type { Booking, Customer, Page, Resource } from '@/types/workspace';
import { readCache } from './db';
import { applyQueued, markTaken, reservations, type Snapshot } from './local';
import {
  isCreate,
  isEdit,
  myEntries,
  reloadOutbox,
  type Entry,
} from './outbox';

export const snapshotPath = '/offline/snapshot';
export const readSnapshot = async () =>
  (await readCache(snapshotPath))?.data as Snapshot | undefined;

const split = (path: string) => {
  const url = new URL(path, 'http://local');
  return { parts: url.pathname.split('/').filter(Boolean), url };
};
const pageOf = <T>(items: T[]): Page<T> => ({
  items,
  total: items.length,
  page: 1,
  limit: Math.max(20, items.length),
});
const matches = (q: string, ...values: (string | undefined)[]) =>
  values.join(' ').toLowerCase().includes(q.toLowerCase());

/** The latest unsynced version of each customer. */
function latestCustomers(entries: Entry[]) {
  return new Map(
    entries
      .filter((entry) => entry.entity === 'customer')
      .map((entry) => [entry.entityId, entry]),
  );
}
const tagged = (entry: Entry) => ({
  ...(entry.record as Customer),
  sync: entry.state,
});

/** The last version of a booking the server gave this device. */
export async function knownBooking(id: string) {
  return (
    ((await readCache('/bookings/' + id))?.data as Booking | undefined) ??
    (await readSnapshot())?.bookings.find((booking) => booking.id === id)
  );
}

/** A booking as it will be once its queued changes are applied. */
function withQueued(base: Booking | undefined, own: Entry[]) {
  // Without a known version, the entry holds how the booking looked here.
  const booking = applyQueued(base, own) ?? (own.at(-1)?.record as Booking);
  return {
    ...booking,
    sync: own.some((entry) => entry.state === 'attention')
      ? ('attention' as const)
      : ('pending' as const),
    unsent_details: own.some(isEdit),
  };
}

/** A record that only exists here, so the server cannot be asked about it. */
export async function localOnly(path: string) {
  const { parts } = split(path);
  const entries = myEntries(await reloadOutbox());
  return entries.some(
    (entry) => isCreate(entry) && entry.entityId === parts[1],
  );
}

/** Answer a read from the snapshot when that exact request was never saved. */
export async function fromSnapshot(path: string): Promise<unknown> {
  const snapshot = await readSnapshot();
  if (!snapshot) return undefined;
  const { parts, url } = split(path);
  if (parts[0] === 'settings') return snapshot.settings;
  if (parts[0] === 'availability')
    return markTaken(
      snapshot.inventory.map((entry) => ({ ...entry, available: true })),
      reservations(snapshot, myEntries(await reloadOutbox())),
      {
        start: url.searchParams.get('start') ?? '',
        end: url.searchParams.get('end') ?? '',
      },
    );
  if (parts[0] === 'bookings' && parts.length === 2)
    return snapshot.bookings.find((booking) => booking.id === parts[1]);
  if (parts[0] === 'customers' && parts.length === 1)
    return pageOf(
      snapshot.customers.filter((customer) =>
        matches(
          url.searchParams.get('q') ?? '',
          customer.name,
          customer.mobile,
          customer.email,
        ),
      ),
    );
  if (parts[0] === 'customers' && parts[2] === 'history') {
    const customer = snapshot.customers.find((entry) => entry.id === parts[1]);
    return (
      customer && {
        customer,
        bookings: [],
        invoices: [],
        payments: [],
        balances: [],
      }
    );
  }
  return undefined;
}

export async function overlay(path: string, data: unknown): Promise<unknown> {
  const { parts, url } = split(path);
  const entries = myEntries(await reloadOutbox());
  if (!entries.length) return data;
  const q = url.searchParams.get('q') ?? '';
  const firstPage = (url.searchParams.get('page') ?? '1') === '1';

  if (parts[0] === 'availability' && data) {
    const range = {
      start: url.searchParams.get('start') ?? '',
      end: url.searchParams.get('end') ?? '',
    };
    return markTaken(
      data as Resource[],
      reservations(undefined, entries),
      range,
    );
  }
  if (parts[0] === 'bookings') {
    const ownOf = (id: string) =>
      entries.filter(
        (entry) => entry.entity === 'booking' && entry.entityId === id,
      );
    if (parts.length === 2) {
      const own = ownOf(parts[1]!);
      if (!own.length) return data;
      return withQueued(
        (data as Booking | undefined) ?? (await knownBooking(parts[1]!)),
        own,
      );
    }
    // Only the plain list: date, payment and dashboard filters need the server.
    const filtered = [
      'from',
      'to',
      'flow',
      'balance_due',
      'payment_status',
    ].some((key) => url.searchParams.has(key));
    if (parts.length !== 1 || filtered) return data;
    const kind = url.searchParams.get('kind');
    const status = url.searchParams.get('status');
    const listed = (data as Page<Booking> | undefined)?.items ?? [];
    const bookings = new Map<string, Booking>();
    for (const { entity, entityId } of entries) {
      if (entity !== 'booking' || bookings.has(entityId)) continue;
      const known = await knownBooking(entityId);
      const row = listed.find((item) => item.id === entityId);
      bookings.set(
        entityId,
        withQueued(
          row
            ? {
                ...known,
                ...row,
                payments: row.payments ?? known?.payments ?? [],
              }
            : known,
          ownOf(entityId),
        ),
      );
    }
    const local = [...bookings.values()]
      .filter(
        (booking) =>
          (!kind || booking.kind === kind) &&
          (!status || booking.status === status) &&
          matches(
            q,
            booking.reference,
            booking.customer_name,
            booking.event_name,
          ),
      )
      .reverse();
    const page = (data ?? (local.length ? pageOf([]) : undefined)) as
      Page<Booking> | undefined;
    if (!page) return data;
    const others = page.items.filter((item) => !bookings.has(item.id));
    // The server's total already includes the ones it knows.
    const added = local.filter((booking) =>
      ownOf(booking.id).some(isCreate),
    ).length;
    return {
      ...page,
      items: firstPage ? [...local, ...others] : others,
      total: page.total + added,
    };
  }
  if (parts[0] === 'customers') {
    const customers = latestCustomers(entries);
    if (parts.length === 1) {
      const kind = url.searchParams.get('kind');
      const local = [...customers.values()]
        .map(tagged)
        .filter(
          (c) =>
            (!kind || (c.kind ?? 'customer') === kind) &&
            matches(q, c.name, c.mobile, c.email),
        )
        .reverse();
      const page = (data ?? (local.length ? pageOf([]) : undefined)) as
        Page<Customer> | undefined;
      if (!page) return data;
      const others = page.items.filter((item) => !customers.has(item.id));
      return {
        ...page,
        items: firstPage ? [...local, ...others] : others,
        total: page.total + local.length,
      };
    }
    const entry = customers.get(parts[1]!);
    if (entry && parts[2] === 'history')
      return {
        customer: tagged(entry),
        // A new customer's bookings are new as well.
        bookings: entries
          .filter((item) => item.entity === 'booking' && isCreate(item))
          .map((item) =>
            withQueued(
              undefined,
              entries.filter((other) => other.entityId === item.entityId),
            ),
          )
          .filter((booking) => booking.customer_id === parts[1]),
        invoices: [],
        payments: [],
        balances: [],
      };
  }
  return data;
}
