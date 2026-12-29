import { useTranslation } from '@/i18n/useLanguage';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Dialog, ErrorState, Field } from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { errorMessage, query, save } from '@/services/api';
import { clearDraft } from '@/services/formDrafts';
import { sampleCustomer, sampleReference } from '@/utils/sampleData';
import type { Customer, CustomerKind, Page } from '@/types/workspace';

type CustomerDraft = Pick<Customer, 'name' | 'email'>;

const wording = {
  customer: {
    label: 'Customer',
    search: 'Search customers',
    find: 'Find a customer',
    add: 'Add customer',
    loading: 'Loading customers…',
    select: 'Select customer',
    created: 'Customer created',
    draftKey: 'add-customer',
  },
  tenant: {
    label: 'Tenant',
    search: 'Search tenants',
    find: 'Find a tenant',
    add: 'Add tenant',
    loading: 'Loading tenants…',
    select: 'Select tenant',
    created: 'Tenant created',
    draftKey: 'add-tenant',
  },
};

export function CustomerPicker({
  kind = 'customer',
  value,
  onChange,
  disabled = false,
  selected,
  draft,
  onDismissDraft,
}: {
  kind?: CustomerKind;
  value: string;
  onChange: (customer: Customer) => void;
  disabled?: boolean;
  selected?: Customer;
  draft?: CustomerDraft;
  onDismissDraft?: () => void;
}) {
  const t = useTranslation();
  const words = wording[kind];
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [latest, setLatest] = useState<Customer>();
  const options = useQuery<Page<Customer>>(
    query('/customers', { kind, q: search, limit: 50 }),
  );
  const customers = [...(options.data?.items ?? [])];
  const current = (latest?.id === value ? latest : undefined) ?? selected;
  if (current && !customers.some((entry) => entry.id === current.id))
    customers.unshift(current);
  function closeCustomerForm() {
    setAdding(false);
    onDismissDraft?.();
  }
  return (
    <div className="form-stack">
      {!disabled && (
        <div className="mini-actions">
          <label className="search-field">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t(words.search)}
              placeholder={t(words.find)}
            />
          </label>
          <button
            className="button secondary"
            type="button"
            onClick={() => setAdding(true)}
          >
            <Plus size={16} /> {t(words.add)}
          </button>
        </div>
      )}
      <Field label={t(words.label)}>
        <select
          required
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const match = customers.find(
              (entry) => entry.id === event.target.value,
            );
            if (match) {
              setLatest(match);
              onChange(match);
            }
          }}
        >
          <option value="">
            {options.loading ? t(words.loading) : t(words.select)}
          </option>
          {customers.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
              {entry.mobile ? ' · ' + entry.mobile : ''}
              {entry.sync ? ' · ' + t('Pending sync') : ''}
            </option>
          ))}
        </select>
      </Field>
      {options.error && (
        <ErrorState message={options.error} retry={options.reload} />
      )}
      {(adding || draft) && (
        <AddCustomer
          kind={kind}
          draft={draft}
          onClose={closeCustomerForm}
          onSaved={(customer) => {
            setLatest(customer);
            onChange(customer);
            closeCustomerForm();
            options.reload();
          }}
        />
      )}
    </div>
  );
}

function AddCustomer({
  kind,
  draft,
  onClose,
  onSaved,
}: {
  kind: CustomerKind;
  draft?: CustomerDraft;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
}) {
  const t = useTranslation();
  const words = wording[kind];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    setPending(true);
    setError('');
    const input = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      kind,
    };
    try {
      const customer = await save<Customer>('/customers', input);
      clearDraft(words.draftKey);
      toast.success(
        customer.sync
          ? t('Saved on this device. It will sync when the server is reached.')
          : t(words.created),
      );
      onSaved(customer);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      title={t(words.add)}
      draftKey={draft ? undefined : words.draftKey}
      onClose={onClose}
      onSubmit={submit}
      pending={pending}
      error={error}
      sample={() => ({
        ...(draft ?? {
          name: sampleCustomer.name,
          email: `${sampleReference().toLowerCase()}@example.test`,
        }),
        mobile: '0000000101',
        address: '100 Example Road',
        notes: 'Sample customer for testing.',
      })}
    >
      <div className="input-grid">
        <Field
          label={t(kind === 'tenant' ? 'Tenant or business name' : 'Full name')}
        >
          <input
            name="name"
            required
            maxLength={160}
            defaultValue={draft?.name}
          />
        </Field>
        <Field label={t('Mobile number')}>
          <input name="mobile" type="tel" maxLength={35} />
        </Field>
        <Field label={t('Email (optional)')}>
          <input name="email" type="email" defaultValue={draft?.email} />
        </Field>
        <Field
          label={t(
            kind === 'tenant' ? 'GSTIN' : 'GSTIN (for business customers)',
          )}
        >
          <input
            name="gstin"
            maxLength={15}
            placeholder={t('e.g. 33ABCDE1234F1Z5')}
          />
        </Field>
        <Field label={t('Address')} wide>
          <textarea name="address" maxLength={2000} />
        </Field>
        <Field label={t('Notes')} wide>
          <textarea name="notes" maxLength={2000} />
        </Field>
      </div>
    </Dialog>
  );
}
