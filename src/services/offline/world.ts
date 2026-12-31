/**
 * The records on this device, with its unsynced changes applied by the same
 * rules as the server. Every screen reads from here without a connection.
 */
import type { Account } from '@/features/auth/session';
import type {
  Booking,
  Customer,
  Invoice,
  Item,
  Payment,
  RecordData,
  Settings,
} from '@/types/workspace';
import {
  cancellationLocalTime,
  cancellationPolicy,
  cancellationPreview,
  type CancellationCause,
} from '@/utils/cancellation';
import { calculateGst, GST_RATE } from '@/utils/gst';
import { cachedSince, readCache, writeCache } from './db';
import {
  bookingInvoice,
  checkInvoiceAction,
  isIssue,
  offlineInvoiceId,
} from './invoices';
import {
  checkAction,
  localBooking,
  localPayment,
  paise as round,
} from './local';
import {
  isBill,
  isCreate,
  isDelete,
  isEdit,
  isInvoice,
  isPayment,
  isRefund,
  isStatus,
  myEntries,
  reloadOutbox,
  type Entry,
} from './outbox';

export type Lease = {
  id: string;
  shop_id: string;
  customer_id: string;
  monthly_rent: string;
  monthly_maintenance: string;
  security_deposit: string;
  starts_on: string;
  ends_on: string | null;
  updated_at?: string;
};
export type World = {
  version: string;
  settings: Settings;
  customers: (Customer & RecordData)[];
  rooms: RecordData[];
  'event-halls': RecordData[];
  services: RecordData[];
  shops: RecordData[];
  expenses: RecordData[];
  leases: Lease[];
  refunds: { payment_id: string; amount: string; refunded_at: string }[];
  staff: Account[];
  bookings: Booking[];
  invoices: Invoice[];
};
const lists = [
  'customers',
  'rooms',
  'event-halls',
  'services',
  'shops',
  'expenses',
] as const;
type List = (typeof lists)[number];
const isList = (name: string | undefined): name is List =>
  lists.includes(name as List);

export const snapshotPath = '/offline/records';
export const localDay = (settings: Settings, at: Date | string = new Date()) =>
  cancellationLocalTime(settings.timezone, new Date(at)).slice(0, 10);

/** The records as the server last gave them, without this device's changes. */
export async function base(): Promise<World | undefined> {
  const saved = await readCache(snapshotPath);
  const world = saved?.data as World | undefined;
  // Copies saved by older versions of the app lack most of the records.
  if (!saved || !world?.version) return undefined;
  // Pages opened since then hold newer versions.
  for (const list of ['bookings', 'invoices'] as const)
    for (const record of await cachedSince<Booking & Invoice>(
      `/${list}/`,
      saved.savedAt,
    ))
      put(world[list] as (Booking & Invoice)[], record);
  return world;
}
export const saveBase = (world: World) => writeCache(snapshotPath, world);
export const snapshotAge = async () => (await readCache(snapshotPath))?.savedAt;

/** The records as they will be once everything queued has synced. */
export async function current(
  skip: (entry: Entry) => boolean = () => false,
): Promise<World | undefined> {
  const world = await base();
  if (!world) return undefined;
  for (const entry of myEntries(await reloadOutbox())) {
    if (skip(entry)) continue;
    // A refused change has not happened. A refused new record is still shown,
    // and so is a refused booking edit, so they can be corrected.
    const shown =
      entry.state === 'pending' ||
      isCreate(entry) ||
      (entry.entity === 'booking' && isEdit(entry));
    if (shown) apply(world, entry);
    mark(world, entry);
  }
  return world;
}

export function put<T extends { id: string }>(list: T[], record: T) {
  const index = list.findIndex((entry) => entry.id === record.id);
  if (index < 0) list.unshift(record);
  else list[index] = record;
}
const find = <T extends { id: string }>(list: T[], id: unknown) =>
  list.find((entry) => entry.id === id);
function need<T>(record: T | undefined): T {
  if (!record) throw new Error('This is not saved for offline use.');
  return record;
}
const drop = <T>(list: T[], gone: (entry: T) => boolean) => {
  for (let index = list.length - 1; index >= 0; index--)
    if (gone(list[index]!)) list.splice(index, 1);
};

