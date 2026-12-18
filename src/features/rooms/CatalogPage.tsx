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
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import type { Page, RecordData } from '@/types/workspace';

type FieldSpec = {
  key: string;
  label: string;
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
const configurations = {
  customers: {
    title: 'Customers',
    singular: 'customer',
    description:
      'Manage guest details and view booking, invoice, and payment history.',
    fields: [
      { key: 'name', label: 'Full name', required: true },
      { key: 'mobile', label: 'Mobile number', maxLength: 35 },
      { key: 'email', label: 'Email address', type: 'email' },
      {
        key: 'identity_reference',
        label: 'Identity reference (optional)',
        maxLength: 80,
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
      { key: 'number', label: 'Room number', required: true },
      {
        key: 'category_id',
        label: 'Room category',
        type: 'select',
        required: true,
      },
      price,
      capacity,
      { key: 'floor', label: 'Floor' },
      status,
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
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
      ...basic,
      { ...capacity, label: 'Maximum capacity' },
      price,
      {
        key: 'pricing_type',
        label: 'Pricing type',
        type: 'select',
        options: ['hourly', 'session', 'full_day', 'custom'],
      },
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
  number: 'Room',
  category_name: 'Category',
  default_price: 'Default rate',
  capacity: 'Capacity',
  expense_day: 'Date',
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
  const canCreate = admin || entity === 'customers' || entity === 'expenses';
  const canEdit = canCreate || entity === 'rooms';
  const data = useQuery<Page<RecordData>>(query('/' + entity, filters));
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
                    <th key={key}>
                      {titles[key] ? t(titles[key]) : labelize(key)}
                    </th>
                  ))}
                  {canEdit && <th>{t('Actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {data.data.items.map((record) => (
                  <tr key={record.id}>
                    {visibleColumns.map((key, index) => (
                      <td key={key}>
                        {index === 0 && entity === 'customers' ? (
                          <Link
                            className="record-link"
                            to={'/customers/' + record.id}
                          >
                            {String(record[key])}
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
                          aria-label={t(
                            'Edit {0} {1}',
                            t(config.singular),
                            record.name ?? record.number ?? record.description,
                          )}
                          onClick={() => setEditor(record)}
                        >
                          <Pencil size={16} />
                        </button>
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
  const specs: FieldSpec[] = staffRoom ? [status] : config.fields;
  const category = useQuery<Page<RecordData>>(
    entity === 'rooms' && !staffRoom ? '/room-categories?limit=100' : null,
  );
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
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
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [createdCategory, setCreatedCategory] = useState<RecordData>();
  const categories = category.data?.items ?? [];
  const roomCategories =
    createdCategory &&
    !categories.some((item) => item.id === createdCategory.id)
      ? [...categories, createdCategory]
      : categories;
  const activeCategories = roomCategories.filter((item) => item.active);
  const needsRoomCategory =
    entity === 'rooms' &&
    !staffRoom &&
    !category.loading &&
    !category.error &&
    activeCategories.length === 0;
  const change = (key: string, value: string | boolean) => {
    if (key === 'category_id' && !record) {
      const selected = roomCategories.find((item) => item.id === value);
      setValues({
        ...values,
        [key]: value,
        default_price: String(selected?.default_price ?? '0'),
        capacity: String(selected?.capacity ?? '1'),
      });
    } else setValues({ ...values, [key]: value });
  };
  function fillSample() {
    setError('');
    const reference = sampleReference();
    const roomCategory =
      activeCategories.find((item) => item.id === values.category_id) ??
      activeCategories[0];
    const examples: Record<Entity, Record<string, string | boolean>> = {
      customers: {
        name: record ? String(values.name) : 'Sample Customer',
        email: record
          ? String(values.email)
          : `${reference.toLowerCase()}@example.test`,
        mobile: '0000000101',
        address: '100 Example Road',
        identity_reference: '',
        notes: 'Sample customer for testing.',
      },
      rooms: {
        number: record ? String(values.number) : reference,
        category_id: roomCategory?.id ?? String(values.category_id || ''),
        default_price: String(roomCategory?.default_price ?? '1800'),
        capacity: String(roomCategory?.capacity ?? '2'),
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
  async function createSampleCategory() {
    setCreatingCategory(true);
    setError('');
    try {
      const created = await save<RecordData>('/room-categories', {
        ...sampleCategoryDefaults,
        name: `Sample Deluxe ${sampleReference()}`,
      });
      setCreatedCategory(created);
      setValues((current) => ({
        ...current,
        category_id: created.id,
        ...(!record && {
          default_price: String(created.default_price),
          capacity: String(created.capacity),
        }),
      }));
      toast.success('Sample category created and selected');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setCreatingCategory(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (creatingCategory) return;
    setPending(true);
    setError('');
    try {
      await save(
        '/' + entity + (record ? '/' + record.id : ''),
        values,
        record ? 'put' : 'post',
      );
      toast.success(
        t(record ? '{0} updated' : '{0} created', labelize(config.singular)),
      );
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
      pending={pending || creatingCategory}
      sample={category.loading ? undefined : fillSample}
      error={error}
    >
      {category.error && (
        <ErrorState message={category.error} retry={category.reload} />
      )}
      {needsRoomCategory && (
        <div className="notice flex flex-wrap items-center justify-between gap-2">
          <span>{t('No active room categories yet.')}</span>
          {import.meta.env.DEV ? (
            <button
              className="button secondary"
              type="button"
              disabled={pending || creatingCategory}
              onClick={() => void createSampleCategory()}
            >
              {creatingCategory
                ? t('Creating category…')
                : t('Create sample category')}
            </button>
          ) : (
            <Link
              className="text-button"
              to={simpleSetup ? '/setup/room-categories' : '/room-categories'}
            >
              {t('Manage room categories')}
            </Link>
          )}
        </div>
      )}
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
                    {spec.key === 'category_id' ? (
                      <>
                        <option value="">{t('Select category')}</option>
                        {roomCategories.map((entry) => (
                          <option value={entry.id} key={entry.id}>
                            {String(entry.name)}
                            {entry.active ? '' : ' ' + t('(inactive)')}
                          </option>
                        ))}
                      </>
                    ) : (
                      (spec.key === 'method'
                        ? (paymentMethods ?? spec.options)
                        : spec.options
                      )?.map((entry) => (
                        <option key={entry} value={entry}>
                          {labelize(entry)}
                        </option>
                      ))
                    )}
                  </select>
                ) : spec.type === 'textarea' ? (
                  <textarea
                    value={String(value)}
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
