import { DataTable } from '@/components/tables/DataTable';
import { savedToast } from '@/components/common/savedToast';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { CatalogEditor } from '@/features/rooms/CatalogPage';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useTranslation } from '@/i18n/useLanguage';
import { errorMessage, save } from '@/services/api';
import type { Customer } from '@/types/workspace';
import { currency, displayDate, monthLabel } from '@/utils/format';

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
  /** False in the last month when the final bill already covers it. */
  billable: boolean;
  period_start: string;
  due: boolean;
  invoice_id: string | null;
  invoice_number: string | null;
  invoice_status: 'draft' | 'issued';
  payment_status: string;
  total: string;
  balance: string;
  earlier_dues: string;
  sync?: 'pending' | 'attention';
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
  const [addingShop, setAddingShop] = useState(false);
  const [pending, setPending] = useState(false);
  const month = chosen ?? result.data?.month ?? settings?.today.slice(0, 7);
  const items = result.data?.items ?? [];
  const code = result.data?.currency;
  const missing = items.filter(
    (item) => item.billable && item.due && !item.invoice_id,
  );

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
          <>
            {missing.length > 0 && (
              <button
                className="button secondary"
                disabled={pending}
                onClick={() => void createBills()}
              >
                <FilePlus2 size={17} />{' '}
                {t('Create {0} missing bills', missing.length)}
              </button>
            )}
            {admin && (
              <button
                className="button primary"
                onClick={() => setAddingShop(true)}
              >
                <Plus size={17} /> {t('Add shop')}
              </button>
            )}
          </>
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
          />
        ) : (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Shop')}</th>
                  <th>{t('Tenant')}</th>
                  <th>{t('Rent')}</th>
                  <th>{t('Bill for the month')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Balance')}</th>
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.shop_id + (item.lease_id ?? '')}>
                    <td>
                      <Link
                        className="record-link"
                        to={'/rentals/shops/' + item.shop_id}
                      >
                        {item.shop}
                      </Link>
                      {item.sync && <SyncTag state={item.sync} />}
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
                            to={'/tenants/' + item.customer_id}
                          >
                            {item.tenant}
                          </Link>
                          <small className="block text-muted">
                            {t('From {0}', displayDate(item.starts_on))}
                          </small>
                          {item.ends_on && (
                            <small className="block text-muted">
                              {t('Ends {0}', displayDate(item.ends_on))}
                            </small>
                          )}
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
                            <Link
                              className="bill-link"
                              to={'/rental-invoices/' + item.invoice_id}
                            >
                              <span>
                                <strong>
                                  {item.invoice_number ??
                                    t(
                                      item.invoice_status === 'issued'
                                        ? 'Number after sync'
                                        : 'Draft bill',
                                    )}
                                </strong>
                                <small>{currency(item.total, code)}</small>
                              </span>
                              <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                          ) : !item.billable ? (
                            '—'
                          ) : (
                            <>
                              <button
                                type="button"
                                className="button secondary"
                                disabled={pending}
                                onClick={() => void createBills(item.lease_id!)}
                              >
                                {t('Create bill')}
                              </button>
                              {!item.due && (
                                <small className="block text-muted">
                                  {t(
                                    'Automatic on {0}',
                                    displayDate(item.period_start),
                                  )}
                                </small>
                              )}
                            </>
                          )}
                        </td>
                        <td>
                          {item.invoice_id ? (
                            <Badge
                              value={
                                item.invoice_status === 'issued'
                                  ? item.payment_status
                                  : item.invoice_status
                              }
                            />
                          ) : (
                            '—'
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
                        <td>—</td>
                      </>
                    )}
                    <td>
                      {admin &&
                        (item.lease_id ? (
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={t('Edit rental of {0}', item.shop)}
                              onClick={() => setEditing(item)}
                            >
                              <Pencil size={16} />
                            </button>
                            <DeleteButton
                              path={'/rentals/leases/' + item.lease_id}
                              record={item}
                              name={t('rental of {0}', item.shop)}
                              note="Its draft bills are deleted too. The shop and the tenant stay."
                              onDeleted={result.reload}
                            />
                          </div>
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
            </DataTable>
          </div>
        )}
      </section>
      {addingShop && (
        <CatalogEditor
          entity="shops"
          record={null}
          staffRoom={false}
          simpleSetup={false}
          onClose={() => setAddingShop(false)}
          onSaved={() => {
            setAddingShop(false);
            result.reload();
          }}
        />
      )}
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

type LeaseForm = {
  tenant?: Customer;
  monthly_rent: string;
  monthly_maintenance: string;
  security_deposit: string;
  starts_on: string;
  ends_on: string;
};
// What was typed for a new tenant, kept per person and shop until it is saved
// or cleared. In memory only, like the "New ..." forms in Setup.
const drafts = new Map<string, LeaseForm>();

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
  const userId = useAppSelector((state) => state.session.account?.id);
  const draftKey = existing ? null : `${userId}:${rental.shop_id}`;
  const [blank] = useState<LeaseForm>(() =>
    existing
      ? {
          tenant: {
            id: rental.customer_id,
            name: rental.tenant,
            mobile: rental.mobile,
            email: rental.email,
            address: rental.address,
            gstin: rental.gstin,
          },
          monthly_rent: rental.monthly_rent,
          monthly_maintenance: rental.monthly_maintenance,
          security_deposit: rental.security_deposit,
          starts_on: rental.starts_on,
          ends_on: rental.ends_on ?? '',
        }
      : {
          monthly_rent: Number(rental.default_price)
            ? rental.default_price
            : '',
          monthly_maintenance: '',
          security_deposit: '',
          starts_on: firstDay,
          ends_on: '',
        },
  );
  const [opened] = useState(rental);
  const [form, setForm] = useState<LeaseForm>(
    () => (draftKey && drafts.get(draftKey)) || blank,
  );
  const { tenant, ...values } = form;
  const change = (changes: Partial<LeaseForm>) =>
    setForm((current) => ({ ...current, ...changes }));
  const changed =
    tenant?.id !== blank.tenant?.id ||
    Object.entries(values).some(
      ([key, value]) => value !== blank[key as keyof LeaseForm],
    );
  useEffect(() => {
    if (!draftKey) return;
    if (changed) drafts.set(draftKey, form);
    else drafts.delete(draftKey);
  }, [draftKey, changed, form]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const saved = await save(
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
        existing ? opened : undefined,
      );
      if (draftKey) drafts.delete(draftKey);
      savedToast(saved, t('Rental saved'));
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  const money = (
    name: 'monthly_rent' | 'monthly_maintenance' | 'security_deposit',
    label: string,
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
        value={form[name]}
        onChange={(event) => change({ [name]: event.target.value })}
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
      onClear={
        existing
          ? undefined
          : () => {
              setForm(blank);
              setError('');
            }
      }
      clearDisabled={!changed}
    >
      <CustomerPicker
        kind="tenant"
        value={tenant?.id ?? ''}
        selected={tenant}
        onChange={(customer) => change({ tenant: customer })}
      />
      <div className="input-grid">
        {money('monthly_rent', 'Monthly rent before GST', true)}
        {money('monthly_maintenance', 'Monthly maintenance before GST')}
        {money('security_deposit', 'Security deposit (record only)')}
        <Field label={t('Rental starts')}>
          <input
            name="starts_on"
            type="date"
            required
            value={form.starts_on}
            onChange={(event) => change({ starts_on: event.target.value })}
          />
        </Field>
        <Field label={t('Rental ends (optional)')}>
          <input
            name="ends_on"
            type="date"
            min={form.starts_on || undefined}
            value={form.ends_on}
            onChange={(event) => change({ ends_on: event.target.value })}
          />
        </Field>
      </div>
      <p className="notice">
        {t(
          existing
            ? 'Changes apply to bills created from now on. Bills already created stay as they are.'
            : 'The first bill starts on the rental start date, and the next ones on the same day of each month. Draft bills are created automatically on that day, each for a full month. Check the draft, then issue it.',
        )}
      </p>
    </Dialog>
  );
}