/** A booking's invoice, unless it was cancelled. */
export const invoiceOf = (world: World, bookingId: string) =>
  world.invoices.find(
    (invoice) =>
      invoice.booking_id === bookingId && invoice.status !== 'cancelled',
  );
export const findInvoice = (world: World, id: string) =>
  find(world.invoices, id) ??
  (id.startsWith('offline-')
    ? invoiceOf(world, id.slice('offline-'.length))
    : undefined);
export function findPayment(world: World, id: string) {
  for (const booking of world.bookings) {
    const payment = find(booking.payments, id);
    if (payment) return { payment, booking };
  }
  for (const invoice of world.invoices) {
    const payment = invoice.booking_id ? undefined : find(invoice.payments, id);
    if (payment) return { payment, invoice };
  }
  return undefined;
}

// ---- Totals, as in the server's booking_summary and invoice_summary views.

function settle(record: Booking | Invoice) {
  const money = record.payments.filter((entry) => entry.kind !== 'deposit');
  const sum = (key: 'net' | 'refunded') =>
    round(money.reduce((total, entry) => total + Number(entry[key]), 0));
  const paid = sum('net');
  const total = Number(record.total);
  record.paid = paid;
  Object.assign(record, { refunded: sum('refunded') });
  record.balance = Math.max(0, round(total - paid));
  record.payment_status =
    total <= paid
      ? 'paid'
      : paid > 0
        ? 'partially_paid'
        : sum('refunded') > 0
          ? 'refunded'
          : 'unpaid';
}
/** Recalculates a booking and the invoices that share its payments. */
export function settleBooking(world: World, booking: Booking) {
  const { cancellation } = booking;
  if (cancellation)
    Object.assign(booking, {
      subtotal: cancellation.total,
      priced_subtotal: cancellation.total,
      discount: 0,
      taxable: cancellation.total,
      tax: 0,
      total: cancellation.total,
      gst_breakdown: undefined,
    });
  settle(booking);
  booking.deposit = round(
    booking.payments
      .filter((entry) => entry.kind === 'deposit')
      .reduce((total, entry) => total + Number(entry.net), 0),
  );
  for (const payment of booking.payments)
    payment.refundable_amount =
      cancellation && payment.kind !== 'deposit'
        ? Math.min(
            Number(payment.net),
            Math.max(0, round(Number(booking.paid) - cancellation.total)),
          )
        : Number(payment.net);
  for (const invoice of world.invoices)
    if (invoice.booking_id === booking.id) {
      invoice.payments = booking.payments.filter(
        (entry) => entry.kind !== 'deposit',
      );
      settle(invoice);
    }
  const invoice = invoiceOf(world, booking.id);
  Object.assign(booking, {
    invoice_id: invoice?.id ?? null,
    invoice_status: invoice?.status ?? null,
    invoice_total: invoice?.total ?? null,
    invoice_balance: invoice?.balance ?? null,
  });
}
function settleAll(world: World, booking?: Booking, invoice?: Invoice) {
  if (booking) settleBooking(world, booking);
  else if (invoice) {
    for (const payment of invoice.payments)
      payment.refundable_amount = Number(payment.net);
    settle(invoice);
  }
}

