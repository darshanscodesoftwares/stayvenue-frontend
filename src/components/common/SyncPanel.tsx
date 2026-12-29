import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '@/components/ui/Workspace';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import {
  discard,
  dropped,
  getEntries,
  isEdit,
  isPayment,
  isStatus,
  myEntries,
  subscribeOutbox,
  updateEntry,
  type Entry,
} from '@/services/offline/outbox';
import { bookingStatusLabel } from '@/features/bookings/status';
import type { Booking, BookingStatus } from '@/types/workspace';
import { currency, labelize } from '@/utils/format';
import { sync } from '@/services/offline/sync';
import { SyncTag } from './SyncTag';

export function SyncButton() {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const all = useSyncExternalStore(subscribeOutbox, getEntries);
  const entries = myEntries(all);
  const attention = entries.filter((entry) => entry.state === 'attention');
  const label = attention.length
    ? t('{0} need attention', attention.length)
    : entries.length
      ? t('{0} pending sync', entries.length)
      : t('Synced');
  return (
    <>
      <button
        type="button"
        className={
          'sync-button' +
          (attention.length
            ? ' sync-attention'
            : entries.length
              ? ' sync-pending'
              : '')
        }
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <SyncDialog
          entries={entries}
          others={all.length - entries.length}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function SyncDialog({
  entries,
  others,
  onClose,
}: {
  entries: Entry[];
  others: number;
  onClose: () => void;
}) {
  const t = useTranslation();
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    await sync().finally(() => setPending(false));
  }
  function remove(entry: Entry) {
    const payments = dropped(entry, entries).filter(isPayment).length;
    if (
      window.confirm(
        payments
          ? t(
              'Discard this? {0} payment records that exist only on this device are lost with it.',
              payments,
            )
          : t(
              'Discard this change? It exists only on this device and is lost.',
            ),
      )
    )
      void discard(entry);
  }
  function describe(entry: Entry) {
    const booking = entry.record as Booking;
    if (isPayment(entry))
      return [
        t(entry.body.kind === 'deposit' ? 'Security deposit' : 'Payment'),
        currency(String(entry.body.amount), booking.currency),
        labelize(String(entry.body.method)),
      ].join(' · ');
    if (isStatus(entry))
      return bookingStatusLabel(
        entry.body.status as BookingStatus,
        booking.kind,
      );
    return t(entry.method === 'post' ? 'New' : 'Edit');
  }
  const time = new Intl.DateTimeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <Dialog
      title={t('Changes on this device')}
      onClose={onClose}
      onSubmit={submit}
      submit={t('Sync now')}
      submitDisabled={!entries.length}
      pending={pending}
    >
      {!entries.length && <p>{t('Everything is synced.')}</p>}
      <ul className="sync-list">
        {entries.map((entry) => (
          <li key={entry.seq}>
            <div>
              <strong>
                {'reference' in entry.record
                  ? entry.record.reference + ' · ' + entry.record.customer_name
                  : entry.record.name}
              </strong>{' '}
              <SyncTag state={entry.state} />
              <small>
                {describe(entry)} · {time.format(entry.createdAt)}
              </small>
              {entry.error && <p className="form-error">{t(entry.error)}</p>}
            </div>
            <div className="mini-actions">
              {entry.state === 'attention' &&
                entry.code !== 'BOOKING_CHANGED' && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      void updateEntry({
                        ...entry,
                        state: 'pending',
                        attempts: 0,
                        error: undefined,
                        code: undefined,
                      })
                    }
                  >
                    {t('Try again')}
                  </button>
                )}
              {entry.entity === 'booking' &&
                isEdit(entry) &&
                entry.state === 'attention' &&
                entry.code !== 'BOOKING_CHANGED' && (
                  <Link
                    className="button secondary"
                    to={'/bookings/' + entry.entityId + '/edit'}
                    onClick={onClose}
                  >
                    {t('Fix')}
                  </Link>
                )}
              <button
                type="button"
                className="button secondary"
                onClick={() => remove(entry)}
              >
                {t('Discard')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <p className="notice">
          {t(
            '{0} changes by another user are waiting for their sign-in.',
            others,
          )}
        </p>
      )}
    </Dialog>
  );
}
