import { DataTable } from '@/components/tables/DataTable';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize, rentalPeriod } from '@/utils/format';
import { Search } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  PageTitle,
  Pagination,
  RecordViewLink,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { query } from '@/services/api';
import type { Invoice, Page } from '@/types/workspace';

/** Booking invoices and shop rental invoices have a list each. */
export function InvoiceList({ rental = false }: { rental?: boolean }) {
  const t = useTranslation();
  const [filters, setFilters] = useState({
    q: '',
    status: '',
    payment_status: '',
    from: '',
    to: '',
    page: 1,
  });
  const data = useQuery<Page<Invoice>>(
    query('/invoices', { type: rental ? 'rental' : 'booking', ...filters }),
  );
  function update(
    key: 'q' | 'status' | 'payment_status' | 'from' | 'to',
    value: string,
  ) {
    setFilters({ ...filters, [key]: value, page: 1 });
  }
  return (
    <>
      <PageTitle
        title={t(rental ? 'Rental invoices' : 'Booking invoices')}
        description={t(
          rental
            ? 'Monthly rent and maintenance invoices for the shops.'
            : 'Invoices for room and hall bookings.',
        )}
      />
      <section className="panel">
        <div className="toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search invoices')}
              placeholder={t(
                rental
                  ? 'Invoice, tenant or shop'
                  : 'Invoice, customer or booking',
              )}
              value={filters.q}
              onChange={(e) => update('q', e.target.value)}
            />
          </label>
          <select
            aria-label={t('Invoice status')}
            value={filters.status}
            onChange={(e) => update('status', e.target.value)}
          >
            <option value="">{t('All statuses')}</option>
            {['draft', 'issued', 'cancelled'].map((value) => (
              <option value={value} key={value}>
                {labelize(value)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('Payment status')}
            value={filters.payment_status}
            onChange={(e) => update('payment_status', e.target.value)}
          >
            <option value="">{t('All payments')}</option>
            {['unpaid', 'partially_paid', 'paid', 'refunded'].map((value) => (
              <option value={value} key={value}>
                {labelize(value)}
              </option>
            ))}
          </select>
        </div>
        <div className="toolbar booking-date-filters">
          <label className="field">
            <span>{t('From date')}</span>
            <input
              type="date"
              value={filters.from}
              onChange={(e) => update('from', e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t('Through date')}</span>
            <input
              type="date"
              min={filters.from || undefined}
              value={filters.to}
              onChange={(e) => update('to', e.target.value)}
            />
          </label>
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState message={data.error} retry={data.reload} />
        ) : data.data?.items.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Invoice')}</th>
                  <th>{t(rental ? 'Tenant' : 'Customer')}</th>
                  <th>{t(rental ? 'Shop' : 'Booking')}</th>
                  <th>{t('Date')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Payment')}</th>
                  <th>{t('Total')}</th>
                  <th>{t('Balance')}</th>
                  <th>{t('Details')}</th>
                </tr>
              </thead>
              <tbody>
                {data.data.items.map((invoice) => (
                  <tr className="record-row" key={invoice.id}>
                    <td className="font-semibold">
                      {invoice.number ??
                        t(
                          invoice.status === 'issued'
                            ? 'Number after sync'
                            : 'Draft invoice',
                        )}
                      {invoice.sync && <SyncTag state={invoice.sync} />}
                    </td>
                    <td>{invoice.customer_name}</td>
                    <td>
                      {rental ? (
                        <>
                          {invoice.shop}
                          {invoice.rental_month && (
                            <small className="block text-muted">
                              {rentalPeriod(invoice.rental_month, invoice)}
                            </small>
                          )}
                        </>
                      ) : (
                        (invoice.booking_reference ?? t('Direct'))
                      )}
                    </td>
                    <td>{displayDate(invoice.invoice_day)}</td>
                    <td>
                      <Badge value={invoice.status} />
                    </td>
                    <td>
                      <Badge value={invoice.payment_status} />
                    </td>
                    <td>{currency(invoice.total, invoice.currency)}</td>
                    <td>{currency(invoice.balance, invoice.currency)}</td>
                    <td>
                      <div className="row-actions">
                        <RecordViewLink
                          to={
                            (rental ? '/rental-invoices/' : '/invoices/') +
                            invoice.id
                          }
                          label={
                            invoice.number
                              ? t('View invoice {0}', invoice.number)
                              : t(
                                  'View draft invoice for {0}',
                                  invoice.customer_name,
                                )
                          }
                        />
                        {!invoice.number && !invoice.sync && (
                          <DeleteButton
                            path={'/invoices/' + invoice.id}
                            record={invoice}
                            name={t('Draft invoice')}
                            onDeleted={data.reload}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty
            title={t('No invoices found')}
            description={t(
              rental
                ? 'Create the monthly bills in Shop rentals.'
                : 'Open a booking to create its invoice.',
            )}
          />
        )}
        {data.data && (
          <Pagination
            {...data.data}
            onChange={(page) => setFilters({ ...filters, page })}
          />
        )}
      </section>
    </>
  );
}
