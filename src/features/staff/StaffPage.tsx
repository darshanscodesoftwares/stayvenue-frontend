import { DataTable } from '@/components/tables/DataTable';
import { savedToast } from '@/components/common/savedToast';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import { useTranslation } from '@/i18n/useLanguage';
import { sampleReference } from '@/utils/sampleData';
import { labelize } from '@/utils/format';
import { Pencil, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  Badge,
  Dialog,
  Empty,
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import type { Account } from '@/features/auth/session';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { errorMessage, save } from '@/services/api';
import { clearDraft } from '@/services/formDrafts';

export function StaffPage() {
  const t = useTranslation();
  const current = useAppSelector((state) => state.session.account);
  const [q, setQ] = useState('');
  const [editor, setEditor] = useState<Account | 'create' | null>(null);
  const data = useQuery<Account[]>('/staff');
  const items =
    data.data?.filter((person) =>
      (person.name + ' ' + person.email + ' ' + person.role)
        .toLowerCase()
        .includes(q.toLowerCase()),
    ) ?? [];
  return (
    <>
      <PageTitle
        title={t('Staff')}
        description={t(
          'Manage administrator and staff access to the workspace.',
        )}
        actions={
          <button
            className="button primary"
            onClick={() => setEditor('create')}
          >
            <Plus size={17} /> {t('Add staff')}
          </button>
        }
      />
      <section className="panel">
        <div className="toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search staff')}
              placeholder={t('Name, email or role')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState message={data.error} retry={data.reload} />
        ) : items.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Name')}</th>
                  <th>{t('Email')}</th>
                  <th>{t('Role')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((person) => (
                  <tr key={person.id}>
                    <td>
                      <strong>{person.name}</strong>
                      {person.sync && <SyncTag state={person.sync} />}
                      {person.id === current?.id && (
                        <small> {t('· You')}</small>
                      )}
                    </td>
                    <td>{person.email}</td>
                    <td>{labelize(person.role)}</td>
                    <td>
                      <Badge value={person.active ? 'active' : 'inactive'} />
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        aria-label={t('Edit {0}', person.name)}
                        onClick={() => setEditor(person)}
                      >
                        <Pencil size={16} />
                      </button>
                      {person.id !== current?.id && (
                        <DeleteButton
                          path={'/staff/' + person.id}
                          record={person}
                          name={person.name}
                          note="They are signed out and can no longer sign in."
                          onDeleted={data.reload}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty title={t('No matching accounts')} />
        )}
      </section>
      {editor && (
        <StaffEditor
          user={editor === 'create' ? null : editor}
          self={editor !== 'create' && editor.id === current?.id}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            data.reload();
          }}
        />
      )}
    </>
  );
}
function StaffEditor({
  user,
  self,
  onClose,
  onSaved,
}: {
  user: Account | null;
  self: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const [opened] = useState(user ?? undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const value = {
      name: form.get('name'),
      email: form.get('email'),
      password: form.get('password') || undefined,
      role: self ? 'admin' : form.get('role'),
      active: self || form.get('active') === 'on',
    };
    try {
      const saved = await save(
        '/staff' + (user ? '/' + user.id : ''),
        value,
        user ? 'patch' : 'post',
        opened,
      );
      if (!user) clearDraft('new-staff');
      savedToast(saved, t('Account saved'));
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      draftKey={user ? undefined : 'new-staff'}
      title={user ? t('Edit account') : t('Add staff account')}
      onClose={onClose}
      onSubmit={submit}
      submit={t('Save account')}
      pending={pending}
      sample={(): Record<string, string> =>
        user
          ? { name: 'Sample Staff Member' }
          : {
              name: 'Sample Staff Member',
              email: `${sampleReference().toLowerCase()}@example.test`,
              role: 'staff',
              password: 'Sample-' + crypto.randomUUID(),
            }
      }
      error={error}
    >
      <div className="input-grid">
        <Field label={t('Full name')}>
          <input
            name="name"
            required
            defaultValue={user?.name}
            maxLength={160}
          />
        </Field>
        <Field label={t('Email')}>
          <input
            type="email"
            name="email"
            required
            defaultValue={user?.email}
          />
        </Field>
        <Field label={t('Role')}>
          <select
            name="role"
            disabled={self}
            defaultValue={user?.role ?? 'staff'}
          >
            <option value="staff">{t('Staff')}</option>
            <option value="admin">{t('Administrator')}</option>
          </select>
        </Field>
        <Field
          label={user ? t('New password (optional)') : t('Password')}
          hint={t('At least 12 characters.')}
        >
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required={!user}
          />
        </Field>
        {user && (
          <label className="checkbox-field">
            <input
              name="active"
              type="checkbox"
              defaultChecked={user.active}
              disabled={self}
            />{' '}
            {t('Account active')}
          </label>
        )}
      </div>
      {user && (
        <p className="notice">
          {t(
            'Changing a password, changing a role, or deactivating an account signs that user out.',
          )}
        </p>
      )}
    </Dialog>
  );
}