/** Prices an invoice from its lines, keeping the GST rate it already has. */
function price(invoice: Invoice, flat = false) {
  invoice.items = invoice.items.map((item) => ({
    ...item,
    amount: round(Number(item.quantity) * Number(item.unit_price)),
  }));
  const subtotal = round(
    invoice.items.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const priced =
    invoice.package_price == null ? subtotal : Number(invoice.package_price);
  const value = Number(invoice.discount_value);
  const discount =
    invoice.discount_type === 'percent'
      ? round((priced * value) / 100)
      : Math.min(value, priced);
  const taxable = round(priced - discount);
  const gst = flat
    ? undefined
    : calculateGst(taxable, invoice.gst_breakdown?.[0]?.rate ?? GST_RATE);
  const tax = gst
    ? round(gst.reduce((sum, row) => sum + row.cgst + row.sgst, 0))
    : round((taxable * Number(invoice.tax_rate)) / 100);
  const total = round(taxable + tax);
  Object.assign(invoice, {
    subtotal,
    priced_subtotal: priced,
    discount,
    taxable,
    gst_breakdown: gst,
    tax,
    // Shop bills are rounded to the whole rupee.
    total: invoice.rental ? Math.round(total) : total,
  });
}
function checkPrice(invoice: Invoice) {
  const { discount_type, discount_value, priced_subtotal } = invoice;
  if (
    Number(discount_value) >
    (discount_type === 'percent' ? 100 : Number(priced_subtotal))
  )
    throw new Error('The discount exceeds the amount it applies to.');
  if (Number(invoice.total) < Number(invoice.paid))
    throw new Error(
      'The revised total is lower than payments already collected. Record any applicable refunds first.',
    );
}

function blankInvoice(
  world: World,
  id: string,
  customerId: string,
  items: Item[],
): Invoice {
  const { settings } = world;
  const customer = need(find(world.customers, customerId));
  return {
    id,
    number: null,
    booking_id: null,
    booking_reference: null,
    customer_id: customerId,
    customer_name: customer.name,
    customer,
    business: settings,
    invoice_day: localDay(settings),
    created_at: new Date().toISOString(),
    status: 'draft',
    cancelled_reason: '',
    items,
    payments: [],
    subtotal: 0,
    priced_subtotal: 0,
    package_price: null,
    discount: 0,
    discount_type: 'fixed',
    discount_value: 0,
    tax_rate: settings.tax_rate,
    tax: 0,
    taxable: 0,
    total: 0,
    paid: 0,
    balance: 0,
    currency: settings.currency,
    payment_status: 'unpaid',
  };
}

/** The booking a form describes, refused as the server would. */
export function editBooking(world: World, entry: Entry) {
  const { body, entityId } = entry;
  const prior = world.bookings.find((booking) => booking.id === entityId);
  if (!isCreate(entry)) {
    if (!prior) throw new Error('This is not saved for offline use.');
    if (!['pending', 'confirmed'].includes(prior.status) || prior.invoice_id)
      throw new Error(
        'Only pending or confirmed bookings without an invoice can be edited.',
      );
    if (prior.payments.length && prior.customer_id !== body.customer_id)
      throw new Error(
        'The customer cannot change once payments have been recorded.',
      );
    if (prior.status === 'confirmed' && body.status !== 'confirmed')
      throw new Error('A confirmed reservation cannot return to pending.');
  }
  const customer: Customer | undefined = world.customers.find(
    (person) => person.id === body.customer_id,
  );
  const booking: Booking = localBooking(
    entityId,
    body,
    stock(world),
    customer,
    prior,
  );
  return booking;
}

// ---- Shop rent, as in the server's rental_period_start and bills.

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
export function nextMonth(month: string, by = 1) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + by);
  return dayOf(date).slice(0, 7);
}
/** The 31st becomes the last day of shorter months. */
export function periodStart(startsOn: string, month: string) {
  const last = new Date(nextMonth(month) + '-01T00:00:00Z');
  last.setUTCDate(0);
  const day = Math.min(Number(startsOn.slice(8)), last.getUTCDate());
  return `${month}-${String(day).padStart(2, '0')}`;
}
export function leaseMonth(lease: Lease, month: string) {
  const covers =
    lease.starts_on < nextMonth(month) + '-01' &&
    (!lease.ends_on || lease.ends_on >= month + '-01');
  const starts = periodStart(lease.starts_on, month);
  return {
    covers,
    starts,
    billable: covers && (!lease.ends_on || starts <= lease.ends_on),
  };
}
export const billOf = (world: World, leaseId: string, month: string) =>
  world.invoices.find(
    (invoice) =>
      invoice.rental?.lease_id === leaseId &&
      invoice.rental.month === month &&
      invoice.status !== 'cancelled',
  );
const longDay = (value: string) =>
  `${Number(value.slice(8))} ${monthName(value, 'short')}`;
const monthName = (value: string, month: 'short' | 'long') =>
  new Intl.DateTimeFormat('en-US', {
    month,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value.slice(0, 7) + '-01T00:00:00Z'));

