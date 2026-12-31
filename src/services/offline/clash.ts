/**
 * What to do when someone else saved something first: compare it with the
 * change made here, settle what needs no decision, and let a person decide
 * the rest.
 */
import type { Account } from '@/features/auth/session';
import { api } from '@/services/api';
import type {
  Booking,
  Invoice,
  Item,
  Payment,
  RecordData,
} from '@/types/workspace';
import { cancellationPolicy } from '@/utils/cancellation';
import {
  isDelete,
  isEdit,
  isDetails,
  isPayment,
  isRefund,
  isStatus,
  myEntries,
  reloadOutbox,
  updateEntry,
  type Entry,
} from './outbox';
import {
  base,
  editBooking,
  findInvoice,
  findPayment,
  targetOf,
  type World,
} from './world';

export type Fields = Record<string, unknown>;
type Path = Pick<Entry, 'path' | 'method'>;

const codes = [
  'BOOKING_CHANGED',
  'RECORD_CHANGED',
  'PAYMENT_CHECK',
  'REFUND_CHECK',
];
/** Refused only because the device had not seen what others saved. */
export const isClash = ({ code }: { code?: string }) =>
  Boolean(code && codes.includes(code));
export const isCancel = (entry: Pick<Entry, 'path' | 'method' | 'body'>) =>
  isStatus(entry) && entry.body.status === 'cancelled';

// ---- The fields a form saves, read from a saved record.

const keys: Record<string, string[]> = {
  customers:
    'name,mobile,email,address,gstin,kind,identity_reference,notes'.split(','),
  rooms: 'number,category_name,default_price,capacity,floor,status,notes'.split(
    ',',
  ),
  'event-halls':
    'name,description,default_price,capacity,pricing_type,active'.split(','),
  services: 'name,description,default_price,active'.split(','),
  shops: 'number,business_type,area,default_price,notes,active'.split(','),
  expenses:
    'description,category,amount,expense_date,method,reference,notes'.split(
      ',',
    ),
  leases:
    'customer_id,monthly_rent,monthly_maintenance,security_deposit,starts_on,ends_on'.split(
      ',',
    ),
  staff: 'name,email,role,active'.split(','),
  payments: ['amount', 'refunded'],
  settings:
    'name,logo,address,phone,email,gstin,bank_details,currency,timezone,invoice_prefix,rental_invoice_prefix,booking_prefix,tax_rate,check_in,check_out,payment_methods,invoice_footer'.split(
      ',',
    ),
};

const bookingLine = (item: Item) =>
  item.kind === 'service'
    ? {
        kind: item.kind,
        service_id: item.service_id ?? undefined,
        description: item.description,
        quantity: String(item.quantity),
        unit: item.unit,
        unit_price: String(item.unit_price),
      }
    : {
        kind: item.kind,
        resource_id: item.room_id ?? item.hall_id,
        start: item.start,
        end: item.end,
        quantity: String(item.quantity),
        unit_price: String(item.unit_price),
      };
const invoiceLine = (item: Item) => ({
  kind: item.kind,
  description: item.description,
  quantity: String(item.quantity),
  unit: item.unit,
  unit_price: String(item.unit_price),
  hsn: item.hsn ?? '',
});
const pricing = (record: Booking | Invoice) => ({
  package_price: record.package_price ?? null,
  discount_type: record.discount_type,
  discount_value: String(record.discount_value),
  tax_rate: String(record.tax_rate),
});

/** The saved record as its form would send it. */
export function formOf({ path, method }: Path, record: unknown): Fields {
  const [, first, second] = path.split('/');
  if (first === 'bookings') {
    const booking = record as Booking;
    return {
      customer_id: booking.customer_id,
      guests: String(booking.guests),
      lodging_guests:
        booking.kind === 'combined' ? booking.lodging_guests : undefined,
      // The form knows two; the other steps have buttons of their own.
      status:
        method === 'put' && booking.status !== 'pending'
          ? 'confirmed'
          : booking.status,
      event_name: booking.event_name,
      event_type: booking.event_type,
      notes: booking.notes,
      ...pricing(booking),
      items: booking.items.map(bookingLine),
    };
  }
  if (first === 'invoices') {
    const invoice = record as Invoice;
    return {
      customer_id: invoice.customer_id,
      invoice_date: invoice.invoice_day,
      ...pricing(invoice),
      items: invoice.items.map(invoiceLine),
    };
  }
  const data = record as RecordData;
  if (second === 'cancellation-policy')
    return { ...cancellationPolicy(String(data.cancellation_policy ?? '')) };
  return Object.fromEntries(
    (keys[second === 'leases' ? second : first!] ?? []).map((key) => [
      key,
      key === 'expense_date' ? (data.expense_day ?? data[key]) : data[key],
    ]),
  );
}

