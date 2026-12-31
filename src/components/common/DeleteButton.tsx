import { savedToast } from '@/components/common/savedToast';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Dialog } from '@/components/ui/Workspace';
import { useAppSelector } from '@/hooks/store';
import { useTranslation } from '@/i18n/useLanguage';
import { errorMessage, remove } from '@/services/api';
import { demoMode } from '@/services/demoMode';

/** Asks first, then deletes a record. Only administrators see it. */
export function DeleteButton({
  path,
  record,
  name,
  note,
  label,
  onDeleted,
}: {
  path: string;
  /** The record as shown, so newer changes by others are noticed. */
  record: object;
  name: string;
  /** What else is deleted with it. */
  note?: string;
  /** Shows a full button with this text instead of the bin icon. */
  label?: string;
  onDeleted: () => void;
}) {
  const t = useTranslation();
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!admin || demoMode) return null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await remove(path, record);
      savedToast(
        result,
        t('{0} deleted', name),
        t(
          '{0} deleted on this device. It will sync when the server is reached.',
          name,
        ),
      );
      setAsking(false);
      onDeleted();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={label ? 'button secondary' : 'icon-button'}
        aria-label={label ? undefined : t('Delete {0}', name)}
        onClick={() => {
          setError('');
          setAsking(true);
        }}
      >
        <Trash2 size={16} /> {label && t(label)}
      </button>
      {asking && (
        <Dialog
          title={t('Delete {0}?', name)}
          onClose={() => setAsking(false)}
          onSubmit={submit}
          submit="Yes, delete"
          danger
          pending={pending}
          error={error}
        >
          <p>
            {t('Are you sure you want to delete this? It cannot be undone.')}
          </p>
          {note && <p className="notice">{t(note)}</p>}
        </Dialog>
      )}
    </>
  );
}