function draftBill(world: World, entry: Entry, check: boolean) {
  const month = String(entry.body.month);
  const lease = need(find(world.leases, entry.body.lease_id));
  if (billOf(world, lease.id, month)) return;
  const { billable, starts } = leaseMonth(lease, month);
  if (check && !billable)
    throw new Error('This rental has no bill to create for that month.');
  if (check && month > nextMonth(localDay(world.settings).slice(0, 7)))
    throw new Error('Bills can be created up to one month ahead.');
  const until = new Date(
    periodStart(lease.starts_on, nextMonth(month)) + 'T00:00:00Z',
  );
  until.setUTCDate(until.getUTCDate() - 1);
  const ends =
    lease.ends_on && lease.ends_on < dayOf(until)
      ? lease.ends_on
      : dayOf(until);
  const last = new Date(nextMonth(month) + '-01T00:00:00Z');
  last.setUTCDate(0);
  const whole = starts.endsWith('-01') && ends === dayOf(last);
  const label = whole
    ? monthName(month, 'long')
    : `${longDay(starts)} to ${longDay(ends)}`;
  const line = (description: string, unit_price: string, hsn: string) => ({
    id: crypto.randomUUID(),
    kind: 'rent' as const,
    description: `${description} ${whole ? 'for the month of' : 'from'} ${label}`,
    quantity: 1,
    unit: 'month',
    unit_price,
    amount: 0,
    hsn,
  });
  const invoice = blankInvoice(world, entry.entityId, lease.customer_id, [
    line('Shop rent', lease.monthly_rent, '997212'),
    ...(Number(lease.monthly_maintenance) > 0
      ? [
          line(
            'Common Area Maintenance Charges (CAM)',
            lease.monthly_maintenance,
            '998719',
          ),
        ]
      : []),
  ]);
  invoice.rental = {
    lease_id: lease.id,
    shop: String(find(world.shops, lease.shop_id)?.number ?? ''),
    month,
    month_label: label,
    period_start: starts,
    period_end: ends,
    rental_ends: lease.ends_on,
  };
  price(invoice);
  settle(invoice);
  world.invoices.unshift(invoice);
}

// ---- Changes.

const taken = 'A record with those details already exists.';
const formFields = (body: Record<string, unknown>) => {
  const fields: Record<string, unknown> = { ...body };
  for (const key of ['id', 'base_updated_at', 'made_at']) delete fields[key];
  for (const [key, value] of Object.entries(fields))
    if (typeof value === 'string') fields[key] = value.trim();
  return fields;
};

function saveRecord(world: World, entry: Entry, list: List, check: boolean) {
  const { entityId: id } = entry;
  const fields = formFields(entry.body);
  const prior = find(world[list] as RecordData[], id);
  if (!isCreate(entry)) need(prior);
  const key = list === 'rooms' || list === 'shops' ? 'number' : 'name';
  if (
    check &&
    !['customers', 'expenses'].includes(list) &&
    fields[key] !== undefined &&
    (world[list] as RecordData[]).some(
      (other) => other.id !== id && other[key] === fields[key],
    )
  )
    throw new Error(taken);
  if (list === 'expenses')
    Object.assign(fields, {
      expense_day: fields.expense_date,
      currency: prior?.currency ?? world.settings.currency,
    });
  if (list === 'rooms' && !prior) fields.category_active = true;
  const record = {
    // Fields the server fills in when the form leaves them out.
    ...(list === 'customers'
      ? { mobile: '', email: '', address: '', gstin: '', notes: '' }
      : list === 'rooms'
        ? { status: 'ready' }
        : { active: true }),
    ...prior,
    ...fields,
    id,
  } as RecordData;
  if (list === 'customers') {
    record.kind ??= 'customer';
    const customer = record as Customer & RecordData;
    if (
      check &&
      customer.kind === 'customer' &&
      world.leases.some((lease) => lease.customer_id === id)
    )
      throw new Error(
        'This tenant has a shop rental, so they must stay a tenant.',
      );
    for (const booking of world.bookings)
      if (booking.customer_id === id) booking.customer_name = customer.name;
    for (const invoice of world.invoices)
      if (invoice.customer_id === id) {
        invoice.customer_name = customer.name;
        // An issued invoice keeps the details it was issued with.
        if (invoice.status === 'draft') invoice.customer = customer;
      }
  }
  put(world[list] as RecordData[], record);
}

