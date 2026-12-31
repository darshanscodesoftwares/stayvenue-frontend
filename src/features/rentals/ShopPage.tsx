import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SyncTag } from '@/components/common/SyncTag';
import { DataTable } from '@/components/tables/DataTable';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { CatalogEditor } from '@/features/rooms/CatalogPage';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { useTranslation } from '@/i18n/useLanguage';
import type { RecordData } from '@/types/workspace';
import { currency, displayDate, rentalPeriod } from '@/utils/format';

type ShopRental = {
  id: string;
  customer_id: string;
  tenant: string;
  mobile: string;
  email: string;
  gstin: string;
  address: string;
  monthly_rent: string;
  monthly_maintenance: string;
  security_deposit: string;
  starts_on: string;
  ends_on: string | null;
};
type Bill = {
  id: string;
  number: string | null;
  status: 'draft' | 'issued' | 'cancelled';
  payment_status: string;
  customer_name: string;
  month: string;
  period_start: string | null;
  period_end: string | null;
  total: string;
  paid: string;
  balance: string;
  sync?: 'pending' | 'attention';
};
type Details = {
  currency: string;
  today: string;
  shop: RecordData;
  rentals: ShopRental[];
  bills: Bill[];
};

/** Everything about one rented shop: its tenant, the terms and the bills. */
export function ShopPage() {
  const t = useTranslation();
  const { id } = useParams();
  const [editing, setEditing] = useState(false);
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const result = useQuery<Details>('/rentals/shops/' + id);
  if (result.loading) return <Loading />;
  if (!result.data)
    return (
      <ErrorState
        message={result.error ?? t('Shop unavailable.')}
        retry={result.reload}
      />
    );
  const { shop, rentals, bills, today, currency: code } = result.data;
  const now = rentals.find(
    (rental) =>
      rental.starts_on <= today && (!rental.ends_on || rental.ends_on >= today),
  );
  // The nearest one still to come, when the shop is empty today.
  const next = rentals.filter((rental) => rental.starts_on > today).pop();
  const tenant = now ?? next;
  const due = bills
    .filter((bill) => bill.status === 'issued')
    .reduce((sum, bill) => sum + Number(bill.balance), 0);
  const list = (rows: [string, unknown][]) => (
    <dl className="summary-list">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{value ? String(value) : '—'}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      <PageTitle
        title={String(shop.number)}
        description={String(shop.business_type ?? '')}
        back="/rentals"
        actions={
          admin && (
            <button
              className="button secondary"
              onClick={() => setEditing(true)}
            >
              <Pencil size={16} /> {t('Edit shop')}
            </button>
          )
        }
      />
      <div className="details-grid">
        <article className="panel">
          <div className="panel-heading">
            <h2>{t(!now && next ? 'Next tenant' : 'Current tenant')}</h2>
            {tenant && (
              <Link
                className="text-button"
                to={'/tenants/' + tenant.customer_id}
              >
                {t('Open tenant')}
              </Link>
            )}
          </div>
          <div className="panel-body">
            {tenant ? (
              list([
                ['Tenant', tenant.tenant],
                ['Mobile', tenant.mobile],
                ['Email', tenant.email],
                ['GSTIN', tenant.gstin],
                ['Address', tenant.address],
                ['Monthly rent', currency(tenant.monthly_rent, code)],
                ['Maintenance', currency(tenant.monthly_maintenance, code)],
                ['Security deposit', currency(tenant.security_deposit, code)],
                ['Rental starts', displayDate(tenant.starts_on)],
                ['Rental ends', tenant.ends_on && displayDate(tenant.ends_on)],
              ])
            ) : (
              <p>{t('Vacant')}</p>
            )}
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading">
            <h2>{t('Shop details')}</h2>
          </div>
          <div className="panel-body">
            {list([
              ['Type of business', shop.business_type],
              ['Size', shop.area],
              [
                'Usual monthly rent',
                currency(String(shop.default_price), code),
              ],
              ['Active', t(shop.active === false ? 'No' : 'Yes')],
              ['Notes', shop.notes],
              ['Outstanding balance', currency(due, code)],
            ])}
          </div>
        </article>
      </div>
      <section className="panel history-group">
        <div className="panel-heading">
          <h2>{t('Bills')}</h2>
        </div>
        {bills.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Invoice')}</th>
                  <th>{t('Period')}</th>
                  <th>{t('Tenant')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Total')}</th>
                  <th>{t('Paid')}</th>
                  <th>{t('Balance')}</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => (
                  <tr key={bill.id}>
                    <td>
                      <Link
                        className="record-link"
                        to={'/rental-invoices/' + bill.id}
                      >
                        {bill.number ??
                          t(
                            bill.status === 'issued'
                              ? 'Number after sync'
                              : 'Draft bill',
                          )}
                      </Link>
                      {bill.sync && <SyncTag state={bill.sync} />}
                    </td>
                    <td>{rentalPeriod(bill.month, bill)}</td>
                    <td>{bill.customer_name}</td>
                    <td>
                      <Badge
                        value={
                          bill.status === 'issued'
                            ? bill.payment_status
                            : bill.status
                        }
                      />
                    </td>
                    <td>{currency(bill.total, code)}</td>
                    <td>{currency(bill.paid, code)}</td>
                    <td>
                      {bill.status === 'issued'
                        ? currency(bill.balance, code)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty title={t('No bills yet')} />
        )}
      </section>
      {rentals.length > 1 && (
        <section className="panel history-group">
          <div className="panel-heading">
            <h2>{t('All tenants of this shop')}</h2>
          </div>
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Tenant')}</th>
                  <th>{t('Rental starts')}</th>
                  <th>{t('Rental ends')}</th>
                  <th>{t('Monthly rent')}</th>
                </tr>
              </thead>
              <tbody>
                {rentals.map((rental) => (
                  <tr key={rental.id}>
                    <td>
                      <Link
                        className="record-link"
                        to={'/tenants/' + rental.customer_id}
                      >
                        {rental.tenant}
                      </Link>
                    </td>
                    <td>{displayDate(rental.starts_on)}</td>
                    <td>
                      {rental.ends_on ? displayDate(rental.ends_on) : '—'}
                    </td>
                    <td>{currency(rental.monthly_rent, code)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        </section>
      )}
      {editing && (
        <CatalogEditor
          entity="shops"
          record={shop}
          staffRoom={false}
          simpleSetup={false}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            result.reload();
          }}
        />
      )}
    </>
  );
}
