import {
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useSearchParams } from 'react-router-dom';
import { CustomerPicker } from '@/components/forms/CustomerPicker';
import {
  Badge,
  Dialog,
  Empty,
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useTranslation } from '@/i18n/useLanguage';
import { errorMessage, save } from '@/services/api';
import type { Customer } from '@/types/workspace';
import { currency, monthLabel } from '@/utils/format';

type Rental = {
  shop_id: string;
  shop: string;
  business_type: string;
  default_price: string;
  /** Empty when nobody rents the shop in the chosen month. */
  lease_id: string | null;
  customer_id: string;
  tenant: string;
  mobile: string;
  email: string;
  address: string;
  gstin: string;
  monthly_rent: string;
  monthly_maintenance: string;
  security_deposit: string;
  starts_on: string;
  ends_on: string | null;
  invoice_id: string | null;
  invoice_number: string | null;
  invoice_status: 'draft' | 'issued';
  payment_status: string;
  total: string;
  balance: string;
  earlier_dues: string;
};
type Rentals = { month: string; currency: string; items: Rental[] };

function moveMonth(month: string, by: number) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
}

export function RentalsPage() {
  const t = useTranslation();
  const [params, setParams] = useSearchParams();
  const chosen = params.get('month');
  const { settings } = useWorkspace();
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const result = useQuery<Rentals>(
    '/rentals' + (chosen ? '?month=' + encodeURIComponent(chosen) : ''),
  );
  const [editing, setEditing] = useState<Rental | null>(null);
  const [pending, setPending] = useState(false);
  const month = chosen ?? result.data?.month ?? settings?.today.slice(0, 7);
  const items = result.data?.items ?? [];
  const code = result.data?.currency;
  const missing = items.filter((item) => item.lease_id && !item.invoice_id);

  async function createBills(lease?: string) {
    setPending(true);
    try {
      const { created } = await save<{ created: number }>('/rentals/bills', {
        month,
        lease_id: lease,
      });
      if (created)
        toast.success(
          t('{0} draft bills created. Check and issue each one.', created),
        );
      else toast(t('All bills for this month already exist.'));
      result.reload();
    } catch (cause) {
      toast.error(t(errorMessage(cause)));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <PageTitle
        title={t('Shop rentals')}
        description={t('Monthly rent and maintenance bills for each shop.')}
        actions={
          missing.length > 0 && (
            <button
              className="button primary"
              disabled={pending}
              onClick={() => void createBills()}
            >
              <FilePlus2 size={17} />{' '}
              {t('Create {0} missing bills', missing.length)}
            </button>
          )
        }
      />
      <section className="panel">
        {month && (
          <div className="toolbar">
            <button
              type="button"
              className="icon-button"
              aria-label={t('Previous month')}
              onClick={() => setParams({ month: moveMonth(month, -1) })}
            >
              <ChevronLeft size={18} />
            </button>
            <strong aria-live="polite">{monthLabel(month)}</strong>
            <button
              type="button"
              className="icon-button"
              aria-label={t('Next month')}
              onClick={() => setParams({ month: moveMonth(month, 1) })}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
        {result.loading ? (
          <Loading />
        ) : result.error ? (
          <ErrorState message={result.error} retry={result.reload} />
        ) : !items.length ? (
          <Empty
            title="No shops yet"
            description={t('Add the shops first, then a tenant for each.')}
            action={
              admin && (
                <Link className="button primary" to="/setup/shops">
                  {t('Add shops')}
                </Link>
              )
            }
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('Shop')}</th>
                  <th>{t('Tenant')}</th>
                  <th>{t('Rent')}</th>
                  <th>{t('Bill for the month')}</th>
                  <th>{t('Balance')}</th>
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.shop_id + (item.lease_id ?? '')}>
                    <td>
                      <strong>{item.shop}</strong>
                      {item.business_type && (
                        <small className="block text-muted">
                          {item.business_type}
                        </small>
                      )}
                    </td>
                    {item.lease_id ? (
                      <>
                        <td>
                          <Link
                            className="record-link"
                            to={'/customers/' + item.customer_id}
                          >
                            {item.tenant}
                          </Link>
                        </td>
                        <td>
                          {currency(item.monthly_rent, code)}
                          {Number(item.monthly_maintenance) > 0 && (
                            <small className="block text-muted">
                              + {t('Maintenance')}{' '}
                              {currency(item.monthly_maintenance, code)}
                            </small>
                          )}
                        </td>
                        <td>
                          {item.invoice_id ? (
                            <>
                              <Link
                                className="record-link"
                                to={'/invoices/' + item.invoice_id}
                              >
                                {item.invoice_number ?? t('Draft bill')} ·{' '}
                                {currency(item.total, code)}
                              </Link>
                              <br />
                              <Badge
                                value={
                                  item.invoice_status === 'issued'
                                    ? item.payment_status
                                    : item.invoice_status
                                }
                              />
                            </>
                          ) : (
                            <button
                              type="button"
                              className="button secondary"
                              disabled={pending}
                              onClick={() => void createBills(item.lease_id!)}
                            >
                              {t('Create bill')}
                            </button>
                          )}
                        </td>
                        <td>
                          {item.invoice_status === 'issued'
                            ? currency(item.balance, code)
                            : '—'}
                          {Number(item.earlier_dues) > 0 && (
                            <small className="block text-muted">
                              + {t('Earlier dues')}{' '}
                              {currency(item.earlier_dues, code)}
                            </small>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="text-muted">{t('Vacant')}</td>
                        <td>—</td>
                        <td>—</td>
                        <td>—</td>
                      </>
                    )}
                    <td>
                      {admin &&
                        (item.lease_id ? (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={t('Edit rental of {0}', item.shop)}
                            onClick={() => setEditing(item)}
                          >
                            <Pencil size={16} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="button secondary"
                            onClick={() => setEditing(item)}
                          >
                            <Plus size={16} /> {t('Add tenant')}
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && month && (
        <LeaseDialog
          rental={editing}
          firstDay={month + '-01'}
          code={code}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            result.reload();
          }}
        />
      )}
    </>
  );
}

function LeaseDialog({
  rental,
  firstDay,
  code = 'INR',
  onClose,
  onSaved,
}: {
  rental: Rental;
  firstDay: string;
  code?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const existing = Boolean(rental.lease_id);
  const [tenant, setTenant] = useState<Customer | undefined>(
    existing
      ? {
          id: rental.customer_id,
          name: rental.tenant,
          mobile: rental.mobile,
          email: rental.email,
          address: rental.address,
          gstin: rental.gstin,
        }
      : undefined,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      await save(
        '/rentals/leases' + (existing ? '/' + rental.lease_id : ''),
        {
          ...values,
          monthly_maintenance: values.monthly_maintenance || '0',
          security_deposit: values.security_deposit || '0',
          ends_on: values.ends_on || null,
          customer_id: tenant?.id,
          shop_id: rental.shop_id,
        },
        existing ? 'put' : 'post',
      );
      toast.success(t('Rental saved'));
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  const money = (
    name: string,
    label: string,
    value: string,
    required = false,
  ) => (
    <Field label={t(label) + ' (' + code + ')'}>
      <input
        name={name}
        type="number"
        inputMode="decimal"
        min={required ? '.01' : '0'}
        step=".01"
        required={required}
        defaultValue={value}
      />
    </Field>
  );
  return (
    <Dialog
      title={t(existing ? 'Edit rental of {0}' : 'Tenant of {0}', rental.shop)}
      onClose={onClose}
      onSubmit={submit}
      pending={pending}
      error={error}
    >
      <CustomerPicker
        value={tenant?.id ?? ''}
        selected={tenant}
        onChange={setTenant}
      />
      <div className="input-grid">
        {money(
          'monthly_rent',
          'Monthly rent before GST',
          existing
            ? rental.monthly_rent
            : Number(rental.default_price)
              ? rental.default_price
              : '',
          true,
        )}
        {money(
          'monthly_maintenance',
          'Monthly maintenance before GST',
          existing ? rental.monthly_maintenance : '',
        )}
        {money(
          'security_deposit',
          'Security deposit (record only)',
          existing ? rental.security_deposit : '',
        )}
        <Field label={t('Rental starts')}>
          <input
            name="starts_on"
            type="date"
            required
            defaultValue={existing ? rental.starts_on : firstDay}
          />
        </Field>
        <Field label={t('Rental ends (optional)')}>
          <input
            name="ends_on"
            type="date"
            defaultValue={rental.ends_on ?? ''}
          />
        </Field>
      </div>
      <p className="notice">
        {t(
          existing
            ? 'Changes apply to bills created from now on. Bills already created stay as they are.'
            : 'A month is billed in full, even if the rental starts or ends partway. Change the amount on the draft bill if needed.',
        )}
      </p>
    </Dialog>
  );
}
