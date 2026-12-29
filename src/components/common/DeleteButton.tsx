import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Dialog } from '@/components/ui/Workspace';
import { useAppSelector } from '@/hooks/store';
import { useTranslation } from '@/i18n/useLanguage';
import { errorMessage, remove } from '@/services/api';
import { demoMode } from '@/services/demoMode';
import { prefetch } from '@/services/offline/prefetch';

/** Asks first, then deletes a record. Only administrators see it. */
export function DeleteButton({
  path,
  name,
  note,
  label,
  onDeleted,
}: {
  path: string;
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
      await remove(path);
      toast.success(t('{0} deleted', name));
      setAsking(false);
      onDeleted();
      // The copy kept for offline use should not show it either.
      void prefetch(true);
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
