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

export function printDemoInvoice(invoice: Invoice) {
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
    : '';
  windowRef.document.write(
    `<!doctype html><html><head><title>${escape(invoice.number ?? 'Draft invoice')}</title><style>body{font:12px Arial;margin:30px;color:#161616}h1{text-align:center;font-size:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #555;padding:7px;text-align:left;vertical-align:top}th{background:#eef3ef}img{float:left;width:60px;height:60px;object-fit:contain;margin:0 10px 5px 0}.right{text-align:right}.item-area{height:230px}.header{height:110px}.footer{height:90px}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Print / Save as PDF</button><h1>${invoice.status === 'draft' ? 'Draft invoice' : 'Invoice'}</h1><table><tr><td class="header">${logo}<strong>${escape(business.name)}</strong><br>${escape(business.address)}<br>${escape(business.phone)}<br>${escape(business.email)}<br>${escape(business.gstin)}</td><td>Invoice no. ${escape(invoice.number ?? 'Draft')}<br>Date ${escape(invoice.invoice_day)}<br>Booking ${escape(invoice.booking_reference ?? 'Direct')}</td></tr><tr><td colspan="2">Buyer (Bill to)<br><strong>${escape(customer.name)}</strong><br>${escape(customer.mobile)}<br>${escape(customer.email)}</td></tr></table><table><thead><tr><th>#</th><th>Room / venue / service</th><th>Duration / count</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}<tr class="item-area"><td></td><td></td><td></td><td></td><td></td></tr></tbody></table><table><tr><td>Line subtotal</td><td class="right">${escape(currency(invoice.subtotal, invoice.currency))}</td></tr>${invoice.package_price !== null ? `<tr><td>Agreed package price</td><td class="right">${escape(currency(invoice.priced_subtotal, invoice.currency))}</td></tr>` : ''}<tr><td>Discount</td><td class="right">${escape(currency(invoice.discount, invoice.currency))}</td></tr><tr><td>Tax</td><td class="right">${escape(currency(invoice.tax, invoice.currency))}</td></tr><tr><td><strong>Total</strong></td><td class="right"><strong>${escape(currency(invoice.total, invoice.currency))}</strong></td></tr><tr><td>Payments received</td><td class="right">${escape(currency(invoice.paid, invoice.currency))}</td></tr><tr><td><strong>Balance due</strong></td><td class="right"><strong>${escape(currency(invoice.balance, invoice.currency))}</strong></td></tr><tr class="footer"><td>${escape(business.invoice_footer)}<br><br>Customer signature</td><td>${escape(business.bank_details)}<br><br>Authorised signature</td></tr></table></body></html>`,
  );
  windowRef.document.close();
}