/** '5000' and '5000.00' are the same, and so are nothing and an empty box. */
function plain(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    const text = value.trim();
    return /^(0|[1-9]\d{0,11})(\.\d+)?$/.test(text) ? Number(text) : text;
  }
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([key, field]) => [key, plain(field)] as const)
      .filter(([key, field]) => field !== '' && key !== 'key')
      .sort(([a], [b]) => a.localeCompare(b));
  return value;
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(plain(a)) === JSON.stringify(plain(b));

// ---- Comparing.

const paymentId = ({ path }: Path) => path.split('/')[2] ?? '';
const onPayment = (entry: Path) =>
  entry.path.startsWith('/payments/') && (isDelete(entry) || isRefund(entry));

/** The record as the server has it now. */
export const savedRecord = (world: World, entry: Entry) =>
  onPayment(entry)
    ? findPayment(world, paymentId(entry))?.payment
    : targetOf(world, entry);

/** Where the payments of a payment's booking or invoice are listed. */
function paymentsAt(world: World, entry: Entry): Payment[] {
  const id = String(entry.body.parent_id);
  return (
    (entry.body.parent_type === 'booking'
      ? world.bookings.find((booking) => booking.id === id)
      : findInvoice(world, id)
    )?.payments ?? []
  );
}

export type Comparison = {
  /** The record is no longer there. */
  gone: boolean;
  /** For an edit: saved now, and wanted here. Otherwise: seen, and saved now. */
  rows: { key: string; left: unknown; right: unknown }[];
  /** Changed by the other person only, so it stays either way. */
  kept: string[];
  /** Payments this device did not know about. */
  payments: Payment[];
};

export function compare(entry: Entry, world: World): Comparison {
  const none = { gone: false, rows: [], kept: [], payments: [] };
  if (isPayment(entry)) {
    const known = new Set([
      ...((entry.body.known ?? []) as string[]),
      String(entry.body.request_id),
    ]);
    return {
      ...none,
      payments: paymentsAt(world, entry).filter(
        ({ id, kind }) =>
          !known.has(id) && (kind ?? 'payment') === entry.body.kind,
      ),
    };
  }
  const record = savedRecord(world, entry);
  if (!record) return { ...none, gone: true };
  const now = formOf(entry, record);
  const { before } = entry;
  if (!isDetails(entry) || isDelete(entry))
    return {
      ...none,
      rows: Object.keys(now)
        .filter((key) => before && !same(before[key], now[key]))
        .map((key) => ({ key, left: before?.[key], right: now[key] })),
    };
  const fields = Object.keys(now).filter((key) => key in entry.body);
  const mine = fields.filter((key) => !same(before?.[key], entry.body[key]));
  // Without the earlier values, every difference has to be shown.
  const asked = before ? mine : fields;
  return {
    ...none,
    rows: asked
      .filter((key) => !same(now[key], entry.body[key]))
      .map((key) => ({ key, left: now[key], right: entry.body[key] })),
    kept: before
      ? fields.filter(
          (key) => !mine.includes(key) && !same(before[key], now[key]),
        )
      : [],
  };
}

// ---- Settling.

const fresh = {
  state: 'pending' as const,
  attempts: 0,
  code: undefined,
  error: undefined,
};
const version = (record: unknown) =>
  (record as { updated_at?: string } | undefined)?.updated_at;

