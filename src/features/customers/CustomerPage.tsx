import { DataTable } from '@/components/tables/DataTable';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize } from '@/utils/format';
import { Link } from 'react-router-dom';
import { useParams } from 'react-router-dom';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { bookingStatusLabel } from '@/features/bookings/status';
import { useQuery } from '@/hooks/useQuery';
import type { Booking, Customer, Invoice, Payment } from '@/types/workspace';

type History = {
  customer: Customer & { notes: string; identity_reference: string };
  bookings: Booking[];
  invoices: Invoice[];
  payments: Payment[];
  balances: { currency: string; total: string }[];
};
export function CustomerPage() {
  const t = useTranslation();
  const { id } = useParams();
  const result = useQuery<History>('/customers/' + id + '/history');
  if (result.loading) return <Loading />;
  if (!result.data)
    return (
      <ErrorState
        message={result.error ?? t('Customer unavailable.')}
        retry={result.reload}
      />
    );
  const { customer, bookings, invoices, payments, balances } = result.data;
  const tenant = customer.kind === 'tenant';
  return (
    <>
      <PageTitle
        title={customer.name}
        back={tenant ? '/tenants' : '/customers'}
        actions={
          !tenant && (
            <Link
              className="button primary"
              to={`/bookings/new?customer=${customer.id}`}
            >
              {t('New booking')}
            </Link>
          )
        }
      />
      <div className="details-grid">
        <article className="panel">
          <div className="panel-heading">
            <h2>{t('Contact')}</h2>
          </div>
          <div className="panel-body">
            <dl className="summary-list">
              {[
                [t('Mobile'), customer.mobile],
                [t('Email'), customer.email],
                [t('GSTIN'), customer.gstin],
                [t('Address'), customer.address],
                [t('Identity reference'), customer.identity_reference],
                [t('Notes'), customer.notes],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading">
            <h2>{t('Outstanding balances')}</h2>
          </div>
          <div className="panel-body">
            {balances.some((balance) => Number(balance.total) > 0) ? (
              <dl className="summary-list">
                {balances
                  .filter((balance) => Number(balance.total) > 0)
                  .map((balance) => (
                    <div key={balance.currency}>
                      <dt>{balance.currency}</dt>
                      <dd>{currency(balance.total, balance.currency)}</dd>
                    </div>
                  ))}
              </dl>
            ) : (
              <p>{t('No outstanding balance.')}</p>
            )}
          </div>
        </article>
      </div>
      {(!tenant || bookings.length > 0) && (
        <section className="panel history-group">
          <div className="panel-heading">
            <h2>{t('Bookings')}</h2>
          </div>
          {bookings.length ? (
            <div className="table-scroll">
              <DataTable>
                <thead>
                  <tr>
                    <th>{t('Booking')}</th>
                    <th>{t('Type')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <Link
                          className="record-link"
                          to={'/bookings/' + entry.id}
                        >
                          {entry.reference}
                        </Link>
                      </td>
                      <td>{labelize(entry.kind)}</td>
                      <td>
                        <Badge
                          value={entry.status}
                          label={bookingStatusLabel(
                            entry.status,
                            entry.kind,
                            entry.cancellation,
                          )}
                        />
                      </td>
                      <td>{currency(entry.total, entry.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          ) : (
            <Empty title={t('No bookings for this customer')} />
          )}
        </section>
      )}
      <section className="panel history-group">
        <div className="panel-heading">
          <h2>{t('Invoices')}</h2>
        </div>
        {invoices.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Invoice')}</th>
                  <th>{t('Date')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Total')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <Link
                        className="record-link"
                        to={'/invoices/' + entry.id}
                      >
                        {entry.number ?? t('Draft invoice')}
                      </Link>
                    </td>
                    <td>{displayDate(entry.invoice_day)}</td>
                    <td>
                      <Badge value={entry.status} />
                    </td>
                    <td>{currency(entry.total, entry.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty title={t('No invoices for this customer')} />
        )}
      </section>
      <section className="panel history-group">
        <div className="panel-heading">
          <h2>{t('Payments')}</h2>
        </div>
        {payments.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Receipt')}</th>
                  <th>{t('Type')}</th>
                  <th>{t('Method')}</th>
                  <th>{t('Amount')}</th>
                  <th>{t('Refunded')}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.receipt_number}</td>
                    <td>{labelize(entry.kind ?? 'payment')}</td>
                    <td>{labelize(entry.method)}</td>
                    <td>{currency(entry.amount, entry.currency)}</td>
                    <td>{currency(entry.refunded, entry.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty title={t('No payments for this customer')} />
        )}
      </section>
    </>
  );
}
