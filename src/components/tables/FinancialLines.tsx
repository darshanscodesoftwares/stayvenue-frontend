import { DataTable } from '@/components/tables/DataTable';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize } from '@/utils/format';

import type { Booking, Invoice, Item } from '@/types/workspace';

export function FinancialLines({
  items,
  code,
  withDates = false,
}: {
  items: Item[];
  code: string;
  withDates?: boolean;
}) {
  const t = useTranslation();
  return (
    <div className="table-scroll">
      <DataTable>
        <thead>
          <tr>
            <th>{t('Description')}</th>
            {withDates && <th>{t('Schedule')}</th>}
            <th>{t('Quantity')}</th>
            <th>{t('Rate')}</th>
            <th>{t('Amount')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((line) => (
            <tr key={line.id}>
              <td>
                <strong>{line.description}</strong>
                <small className="block text-muted">
                  {labelize(line.kind)}
                  {line.hsn && ' · HSN/SAC ' + line.hsn}
                </small>
              </td>
              {withDates && (
                <td>
                  {line.start ? (
                    <>
                      <span>{displayDate(line.start)}</span>
                      <small className="block text-muted">
                        {t('to {0}', displayDate(line.end))}
                      </small>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
              )}
              <td>
                {Number(line.quantity)} {t(line.unit)}
              </td>
              <td>{currency(line.unit_price, code)}</td>
              <td>{currency(line.amount, code)}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
export function FinancialSummary({ data }: { data: Booking | Invoice }) {
  const t = useTranslation();
  const { currency: code } = data;
  const roundOff =
    Math.round(
      (Number(data.total) - Number(data.taxable) - Number(data.tax)) * 100,
    ) / 100;
  return (
    <dl className="summary-list">
      <div>
        <dt>{t('Line subtotal')}</dt>
        <dd>{currency(data.subtotal, code)}</dd>
      </div>
      {data.package_price !== null && (
        <div>
          <dt>{t('Agreed package')}</dt>
          <dd>{currency(data.priced_subtotal, code)}</dd>
        </div>
      )}
      {Number(data.discount) > 0 && (
        <div>
          <dt>{t('Discount')}</dt>
          <dd>−{currency(data.discount, code)}</dd>
        </div>
      )}
      {data.gst_breakdown?.map((row) => (
        <div key={row.rate}>
          <dl className="summary-list w-full">
            <div>
              <dt>Taxable value (GST {row.rate}%)</dt>
              <dd>{currency(row.taxable, code)}</dd>
            </div>
            <div>
              <dt>CGST ({row.rate / 2}%)</dt>
              <dd>{currency(row.cgst, code)}</dd>
            </div>
            <div>
              <dt>SGST ({row.rate / 2}%)</dt>
              <dd>{currency(row.sgst, code)}</dd>
            </div>
          </dl>
        </div>
      ))}
      {!data.gst_breakdown && Number(data.tax_rate) > 0 && (
        <div>
          <dt>{t('Tax ({0}%)', Number(data.tax_rate))}</dt>
          <dd>{currency(data.tax, code)}</dd>
        </div>
      )}
      {'rental' in data && roundOff !== 0 && (
        <div>
          <dt>{t('Round off')}</dt>
          <dd>{currency(roundOff, code)}</dd>
        </div>
      )}
      <div className="prominent">
        <dt>{t('Total')}</dt>
        <dd>{currency(data.total, code)}</dd>
      </div>
      <div>
        <dt>{t('Net paid')}</dt>
        <dd>{currency(data.paid, code)}</dd>
      </div>
      {'deposit' in data && Number(data.deposit) > 0 && (
        <div>
          <dt>{t('Security deposit held')}</dt>
          <dd>{currency(data.deposit, code)}</dd>
        </div>
      )}
      <div className="prominent">
        <dt>{t('Balance due')}</dt>
        <dd>{currency(data.balance, code)}</dd>
      </div>
    </dl>
  );
}
