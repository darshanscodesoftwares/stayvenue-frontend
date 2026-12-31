/** The dashboard and reports, worked out on this device as the server does. */
import type { Booking, Invoice, Payment } from '@/types/workspace';
import { paise as round } from './local';
import { localDay, type World } from './world';

const dayAfter = (day: string) =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
type Row = Record<string, unknown>;

/** Whether a dated line touches any day of the period. */
export const within = (
  line: { start?: string; end?: string },
  from?: string | null,
  to?: string | null,
) =>
  Boolean(line.start && line.end) &&
  (!from || line.end! > from + 'T00:00') &&
  (!to || line.start! < dayAfter(to) + 'T00:00');

/** Every payment, with whose it is. */
export function payments(world: World) {
  const all: (Payment & { customer_id: string })[] = [];
  const add = (parent: Booking | Invoice, target: string | null) => {
    for (const payment of parent.payments)
      all.push({
        ...payment,
        kind: payment.kind ?? 'payment',
        target_reference: target ?? undefined,
        customer_name: parent.customer_name,
        customer_id: parent.customer_id,
      });
  };
  for (const booking of world.bookings) add(booking, booking.reference);
  for (const invoice of world.invoices)
    if (!invoice.booking_id) add(invoice, invoice.number);
  return all;
}

const billed = (world: World) =>
  new Set(
    world.invoices
      .filter((invoice) => invoice.status === 'issued' && invoice.booking_id)
      .map((invoice) => invoice.booking_id),
  );
/** Issued invoices, and bookings without one, that still have a balance. */
export function outstanding(world: World, currency: string) {
  const issued = billed(world);
  return {
    invoices: world.invoices.filter(
      (invoice) =>
        invoice.currency === currency &&
        invoice.status === 'issued' &&
        Number(invoice.balance) > 0,
    ),
    bookings: world.bookings.filter(
      (booking) =>
        booking.currency === currency &&
        booking.status !== 'cancelled' &&
        Number(booking.balance) > 0 &&
        !issued.has(booking.id),
    ),
  };
}

const sums = [
  'invoiced',
  'lodging',
  'venue',
  'services',
  'rent',
  'collected',
  'refunded',
  'expenses',
  'cash_net',
] as const;
type Daily = { day: string } & Record<(typeof sums)[number], number>;
const add = (into: Daily, from: Daily) => {
  for (const key of sums) into[key] = round(into[key] + from[key]);
};
const emptyDay = (day: string) =>
  ({ day, ...Object.fromEntries(sums.map((key) => [key, 0])) }) as Daily;

function daily(world: World, from: string, to: string, currency: string) {
  const days = new Map<string, Daily>();
  for (let day = from; day <= to; day = dayAfter(day))
    days.set(day, emptyDay(day));
  for (const invoice of world.invoices) {
    const row = days.get(invoice.invoice_day);
    if (!row || invoice.status !== 'issued' || invoice.currency !== currency)
      continue;
    const kinds = new Map<string, number>();
    for (const item of invoice.items)
      kinds.set(item.kind, (kinds.get(item.kind) ?? 0) + Number(item.amount));
    const raw = [...kinds.values()].reduce((sum, value) => sum + value, 0);
    const total = Number(invoice.total);
    // Shares the total, with tax and discount, between the kinds of charge.
    let running = 0;
    [...kinds].sort().forEach(([kind, value], index) => {
      const before = running;
      running += value;
      const share = raw
        ? round((total * running) / raw) - round((total * before) / raw)
        : index
          ? 0
          : total;
      const key = kind === 'service' ? 'services' : (kind as 'lodging');
      row[key] = round(row[key] + share);
      row.invoiced = round(row.invoiced + share);
    });
  }
  const { settings } = world;
  const counted = new Set<string>();
  for (const payment of payments(world)) {
    if (payment.kind === 'deposit' || payment.currency !== currency) continue;
    counted.add(payment.id);
    const row = days.get(localDay(settings, payment.received_at));
    if (row) row.collected = round(row.collected + Number(payment.amount));
  }
  for (const refund of world.refunds) {
    const row = days.get(localDay(settings, refund.refunded_at));
    if (row && counted.has(refund.payment_id))
      row.refunded = round(row.refunded + Number(refund.amount));
  }
  for (const expense of world.expenses) {
    const row = days.get(String(expense.expense_day));
    if (row && expense.currency === currency)
      row.expenses = round(row.expenses + Number(expense.amount));
  }
  const totals = emptyDay('');
  for (const row of days.values()) {
    row.cash_net = round(row.collected - row.refunded - row.expenses);
    add(totals, row);
  }
  const { day: _day, ...rest } = totals;
  void _day;
  return { daily: [...days.values()], totals: rest };
}