function saveLease(world: World, entry: Entry, check: boolean) {
  const fields = formFields(entry.body) as unknown as Lease;
  const prior = find(world.leases, entry.entityId);
  if (!isCreate(entry)) need(prior);
  const shopId = prior?.shop_id ?? fields.shop_id;
  need(find(world.shops, shopId));
  const tenant = need(find(world.customers, fields.customer_id));
  const until = (date: string | null) => date ?? '9999';
  if (check) {
    if (fields.ends_on && fields.ends_on < fields.starts_on)
      throw new Error('The end date must be on or after the start date');
    if (
      world.leases.some(
        (other) =>
          other.shop_id === shopId &&
          other.id !== entry.entityId &&
          other.starts_on <= until(fields.ends_on) &&
          fields.starts_on <= until(other.ends_on),
      )
    )
      throw new Error(
        'This shop already has a tenant during those dates. End that rental first.',
      );
    if (
      prior &&
      prior.customer_id !== fields.customer_id &&
      world.invoices.some((bill) => bill.rental?.lease_id === prior.id)
    )
      throw new Error(
        'This tenant already has bills. End this rental and add the new tenant.',
      );
  }
  tenant.kind = 'tenant';
  put(world.leases, {
    ...prior,
    ...fields,
    shop_id: shopId,
    id: entry.entityId,
  });
}

function changeStatus(
  world: World,
  booking: Booking,
  entry: Entry,
  check: boolean,
) {
  const { status, reason, cause, expected_total } = entry.body;
  if (status !== 'cancelled') {
    if (check) checkAction(booking, entry);
    booking.status = status as Booking['status'];
    return;
  }
  if (
    check &&
    !['pending', 'confirmed', 'in_progress'].includes(booking.status)
  )
    throw new Error('This status change is unavailable.');
  if (booking.status === 'cancelled') return;
  const at = new Date(String(entry.body.made_at ?? new Date().toISOString()));
  const invoice = invoiceOf(world, booking.id);
  const cancellation = cancellationPreview(
    {
      ...booking,
      total: invoice?.status === 'issued' ? invoice.total : booking.total,
    },
    cancellationPolicy(
      booking.cancellation_policy ?? world.settings.cancellation_policy,
    ),
    (cause ?? 'guest') as CancellationCause,
    cancellationLocalTime(world.settings.timezone, at),
    at.getTime(),
  );
  if (
    check &&
    expected_total !== undefined &&
    expected_total !== cancellation.total
  )
    throw new Error('The cancellation amount changed. Reopen the review.');
  booking.status = 'cancelled';
  booking.cancelled_reason = String(reason ?? '');
  booking.cancellation = cancellation;
  for (const item of booking.items) item.reserved = false;
  for (const other of world.invoices)
    if (other.booking_id === booking.id)
      Object.assign(other, {
        cancellation,
        cancellation_reason: booking.cancelled_reason,
      });
  if (invoice?.status !== 'draft') return;
  if (cancellation.total === 0) {
    invoice.status = 'cancelled';
    invoice.cancelled_reason = booking.cancelled_reason;
    return;
  }
  // The charges come from a total that includes GST, so none is added again.
  invoice.items = (
    [
      ['Used stay and services', cancellation.used],
      ['Cancellation fee', cancellation.fee],
    ] as const
  )
    .filter(([, amount]) => amount > 0)
    .map(([description, amount]) => ({
      id: crypto.randomUUID(),
      kind: 'service',
      description,
      quantity: 1,
      unit: 'item',
      unit_price: amount,
      amount,
    }));
  Object.assign(invoice, {
    package_price: null,
    discount_value: 0,
    tax_rate: 0,
  });
  price(invoice, true);
}

