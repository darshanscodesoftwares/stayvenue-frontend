/** Fills reads from the snapshot, and adds unsynced records to server data. */
import type { Booking, Customer, Page, Resource } from '@/types/workspace';
import { readCache } from './db';
import { markTaken, reservations, type Snapshot } from './local';
import { myEntries, reloadOutbox, type Entry } from './outbox';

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

/** The latest unsynced version of each record. */
function latest(entries: Entry[], entity: Entry['entity']) {
  return new Map(
    entries
      .filter((entry) => entry.entity === entity)
      .map((entry) => [entry.entityId, entry]),
  );
}
const tagged = <T extends Booking | Customer>(entry: Entry) => ({
  ...(entry.record as T),
  sync: entry.state,
});

/** A record that only exists here, so the server cannot be asked about it. */
export async function localOnly(path: string) {
  const { parts } = split(path);
  const entries = myEntries(await reloadOutbox());
  return entries.some(
    (entry) => entry.method === 'post' && entry.entityId === parts[1],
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
    const bookings = latest(entries, 'booking');
    if (parts.length === 2) {
      const entry = bookings.get(parts[1]!);
      // After a stale edit, show what is really on the server.
      if (!entry || (entry.code === 'BOOKING_CHANGED' && data))
        return data && entry
          ? { ...(data as Booking), sync: entry.state }
          : data;
      return tagged<Booking>(entry);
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
    const local = [...bookings.values()]
      .map((entry) => tagged<Booking>(entry))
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
    const added = local.filter(
      (booking) => !page.items.some((item) => item.id === booking.id),
    ).length;
    return {
      ...page,
      items: firstPage ? [...local, ...others] : others,
      total: page.total + added,
    };
  }
  if (parts[0] === 'customers') {
    const customers = latest(entries, 'customer');
    if (parts.length === 1) {
      const local = [...customers.values()]
        .map((entry) => tagged<Customer>(entry))
        .filter((c) => matches(q, c.name, c.mobile, c.email))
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
        customer: tagged<Customer>(entry),
        bookings: [...latest(entries, 'booking').values()]
          .map((item) => item.record as Booking)
          .filter((booking) => booking.customer_id === parts[1]),
        invoices: [],
        payments: [],
        balances: [],
      };
  }
  return data;
}
