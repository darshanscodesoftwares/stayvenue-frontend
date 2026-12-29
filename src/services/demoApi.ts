import { calculateGst, GST_RATE } from '@/utils/gst';
import {
  cancellationLocalTime,
  cancellationPolicy,
  cancellationPreview,
  type CancellationCause,
  type CancellationPreview,
} from '@/utils/cancellation';
import type { Booking } from '@/types/workspace';
import {
  businessShortName,
  defaultInvoiceFooter,
  invoiceBusinessDetails,
} from '@/config/business';
import { updateDemoState, type DemoRecord } from './demoStore';

type Row = Record<string, any> & { id: string }; // eslint-disable-line @typescript-eslint/no-explicit-any

type State = DemoRecord & {
  settings: Row;
  customers: Row[];
  rooms: Row[];
  categories: Row[];
  halls: Row[];
  services: Row[];
  bookings: Row[];
  invoices: Row[];
  payments: Row[];
  expenses: Row[];
  staff: Row[];
  session: boolean;
};

const id = () => crypto.randomUUID();
const today = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const tomorrow = () => {
  const date = new Date(today() + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};
const account = {
  id: 'demo-owner',
  name: businessShortName + ' Admin',
  email: 'owner@stayvenue.test',
  role: 'admin',
  active: true,
};
const initial: State = {
  id: 'workspace',
  settings: {
    id: 'settings',
    ...invoiceBusinessDetails,
    logo: '',
    email: '',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    invoice_prefix: 'INV',
    booking_prefix: 'SV',
    tax_rate: '0',
    check_in: '14:00',
    check_out: '11:00',
    payment_methods: ['cash', 'upi', 'card', 'bank_transfer'],
    invoice_footer: defaultInvoiceFooter,
    cancellation_policy: '',
  },
  customers: [
    {
      id: 'sample-customer',
      name: 'Sample Booking Guest',
      mobile: '9876788878',
      email: 'sample-booking@example.test',
      address: '',
      notes: '',
      identity_reference: '',
    },
  ],
  categories: [
    {
      id: 'standard',
      name: 'Standard room',
      capacity: 2,
      default_price: 1800,
      active: true,
      description: '',
    },
  ],
  rooms: [
    {
      id: 'room-101',
      number: '101',
      category_id: 'standard',
      capacity: 2,
      default_price: 1800,
      status: 'ready',
      floor: 'Ground',
    },
  ],
  halls: [
    {
      id: 'hall',
      name: 'Garden Hall',
      capacity: 100,
      default_price: 7500,
      pricing_type: 'session',
      active: true,
    },
  ],
  services: [],
  bookings: [
    {
      id: 'sample-booking',
      reference: 'SV-1',
      customer_id: 'sample-customer',
      kind: 'combined',
      status: 'confirmed',
      guests: 20,
      lodging_guests: 2,
      event_name: 'Family celebration',
      event_type: 'Reception',
      notes: 'Sample booking for the client demonstration.',
      cancelled_reason: '',
      starts_local: today() + 'T14:00',
      ends_local: tomorrow() + 'T11:00',
      package_price: '9000',
      discount_type: 'fixed',
      discount_value: '0',
      tax_rate: '0',
      items: [
        {
          id: 'sample-room-line',
          kind: 'lodging',
          room_id: 'room-101',
          description: 'Room 101',
          quantity: 1,
          unit: 'night',
          unit_price: 1800,
          amount: 1800,
          start: today() + 'T14:00',
          end: tomorrow() + 'T11:00',
        },
        {
          id: 'sample-hall-line',
          kind: 'venue',
          hall_id: 'hall',
          description: 'Garden Hall',
          quantity: 1,
          unit: 'session',
          unit_price: 7500,
          amount: 7500,
          start: today() + 'T17:00',
          end: today() + 'T20:00',
        },
      ],
    },
  ],
  invoices: [
    {
      id: 'sample-invoice',
      number: 'INV-1',
      booking_id: 'sample-booking',
      booking_reference: 'SV-1',
      customer_id: 'sample-customer',
      status: 'issued',
      invoice_day: today(),
      cancelled_reason: '',
      package_price: '9000',
      discount_type: 'fixed',
      discount_value: '0',
      tax_rate: '0',
      items: [
        {
          id: 'sample-invoice-room',
          kind: 'lodging',
          description: 'Room 101',
          quantity: 1,
          unit: 'night',
          unit_price: 1800,
          amount: 1800,
        },
        {
          id: 'sample-invoice-hall',
          kind: 'venue',
          description: 'Garden Hall',
          quantity: 1,
          unit: 'session',
          unit_price: 7500,
          amount: 7500,
        },
      ],
    },
  ],
  payments: [
    {
      id: 'sample-payment',
      parent_id: 'sample-booking',
      parent_type: 'booking',
      customer_id: 'sample-customer',
      customer_name: 'Sample Booking Guest',
      target_reference: 'SV-1',
      receipt_number: 'R-1',
      kind: 'payment',
      method: 'cash',
      amount: 2000,
      net: 2000,
      refunded: 0,
      currency: 'INR',
      reference: '',
      notes: 'Sample advance',
      received_at: new Date().toISOString(),
    },
  ],
  expenses: [],
  staff: [account],
  session: false,
};

function page(rows: Row[], params: URLSearchParams) {
  const search = (params.get('q') ?? '').toLowerCase();
  let filtered = rows.filter(
    (row) => !search || JSON.stringify(row).toLowerCase().includes(search),
  );
  for (const key of ['kind', 'status', 'payment_status', 'method']) {
    const value = params.get(key);
    if (value) filtered = filtered.filter((row) => row[key] === value);
  }
  const from = params.get('from');
  const to = params.get('to');
  const flow = params.get('flow');
  filtered = filtered.filter((row) => {
    const date = String(
      flow === 'departures'
        ? row.ends_local
        : (row.starts_local ??
            row.invoice_day ??
            row.received_at ??
            row.expense_date ??
            row.day ??
            ''),
    ).slice(0, 10);
    return !date || ((!from || date >= from) && (!to || date <= to));
  });
  if (params.get('balance_due') === 'true')
    filtered = filtered.filter((row) => Number(row.balance) > 0);
  const limit = Number(params.get('limit')) || 20;
  const current = Number(params.get('page')) || 1;
  return {
    items: filtered.slice((current - 1) * limit, current * limit),
    total: filtered.length,
    page: current,
    limit,
  };
}
function financials(row: Row, payments: Row[], currency: string) {
  const subtotal = row.items.reduce(
    (sum: number, item: Row) =>
      sum + Number(item.quantity) * Number(item.unit_price),
    0,
  );
  const priced =
    row.package_price == null || row.package_price === ''
      ? subtotal
      : Number(row.package_price);
  const discount =
    row.discount_type === 'percent'
      ? (priced * Number(row.discount_value || 0)) / 100
      : Number(row.discount_value || 0);
  if (discount > priced)
    throw new Error('The discount exceeds the amount it applies to.');
  const taxable = priced - discount;
  const gst_breakdown = row.gst_mode
    ? calculateGst(taxable, row.gst_rate ?? 18)
    : undefined;
  const tax = gst_breakdown
    ? gst_breakdown.reduce((sum, line) => sum + line.cgst + line.sgst, 0)
    : Math.round(taxable * Number(row.tax_rate || 0)) / 100;
  const total = Math.round((taxable + tax) * 100) / 100;
  const paid = payments
    .filter((p) => p.kind !== 'deposit')
    .reduce((sum, p) => sum + Number(p.net), 0);
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  return {
    gst_breakdown,
    subtotal,
    priced_subtotal: priced,
    discount,
    taxable,
    tax,
    total,
    paid,
    balance,
    currency,
    payment_status:
      balance === 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid',
  };
}
function cancellationLines(cancellation: CancellationPreview) {
  return [
    { description: 'Used stay and services', amount: cancellation.used },
    { description: 'Cancellation fee', amount: cancellation.fee },
  ]
    .filter((line) => line.amount > 0)
    .map((line) => ({
      ...line,
      id: id(),
      kind: 'service',
      quantity: 1,
      unit: 'item',
      unit_price: line.amount,
    }));
}

function refundLimit(state: State, payment: Row) {
  const remaining = Number(payment.net);
  if (payment.kind === 'deposit') return remaining;
  const bookingId =
    payment.parent_type === 'invoice'
      ? state.invoices.find((invoice) => invoice.id === payment.parent_id)
          ?.booking_id
      : payment.parent_id;
  const booking = state.bookings.find((entry) => entry.id === bookingId);
  if (!booking?.cancellation) return remaining;
  const invoiceIds = new Set(
    state.invoices
      .filter((invoice) => invoice.booking_id === booking.id)
      .map((invoice) => invoice.id),
  );
  const paid = state.payments
    .filter(
      (entry) =>
        entry.kind !== 'deposit' &&
        (entry.parent_id === booking.id || invoiceIds.has(entry.parent_id)),
    )
    .reduce((sum, entry) => sum + Math.round(Number(entry.net) * 100), 0);
  const excess = Math.max(
    0,
    paid - Math.round(Number(booking.cancellation.total) * 100),
  );
  return Math.min(remaining, excess / 100);
}

function displayPayment(state: State, payment: Row): Row {
  return { ...payment, refundable_amount: refundLimit(state, payment) };
}

function materialize(state: State, row: Row): Row {
  const linkedBooking = state.bookings.find((b) => b.id === row.booking_id);
  const linkedInvoices = state.invoices.filter((i) => i.booking_id === row.id);
  const payments = state.payments.filter(
    (p) =>
      p.parent_id === row.id ||
      (row.booking_id && p.parent_id === row.booking_id) ||
      linkedInvoices.some((i) => i.id === p.parent_id),
  );
  const customer = state.customers.find((c) => c.id === row.customer_id);
  const invoice = linkedInvoices.find((i) => i.status !== 'cancelled');
  const totals = financials(row, payments, state.settings.currency);
  const cancellation = row.cancellation ?? linkedBooking?.cancellation;
  const settlement =
    cancellation && !row.booking_id
      ? {
          subtotal: cancellation.used,
          priced_subtotal: cancellation.used,
          package_price: null,
          discount: 0,
          taxable: cancellation.total,
          tax: 0,
          total: cancellation.total,
          balance: Math.max(
            0,
            Math.round((cancellation.total - totals.paid) * 100) / 100,
          ),
          payment_status:
            totals.paid >= cancellation.total
              ? 'paid'
              : totals.paid > 0
                ? 'partially_paid'
                : 'unpaid',
        }
      : {};
  return {
    ...row,
    ...totals,
    ...settlement,
    cancellation,
    cancellation_reason: linkedBooking?.cancelled_reason,
    customer_name: customer?.name ?? '',
    customer: customer ?? {},
    business: state.settings,
    payments: payments.map((payment) => displayPayment(state, payment)),
    deposit: payments
      .filter((p) => p.kind === 'deposit')
      .reduce((n, p) => n + Number(p.net), 0),
    invoice_id: invoice?.id ?? null,
    invoice_status: invoice?.status ?? null,
    invoice_total: invoice
      ? financials(invoice, [], state.settings.currency).total
      : null,
    invoice_balance: invoice
      ? financials(invoice, payments, state.settings.currency).balance
      : null,
  };
}
function availability(
  state: State,
  start: string,
  end: string,
  exclude?: string,
) {
  if (!start || !end || end <= start)
    throw new Error('End time must be after start time');
  const resources: Row[] = [
    ...state.rooms
      .filter(
        (r) =>
          ['ready', 'cleaning'].includes(r.status) &&
          state.categories.some((c) => c.id === r.category_id && c.active),
      )
      .map((r) => ({
        ...r,
        label: r.number,
        kind: 'lodging',
        pricing_type: 'night',
      })),
    ...state.halls
      .filter((h) => h.active)
      .map((h) => ({ ...h, label: h.name, kind: 'venue' })),
  ];
  return resources.map((resource): Row => ({
    ...resource,
    available: !state.bookings.some(
      (booking) =>
        booking.id !== exclude &&
        booking.status !== 'cancelled' &&
        booking.items.some(
          (item: Row) =>
            (item.room_id === resource.id || item.hall_id === resource.id) &&
            item.start < end &&
            item.end > start,
        ),
    ),
  }));
}
function createItems(state: State, inputs: Row[], previous?: string) {
  return inputs
    .map((input) => {
      if (input.kind === 'service')
        return {
          ...input,
          id: id(),
          quantity: Number(input.quantity || 1),
          unit: input.unit || 'item',
          unit_price: Number(input.unit_price || 0),
          description:
            input.description ||
            state.services.find((s) => s.id === input.service_id)?.name ||
            'Service',
        };
      const resource = availability(
        state,
        input.start,
        input.end,
        previous,
      ).find((r) => r.id === input.resource_id && r.kind === input.kind);
      if (!resource?.available)
        throw new Error(
          'This room or venue already has a reservation during that time.',
        );
      const days = Math.max(
        1,
        Math.ceil(
          (Date.parse(input.end.slice(0, 10)) -
            Date.parse(input.start.slice(0, 10))) /
            86400000,
        ),
      );
      const quantity = Number(
        input.quantity || (input.kind === 'lodging' ? days : 1),
      );
      return {
        id: id(),
        kind: input.kind,
        description:
          input.kind === 'lodging' ? 'Room ' + resource.label : resource.label,
        room_id: input.kind === 'lodging' ? resource.id : undefined,
        hall_id: input.kind === 'venue' ? resource.id : undefined,
        start: input.start,
        end: input.end,
        quantity,
        unit: input.kind === 'lodging' ? 'night' : resource.pricing_type,
        unit_price: Number(input.unit_price || resource.default_price),
      };
    })
    .map((item) => ({
      ...item,
      amount: Number(item.quantity) * Number(item.unit_price),
    }));
}

export async function demoRequest(
  method: string,
  path: string,
  input: unknown = {},
) {
  const url = new URL(path, 'https://demo.invalid');
  const parts = url.pathname.split('/').filter(Boolean);
  const [route, recordId, action] = parts;
  const body = input as Row;
  return updateDemoState(initial, (raw) => {
    const state = raw as State;
    const demoAdmin = state.staff.find((person) => person.id === account.id);
    if (
      demoAdmin &&
      ['StayVenue Owner', 'SRC Owner'].includes(demoAdmin.name)
    ) {
      demoAdmin.name = account.name;
    }
    if (['Sample Stay & Events', 'StayVenue'].includes(state.settings.name)) {
      const { address, phone, email } = state.settings;
      state.settings = {
        ...state.settings,
        name: invoiceBusinessDetails.name,
        address:
          !address || address === '100 Example Road'
            ? invoiceBusinessDetails.address
            : address,
        phone:
          !phone || phone === '0000000100'
            ? invoiceBusinessDetails.phone
            : phone,
        email: email === 'frontdesk@example.test' ? '' : email,
        gstin: state.settings.gstin || invoiceBusinessDetails.gstin,
        bank_details:
          state.settings.bank_details || invoiceBusinessDetails.bank_details,
      };
    }
    const settings: Row = { ...state.settings, today: today() };
    if (route === 'auth') {
      if (recordId === 'session') {
        if (!state.session) {
          const error = new Error('Please sign in to continue.');
          Object.assign(error, { demoUnauthorized: true });
          throw error;
        }
        return account;
      }
      if (recordId === 'login') {
        if (
          body.email !== 'owner@stayvenue.test' ||
          body.password !== 'StayVenueDemo#6Q9x'
        )
          throw new Error('Check your email and password.');
        state.session = true;
        return account;
      }
      state.session = false;
      return {};
    }
    if (route === 'settings') {
      if (recordId === 'cancellation-policy' && method === 'patch') {
        state.settings.cancellation_policy = JSON.stringify(
          cancellationPolicy(JSON.stringify(body)),
        );
        return { ...state.settings, today: today() };
      }
      if (method !== 'get')
        state.settings = { ...state.settings, ...body, id: 'settings' };
      return { ...state.settings, today: today() };
    }
    const catalogs: Record<string, Row[]> = {
      customers: state.customers,
      rooms: state.rooms,
      'room-categories': state.categories,
      'event-halls': state.halls,
      services: state.services,
      expenses: state.expenses,
      staff: state.staff,
    };
    if (route && route in catalogs) {
      const rows = catalogs[route]!;
      if (route === 'customers' && action === 'history') {
        const customer = rows.find((row) => row.id === recordId);
        if (!customer) throw new Error('Record not found');
        const bookings = state.bookings
          .filter((b) => b.customer_id === recordId)
          .map((b) => materialize(state, b));
        const invoices = state.invoices
          .filter((b) => b.customer_id === recordId)
          .map((b) => materialize(state, b));
        return {
          customer,
          bookings,
          invoices,
          payments: state.payments
            .filter((p) => p.customer_id === recordId)
            .map((payment) => displayPayment(state, payment)),
          balances: [
            {
              currency: settings.currency,
              total: bookings.reduce((n, b) => n + Number(b.balance), 0),
            },
          ],
        };
      }
      if (method === 'get') {
        const mapped =
          route === 'rooms'
            ? rows.map((r) => ({
                ...r,
                category_name:
                  state.categories.find((c) => c.id === r.category_id)?.name ??
                  '',
                availability:
                  r.status === 'ready' ? 'available' : 'unavailable',
              }))
            : rows;
        if (recordId) return mapped.find((row) => row.id === recordId);
        if (route === 'staff') return mapped;
        return page(mapped, url.searchParams);
      }
      const old = rows.find((row) => row.id === recordId);
      const values = { ...body };
      if (route === 'rooms' && typeof values.category_name === 'string') {
        const name = values.category_name.trim();
        if (!name) throw new Error('Enter a room type.');
        const existing = state.categories.find(
          (category) => category.name === name,
        );
        const category = existing ?? {
          id: id(),
          name,
          default_price: values.default_price,
          capacity: values.capacity,
          active: true,
        };
        if (!existing) state.categories.push(category);
        values.category_id = category.id;
        delete values.category_name;
      }
      const saved = {
        ...(old ?? { id: id(), active: true }),
        ...values,
        id: old?.id ?? id(),
      };
      if (old) Object.assign(old, saved);
      else rows.push(saved);
      return saved;
    }
    if (route === 'availability')
      return availability(
        state,
        url.searchParams.get('start') ?? '',
        url.searchParams.get('end') ?? '',
      );
    if (route === 'dashboard') {
      const bookings = state.bookings.map((b) => materialize(state, b));
      const open = bookings.filter(
        (b) => b.balance > 0 && (b.status !== 'cancelled' || b.cancellation),
      );
      const current = today();
      const daily = [
        {
          day: current,
          invoiced: state.invoices
            .filter((i) => i.status === 'issued')
            .reduce((n, i) => n + Number(materialize(state, i).total), 0),
          collected: state.payments.reduce((n, p) => n + Number(p.amount), 0),
          refunded: state.payments.reduce((n, p) => n + Number(p.refunded), 0),
        },
      ];
      return {
        business: settings.name,
        currency: settings.currency,
        today: current,
        capacity: {
          available: state.rooms.filter((r) => r.status === 'ready').length,
          occupied: bookings.filter(
            (b) => b.status === 'in_progress' && b.kind !== 'venue',
          ).length,
        },
        balances: {
          amount: open.reduce((n, b) => n + Number(b.balance), 0),
          count: open.length,
        },
        counts: {
          bookings: bookings.filter((b) => b.starts_local?.startsWith(current))
            .length,
          check_ins: bookings.filter((b) => b.starts_local?.startsWith(current))
            .length,
          check_outs: bookings.filter((b) => b.ends_local?.startsWith(current))
            .length,
          upcoming_events: bookings.filter(
            (b) =>
              b.kind !== 'lodging' &&
              b.ends_local >= current &&
              b.status !== 'cancelled',
          ).length,
        },
        daily,
        totals: daily[0],
        upcoming: bookings
          .filter(
            (b) =>
              b.kind !== 'lodging' &&
              b.ends_local >= current &&
              b.status !== 'cancelled',
          )
          .map((b) => ({
            ...b,
            starts_local: b.starts_local,
            description: b.event_name,
          })),
      };
    }
    if (route === 'reports') {
      const from = url.searchParams.get('from') || today().slice(0, 7) + '-01';
      const to = url.searchParams.get('to') || today();
      const report = url.searchParams.get('report') || 'daily';
      const bookings = state.bookings.map((booking) =>
        materialize(state, booking),
      );
      const invoices = state.invoices.map((invoice) =>
        materialize(state, invoice),
      );
      const totals = {
        invoiced: invoices
          .filter((invoice) => invoice.status === 'issued')
          .reduce((sum, invoice) => sum + Number(invoice.total), 0),
        collected: state.payments
          .filter((payment) => payment.kind !== 'deposit')
          .reduce((sum, payment) => sum + Number(payment.net), 0),
        expenses: state.expenses.reduce(
          (sum, expense) => sum + Number(expense.amount || 0),
          0,
        ),
        cash_net: 0,
      };
      totals.cash_net = totals.collected - totals.expenses;
      let rows: Row[] = [];
      if (report === 'bookings')
        rows = bookings.map((booking) => ({
          ...booking,
          day: booking.starts_local?.slice(0, 10),
          customer: booking.customer_name,
        }));
      if (report === 'pending')
        rows = bookings
          .filter((booking) => booking.balance > 0)
          .map((booking) => ({
            ...booking,
            day: booking.starts_local?.slice(0, 10),
            customer: booking.customer_name,
          }));
      if (report === 'collections')
        rows = state.payments.map((payment) => ({
          ...payment,
          day: payment.received_at.slice(0, 10),
          customer: payment.customer_name,
        }));
      if (report === 'expenses')
        rows = state.expenses.map((expense) => ({
          ...expense,
          day: expense.expense_date,
        }));
      if (report === 'occupancy')
        rows = [
          {
            id: 'occupancy',
            day: today(),
            room_inventory: state.rooms.length,
            reserved_rooms: bookings.filter(
              (booking) => booking.status === 'in_progress',
            ).length,
          },
        ];
      if (['daily', 'monthly', 'income'].includes(report))
        rows = [{ id: 'totals', day: today(), ...totals }];
      rows = rows.filter(
        (row) => !row.day || (row.day >= from && row.day <= to),
      );
      const columns =
        report === 'bookings'
          ? [
              'reference',
              'customer',
              'kind',
              'status',
              'day',
              'total',
              'paid',
              'balance',
            ]
          : report === 'pending'
            ? ['reference', 'customer', 'day', 'total', 'paid', 'balance']
            : report === 'collections'
              ? ['receipt_number', 'customer', 'day', 'method', 'amount']
              : report === 'expenses'
                ? ['category', 'description', 'day', 'method', 'amount']
                : report === 'occupancy'
                  ? ['day', 'room_inventory', 'reserved_rooms']
                  : ['day', 'invoiced', 'collected', 'expenses', 'cash_net'];
      return {
        ...page(rows, url.searchParams),
        ...(url.searchParams.get('export') === 'csv' ? { items: rows } : {}),
        columns,
        from,
        to,
        totals,
        currency: settings.currency,
        currencies: [settings.currency],
      };
    }
    if (route === 'bookings') {
      if (method === 'get') {
        if (recordId === 'calendar')
          return state.bookings.flatMap((b) =>
            b.items
              .filter((i: Row) => i.start)
              .map((i: Row) => ({
                ...i,
                item_id: i.id,
                booking_id: b.id,
                reference: b.reference,
                customer_name:
                  state.customers.find((c) => c.id === b.customer_id)?.name ??
                  '',
                event_name: b.event_name,
                status: b.status,
                starts_local: i.start,
                ends_local: i.end,
              })),
          );
        if (recordId) {
          const row = state.bookings.find((b) => b.id === recordId);
          if (!row) throw new Error('Record not found');
          return materialize(state, row);
        }
        return page(
          state.bookings.map((b) => materialize(state, b)).reverse(),
          url.searchParams,
        );
      }
      const old = state.bookings.find((b) => b.id === recordId);
      if (action === 'status' && old) {
        const transitions: Record<string, string[]> = {
          pending: ['confirmed', 'cancelled'],
          confirmed: ['in_progress', 'cancelled'],
          in_progress: ['completed', 'cancelled'],
        };
        if (!transitions[old.status]?.includes(body.status))
          throw new Error('This booking status can no longer be changed.');
        if (body.status === 'cancelled') {
          const reason = String(body.reason ?? '').trim();
          if (!reason) throw new Error('Enter a reason for cancellation.');
          const cause: CancellationCause =
            body.cause === 'property' || body.cause === 'no-show'
              ? body.cause
              : 'guest';
          const booking = materialize(state, old);
          const issued = state.invoices.find(
            (invoice) =>
              invoice.booking_id === old.id && invoice.status === 'issued',
          );
          const original = Number(
            issued ? materialize(state, issued).total : booking.total,
          );
          const cancellation = cancellationPreview(
            { ...booking, total: original } as Booking,
            cancellationPolicy(
              old.cancellation_policy ?? settings.cancellation_policy,
            ),
            cause,
            cancellationLocalTime(settings.timezone),
          );
          if (
            body.expected_total != null &&
            Number(body.expected_total) !== cancellation.total
          )
            throw new Error(
              'The cancellation amount changed. Reopen the review to confirm the updated amount.',
            );
          old.cancellation = cancellation;
          for (const invoice of state.invoices.filter(
            (entry) => entry.booking_id === old.id && entry.status === 'draft',
          )) {
            if (cancellation.total === 0) {
              invoice.status = 'cancelled';
              invoice.cancelled_reason = reason;
            } else {
              invoice.items = cancellationLines(cancellation);
              Object.assign(invoice, {
                package_price: null,
                discount_value: 0,
                tax_rate: 0,
                gst_mode: false,
              });
            }
          }
        }
        old.status = body.status;
        old.cancelled_reason = body.reason ?? '';
        return materialize(state, old);
      }
      const items = createItems(state, body.items, old?.id);
      const times = items.filter((i) => i.start);
      if (!times.length) throw new Error('Choose at least one room or venue.');
      const kinds = new Set(items.map((i) => i.kind));
      const row = {
        gst_mode: old?.gst_mode ?? true,
        ...(old ?? {}),
        ...body,
        gst_rate: old?.gst_rate ?? GST_RATE,
        id: old?.id ?? id(),
        reference:
          old?.reference ??
          settings.booking_prefix + '-' + (state.bookings.length + 1),
        created_at: old ? old.created_at : new Date().toISOString(),
        cancellation_policy:
          old?.cancellation_policy ?? settings.cancellation_policy,
        items,
        kind:
          kinds.has('lodging') && kinds.has('venue')
            ? 'combined'
            : kinds.has('venue')
              ? 'venue'
              : 'lodging',
        starts_local: times.map((i) => i.start).sort()[0],
        ends_local: times
          .map((i) => i.end)
          .sort()
          .at(-1),
        cancelled_reason: '',
      };
      financials(row, [], settings.currency);
      if (old) Object.assign(old, row);
      else state.bookings.push(row);
      return materialize(state, row);
    }
    if (route === 'invoices') {
      if (method === 'get') {
        if (recordId) {
          const row = state.invoices.find((i) => i.id === recordId);
          if (!row) throw new Error('Record not found');
          return materialize(state, row);
        }
        return page(
          state.invoices.map((i) => materialize(state, i)).reverse(),
          url.searchParams,
        );
      }
      if (recordId === 'from-booking') {
        const booking = state.bookings.find((b) => b.id === body.booking_id);
        if (!booking) throw new Error('Record not found');
        const existing = state.invoices.find(
          (i) => i.booking_id === booking.id && i.status !== 'cancelled',
        );
        if (existing) return materialize(state, existing);
        const row = {
          ...booking,
          id: id(),
          booking_id: booking.id,
          booking_reference: booking.reference,
          number: null,
          status: 'draft',
          invoice_day: today(),
        };
        if (booking.cancellation) {
          if (!booking.cancellation.total)
            throw new Error(
              'There is nothing to invoice for this cancellation.',
            );
          Object.assign(row, {
            items: cancellationLines(booking.cancellation),
            package_price: null,
            discount_value: 0,
            tax_rate: 0,
            gst_mode: false,
          });
        }
        state.invoices.push(row);
        return materialize(state, row);
      }
      const old = state.invoices.find((i) => i.id === recordId);
      if (old && action === 'issue') {
        old.status = 'issued';
        old.number =
          settings.invoice_prefix +
          '-' +
          (state.invoices.filter((i) => i.number).length + 1);
        return materialize(state, old);
      }
      if (old && action === 'cancel') {
        old.status = 'cancelled';
        old.cancelled_reason = body.reason;
        return materialize(state, old);
      }
      const row = {
        gst_mode: old?.gst_mode ?? true,
        ...(old ?? {}),
        ...body,
        gst_rate: old?.gst_rate ?? GST_RATE,
        id: old?.id ?? id(),
        number: null,
        status: 'draft',
        invoice_day: body.invoice_date,
        items: body.items.map((item: Row) => ({
          ...item,
          id: item.id ?? id(),
          amount: Number(item.quantity) * Number(item.unit_price),
        })),
      };
      financials(row, [], settings.currency);
      if (old) Object.assign(old, row);
      else state.invoices.push(row);
      return materialize(state, row);
    }
    if (route === 'payments') {
      if (method === 'get')
        return page(
          state.payments
            .map((payment) => displayPayment(state, payment))
            .reverse(),
          url.searchParams,
        );
      if (action === 'refunds') {
        const payment = state.payments.find((p) => p.id === recordId);
        if (!payment) throw new Error('Record not found');
        const amount = Number(body.amount);
        const cents = Math.round(amount * 100);
        if (
          !Number.isSafeInteger(cents) ||
          cents <= 0 ||
          cents / 100 !== amount
        )
          throw new Error(
            'Enter a positive refund amount with no more than two decimal places.',
          );
        const previous = payment.refund_requests?.[body.request_id];
        if (body.request_id && previous !== undefined) {
          if (previous !== cents)
            throw new Error('This refund request has already been used.');
          return displayPayment(state, payment);
        }
        if (cents > Math.round(refundLimit(state, payment) * 100))
          throw new Error(
            'The refund exceeds the amount available after the cancellation charge.',
          );
        payment.refunded =
          (Math.round(Number(payment.refunded) * 100) + cents) / 100;
        payment.net = (Math.round(Number(payment.net) * 100) - cents) / 100;
        if (body.request_id)
          payment.refund_requests = {
            ...payment.refund_requests,
            [body.request_id]: cents,
          };
        return displayPayment(state, payment);
      }
      const target = (
        body.parent_type === 'invoice' ? state.invoices : state.bookings
      ).find((r) => r.id === body.parent_id);
      if (!target) throw new Error('Record not found');
      if (
        body.kind !== 'deposit' &&
        Number(body.amount) > Number(materialize(state, target).balance)
      )
        throw new Error('The payment exceeds the outstanding balance.');
      const existing = state.payments.find(
        (p) => p.request_id === body.request_id,
      );
      if (existing) return existing;
      const row = {
        ...body,
        id: id(),
        receipt_number: 'R-' + (state.payments.length + 1),
        amount: Number(body.amount),
        net: Number(body.amount),
        refunded: 0,
        customer_id: target.customer_id,
        customer_name:
          state.customers.find((c) => c.id === target.customer_id)?.name ?? '',
        target_reference: target.reference ?? target.number,
        currency: settings.currency,
        received_at: new Date().toISOString(),
      };
      state.payments.push(row);
      return row;
    }
    throw new Error('This operation is not available in the demo.');
  });
}