function changeInvoice(world: World, entry: Entry, check: boolean) {
  const { body, path, entityId } = entry;
  if (path === '/invoices/from-booking') {
    const booking = need(find(world.bookings, entityId));
    let invoice = invoiceOf(world, entityId);
    if (check) checkAction(booking, entry);
    if (!invoice) {
      invoice = bookingInvoice(
        booking,
        find(world.customers, booking.customer_id),
        world.settings,
      );
      invoice.id = offlineInvoiceId(entityId);
      world.invoices.unshift(invoice);
    }
    if (isIssue(entry)) invoice.status = 'issued';
    settleBooking(world, booking);
    return;
  }
  if (isCreate(entry))
    world.invoices.unshift(
      blankInvoice(world, entityId, String(body.customer_id), []),
    );
  const id = isCreate(entry) ? entityId : path.split('/')[2]!;
  const invoice = need(findInvoice(world, id));
  if (path.endsWith('/issue')) {
    if (check) checkInvoiceAction(invoice, entry);
    if (
      check &&
      find(world.bookings, invoice.booking_id)?.status === 'cancelled'
    )
      throw new Error('A cancelled booking cannot be invoiced.');
    invoice.status = 'issued';
  } else if (path.endsWith('/cancel')) {
    if (check && invoice.status === 'cancelled')
      throw new Error('This invoice is already cancelled.');
    if (check && !invoice.booking_id && Number(invoice.paid) > 0)
      throw new Error(
        'Refund collected payments before cancelling this direct invoice.',
      );
    invoice.status = 'cancelled';
    invoice.cancelled_reason = String(body.reason ?? '');
  } else {
    if (check && invoice.status !== 'draft')
      throw new Error('Only draft invoices can be edited.');
    const customer = need(find(world.customers, body.customer_id));
    // A legacy or cancellation invoice has its own tax rate instead of GST.
    const flat = !isCreate(entry) && !invoice.gst_breakdown;
    Object.assign(invoice, {
      customer_id: customer.id,
      customer_name: customer.name,
      customer,
      invoice_day: body.invoice_date ?? invoice.invoice_day,
      package_price: body.package_price ?? null,
      discount_type: body.discount_type ?? 'fixed',
      discount_value: body.discount_value ?? 0,
      tax_rate: body.tax_rate ?? world.settings.tax_rate,
      items: (body.items as Item[]).map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
    });
    price(invoice, flat);
    if (check) checkPrice(invoice);
  }
  settleAll(world, find(world.bookings, invoice.booking_id), invoice);
}

function addPayment(world: World, entry: Entry, check: boolean) {
  const { parent_type, parent_id } = entry.body;
  const invoice =
    parent_type === 'invoice'
      ? need(findInvoice(world, String(parent_id)))
      : undefined;
  const booking = invoice
    ? find(world.bookings, invoice.booking_id)
    : need(find(world.bookings, parent_id));
  if (check) {
    if (invoice) checkInvoiceAction(invoice, entry);
    else checkAction(booking!, entry);
  }
  const parent = booking ?? invoice!;
  // Already on the server, when only its answer was lost.
  if (parent.payments.some((p) => p.request_id === entry.body.request_id))
    return;
  parent.payments = [localPayment(entry, parent.currency), ...parent.payments];
  settleAll(world, booking, invoice);
}

function addRefund(world: World, entry: Entry, check: boolean) {
  const { payment, booking, invoice } = need(
    findPayment(world, entry.path.split('/')[2]!),
  );
  const amount = Number(entry.body.amount);
  if (check && amount > Number(payment.refundable_amount ?? payment.net))
    throw new Error('The refund exceeds the unrefunded amount.');
  // Already on the server, when only its answer was lost.
  const at = Date.parse(String(entry.body.made_at));
  if (
    world.refunds.some(
      (refund) =>
        refund.payment_id === payment.id &&
        Date.parse(refund.refunded_at) === at &&
        Number(refund.amount) === amount,
    )
  )
    return;
  payment.refunded = round(Number(payment.refunded) + amount);
  payment.net = round(Number(payment.net) - amount);
  world.refunds.push({
    payment_id: payment.id,
    amount: String(amount),
    refunded_at: String(entry.body.made_at ?? new Date().toISOString()),
  });
  settleAll(world, booking, invoice);
}

const inUse = (what: string) =>
  `This ${what} is used in bookings, so it cannot be deleted. Make it inactive instead.`;

