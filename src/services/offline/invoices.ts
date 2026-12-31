/** Shows invoices with the changes this device has not synced yet. */
import type { Booking, Customer, Invoice, Settings } from '@/types/workspace';
import { isInvoice, type Entry } from './outbox';

/** Until it syncs, an invoice made offline is found by its booking. */
export const offlineInvoiceId = (bookingId: string) => 'offline-' + bookingId;
export const isIssue = ({ path, body }: Pick<Entry, 'path' | 'body'>) =>
  path.endsWith('/issue') || body.issue === true;

const today = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

/** The invoice a booking will get, with the same lines and totals. */
export function bookingInvoice(
  booking: Booking,
  customer: Customer | undefined,
  settings: Settings,
): Invoice {
  const payments = booking.payments.filter((entry) => entry.kind !== 'deposit');
  return {
    id: offlineInvoiceId(booking.id),
    sync: booking.sync,
    number: null,
    booking_id: booking.id,
    booking_reference: booking.reference,
    customer_id: booking.customer_id,
    customer_name: booking.customer_name,
    customer: customer ?? {
      id: booking.customer_id,
      name: booking.customer_name,
      mobile: '',
      email: '',
      address: '',
    },
    business: settings,
    created_at: new Date().toISOString(),
    invoice_day: today(settings.timezone),
    status: booking.invoice_status === 'issued' ? 'issued' : 'draft',
    cancelled_reason: '',
    items: booking.items,
    payments,
    gst_breakdown: booking.gst_breakdown,
    subtotal: booking.subtotal,
    priced_subtotal: booking.priced_subtotal,
    package_price: booking.package_price,
    discount: booking.discount,
    discount_type: booking.discount_type,
    discount_value: booking.discount_value,
    tax_rate: booking.tax_rate,
    tax: booking.tax,
    taxable: booking.taxable,
    total: booking.total,
    paid: booking.paid,
    balance: booking.balance,
    currency: booking.currency,
    payment_status: booking.payment_status,
  };
}

/** The server's own checks, as far as this device can make them. */
export function checkInvoiceAction(
  invoice: Invoice,
  entry: Pick<Entry, 'path' | 'body' | 'method'>,
) {
  if (isInvoice(entry)) {
    if (invoice.status !== 'draft')
      throw new Error('Only a draft invoice can be issued.');
  } else if (invoice.status !== 'issued')
    throw new Error('Payments require an active booking or an issued invoice.');
  else if (Number(entry.body.amount) > Number(invoice.balance))
    throw new Error('The payment exceeds the outstanding balance.');
}
