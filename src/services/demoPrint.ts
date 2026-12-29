import type { Invoice } from '@/types/workspace';
import { currency } from '@/utils/format';

const escape = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ] ?? character,
  );

export function printDemoInvoice(
  invoice: Invoice,
  documentType: 'invoice' | 'cancellation' = 'invoice',
) {
  const settlement =
    documentType === 'cancellation' ? invoice.cancellation : undefined;
  if (documentType === 'cancellation' && !settlement)
    throw new Error('This invoice has no cancellation settlement.');
  const windowRef = window.open('', '_blank');
  if (!windowRef) throw new Error('Allow pop-ups to print the invoice.');
  const business = invoice.business;
  const customer = invoice.customer;
  const rows = invoice.items
    .map(
      (item, index) =>
        `<tr><td>${index + 1}</td><td>${escape(item.description)}</td><td>${escape(item.quantity)} ${escape(item.unit)}</td><td>${escape(currency(item.unit_price, invoice.currency))}</td><td>${escape(currency(item.amount, invoice.currency))}</td></tr>`,
    )
    .join('');
  const logo = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(
    business.logo,
  )
    ? `<img src="${business.logo}" alt="">`
    : '<img src="/src-logo.png" alt="SRC">';
  const format = (value: unknown) => escape(currency(value, invoice.currency));
  const totalRow = (caption: string, value: unknown, highlighted = false) =>
    `<tr${highlighted ? ' class="band"' : ''}><th scope="row">${caption}</th><td class="right">${format(value)}</td></tr>`;
  const title = settlement
    ? 'Cancellation Statement'
    : invoice.status === 'cancelled'
      ? 'Cancelled Invoice'
      : invoice.status === 'draft'
        ? 'Draft Invoice'
        : Number(invoice.tax) > 0
          ? 'Tax Invoice'
          : 'Invoice';

  const payments = invoice.payments.filter(
    (payment) => payment.kind !== 'deposit',
  );
  const received = payments.reduce(
    (total, payment) => total + Number(payment.amount),
    0,
  );
  const refunded = payments.reduce(
    (total, payment) => total + Number(payment.refunded),
    0,
  );
  const net = Math.round((received - refunded) * 100) / 100;
  const difference = settlement
    ? Math.round((settlement.total - net) * 100) / 100
    : 0;
  const outcome =
    difference < 0 ? 'Refund due' : difference > 0 ? 'Balance due' : 'Settled';

  windowRef.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <title>${escape(settlement && invoice.number ? title + ' – ' + invoice.number : (invoice.number ?? title))}</title>
        <style>
          @page { size: A4; margin: 12mm; }
          body { max-width: 180mm; margin: 24px auto; padding: 0 12px; font: 12px Arial, sans-serif; color: #161616; }
          h1 { text-align: center; font-size: 20px; text-transform: uppercase; }
          table { border-collapse: collapse; width: 100%; }
          td, th, .customer, .declaration { border: 1px solid #555; padding: 7px; text-align: left; vertical-align: top; }
          .band, thead { background: #303437; color: white; print-color-adjust: exact; }
          .identity { display: flex; justify-content: space-between; gap: 12px; padding: 8px; }
          .identity strong { font-size: 15px; }
          .supplier, .bank, .signatory, .declaration { white-space: pre-wrap; overflow-wrap: anywhere; }
          .supplier { width: 69%; }
          .metadata td, .metadata th { border-left: 0; border-right: 0; }
          .metadata td { overflow-wrap: anywhere; }
          .metadata tr:first-child > * { border-top: 0; }
          .metadata tr:last-child > * { border-bottom: 0; }
          .customer { margin-bottom: 12px; white-space: pre-wrap; }
          img { float: left; width: 60px; height: 60px; object-fit: contain; margin: 0 10px 5px 0; }
          .right, .signatory { text-align: right; }
          .charges td:nth-child(n+3), .charges th:nth-child(n+3) { text-align: right; }
          .item-area { height: 165px; }
          .bank { width: 56%; }
          .signatory { height: 70px; }
          .signature-line { margin-top: 34px; }
          .summary, .footer, .declaration { break-inside: avoid; }
          tr { break-inside: avoid; }
          @media print { body { margin: 0; padding: 0; } button { display: none; } }
        </style>
      </head>
      <body>
        <button type="button" onclick="window.print()">Print / Save as PDF</button>
        <h1>${title}</h1>
        <div class="band identity"><strong>${escape(business.name)}</strong>${business.gstin ? `<span>GSTIN ${escape(business.gstin)}</span>` : ''}</div>
        <table>
          <tr>
            <td class="supplier">${logo}${[business.address, business.phone && 'Contact: ' + business.phone, business.email && 'Email: ' + business.email].filter(Boolean).map(escape).join('\n')}</td>
            <td style="padding: 0">
              <table class="metadata">
                <tr><th scope="row">Invoice No.</th><td>${escape(invoice.number ?? 'Assigned when issued')}</td></tr>
                <tr><th scope="row">Invoice Date</th><td>${escape(invoice.invoice_day)}</td></tr>
                ${invoice.booking_reference ? `<tr><th scope="row">Booking Ref.</th><td>${escape(invoice.booking_reference)}</td></tr>` : ''}
              </table>
            </td>
          </tr>
        </table>
        <div class="customer"><strong>Customer Details</strong><br>${[
          'Name: ' + customer.name,
          customer.address && 'Address: ' + customer.address,
          customer.mobile && 'Phone: ' + customer.mobile,
          customer.email && 'Email: ' + customer.email,
        ]
          .filter(Boolean)
          .map(escape)
          .join('\n')}</div>
        ${
          settlement
            ? `
          ${invoice.cancellation_reason ? `<p><strong>Cancellation reason</strong><br>${escape(invoice.cancellation_reason)}</p>` : ''}
          <table class="summary">
            ${totalRow('Referenced invoice total', invoice.total)}
            ${totalRow('Used stay and services', settlement.used)}
            ${totalRow('Cancellation fee (' + settlement.rate + '%)', settlement.fee)}
            ${totalRow('Final charge', settlement.total, true)}
            ${totalRow('Payments received', received)}
            ${totalRow('Refunds recorded', refunded)}
            ${totalRow('Net paid', net)}
            ${totalRow(outcome, Math.abs(difference), true)}
          </table>
        `
            : `
        ${invoice.cancellation ? '<p><strong>Cancellation recorded.</strong> See the cancellation statement for the current balance and refund details.</p>' : ''}
        <table class="charges">
          <thead><tr><th>No.</th><th>Description of Services</th><th>Duration / Count</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${rows}${invoice.items.length <= 4 ? '<tr class="item-area" aria-hidden="true"><td></td><td></td><td></td><td></td><td></td></tr>' : ''}</tbody>
        </table>
        <table class="summary">
          ${totalRow('Line subtotal', invoice.subtotal)}
          ${invoice.package_price !== null ? totalRow('Agreed package price', invoice.priced_subtotal) : ''}
          ${Number(invoice.discount) ? totalRow('Discount', -Number(invoice.discount)) : ''}
          ${
            invoice.gst_breakdown
              ? invoice.gst_breakdown
                  .map(
                    (row) =>
                      totalRow(
                        'Taxable value (GST ' + row.rate + '%)',
                        row.taxable,
                      ) +
                      totalRow('CGST (' + row.rate / 2 + '%)', row.cgst) +
                      totalRow('SGST (' + row.rate / 2 + '%)', row.sgst),
                  )
                  .join('')
              : totalRow('Tax', invoice.tax)
          }
          ${totalRow('Total Invoice Value', invoice.total, true)}
          ${totalRow('Payments received (net)', invoice.paid)}
          ${totalRow(invoice.cancellation ? 'Balance on original invoice' : 'Balance due', invoice.balance)}
        </table>
        `
        }
        ${business.invoice_footer ? `<div class="declaration"><strong>Declaration / Terms and Conditions</strong><br>${escape(business.invoice_footer)}</div>` : ''}
        <table class="footer"><tr>
          <td class="bank">${business.bank_details ? `<strong>Bank Details</strong><br>${escape(business.bank_details)}` : ''}</td>
          <td class="signatory"><strong>For ${escape(business.name)}</strong><div class="signature-line">Authorised Signatory</div></td>
        </tr></table>
      </body>
    </html>`);
  windowRef.document.close();
}