function removeRecord(world: World, path: string, check: boolean) {
  const [, first, second, third] = path.split('/');
  const id = (first === 'rentals' ? third : second)!;
  const refuse = (blocked: boolean, message: string) => {
    if (check && blocked) throw new Error(message);
  };
  const used = (key: 'room_id' | 'hall_id' | 'service_id') =>
    world.bookings.some((b) => b.items.some((item) => item[key] === id));
  if (first === 'payments') {
    const found = findPayment(world, id);
    if (!found) return;
    const parent = (found.booking ?? found.invoice)!;
    parent.payments = parent.payments.filter((entry) => entry.id !== id);
    drop(world.refunds, (refund) => refund.payment_id === id);
    settleAll(world, found.booking, found.invoice);
  } else if (first === 'bookings') {
    const booking = find(world.bookings, id);
    refuse(
      Boolean(booking?.payments.length),
      'This booking has payments recorded. Delete those payment records first.',
    );
    refuse(
      world.invoices.some(
        (entry) =>
          entry.booking_id === id &&
          (entry.number || entry.status === 'issued'),
      ),
      'This booking has an issued invoice, so it must be kept. Cancel the booking instead.',
    );
    drop(world.invoices, (invoice) => invoice.booking_id === id);
    drop(world.bookings, (entry) => entry.id === id);
  } else if (first === 'invoices') {
    const invoice = findInvoice(world, id);
    refuse(
      Boolean(invoice?.number) || invoice?.status === 'issued',
      'An issued invoice must be kept, because GST invoice numbers cannot have gaps. Cancel it instead.',
    );
    drop(world.invoices, (entry) => entry === invoice);
    const booking = find(world.bookings, invoice?.booking_id);
    if (booking) settleBooking(world, booking);
  } else if (first === 'rentals') {
    const bill = (invoice: Invoice) => invoice.rental?.lease_id === id;
    refuse(
      world.invoices.some(
        (entry) => bill(entry) && (entry.number || entry.status === 'issued'),
      ),
      'This rental has issued bills, so it must be kept. Set an end date instead.',
    );
    drop(world.invoices, bill);
    drop(world.leases, (lease) => lease.id === id);
  } else if (first === 'staff') drop(world.staff, (person) => person.id === id);
  else if (isList(first)) {
    if (first === 'customers') {
      refuse(
        world.leases.some((lease) => lease.customer_id === id),
        'This tenant has a shop rental. Delete the rental first.',
      );
      refuse(
        world.bookings.some((booking) => booking.customer_id === id),
        'This person has bookings. Delete those bookings first.',
      );
      refuse(
        world.invoices.some((invoice) => invoice.customer_id === id),
        'This person has invoices, so they cannot be deleted.',
      );
    }
    refuse(first === 'rooms' && used('room_id'), inUse('room'));
    refuse(first === 'event-halls' && used('hall_id'), inUse('venue'));
    refuse(first === 'services' && used('service_id'), inUse('service'));
    refuse(
      first === 'shops' && world.leases.some((lease) => lease.shop_id === id),
      'This shop has a rental, now or in the past. Delete the rental first, or make the shop inactive.',
    );
    drop(world[first] as RecordData[], (entry) => entry.id === id);
  }
}

/** Applies one change. With `check`, it is refused as the server would. */
export function applyEntry(world: World, entry: Entry, check = false) {
  const { path, body, entityId } = entry;
  const list = path.split('/')[1];
  if (isDelete(entry)) removeRecord(world, path, check);
  else if (isPayment(entry)) addPayment(world, entry, check);
  else if (isRefund(entry)) addRefund(world, entry, check);
  else if (isBill(entry)) draftBill(world, entry, check);
  else if (isInvoice(entry)) changeInvoice(world, entry, check);
  else if (list === 'bookings') {
    const known = find(world.bookings, entityId);
    if (isStatus(entry)) {
      const booking = need(known);
      changeStatus(world, booking, entry, check);
      settleBooking(world, booking);
      return;
    }
    // After a stale edit, show what is really on the server.
    if (known && entry.code === 'BOOKING_CHANGED') return;
    const next = entry.record as unknown as Booking;
    const booking: Booking = known
      ? {
          ...next,
          // Not part of an edit, so they come from the booking.
          reference: known.reference,
          created_at: known.created_at,
          updated_at: known.updated_at,
          payments: known.payments,
        }
      : { ...next, payments: [] };
    booking.cancellation_policy ??= world.settings.cancellation_policy;
    if (!known && body.made_at) booking.created_at = String(body.made_at);
    put(world.bookings, booking);
    settleBooking(world, booking);
  } else if (list === 'settings') {
    const next = path.endsWith('/cancellation-policy')
      ? { cancellation_policy: JSON.stringify(formFields(body)) }
      : formFields(body);
    const settings = { ...world.settings, ...next } as Settings;
    if (check && settings.invoice_prefix === settings.rental_invoice_prefix)
      throw new Error(
        'Booking and rental invoices need different number prefixes.',
      );
    world.settings = settings;
  } else if (list === 'staff') {
    const person = need(find(world.staff, entityId));
    put(world.staff, { ...person, ...body, id: entityId } as Account);
  } else if (list === 'rentals') saveLease(world, entry, check);
  else if (isList(list)) saveRecord(world, entry, list, check);
}
/** A change that no longer fits must not hide the rest of the records. */
function apply(world: World, entry: Entry) {
  try {
    applyEntry(world, entry);
  } catch {
    // The server decides when it syncs.
  }
}

