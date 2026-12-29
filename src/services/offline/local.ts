/** Builds what screens show for records this device has not synced yet. */
import type {
  Booking,
  Customer,
  Item,
  Kind,
  Payment,
  Resource,
  Settings,
} from '@/types/workspace';
import { calculateGst, GST_RATE } from '@/utils/gst';
import { isEdit, isPayment, isStatus, type Entry } from './outbox';

export type Reservation = {
  booking_id: string;
  resource_id: string;
  start: string;
  end: string;
};
export type Snapshot = {
  settings: Settings;
  inventory: Omit<Resource, 'available'>[];
  reservations: Reservation[];
  customers: Customer[];
  bookings: Booking[];
};

const paise = (value: number) => Math.round(value * 100) / 100;
const hours = (start: string, end: string) =>
  (Date.parse(end + 'Z') - Date.parse(start + 'Z')) / 3_600_000;

const overlaps = (
  left: { start: string; end: string },
  right: { start: string; end: string },
) => left.start < right.end && right.start < left.end;

/** Saved reservations, with this device's unsynced bookings applied on top. */
export function reservations(
  snapshot: Snapshot | undefined,
  queued: Entry[],
): Reservation[] {
  const local = new Map(
    queued
      .filter((entry) => entry.entity === 'booking' && isEdit(entry))
      .filter((entry) => entry.state === 'pending')
      .map((entry) => [entry.entityId, entry.record as Booking]),
  );
  return [
    ...(snapshot?.reservations ?? []).filter(
      (held) => !local.has(held.booking_id),
    ),
    ...[...local.values()].flatMap((booking) =>
      booking.items.flatMap((item) => {
        const resource = item.room_id ?? item.hall_id;
        return resource && item.start && item.end
          ? [
              {
                booking_id: booking.id,
                resource_id: resource,
                start: item.start,
                end: item.end,
              },
            ]
          : [];
      }),
    ),
  ];
}

export function markTaken(
  list: Resource[],
  held: Reservation[],
  range: { start: string; end: string },
) {
  return list.map((resource) => ({
    ...resource,
    available:
      resource.available &&
      !held.some(
        (entry) => entry.resource_id === resource.id && overlaps(entry, range),
      ),
  }));
}

/** Adds a payment to a booking, unless the booking already includes it. */
export function withPayment(booking: Booking, payment: Payment): Booking {
  const payments = booking.payments ?? [];
  if (payments.some((other) => other.request_id === payment.request_id))
    return booking;
  const amount = Number(payment.amount);
  const next = { ...booking, payments: [payment, ...payments] };
  if (payment.kind === 'deposit')
    return { ...next, deposit: paise(Number(booking.deposit) + amount) };
  const less = (value: string | number) =>
    Math.max(0, paise(Number(value) - amount));
  const balance = less(booking.balance);
  return {
    ...next,
    paid: paise(Number(booking.paid) + amount),
    balance,
    invoice_balance:
      booking.invoice_balance == null
        ? booking.invoice_balance
        : less(booking.invoice_balance),
    payment_status: balance > 0 ? 'partially_paid' : 'paid',
  };
}

export function localPayment(entry: Entry, currency: string): Payment {
  const { body } = entry;
  const amount = Number(body.amount);
  return {
    id: String(body.request_id),
    request_id: String(body.request_id),
    sync: entry.state,
    receipt_number: '',
    kind: body.kind as Payment['kind'],
    method: String(body.method),
    amount,
    net: amount,
    refunded: 0,
    refundable_amount: 0,
    reference: String(body.reference ?? ''),
    notes: String(body.notes ?? ''),
    received_at: String(body.received_at),
    currency,
  };
}

