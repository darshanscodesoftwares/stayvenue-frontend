/** Prints invoices in the browser when the server cannot make the PDF. */
import type { Invoice, Payment } from '@/types/workspace';
import { payments } from './reports';
import { current } from './world';
import { moneyWords } from '@/utils/moneyWords';

const escape = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const lines = (values: unknown[]) =>
  values.filter(Boolean).map(escape).join('\n');
const money = (value: unknown) =>
  Number(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const day = (value: string) => value.split('-').reverse().join('.');

const styles = `
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  body { max-width: 186mm; margin: 24px auto; padding: 0 12px; font: 12px Arial, Helvetica, sans-serif; color: #1c1c1c; }
  h1 { margin: 0 0 6px; text-align: center; font-size: 19px; }
  h2 { margin: 6px 0; text-align: center; font-size: 13px; }
  .note { margin: 0 0 10px; text-align: center; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #555; padding: 6px 8px; text-align: left; vertical-align: top; }
  tr { break-inside: avoid; }
  .right { text-align: right; } .center { text-align: center; }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.4; }
  .dark td, .dark th { background: #303437; color: #fff; font-weight: bold; }
  .grey td, .grey th { background: #c9c9c9; font-weight: bold; text-align: center; }
  .strong td { font-weight: bold; }
  .logo img { display: block; margin: auto; max-width: 110px; max-height: 60px; }
  .area td { height: 130px; }
  .sign { height: 80px; }
  .print { margin-bottom: 16px; padding: 8px 14px; font: inherit; cursor: pointer; }
  @media print { body { margin: 0; padding: 0 1px; max-width: none; } .print { display: none; } }
`;

function heading(invoice: Invoice, proforma: boolean) {
  if (proforma)
    return [
      'PROFORMA INVOICE',
      'This is not a tax invoice. It shows the expected charges and is not a receipt.',
    ];
  if (invoice.status === 'cancelled') return ['CANCELLED INVOICE', ''];
  if (invoice.status === 'draft') return ['DRAFT INVOICE', ''];
  // Only the server gives numbers, so this copy must not pass for the real one.
  if (!invoice.number)
    return [
      'PROVISIONAL INVOICE',
      'The invoice number is given when this device is back online. This copy is not the tax invoice.',
    ];
  return [Number(invoice.tax) > 0 ? 'TAX INVOICE' : 'INVOICE', ''];
}

function logo(invoice: Invoice) {
  const source = invoice.business.logo;
  return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(source)
    ? `<img src="${source}" alt="">`
    : '';
}

const taxRows = (invoice: Invoice): [string, string, unknown][] =>
  invoice.gst_breakdown
    ? invoice.gst_breakdown.flatMap((row): [string, string, unknown][] => [
        ['CGST', row.rate / 2 + '%', row.cgst],
        ['SGST', row.rate / 2 + '%', row.sgst],
      ])
    : Number(invoice.tax)
      ? [['Tax', Number(invoice.tax_rate) + '%', invoice.tax]]
      : [];

function bookingPage(invoice: Invoice, proforma: boolean) {
  const { business, customer } = invoice;
  const [title, note] = heading(invoice, proforma);
  const total = (caption: string, value: unknown, style = '') =>
    `<tr class="${style}"><td colspan="4">${escape(caption)}</td><td class="right">${money(value)}</td></tr>`;
  return `
    <h1>${title}</h1>${note ? `<p class="note">${note}</p>` : ''}
    <table>
      <tr class="dark"><td colspan="2">${escape(business.name)}</td><td colspan="2" class="right">${business.gstin ? 'GSTIN ' + escape(business.gstin) : ''}</td></tr>
      <tr>
        <td class="logo" style="width:120px;vertical-align:middle;border-right:0">${logo(invoice)}</td>
        <td class="text" style="border-left:0">${lines([business.address, business.phone && 'Contact: ' + business.phone, business.email && 'Email: ' + business.email])}</td>
        <td><b>${proforma ? '' : 'Invoice No.<br>'}Date${invoice.booking_reference ? '<br>Booking' : ''}</b></td>
        <td>${proforma ? '' : escape(invoice.number ?? (invoice.status === 'issued' ? 'Given after sync' : 'Assigned when issued')) + '<br>'}${escape(invoice.invoice_day)}${invoice.booking_reference ? '<br>' + escape(invoice.booking_reference) : ''}</td>
      </tr>
      <tr><td colspan="4" class="text"><b>Customer Details</b>\n${lines(['Name: ' + customer.name, customer.gstin && 'GSTIN: ' + customer.gstin, customer.address && 'Address: ' + customer.address, customer.mobile && 'Phone: ' + customer.mobile, customer.email && 'Email: ' + customer.email])}</td></tr>
    </table><br>
    <table>
      <tr class="dark"><th>No.</th><th>Description of Services</th><th class="right">Duration / Count</th><th class="right">Rate</th><th class="right">Amount</th></tr>
      ${invoice.items.map((item, index) => `<tr><td>${index + 1}</td><td>${{ lodging: 'Lodging', venue: 'Venue', service: 'Service', rent: 'Rent' }[item.kind]} · ${escape(item.description)}</td><td class="right">${Number(item.quantity)} ${escape(item.unit)}</td><td class="right">${money(item.unit_price)}</td><td class="right">${money(item.amount)}</td></tr>`).join('')}
      ${invoice.items.length < 5 ? '<tr class="area"><td></td><td></td><td></td><td></td><td></td></tr>' : ''}
      ${total('Line subtotal', invoice.subtotal)}
      ${invoice.package_price === null ? '' : total('Agreed package price', invoice.priced_subtotal)}
      ${Number(invoice.discount) ? total('Discount', -Number(invoice.discount)) : ''}
      ${total('Taxable value', invoice.taxable)}
      ${taxRows(invoice)
        .map(([name, rate, value]) => total(`${name} (${rate})`, value))
        .join('')}
      ${total(`${proforma ? 'Expected total' : 'Total Invoice Value'} (${invoice.currency})`, invoice.total, 'dark')}
      ${proforma && !Number(invoice.paid) ? '' : total('Payments received (net)', invoice.paid) + total(`Balance due (${invoice.currency})`, invoice.balance, 'strong')}
      <tr class="strong"><td colspan="5">Amount in words: ${words(invoice)}</td></tr>
      ${business.invoice_footer ? `<tr><td colspan="5" class="text"><b>Declaration / Terms and Conditions</b>\n${escape(business.invoice_footer)}</td></tr>` : ''}
    </table>
    <table><tr>
      <td class="text" style="width:56%">${business.bank_details ? 'Bank Details\n' + escape(business.bank_details) : ''}</td>
      <td class="right"><b>For ${escape(business.name)}</b><div class="sign"></div><b>Authorised Signatory</b></td>
    </tr></table>`;
}

const words = (invoice: Invoice) =>
  escape(moneyWords(Number(invoice.total).toFixed(2), invoice.currency));

function rentalPage(invoice: Invoice, proforma: boolean) {
  const { business, customer, rental } = invoice;
  const [title, note] = heading(invoice, proforma);
  const row = (name: string, code: string, value: string, style = '') =>
    `<tr class="${style}"><td colspan="3">${escape(name)}</td><td class="center">${escape(code)}</td><td class="right">${value}</td></tr>`;
  const roundOff =
    Math.round(
      (Number(invoice.total) - Number(invoice.taxable) - Number(invoice.tax)) *
        100,
    ) / 100;
  let left = Number(invoice.total);
  let refunded = 0;
  const history = [...invoice.payments].reverse().map((payment) => {
    left -= Number(payment.amount);
    refunded += Number(payment.refunded);
    return `<tr><td>${day(new Intl.DateTimeFormat('en-CA', { timeZone: business.timezone }).format(new Date(payment.received_at)))}</td><td>${escape(payment.receipt_number || 'After sync')}</td><td>${escape(payment.method === 'upi' ? 'UPI' : payment.method.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()))}</td><td class="right">${money(payment.amount)}</td><td class="right">${money(Math.max(0, left))}</td></tr>`;
  });
  return `
    <table>
      <tr><td colspan="5" class="logo">${logo(invoice)}<h1 style="margin:6px 0 0">${escape(business.name)}</h1></td></tr>
      <tr class="grey"><td colspan="5">${title}</td></tr>
      <tr><td colspan="4" style="border-right:0">${note}</td><td class="right" style="border-left:0"><b>Date: ${day(invoice.invoice_day)}</b></td></tr>
      <tr>
        <td colspan="3" class="text"><b>From:\n${escape(business.name)}</b>\n${lines([business.address, business.phone && 'Ph.: ' + business.phone, business.email && 'Email: ' + business.email, business.gstin && 'GST No. ' + business.gstin])}</td>
        <td colspan="2" class="text"><b>Client:\n${escape(customer.name)}</b>\n${lines([customer.address, customer.mobile && 'Ph.: ' + customer.mobile, customer.email && 'Email: ' + customer.email, customer.gstin && 'GST No. ' + customer.gstin, customer.gstin && 'PAN No. ' + customer.gstin.slice(2, 12)])}</td>
      </tr>
      <tr>
        <td colspan="3"><b>${proforma ? 'PERIOD: ' + escape(rental?.month_label) : 'INVOICE NO: ' + escape(invoice.number ?? (invoice.status === 'issued' ? 'given after sync' : 'given when issued'))}</b></td>
        <td colspan="2"><b>SHOP: ${escape(rental?.shop)}</b>${rental?.rental_ends ? '<br>Rental ends: ' + day(rental.rental_ends) : ''}</td>
      </tr>
      <tr><td colspan="5"><h2>${escape(`${proforma ? 'PROFORMA' : 'INVOICE'} FOR SHOP RENT AND MAINTENANCE - ${rental?.month_label ?? ''}`.toUpperCase())}</h2></td></tr>
      <tr class="grey"><td colspan="3">Description</td><td>HSN/SAC</td><td>Amount (${escape(invoice.currency)})</td></tr>
      ${invoice.items.map((item) => row(item.description, item.hsn ?? '', money(item.amount))).join('')}
      ${Number(invoice.discount) ? row('Discount', '', '- ' + money(invoice.discount)) : ''}
      ${row('Sub Total', '', money(invoice.taxable), 'strong')}
      ${taxRows(invoice)
        .map(([name, rate, value]) => row(name, '@ ' + rate, money(value)))
        .join('')}
      ${roundOff ? row('Round off', '', money(roundOff)) : ''}
      ${
        proforma
          ? row(
              'Expected total including GST',
              '',
              money(invoice.total),
              'strong',
            )
          : row(
              'Value of this Invoice including GST',
              '',
              money(invoice.total),
              'strong',
            ) +
            row('Less TDS deduction', '@', '') +
            row('Net Amount receivable', '', money(invoice.total), 'strong')
      }
      ${
        history.length
          ? `<tr class="grey"><td>Paid on</td><td>Receipt</td><td>Method</td><td>Paid</td><td>Balance left</td></tr>${history.join('')}${refunded ? row('Refunded', '- ' + money(refunded), money(Math.max(0, left + refunded))) : ''}${row('Balance due', '', money(invoice.balance), 'strong')}`
          : ''
      }
      <tr class="strong"><td colspan="5">(In words: ${words(invoice)})</td></tr>
      <tr><td colspan="5" class="text">${lines([business.bank_details, business.gstin && 'GST No.: ' + business.gstin, business.invoice_footer])}</td></tr>
      <tr><td colspan="5"><b>For ${escape(business.name)}</b><div class="sign"></div><b>Authorised Signatory</b></td></tr>
    </table>`;
}

export const printOnDevice = (
  load: Invoice | Promise<Invoice>,
  proforma = false,
) =>
  openPage(async () => {
    const invoice = await load;
    const name = invoice.number ?? invoice.booking_reference ?? '';
    return {
      title: (heading(invoice, proforma)[0] + ' ' + name).trim(),
      body: invoice.rental
        ? rentalPage(invoice, proforma)
        : bookingPage(invoice, proforma),
    };
  });

export const printReceipt = (id: string) =>
  openPage(async () => {
    const world = await current();
    const payment = world && payments(world).find((entry) => entry.id === id);
    if (!payment) throw new Error('This is not saved for offline use.');
    const { settings } = world;
    const title =
      payment.kind === 'deposit'
        ? 'Security deposit receipt'
        : 'Payment receipt';
    const rows: [string, unknown][] = [
      ['Receipt number', payment.receipt_number || 'Given after sync'],
      ['Date', receiptDay(payment, settings.timezone)],
      ['Received from', payment.customer_name],
      ['Reference', payment.target_reference ?? 'Given after sync'],
      ['Method', payment.method.replaceAll('_', ' ')],
      ['Amount received', `${payment.currency} ${money(payment.amount)}`],
      ['Transaction reference', payment.reference || '—'],
    ];
    return {
      title: (title + ' ' + payment.receipt_number).trim(),
      body: `<h1>${escape(settings.name)}</h1><p class="note text">${escape(settings.address)}</p><h2>${title}</h2><table>${rows
        .map(
          ([label, value]) =>
            `<tr><th style="width:40%">${label}</th><td>${escape(value)}</td></tr>`,
        )
        .join('')}</table>`,
    };
  });
const receiptDay = (payment: Payment, timeZone: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone, dateStyle: 'medium' }).format(
    new Date(payment.received_at),
  );

/** Opens the page at once, so the browser does not block it as a pop-up. */
async function openPage(load: () => Promise<{ title: string; body: string }>) {
  const page = window.open('', '_blank');
  if (!page) throw new Error('Allow pop-ups to print the invoice.');
  try {
    const { title, body } = await load();
    page.document.write(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${styles}</style></head><body><button type="button" class="print">Print / Save as PDF</button>${body}</body></html>`,
    );
    page.document.close();
    page.document
      .querySelector('.print')
      ?.addEventListener('click', () => page.print());
  } catch (error) {
    page.close();
    throw error;
  }
}