/** The record a change is about, if it is still there. */
export function targetOf(
  world: World,
  {
    path,
    entity,
    entityId,
    body,
  }: Pick<Entry, 'path' | 'entity' | 'entityId' | 'body'>,
): { id: string; sync?: 'pending' | 'attention' } | undefined {
  const [, first, second] = path.split('/');
  if (first === 'payments' && entity === 'booking')
    return find(world.bookings, entityId);
  if (first === 'invoices' && entity === 'booking')
    return findInvoice(
      world,
      second === 'from-booking' ? offlineInvoiceId(entityId) : second!,
    );
  if (entity === 'booking') return find(world.bookings, entityId);
  if (entity === 'invoice' || path === '/rentals/bills')
    return (
      find(world.invoices, entityId) ??
      billOf(world, String(body.lease_id), String(body.month))
    );
  if (first === 'rentals') return find(world.leases, entityId);
  if (first === 'staff') return find(world.staff, entityId);
  if (first === 'settings') return { ...world.settings, id: 'settings' };
  return isList(first)
    ? find(world[first] as RecordData[], entityId)
    : undefined;
}

function mark(world: World, entry: Entry) {
  const tag = (record?: { sync?: 'pending' | 'attention' }) => {
    if (record && record.sync !== 'attention') record.sync = entry.state;
  };
  tag(targetOf(world, entry));
  if (entry.entity !== 'booking') return;
  const booking = find(world.bookings, entry.entityId);
  tag(booking);
  if (booking && isEdit(entry)) booking.unsent_details = true;
  // A booking and its invoice share their payments.
  if (isPayment(entry) || isRefund(entry) || isStatus(entry))
    tag(invoiceOf(world, entry.entityId));
}

/** What the rooms, venues and dates of the bookings leave free. */
export function stock(world: World) {
  return {
    settings: world.settings,
    inventory: [
      ...world.rooms
        .filter(
          (room) =>
            room.category_active !== false &&
            ['ready', 'cleaning'].includes(String(room.status)),
        )
        .map((room) => ({
          kind: 'lodging' as const,
          id: room.id,
          label: String(room.number),
          default_price: String(room.default_price),
          capacity: Number(room.capacity),
          pricing_type: 'night',
        })),
      ...world['event-halls']
        .filter((hall) => hall.active !== false)
        .map((hall) => ({
          kind: 'venue' as const,
          id: hall.id,
          label: String(hall.name),
          default_price: String(hall.default_price),
          capacity: Number(hall.capacity),
          pricing_type: String(hall.pricing_type),
        })),
    ],
    reservations: world.bookings.flatMap((booking) =>
      booking.items.flatMap((item) => {
        const resource = item.room_id ?? item.hall_id;
        return resource && item.start && item.end && item.reserved !== false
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
  };
}

/** Adds the receipt number and time the server gave a payment. */
export function confirmPayment(world: World, id: string, saved: Payment) {
  const found = findPayment(world, id);
  if (!found) return;
  Object.assign(found.payment, {
    receipt_number: saved.receipt_number,
    sync: undefined,
  });
}
