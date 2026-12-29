import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import { getLanguage } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import { sampleReference } from '@/utils/sampleData';
import { currency, displayDate, labelize } from '@/utils/format';
import {
  CalendarDays,
  ChartNoAxesCombined,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Badge,
  Dialog,
  Empty,
  ErrorState,
  Field,
  Loading,
  PageTitle,
  Pagination,
} from '@/components/ui/Workspace';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { errorMessage, query, save } from '@/services/api';
import { demoMode } from '@/services/demoMode';
import type { Page, RecordData } from '@/types/workspace';

type FieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  type?:
    'number' | 'money' | 'textarea' | 'select' | 'checkbox' | 'email' | 'date';
  required?: boolean;
  options?: string[];
  default?: string | boolean;
  wide?: boolean;
  maxLength?: number;
};
const basic: FieldSpec[] = [
  { key: 'name', label: 'Name', required: true },
  { key: 'description', label: 'Description', type: 'textarea', wide: true },
];
const price: FieldSpec = {
  key: 'default_price',
  label: 'Default rate',
  type: 'money',
  required: true,
  default: '0',
};
const capacity: FieldSpec = {
  key: 'capacity',
  label: 'Maximum occupancy',
  type: 'number',
  required: true,
  default: '1',
};
const active: FieldSpec = {
  key: 'active',
  label: 'Active',
  type: 'checkbox',
  default: true,
};
const status: FieldSpec = {
  key: 'status',
  label: 'Room status',
  type: 'select',
  options: ['ready', 'cleaning', 'maintenance', 'inactive'],
};
const methods = ['cash', 'upi', 'card', 'bank_transfer'];
const columns = {
  customers: ['name', 'mobile', 'email', 'address'],
  tenants: ['name', 'mobile', 'gstin', 'address'],
  rooms: [
    'number',
    'category_name',
    'floor',
    'capacity',
    'default_price',
    'status',
    'availability',
  ],
  'room-categories': [
    'name',
    'description',
    'capacity',
    'default_price',
    'active',
  ],
  'event-halls': [
    'name',
    'capacity',
    'pricing_type',
    'default_price',
    'active',
  ],
  shops: ['number', 'business_type', 'area', 'default_price', 'active'],
  services: ['name', 'description', 'default_price', 'active'],
  expenses: [
    'description',
    'category',
    'expense_day',
    'method',
    'amount',
    'reference',
  ],
};
// Only shown when editing, to move someone added to the wrong list.
const customerKind: FieldSpec = {
  key: 'kind',
  label: 'List under',
  type: 'select',
  options: ['customer', 'tenant'],
};
const configurations = {
  tenants: {
    title: 'Tenants',
    singular: 'tenant',
    description:
      'Manage the people and businesses renting shops, and view their bills and payments.',
    fields: [
      { key: 'name', label: 'Tenant or business name', required: true },
      { key: 'mobile', label: 'Mobile number', maxLength: 35 },
      { key: 'email', label: 'Email (optional)', type: 'email' },
      {
        key: 'gstin',
        label: 'GSTIN',
        placeholder: 'e.g. 33ABCDE1234F1Z5',
        maxLength: 15,
      },
      { key: 'address', label: 'Address', type: 'textarea', wide: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
  },
  customers: {
    title: 'Customers',
    singular: 'customer',
    description:
      'Manage guest details and view booking, invoice, and payment history.',
    fields: [
      { key: 'name', label: 'Full name', required: true },
      { key: 'mobile', label: 'Mobile number', maxLength: 35 },
      { key: 'email', label: 'Email (optional)', type: 'email' },
      {
        key: 'gstin',
        label: 'GSTIN (for business customers)',
        placeholder: 'e.g. 33ABCDE1234F1Z5',
        maxLength: 15,
      },
      { key: 'address', label: 'Address', type: 'textarea', wide: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
  },
  rooms: {
    title: 'Rooms',
    singular: 'room',
    description: 'Manage room inventory and operational status.',
    fields: [
      {
        key: 'number',
        label: 'Room number',
        placeholder: 'e.g. 101',
        required: true,
      },
      {
        key: 'category_name',
        label: 'Room type',
        placeholder: 'e.g. Two-bedroom',
        required: true,
      },
      {
        ...price,
        label: 'Nightly rate',
        default: '',
        placeholder: 'e.g. 1800',
      },
      {
        ...capacity,
        label: 'Maximum guests',
        default: '',
        placeholder: 'e.g. 4',
      },
      { key: 'floor', label: 'Floor', placeholder: 'e.g. Ground floor' },
      status,
      {
        key: 'notes',
        label: 'Notes',
        placeholder: 'e.g. Two double beds and air conditioning',
        type: 'textarea',
        wide: true,
      },
    ],
  },
  'room-categories': {
    title: 'Room categories',
    singular: 'room category',
    description: 'Set room classifications, standard rates, and occupancy.',
    fields: [...basic, price, capacity, active],
  },
  'event-halls': {
    title: 'Event halls',
    singular: 'event hall',
    description: 'Manage party venues, standard rates, and capacity.',
    fields: [
      {
        key: 'name',
        label: 'Hall name',
        required: true,
        placeholder: 'e.g. Main Party Hall',
      },
      {
        key: 'description',
        label: 'Description',
        type: 'textarea',
        wide: true,
        placeholder: 'e.g. Air-conditioned hall with a stage and dining area',
      },
      {
        ...capacity,
        label: 'Maximum capacity',
        default: '',
        placeholder: 'e.g. 100',
      },
      { ...price, default: '', placeholder: 'e.g. 7500' },
      {
        key: 'pricing_type',
        label: 'Pricing type',
        type: 'select',
        options: ['hourly', 'session', 'full_day', 'custom'],
      },
      active,
    ],
  },
  shops: {
    title: 'Rental shops',
    singular: 'shop',
    description: 'Manage the shops rented out by the month.',
    fields: [
      {
        key: 'number',
        label: 'Shop number or name',
        placeholder: 'e.g. Shop 1',
        required: true,
      },
      {
        key: 'business_type',
        label: 'Type of business',
        placeholder: 'e.g. Restaurant, Clothing, Food, Souvenirs',
      },
      { key: 'area', label: 'Size', placeholder: 'e.g. 1200 sq ft' },
      {
        ...price,
        label: 'Usual monthly rent',
        default: '',
        placeholder: 'e.g. 25000',
      },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
      active,
    ],
  },
  services: {
    title: 'Services',
    singular: 'service',
    description: 'Manage add-ons available for bookings and billing.',
    fields: [...basic, price, active],
  },
  expenses: {
    title: 'Expenses',
    singular: 'expense',
    description: 'Record operating expenses and review spending by date.',
    fields: [
      { key: 'description', label: 'Description', required: true },
      { key: 'category', label: 'Category', required: true },
      { key: 'amount', label: 'Amount', type: 'money', required: true },
      {
        key: 'expense_date',
        label: 'Expense date',
        type: 'date',
        required: true,
      },
      {
        key: 'method',
        label: 'Payment method',
        type: 'select',
        options: methods,
      },
      { key: 'reference', label: 'Reference' },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
  },
} satisfies Record<
  keyof typeof columns,
  { title: string; singular: string; description: string; fields: FieldSpec[] }
>;

type Entity = keyof typeof columns;
const titles: Record<string, string> = {
  gstin: 'GSTIN',
  number: 'Room',
  category_name: 'Room type',
  default_price: 'Default rate',
  capacity: 'Capacity',
  expense_day: 'Date',
};
const shopTitles: Record<string, string> = {
  number: 'Shop',
  business_type: 'Type of business',
  area: 'Size',
  default_price: 'Usual monthly rent',
};
function cell(value: unknown, key: string, currencyCode: string) {
  if (key === 'active') return <Badge value={value ? 'active' : 'inactive'} />;
  if (key === 'status' || key === 'availability')
    return <Badge value={String(value)} />;
  if (key === 'default_price' || key === 'amount')
    return currency(value, currencyCode);
  if (key === 'expense_day') return displayDate(value);
  if (key === 'pricing_type' || key === 'method')
    return labelize(String(value));
  return String(value || '—');
}

/** Tenants are customers of another kind, kept in the same place. */
const endpoint = (entity: Entity) =>
  entity === 'tenants' ? 'customers' : entity;

export function CatalogPage({
  entity,
  simpleSetup = false,
}: {
  entity: Entity;
  simpleSetup?: boolean;
}) {
  const t = useTranslation();
  const visibleColumns = columns[entity].filter(
    (column) => !simpleSetup || column !== 'pricing_type',
  );
  const config = configurations[entity];
  const people = entity === 'customers' || entity === 'tenants';
  const columnTitle = (key: string) => {
    const title = (entity === 'shops' && shopTitles[key]) || titles[key];
    return title ? t(title) : labelize(key);
  };
  const listName =
    getLanguage() === 'ta' ? t(config.title) : config.title.toLowerCase();
  const [params, setParams] = useSearchParams();
  const { settings } = useWorkspace();
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const [filters, setFilters] = useState({ q: '', page: 1, from: '', to: '' });
  const [editor, setEditor] = useState<RecordData | 'create' | null>(() =>
    params.get('create') === '1' ? 'create' : null,
  );
  const canCreate = admin || people || entity === 'expenses';
  const canEdit = canCreate || entity === 'rooms';
  const data = useQuery<Page<RecordData>>(
    query(
      '/' + endpoint(entity),
      people ? { kind: config.singular, ...filters } : filters,
    ),
  );
  const report = useQuery<{ totals: { expenses: number } }>(
    entity === 'expenses' && settings
      ? query('/reports', {
          report: 'expenses',
          from: filters.from,
          to: filters.to,
        })
      : null,
  );
  const todayExpenses = useQuery<{ totals: { expenses: number } }>(
    entity === 'expenses' && settings
      ? query('/reports', {
          report: 'expenses',
          from: settings.today,
          to: settings.today,
        })
      : null,
  );
  const dismiss = () => {
    setEditor(null);
    if (params.has('create')) {
      const next = new URLSearchParams(params);
      next.delete('create');
      setParams(next, { replace: true });
    }
  };
  const activeEditor = editor && canEdit;
  return (
    <>
      <PageTitle
        title={t(config.title)}
        description={t(config.description)}
        actions={
          <>
            {entity === 'event-halls' && (
              <Link
                className="button secondary"
                to="/bookings?kind=venue&view=calendar"
              >
                <CalendarDays size={17} /> {t('Venue calendar')}
              </Link>
            )}
            {entity === 'expenses' && (
              <Link className="button secondary" to="/reports?report=expenses">
                <ChartNoAxesCombined size={17} /> {t('Expense report')}
              </Link>
            )}
            {canCreate && (
              <button
                className="button primary"
                onClick={() => setEditor('create')}
              >
                <Plus size={17} /> {t('New {0}', t(config.singular))}
              </button>
            )}
          </>
        }
      />
      {report.data && (
        <div className="notice mb-3">
          {todayExpenses.data && (
            <>
              <span>
                {t('Today’s expenses')}{' '}
                <strong>
                  {currency(
                    todayExpenses.data.totals.expenses,
                    settings?.currency,
                  )}
                </strong>
              </span>
              <span aria-hidden="true"> · </span>
            </>
          )}
          {filters.from || filters.to
            ? t('Selected period')
            : t('Month to date')}{' '}
          {t('expenses:')}{' '}
          <strong>
            {currency(report.data.totals.expenses, settings?.currency)}
          </strong>
        </div>
      )}
      <section className="panel">
        <div className="toolbar">
          {people && !demoMode && (
            <nav className="segmented" aria-label={t('Customers or tenants')}>
              <NavLink to="/customers" end>
                {t('Customers')}
              </NavLink>
              <NavLink to="/customers/tenants">{t('Tenants')}</NavLink>
            </nav>
          )}
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search {0}', listName)}
              placeholder={t('Search…')}
              value={filters.q}
              onChange={(event) =>
                setFilters({ ...filters, q: event.target.value, page: 1 })
              }
            />
          </label>
          {entity === 'expenses' && (
            <>
              <input
                type="date"
                aria-label={t('From date')}
                value={filters.from}
                onChange={(e) =>
                  setFilters({ ...filters, from: e.target.value, page: 1 })
                }
              />
              <input
                type="date"
                aria-label={t('Through date')}
                value={filters.to}
                onChange={(e) =>
                  setFilters({ ...filters, to: e.target.value, page: 1 })
                }
              />
            </>
          )}
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState message={data.error} retry={data.reload} />
        ) : data.data?.items.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {visibleColumns.map((key) => (
                    <th key={key}>{columnTitle(key)}</th>
                  ))}
                  {canEdit && <th>{t('Actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {data.data.items.map((record) => (
                  <tr key={record.id}>
                    {visibleColumns.map((key, index) => (
                      <td key={key}>
                        {index === 0 && people ? (
                          <Link
                            className="record-link"
                            to={'/customers/' + record.id}
                          >
                            {String(record[key])}
                            {(record.sync === 'pending' ||
                              record.sync === 'attention') && (
                              <SyncTag state={record.sync} />
                            )}
                          </Link>
                        ) : (
                          cell(
                            record[key],
                            key,
                            String(
                              record.currency ?? settings?.currency ?? 'INR',
                            ),
                          )
                        )}
                      </td>
                    ))}
                    {canEdit && (
                      <td>
                        <button
                          className="icon-button"
                          // Editable once the server has the record.
                          disabled={Boolean(record.sync)}
                          aria-label={t(
                            'Edit {0} {1}',
                            t(config.singular),
                            record.name ?? record.number ?? record.description,
                          )}
                          onClick={() => setEditor(record)}
                        >
                          <Pencil size={16} />
                        </button>
                        {!record.sync && (
                          <DeleteButton
                            path={`/${endpoint(entity)}/${record.id}`}
                            name={String(
                              record.name ??
                                record.number ??
                                record.description,
                            )}
                            onDeleted={() => {
                              // Not left on an empty last page.
                              if (data.data?.items.length === 1)
                                setFilters({ ...filters, page: 1 });
                              data.reload();
                              report.reload();
                              todayExpenses.reload();
                            }}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={filters.q ? t('No matches') : t('No {0} yet', listName)}
            description={filters.q ? t('Try another search.') : undefined}
          />
        )}
        {data.data && (
          <Pagination
            {...data.data}
            onChange={(page) => setFilters({ ...filters, page })}
          />
        )}
      </section>
      {activeEditor && (
        <CatalogEditor
          entity={entity}
          record={editor === 'create' ? null : editor}
          staffRoom={entity === 'rooms' && !admin}
          simpleSetup={simpleSetup}
          today={settings?.today}
          paymentMethods={settings?.payment_methods}
          onClose={dismiss}
          onSaved={() => {
            dismiss();
            data.reload();
            report.reload();
            todayExpenses.reload();
          }}
        />
      )}
    </>
  );
}

const sampleCategoryDefaults = {
  description: 'Sample double room category.',
  default_price: '1800',
  capacity: '2',
  active: true,
};

type Values = Record<string, string | boolean>;
// What was typed in a "New ..." form, kept until it is saved or cleared.
// In memory only, and per person, so customer details are not left behind.
const drafts = new Map<string, Values>();

function CatalogEditor({
  entity,
  record,
  staffRoom,
  today,
  paymentMethods,
  simpleSetup,
  onClose,
  onSaved,
}: {
  entity: Entity;
  record: RecordData | null;
  staffRoom: boolean;
  today?: string;
  paymentMethods?: string[];
  simpleSetup: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const config = configurations[entity];
  const people = entity === 'customers' || entity === 'tenants';
  const specs: FieldSpec[] = staffRoom
    ? [status]
    : people && record && !demoMode
      ? [...config.fields, customerKind]
      : config.fields;
  const userId = useAppSelector((state) => state.session.account?.id);
  const draftKey = record ? null : `${userId}:${entity}`;
  const [blank] = useState<Values>(() =>
    Object.fromEntries(
      specs.map((spec) => {
        const raw = record?.[spec.key];
        const value =
          raw === undefined
            ? (spec.default ??
              (spec.key === 'expense_date'
                ? (today ?? '')
                : spec.key === 'method'
                  ? (paymentMethods?.[0] ?? 'cash')
                  : simpleSetup && spec.key === 'pricing_type'
                    ? 'custom'
                    : (spec.options?.[0] ?? '')))
            : typeof raw === 'boolean'
              ? raw
              : String(
                  spec.key === 'expense_date'
                    ? (record?.expense_day ?? raw)
                    : (raw ?? ''),
                );
        return [spec.key, value];
      }),
    ),
  );
  const [values, setValues] = useState<Values>(
    () => (draftKey && drafts.get(draftKey)) || blank,
  );
  const changed = Object.keys(blank).some((key) => values[key] !== blank[key]);
  useEffect(() => {
    if (!draftKey) return;
    if (changed) drafts.set(draftKey, values);
    else drafts.delete(draftKey);
  }, [draftKey, changed, values]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const change = (key: string, value: string | boolean) => {
    setValues((current) => ({ ...current, [key]: value }));
  };
  function fillSample() {
    setError('');
    const reference = sampleReference();
    const examples: Record<Entity, Record<string, string | boolean>> = {
      customers: {
        name: record ? String(values.name) : 'Sample Customer',
        email: record
          ? String(values.email)
          : `${reference.toLowerCase()}@example.test`,
        mobile: '0000000101',
        address: '100 Example Road',
        notes: 'Sample customer for testing.',
      },
      tenants: {
        name: record ? String(values.name) : `Sample Tenant ${reference}`,
        email: record
          ? String(values.email)
          : `${reference.toLowerCase()}@example.test`,
        mobile: '0000000102',
        address: '100 Example Road',
        notes: 'Sample tenant for testing.',
      },
      rooms: {
        number: record ? String(values.number) : reference,
        category_name: String(values.category_name || 'Two-bedroom'),
        default_price: '1800',
        capacity: '2',
        floor: '1',
        status: 'ready',
        notes: 'Sample room for testing.',
      },
      'room-categories': {
        ...sampleCategoryDefaults,
        name: record ? String(values.name) : `Sample Deluxe ${reference}`,
      },
      'event-halls': {
        name: record ? String(values.name) : `Sample Garden Hall ${reference}`,
        description: 'Sample venue for receptions and small events.',
        default_price: '7500',
        capacity: '40',
        pricing_type: String(values.pricing_type || 'custom'),
        active: true,
      },
      shops: {
        number: record ? String(values.number) : `Sample Shop ${reference}`,
        business_type: 'Clothing',
        area: '600 sq ft',
        default_price: '25000',
        notes: 'Sample shop for testing.',
        active: true,
      },
      services: {
        name: record ? String(values.name) : `Sample Decoration ${reference}`,
        description: 'Sample decoration service.',
        default_price: '500',
        active: true,
      },
      expenses: {
        description: 'Sample cleaning supplies',
        category: 'Housekeeping',
        amount: '350',
        expense_date: today ?? new Date().toISOString().slice(0, 10),
        method: paymentMethods?.[0] ?? 'cash',
        reference,
        notes: 'Sample expense for testing.',
      },
    };
    setValues((current) => ({
      ...current,
      ...(staffRoom ? { status: 'cleaning' } : examples[entity]),
    }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await save(
        '/' + endpoint(entity) + (record ? '/' + record.id : ''),
        people
          ? record
            ? { ...values, identity_reference: record.identity_reference ?? '' }
            : { ...values, kind: config.singular }
          : values,
        record ? 'put' : 'post',
      );
      toast.success(
        t(record ? '{0} updated' : '{0} created', labelize(config.singular)),
      );
      if (draftKey) drafts.delete(draftKey);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      title={
        staffRoom
          ? t('Update room status')
          : t(record ? 'Edit {0}' : 'New {0}', t(config.singular))
      }
      onClose={onClose}
      onSubmit={submit}
      pending={pending}
      sample={fillSample}
      onClear={
        record
          ? undefined
          : () => {
              setValues(blank);
              setError('');
            }
      }
      clearDisabled={!changed}
      error={error}
    >
      <div className="input-grid">
        {specs
          .filter((spec) => !simpleSetup || spec.key !== 'pricing_type')
          .map((spec) => {
            const value = values[spec.key] ?? '';
            if (spec.type === 'checkbox')
              return (
                <label className="checkbox-field" key={spec.key}>
                  <input
                    type="checkbox"
                    checked={Boolean(value)}
                    onChange={(e) => change(spec.key, e.target.checked)}
                  />
                  {t(spec.label)}
                </label>
              );
            return (
              <Field label={t(spec.label)} key={spec.key} wide={spec.wide}>
                {spec.type === 'select' ? (
                  <select
                    value={String(value)}
                    required={spec.required}
                    onChange={(e) => change(spec.key, e.target.value)}
                  >
                    {(spec.key === 'method'
                      ? (paymentMethods ?? spec.options)
                      : spec.options
                    )?.map((entry) => (
                      <option key={entry} value={entry}>
                        {labelize(entry)}
                      </option>
                    ))}
                  </select>
                ) : spec.type === 'textarea' ? (
                  <textarea
                    value={String(value)}
                    placeholder={spec.placeholder && t(spec.placeholder)}
                    maxLength={2000}
                    onChange={(e) => change(spec.key, e.target.value)}
                  />
                ) : (
                  <input
                    type={
                      spec.type === 'money' ? 'number' : (spec.type ?? 'text')
                    }
                    step={spec.type === 'money' ? '.01' : undefined}
                    min={
                      spec.type === 'money'
                        ? 0
                        : spec.type === 'number'
                          ? 1
                          : undefined
                    }
                    required={spec.required}
                    value={String(value)}
                    placeholder={spec.placeholder && t(spec.placeholder)}
                    maxLength={spec.maxLength ?? 160}
                    onChange={(e) => change(spec.key, e.target.value)}
                  />
                )}
              </Field>
            );
          })}
      </div>
    </Dialog>
  );
}
