/** Answers every read the screens make from the records on this device. */
import type { Booking, Invoice, Page } from '@/types/workspace';
import { bookingInvoice } from './invoices';
import { markTaken } from './local';
import {
  dashboard,
  frontDesk,
  outstanding,
  payments,
  report,
  roomState,
  within,
} from './reports';
import {
  billOf,
  current,
  findInvoice,
  invoiceOf,
  leaseMonth,
  localDay,
  stock,
  type World,
} from './world';

const compare = (left: unknown, right: unknown) =>
  String(left ?? '').localeCompare(String(right ?? ''));
const sorted = <T extends { id: string }>(
  items: T[],
  key: (item: T) => unknown,
  descending = false,
) =>
  [...items].sort(
    (a, b) =>
      (descending ? compare(key(b), key(a)) : compare(key(a), key(b))) ||
      compare(a.id, b.id),
  );

export async function answer(path: string): Promise<unknown> {
  const world = await current();
  return world && answerFrom(world, path);
}

/** The invoice of a booking, or the one it would get, for printing here. */
export async function invoiceForBooking(id: string) {
  const world = await current();
  const booking = world?.bookings.find((entry) => entry.id === id);
  if (!world || !booking) throw new Error('This is not saved for offline use.');
  const invoice = invoiceOf(world, id);
  return invoice
    ? (answerFrom(world, '/invoices/' + invoice.id) as Invoice)
    : bookingInvoice(
        booking,
        world.customers.find((person) => person.id === booking.customer_id),
        world.settings,
      );
}