/** Applies a booking's queued changes, in order, to its last known version. */
export function applyQueued(
  base: Booking | undefined,
  queued: Entry[],
): Booking | undefined {
  return queued.reduce<Booking | undefined>((booking, entry) => {
    if (isEdit(entry)) {
      // After a stale edit, show what is really on the server.
      if (entry.code === 'BOOKING_CHANGED' && booking) return booking;
      const next = entry.record as Booking;
      if (!booking) return next;
      // Payments are not part of an edit, so they come from the booking.
      const paid = Number(booking.paid);
      const total = Number(next.total);
      return {
        ...next,
        reference: booking.reference,
        paid,
        deposit: booking.deposit,
        payments: booking.payments ?? next.payments,
        balance: Math.max(0, paise(total - paid)),
        payment_status:
          total <= paid ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid',
      };
    }
    // The server refused it, so it has not happened there.
    if (!booking || entry.state === 'attention') return booking;
    if (isStatus(entry))
      return { ...booking, status: entry.body.status as Booking['status'] };
    return isPayment(entry)
      ? withPayment(booking, localPayment(entry, booking.currency))
      : booking;
  }, base);
}

const nextStatus: Partial<Record<Booking['status'], Booking['status']>> = {
  pending: 'confirmed',
  confirmed: 'in_progress',
  in_progress: 'completed',
};
/** The server's own checks, as far as this device can make them. */
export function checkAction(
  booking: Booking,
  entry: Pick<Entry, 'path' | 'body'>,
) {
  const { body } = entry;
  if (isStatus(entry)) {
    if (nextStatus[booking.status] !== body.status)
      throw new Error('This status change is unavailable.');
    return;
  }
  if (booking.status === 'cancelled' && !booking.cancellation)
    throw new Error('Payments require an active booking or an issued invoice.');
  const due =
    booking.invoice_status === 'issued' && !booking.cancellation
      ? (booking.invoice_balance ?? booking.balance)
      : booking.balance;
  if (body.kind !== 'deposit' && Number(body.amount) > Number(due))
    throw new Error('The payment exceeds the outstanding balance.');
}

type Line = {
  kind: Kind;
  resource_id?: string;
  service_id?: string;
  description?: string;
  start?: string;
  end?: string;
  quantity?: string;
  unit?: string;
  unit_price?: string;
};

// The same quantity rules the server applies when the booking syncs.
function quantityFor(pricing: string, start: string, end: string) {
  if (pricing === 'night')
    return Math.max(
      1,
      (Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) /
        86_400_000,
    );
  if (pricing === 'hourly')
    return Math.max(0.001, Math.round(hours(start, end) * 1000) / 1000);
  if (pricing === 'full_day')
    return Math.max(1, Math.ceil(hours(start, end) / 24));
  return 1;
}
const units: Record<string, string> = {
  night: 'night',
  hourly: 'hour',
  full_day: 'day',
  session: 'session',
  custom: 'booking',
};