export function dashboard(world: World) {
  const { settings } = world;
  const { today, currency } = settings;
  const { daily: rows, totals } = daily(
    world,
    today.slice(0, 7) + '-01',
    today,
    currency,
  );
  const due = outstanding(world, currency);
  const rooms = world.rooms.map((room) => roomState(world, room));
  return {
    business: settings.name,
    currency,
    capacity: {
      available: rooms.filter((state) => state === 'available').length,
      occupied: rooms.filter((state) => state === 'occupied').length,
    },
    balances: {
      amount: round(
        [...due.invoices, ...due.bookings].reduce(
          (sum, entry) => sum + Number(entry.balance),
          0,
        ),
      ),
      count: due.invoices.length + due.bookings.length,
    },
    daily: rows,
    totals,
    recent: [...world.bookings]
      .sort((a, b) =>
        String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
      )
      .slice(0, 6),
    ...frontDesk(world),
  };
}

const now = (world: World) => localTime(world.settings.timezone);
function localTime(timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Today's arrivals, departures and coming events. */
export function frontDesk(world: World) {
  const { today } = world.settings;
  const time = now(world);
  const lines = world.bookings.flatMap((booking) =>
    booking.items
      .filter((item) => item.start && item.reserved !== false)
      .map((item) => ({ booking, item })),
  );
  const count = (match: (item: Booking['items'][number]) => boolean) =>
    new Set(
      lines.filter(({ item }) => match(item)).map(({ booking }) => booking.id),
    ).size;
  const events = lines
    .filter(({ item }) => item.kind === 'venue' && item.end! > time)
    .sort((a, b) => a.item.start!.localeCompare(b.item.start!));
  return {
    today,
    counts: {
      bookings: count((item) => item.start!.startsWith(today)),
      check_ins: count(
        (item) => item.kind === 'lodging' && item.start!.startsWith(today),
      ),
      check_outs: count(
        (item) => item.kind === 'lodging' && item.end!.startsWith(today),
      ),
      upcoming_events: new Set(events.map(({ booking }) => booking.id)).size,
    },
    upcoming: events.slice(0, 5).map(({ booking, item }) => ({
      id: booking.id,
      reference: booking.reference,
      customer_name: booking.customer_name,
      event_name: booking.event_name,
      description: item.description,
      starts_local: item.start,
    })),
  };
}

export function roomState(world: World, room: Row & { id: string }) {
  const time = now(world);
  const lines = world.bookings.flatMap((booking) =>
    booking.items
      .filter((item) => item.room_id === room.id && item.start! <= time)
      .map((item) => ({ booking, item })),
  );
  if (lines.some(({ booking }) => booking.status === 'in_progress'))
    return 'occupied';
  if (room.category_active === false || room.status !== 'ready')
    return 'unavailable';
  return lines.some(({ item }) => item.reserved !== false && item.end! > time)
    ? 'reserved'
    : 'available';
}

const columns: Record<string, string[]> = {
  // In the order the server's answer has them.
  daily: [
    'day',
    'rent',
    'venue',
    'lodging',
    'cash_net',
    'expenses',
    'invoiced',
    'refunded',
    'services',
    'collected',
  ],
  collections: ['reference', 'customer', 'method', 'day', 'amount', 'entry'],
  pending: ['reference', 'customer', 'day', 'total', 'paid', 'balance'],
  occupancy: ['day', 'room_inventory', 'reserved_rooms'],
  bookings: [
    'reference',
    'customer',
    'kind',
    'status',
    'day',
    'total',
    'paid',
    'balance',
  ],
  expenses: ['category', 'description', 'day', 'method', 'amount', 'reference'],
};

export function report(world: World, params: URLSearchParams) {
  const { settings } = world;
  const type = params.get('report') || 'daily';
  const from = params.get('from') || settings.today.slice(0, 7) + '-01';
  const to = params.get('to') || settings.today;
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * 86_400_000)
    throw new Error('Choose a date range of up to 367 days.');
  const currency = params.get('currency') || settings.currency;
  const inside = (day: string) => day >= from && day <= to;
  const totals = daily(world, from, to, currency);

  const rows = ((): Row[] => {
    if (type === 'monthly') {
      const months = new Map<string, Daily>();
      for (const row of totals.daily) {
        const month = row.day.slice(0, 7);
        if (!months.has(month)) months.set(month, emptyDay(month));
        add(months.get(month)!, row);
      }
      return [...months.values()];
    }
    if (type === 'collections') {
      const all = payments(world).filter(
        (entry) => entry.kind !== 'deposit' && entry.currency === currency,
      );
      const row = (
        payment: Payment,
        day: string,
        amount: unknown,
        entry: string,
      ) => ({
        reference: payment.receipt_number || null,
        customer: payment.customer_name,
        method: payment.method,
        day,
        amount,
        entry,
      });
      return [
        ...all.map((payment) =>
          row(
            payment,
            localDay(settings, payment.received_at),
            payment.amount,
            'Collection',
          ),
        ),
        ...world.refunds.flatMap((refund) => {
          const payment = all.find((entry) => entry.id === refund.payment_id);
          return payment
            ? [
                row(
                  payment,
                  localDay(settings, refund.refunded_at),
                  refund.amount,
                  'Refund',
                ),
              ]
            : [];
        }),
      ].filter((entry) => inside(entry.day));
    }
    if (type === 'pending') {
      const due = outstanding(world, currency);
      const row = (
        entry: Booking | Invoice,
        reference: string | null,
        day: string,
      ) => ({
        reference,
        customer: entry.customer_name,
        day,
        total: entry.total,
        paid: entry.paid,
        balance: entry.balance,
      });
      return [
        ...due.invoices.map((invoice) =>
          row(invoice, invoice.number, invoice.invoice_day),
        ),
        ...due.bookings.map((booking) =>
          row(
            booking,
            booking.reference,
            localDay(settings, booking.created_at ?? new Date()),
          ),
        ),
      ].filter((entry) => inside(entry.day));
    }
    if (type === 'occupancy') {
      const inventory = world.rooms.filter(
        (room) =>
          room.category_active !== false &&
          !['maintenance', 'inactive'].includes(String(room.status)),
      ).length;
      const reserved = world.bookings.flatMap((booking) =>
        booking.items.filter((item) => item.room_id && item.reserved !== false),
      );
      return totals.daily.map(({ day }) => ({
        day,
        room_inventory: inventory,
        reserved_rooms: new Set(
          reserved
            .filter((item) => within(item, day, day))
            .map((item) => item.room_id),
        ).size,
      }));
    }
    if (type === 'bookings')
      return world.bookings
        .filter(
          (booking) =>
            booking.currency === currency &&
            booking.items.some((item) => within(item, from, to)),
        )
        .map((booking) => ({
          reference: booking.reference,
          customer: booking.customer_name,
          kind: booking.kind,
          status: booking.status,
          day: booking.starts_local.slice(0, 10),
          total: booking.total,
          paid: booking.paid,
          balance: booking.balance,
        }));
    if (type === 'expenses')
      return world.expenses
        .filter(
          (entry) =>
            entry.currency === currency && inside(String(entry.expense_day)),
        )
        .map((entry) => ({
          category: entry.category,
          description: entry.description,
          day: entry.expense_day,
          method: entry.method,
          amount: entry.amount,
          reference: entry.reference,
        }));
    return totals.daily;
  })();
  // As on the server, the daily rows run forward and the others backward.
  if (!['daily', 'income'].includes(type))
    rows.sort((a, b) => String(b.day).localeCompare(String(a.day)));
  const search = (params.get('q') ?? '').trim().toLowerCase();
  const matching = rows.filter((row) =>
    Object.values(row).some((value) =>
      String(value).toLowerCase().includes(search),
    ),
  );
  return {
    from,
    to,
    currency,
    currencies: [
      ...new Set([
        settings.currency,
        ...[...world.bookings, ...world.invoices].map((r) => r.currency),
        ...payments(world).map((payment) => payment.currency),
        ...world.expenses.map((expense) => String(expense.currency)),
      ]),
    ].sort(),
    totals: totals.totals,
    columns: rows.length
      ? (columns[type === 'income' ? 'daily' : type] ?? ['day', ...sums])
      : [],
    rows: matching,
  };
}

/** The same file the server exports. */
export function reportCsv(world: World, params: URLSearchParams) {
  const { columns: fields, rows } = report(world, params);
  const cell = (value: unknown) => {
    const raw = String(value ?? '');
    // Text that a spreadsheet would run as a formula is made harmless.
    const safe =
      typeof value === 'string' &&
      /^[\s]*[=+@-]/.test(raw) &&
      !/^-\d+(\.\d+)?$/.test(raw)
        ? "'" + raw
        : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return (
    '\uFEFF' +
    [
      fields.map(cell).join(','),
      ...rows.map((row) => fields.map((field) => cell(row[field])).join(',')),
    ].join('\r\n')
  );
}