/** The change again, on top of what is saved now. */
function rebase(entry: Entry, world: World): Entry {
  if (isPayment(entry)) {
    const known = paymentsAt(world, entry).map(({ id }) => id);
    return { ...entry, ...fresh, body: { ...entry.body, known } };
  }
  const record = savedRecord(world, entry);
  if (onPayment(entry))
    return {
      ...entry,
      ...fresh,
      before: formOf(entry, record),
      body: {
        ...entry.body,
        base_refunded: Number((record as unknown as Payment).refunded),
      },
    };
  const base_updated_at = version(record);
  const now = formOf(entry, record);
  if (!isDetails(entry) || isDelete(entry))
    return {
      ...entry,
      ...fresh,
      before: now,
      body: { ...entry.body, base_updated_at },
    };
  return withBooking(world, {
    ...entry,
    ...fresh,
    before: now,
    body: { ...onTop(entry, now), base_updated_at },
  });
}
/** Only the fields changed here replace the ones in `now`. */
function onTop({ before, body }: Entry, now: Fields) {
  const next = { ...body };
  for (const [key, value] of Object.entries(now))
    if (before && key in body && same(before[key], body[key]))
      next[key] = value;
  return next;
}
/** How the booking looks here has to follow its new details. */
function withBooking(world: World, entry: Entry): Entry {
  if (entry.entity !== 'booking' || !isEdit(entry) || isDelete(entry))
    return entry;
  try {
    return { ...entry, record: { ...editBooking(world, entry) } };
  } catch {
    return entry;
  }
}

/**
 * Handles a refused change that needs no decision. Returns 'done' when what
 * it wanted is already saved, or the change to send again when nothing it
 * touches was changed by others.
 */
export async function settle(
  entry: Entry,
  code: string | undefined,
): Promise<Entry | 'done' | undefined> {
  const world = await base();
  const record = world && savedRecord(world, entry);
  if (!world || !record) return undefined;
  const { status } = record as { status?: string };
  if (isStatus(entry) && status === entry.body.status) {
    // Both did it. After a cancellation the charges must agree as well.
    const total = (record as unknown as Booking).cancellation?.total;
    if (status !== 'cancelled' || total === entry.body.expected_total)
      return 'done';
  }
  if (/^\/invoices\/[^/]+\/cancel$/.test(entry.path) && status === 'cancelled')
    return 'done';
  if (!isClash({ code }) || isPayment(entry) || onPayment(entry))
    return undefined;
  // The copy could not be updated, so there is nothing to compare with yet.
  if (version(record) === entry.body.base_updated_at || !entry.before)
    return undefined;
  const { rows, kept } = compare(entry, world);
  if (isDetails(entry) && !isDelete(entry)) {
    if (!rows.length) return 'done';
    const now = formOf(entry, record);
    const touched =
      kept.length ||
      rows.some(({ key }) => !same(entry.before![key], now[key]));
    if (touched) return undefined;
  } else if (rows.length) return undefined;
  return rebase(entry, world);
}

/** A person looked at both and wants their own change. */
export async function keepMine(entry: Entry) {
  const world = await base();
  if (!world) return;
  const next = rebase(entry, world);
  await updateEntry(next);
  // Later edits here were typed on top of this one, so they follow it.
  if (!isDetails(entry) || isDelete(entry)) return;
  let { body } = next;
  for (const later of myEntries(await reloadOutbox())) {
    if (later.seq! <= entry.seq! || later.path !== entry.path) continue;
    if (!isDetails(later) || later.method !== entry.method) continue;
    const now = Object.fromEntries(
      Object.keys(later.before ?? {}).map((key) => [key, body[key]]),
    );
    const moved = { ...later, before: now, body: onTop(later, now) };
    body = moved.body;
    await updateEntry(withBooking(world, moved));
  }
}

// ---- Who did it.

export type LastChange = {
  id: string;
  action: string;
  by: string | null;
  at: string;
};
export async function lastChanges(ids: string[]): Promise<LastChange[]> {
  try {
    return (
      await api.get<{ data: LastChange[] }>('/offline/changes', {
        params: { ids: ids.join(',') },
      })
    ).data.data;
  } catch {
    return []; // Not reachable: the comparison is still useful without it.
  }
}

/** The records whose history tells who got there first. */
export function involved(entry: Entry, world: World, found: Comparison) {
  if (isPayment(entry)) return found.payments.map(({ id }) => id);
  if (onPayment(entry)) return [paymentId(entry)];
  if (entry.path.startsWith('/settings')) return ['settings'];
  const record = savedRecord(world, entry) as
    (Booking & Invoice & Account) | undefined;
  const id = record?.id ?? entry.path.split('/')[2];
  return [
    id,
    entry.entity === 'booking' ? entry.entityId : undefined,
    entry.entity === 'booking' ? record?.invoice_id : undefined,
  ].filter((key): key is string => /^[0-9a-f-]{36}$/.test(key ?? ''));
}