export function localBooking(
  id: string,
  body: Record<string, unknown>,
  snapshot: Snapshot,
  customer: Customer | undefined,
  queued: Entry[],
  prior?: Booking,
): Booking {
  const lines = body.items as Line[];
  const held = reservations(snapshot, queued).filter(
    (entry) => entry.booking_id !== id,
  );
  const guests = Number(body.guests);
  let lodgingCapacity = 0;
  const items = lines.map((line): Item => {
    const resource = snapshot.inventory.find(
      (entry) => entry.id === line.resource_id,
    );
    const old = prior?.items.find(
      (item) => (item.room_id ?? item.hall_id) === line.resource_id,
    );
    if (line.kind === 'service') {
      const quantity = Number(line.quantity ?? 1);
      const price = Number(line.unit_price ?? 0);
      return {
        id: crypto.randomUUID(),
        kind: 'service',
        service_id: line.service_id,
        description: line.description ?? '',
        quantity,
        unit: line.unit ?? 'item',
        unit_price: price,
        amount: paise(quantity * price),
      };
    }
    const { start = '', end = '' } = line;
    if (!resource && !old)
      throw new Error('Choose at least one room or venue.');
    if (
      held.some(
        (entry) =>
          entry.resource_id === line.resource_id &&
          overlaps(entry, { start, end }),
      )
    )
      throw new Error(
        'This room or venue already has a reservation during that time.',
      );
    if (line.kind === 'venue' && resource && guests > resource.capacity)
      throw new Error('Too many guests for this venue.');
    if (line.kind === 'lodging') lodgingCapacity += resource?.capacity ?? 0;
    const quantity = Number(
      line.quantity ??
        quantityFor(resource?.pricing_type ?? 'custom', start, end),
    );
    const price = Number(
      line.unit_price ?? resource?.default_price ?? old?.unit_price ?? 0,
    );
    return {
      id: crypto.randomUUID(),
      kind: line.kind,
      [line.kind === 'lodging' ? 'room_id' : 'hall_id']: line.resource_id,
      description: !resource
        ? old!.description
        : line.kind === 'lodging'
          ? 'Room ' + resource.label
          : resource.label,
      quantity,
      unit: units[resource?.pricing_type ?? ''] ?? old?.unit ?? 'booking',
      unit_price: price,
      amount: paise(quantity * price),
      start,
      end,
    };
  });
  const lodging = items.some((item) => item.kind === 'lodging');
  const venue = items.some((item) => item.kind === 'venue');
  const staying = venue ? body.lodging_guests : guests;
  if (lodgingCapacity && Number(staying ?? 0) > lodgingCapacity)
    throw new Error('Too many guests for the selected rooms.');

  const subtotal = paise(
    items.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const packagePrice =
    body.package_price == null ? null : Number(body.package_price);
  const priced = packagePrice ?? subtotal;
  const discountValue = Number(body.discount_value ?? 0);
  const discount =
    body.discount_type === 'percent'
      ? paise((priced * discountValue) / 100)
      : discountValue;
  if (discount > priced)
    throw new Error('The discount exceeds the amount it applies to.');
  const taxable = paise(priced - discount);
  // Bookings made before GST was added keep their single tax rate.
  const legacy = prior && !prior.gst_breakdown;
  const breakdown = legacy
    ? undefined
    : calculateGst(taxable, prior?.gst_breakdown?.[0]?.rate ?? GST_RATE);
  const tax = breakdown
    ? paise(breakdown.reduce((sum, row) => sum + row.cgst + row.sgst, 0))
    : paise((taxable * Number(body.tax_rate ?? 0)) / 100);
  const total = paise(taxable + tax);
  const paid = Number(prior?.paid ?? 0);
  const dated = items.filter((item) => item.start);
  return {
    id,
    reference: prior?.reference ?? 'NEW-' + id.slice(0, 4).toUpperCase(),
    customer_id: String(body.customer_id),
    customer_name: customer?.name ?? prior?.customer_name ?? '',
    kind: lodging && venue ? 'combined' : venue ? 'venue' : 'lodging',
    status: body.status as Booking['status'],
    starts_local: dated.map((item) => item.start!).sort()[0] ?? '',
    ends_local:
      dated
        .map((item) => item.end!)
        .sort()
        .at(-1) ?? '',
    guests,
    lodging_guests: lodging && venue ? Number(body.lodging_guests) : null,
    event_name: String(body.event_name ?? ''),
    event_type: String(body.event_type ?? ''),
    notes: String(body.notes ?? ''),
    cancelled_reason: '',
    created_at: prior?.created_at ?? new Date().toISOString(),
    // The version this edit started from, for the server's stale-edit check.
    updated_at: prior?.updated_at,
    cancellation_policy: prior?.cancellation_policy,
    gst_breakdown: breakdown,
    subtotal,
    priced_subtotal: priced,
    package_price: packagePrice,
    discount,
    discount_type: body.discount_type as 'fixed' | 'percent',
    discount_value: discountValue,
    tax_rate: String(body.tax_rate ?? '0'),
    tax,
    taxable,
    total,
    paid,
    balance: Math.max(0, paise(total - paid)),
    deposit: prior?.deposit ?? 0,
    currency: prior?.currency ?? snapshot.settings.currency,
    payment_status:
      total <= paid ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid',
    invoice_id: null,
    items,
    payments: prior?.payments ?? [],
  };
}