/** Undefined when this device does not have the record. */
export function answerFrom(world: World, path: string): unknown {
  const url = new URL(path, 'http://local');
  const [first, second, third] = url.pathname.split('/').filter(Boolean);
  const param = (key: string) => url.searchParams.get(key)?.trim() || '';
  const settings = { ...world.settings, today: localDay(world.settings) };
  world = { ...world, settings };
  const matches = (...values: unknown[]) =>
    values
      .map((value) => String(value ?? ''))
      .join(' ')
      .toLowerCase()
      .includes(param('q').toLowerCase());
  const during = (day: string) =>
    (!param('from') || day >= param('from')) &&
    (!param('to') || day <= param('to'));
  const paged = <T>(items: T[]): Page<T> => {
    const page = Number(param('page')) || 1;
    const limit = Number(param('limit')) || 20;
    return {
      items: items.slice((page - 1) * limit, page * limit),
      total: items.length,
      page,
      limit,
    };
  };

  switch (first) {
    case 'settings':
      return settings;
    case 'today':
      return frontDesk(world);
    case 'dashboard':
      return dashboard(world);
    case 'reports': {
      const { rows, ...rest } = report(world, url.searchParams);
      return { ...rest, ...paged(rows) };
    }
    case 'staff':
      return sorted(world.staff, (person) => person.name);
    case 'availability': {
      const { inventory, reservations } = stock(world);
      return markTaken(
        inventory
          .map((entry) => ({ ...entry, available: true }))
          .sort((a, b) => compare(a.kind, b.kind) || compare(a.label, b.label)),
        reservations,
        { start: param('start'), end: param('end') },
      );
    }
    case 'bookings':
      if (second === 'calendar') return calendar();
      if (second) return world.bookings.find((entry) => entry.id === second);
      return paged(bookings());
    case 'invoices': {
      if (!second) return paged(invoices());
      const invoice = findInvoice(world, second);
      return (
        invoice && {
          ...invoice,
          // Kept once, with the settings, and a draft follows the settings.
          business: {
            ...(invoice.status === 'draft' ? settings : invoice.business),
            logo: settings.logo,
          },
        }
      );
    }
    case 'payments':
      return paged(
        sorted(
          payments(world).filter(
            (payment) =>
              (!param('method') || payment.method === param('method')) &&
              during(localDay(settings, payment.received_at)) &&
              matches(
                payment.receipt_number,
                payment.customer_name,
                payment.reference,
              ),
          ),
          (payment) => new Date(payment.received_at).toISOString(),
          true,
        ),
      );
    case 'rentals':
      if (second === 'shops') return rentedShop(third!);
      return rentals(param('month') || settings.today.slice(0, 7));
    case 'customers':
      if (third === 'history') return history(second!);
      return paged(
        sorted(
          world.customers.filter(
            (person) =>
              (!param('kind') ||
                (person.kind ?? 'customer') === param('kind')) &&
              matches(person.name, person.mobile, person.email),
          ),
          (person) => person.name,
        ),
      );
    case 'rooms': {
      const rooms = world.rooms.map((room) => ({
        ...room,
        availability: roomState(world, room),
      }));
      if (second) return rooms.find((room) => room.id === second);
      return paged(
        sorted(
          rooms.filter((room) =>
            matches(
              (room as Record<string, unknown>).number,
              (room as Record<string, unknown>).category_name,
            ),
          ),
          (room) => (room as Record<string, unknown>).number,
        ),
      );
    }
    case 'shops':
      return paged(
        sorted(
          world.shops.filter((shop) =>
            matches(shop.number, shop.business_type),
          ),
          (shop) => shop.number,
        ),
      );
    case 'event-halls':
    case 'services':
      return paged(
        sorted(
          world[first].filter((entry) => matches(entry.name)),
          (entry) => entry.name,
        ),
      );
    case 'expenses':
      return paged(
        sorted(
          world.expenses.filter(
            (entry) =>
              during(String(entry.expense_day)) &&
              matches(entry.description, entry.category, entry.reference),
          ),
          (entry) => entry.expense_day,
          true,
        ),
      );
    default:
      return undefined;
  }

  /** A booking's own balance, or its issued invoice's. */
  function due(booking: Booking) {
    const invoice = invoiceOf(world, booking.id);
    return invoice?.status === 'issued' ? invoice : booking;
  }
  function bookings() {
    const [from, to, flow] = ['from', 'to', 'flow'].map(param);
    const dated = (booking: Booking) =>
      (!from && !to && !flow) ||
      booking.items.some((item) => {
        if (!flow) return within(item, from, to);
        const at = flow === 'arrivals' ? item.start : item.end;
        return (
          item.kind === 'lodging' &&
          item.reserved !== false &&
          Boolean(at) &&
          during(at!.slice(0, 10))
        );
      });
    return sorted(
      world.bookings
        .map((booking) => ({
          ...booking,
          balance: due(booking).balance,
          payment_status: due(booking).payment_status,
        }))
        .filter(
          (booking) =>
            matches(
              booking.reference,
              booking.customer_name,
              booking.event_name,
            ) &&
            (!param('kind') || booking.kind === param('kind')) &&
            (!param('status') || booking.status === param('status')) &&
            (!param('customer_id') ||
              booking.customer_id === param('customer_id')) &&
            (!param('payment_status') ||
              booking.payment_status === param('payment_status')) &&
            (param('balance_due') !== 'true' ||
              (booking.status !== 'cancelled' &&
                Number(booking.balance) > 0)) &&
            dated(booking),
        ),
      (booking) => booking.starts_local,
      true,
    );
  }
  function calendar() {
    const [from, to, kind] = ['from', 'to', 'kind'].map(param);
    return world.bookings
      .filter(
        (booking) =>
          (!param('status') || booking.status === param('status')) &&
          (!param('payment_status') ||
            booking.payment_status === param('payment_status')),
      )
      .flatMap((booking) =>
        booking.items
          .filter(
            (item) =>
              within(item, from, to) &&
              (!kind ||
                (kind === 'combined'
                  ? booking.kind === 'combined'
                  : item.kind === kind)) &&
              matches(
                booking.reference,
                booking.customer_name,
                booking.event_name,
                item.description,
              ),
          )
          .map((item) => ({
            item_id: item.id,
            booking_id: booking.id,
            reference: booking.reference,
            customer_name: booking.customer_name,
            event_name: booking.event_name,
            status: booking.status,
            kind: item.kind,
            description: item.description,
            starts_local: item.start!,
            ends_local: item.end!,
          })),
      )
      .sort((a, b) => compare(a.starts_local, b.starts_local));
  }
  function invoices() {
    const type = param('type');
    return sorted(
      world.invoices
        .filter(
          (invoice) =>
            (!type || type === (invoice.rental ? 'rental' : 'booking')) &&
            (!param('status') || invoice.status === param('status')) &&
            (!param('payment_status') ||
              invoice.payment_status === param('payment_status')) &&
            (!param('customer_id') ||
              invoice.customer_id === param('customer_id')) &&
            during(invoice.invoice_day) &&
            matches(
              invoice.number ?? 'Draft',
              invoice.customer_name,
              invoice.booking_reference,
              invoice.rental?.shop,
            ),
        )
        .map((invoice): Invoice => ({
          ...invoice,
          shop: invoice.rental?.shop ?? null,
          rental_month: invoice.rental?.month ?? null,
          period_start: invoice.rental?.period_start ?? null,
          period_end: invoice.rental?.period_end ?? null,
        })),
      (invoice) => invoice.created_at,
      true,
    );
  }
  function rentals(month: string) {
    const rows = world.shops.flatMap((shop): Record<string, unknown>[] => {
      const head = {
        shop_id: shop.id,
        shop: String(shop.number),
        business_type: shop.business_type,
        default_price: shop.default_price,
        sync: shop.sync,
      };
      const leases = world.leases.filter(
        (lease) => lease.shop_id === shop.id && leaseMonth(lease, month).covers,
      );
      if (!leases.length)
        return shop.active === false
          ? []
          : [{ ...head, lease_id: null, starts_on: null, earlier_dues: 0 }];
      return leases.map((lease) => {
        const { starts, billable } = leaseMonth(lease, month);
        const tenant = world.customers.find(
          (person) => person.id === lease.customer_id,
        );
        const bill = billOf(world, lease.id, month);
        return {
          ...head,
          sync: (lease as { sync?: string }).sync ?? head.sync,
          lease_id: lease.id,
          customer_id: lease.customer_id,
          tenant: tenant?.name ?? '',
          mobile: tenant?.mobile ?? '',
          email: tenant?.email ?? '',
          address: tenant?.address ?? '',
          gstin: tenant?.gstin ?? '',
          monthly_rent: lease.monthly_rent,
          monthly_maintenance: lease.monthly_maintenance,
          security_deposit: lease.security_deposit,
          starts_on: lease.starts_on,
          ends_on: lease.ends_on,
          updated_at: lease.updated_at,
          billable,
          period_start: starts,
          due: starts <= settings.today,
          invoice_id: bill?.id ?? null,
          invoice_number: bill?.number ?? null,
          invoice_status: bill?.status ?? null,
          payment_status: bill?.payment_status ?? null,
          total: bill?.total ?? null,
          balance: bill?.balance ?? null,
          earlier_dues: world.invoices
            .filter(
              (invoice) =>
                invoice.rental?.lease_id === lease.id &&
                invoice.rental.month < month &&
                invoice.status === 'issued',
            )
            .reduce((sum, invoice) => sum + Number(invoice.balance), 0),
        };
      });
    });
    return {
      month,
      currency: settings.currency,
      items: rows.sort(
        (a, b) => compare(a.shop, b.shop) || compare(a.starts_on, b.starts_on),
      ),
    };
  }
  function rentedShop(id: string) {
    const shop = world.shops.find((entry) => entry.id === id);
    if (!shop) return undefined;
    const leases = world.leases.filter((lease) => lease.shop_id === id);
    const own = new Set(leases.map((lease) => lease.id));
    return {
      currency: settings.currency,
      today: settings.today,
      shop,
      rentals: sorted(leases, (lease) => lease.starts_on, true).map((lease) => {
        const tenant = world.customers.find(
          (person) => person.id === lease.customer_id,
        );
        return {
          id: lease.id,
          customer_id: lease.customer_id,
          tenant: tenant?.name ?? '',
          mobile: tenant?.mobile ?? '',
          email: tenant?.email ?? '',
          gstin: tenant?.gstin ?? '',
          address: tenant?.address ?? '',
          monthly_rent: lease.monthly_rent,
          monthly_maintenance: lease.monthly_maintenance,
          security_deposit: lease.security_deposit,
          starts_on: lease.starts_on,
          ends_on: lease.ends_on,
        };
      }),
      bills: sorted(
        world.invoices.filter((invoice) =>
          own.has(invoice.rental?.lease_id ?? ''),
        ),
        (invoice) => invoice.rental!.month,
        true,
      )
        .slice(0, 120)
        .map((invoice) => ({
          id: invoice.id,
          number: invoice.number,
          status: invoice.status,
          payment_status: invoice.payment_status,
          customer_name: invoice.customer_name,
          month: invoice.rental!.month,
          period_start: invoice.rental!.period_start ?? null,
          period_end: invoice.rental!.period_end ?? null,
          total: invoice.total,
          paid: invoice.paid,
          balance: invoice.balance,
          sync: invoice.sync,
        })),
    };
  }
  function history(id: string) {
    const customer = world.customers.find((person) => person.id === id);
    if (!customer) return undefined;
    const own = <T extends { customer_id: string }>(list: T[]) =>
      list.filter((entry) => entry.customer_id === id);
    const newest = <T extends { id: string; created_at?: string }>(list: T[]) =>
      sorted(list, (entry) => entry.created_at, true).slice(0, 100);
    const balances = new Map<string, number>();
    for (const code of new Set(
      [...own(world.bookings), ...own(world.invoices)].map((r) => r.currency),
    )) {
      const { bookings: open, invoices: unpaid } = outstanding(world, code);
      balances.set(
        code,
        [...own(open), ...own(unpaid)].reduce(
          (sum, entry) => sum + Number(entry.balance),
          0,
        ),
      );
    }
    return {
      customer,
      bookings: newest(own(world.bookings)),
      invoices: newest(own(world.invoices)),
      payments: sorted(
        own(payments(world)),
        (payment) => new Date(payment.received_at).toISOString(),
        true,
      ).slice(0, 100),
      balances: [...balances].map(([currency, total]) => ({ currency, total })),
    };
  }
}
