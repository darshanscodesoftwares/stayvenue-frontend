import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '@/components/ui/Workspace';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import {
  discard,
  dropped,
  getEntries,
  isBill,
  isCreate,
  isDelete,
  isEdit,
  isInvoice,
  isPayment,
  isRefund,
  isStatus,
  myEntries,
  subscribeOutbox,
  updateEntry,
  type Entry,
} from '@/services/offline/outbox';
import { bookingStatusLabel } from '@/features/bookings/status';
import type { Booking, BookingStatus } from '@/types/workspace';
import { currency, labelize } from '@/utils/format';
import { isIssue } from '@/services/offline/invoices';
import { sync } from '@/services/offline/sync';
import { isClash } from '@/services/offline/clash';
import { ClashReview } from './ClashReview';
import { SyncTag } from './SyncTag';

export function SyncButton() {
  const t = useTranslation();
  // 'asked' when it opened by itself, because something needs a decision.
  const [open, setOpen] = useState<false | 'opened' | 'asked'>(false);
  const [asked, setAsked] = useState('');
  const all = useSyncExternalStore(subscribeOutbox, getEntries);
  const entries = myEntries(all);
  const attention = entries.filter((entry) => entry.state === 'attention');
  const asking = attention.map(({ id }) => id).join();
  if (asking !== asked) {
    setAsked(asking);
    if (attention.some(({ id }) => !asked.includes(id))) {
      if (document.visibilityState === 'visible')
        setOpen((now) => now || 'asked');
    } else if (!asking && open === 'asked') setOpen(false);
  }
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
        onClick={() => setOpen('opened')}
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

function nameOf({ name, reference, customer_name }: Entry['record']) {
  return [name ?? reference, customer_name].filter(Boolean).join(' · ');
}
// Two different forms save under these addresses.
const forms: Record<string, string> = {
  '/settings': 'Business details',
  '/settings/cancellation-policy': 'Cancellation fees',
};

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
    const gone = dropped(entry, entries);
    const payments = gone.filter(isPayment).length;
    // The buttons under a comparison already say what they do.
    const decided = isClash(entry) && gone.length === 1;
    if (
      decided ||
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
    const booking = entry.record as unknown as Booking;
    const amount = () => currency(String(entry.body.amount), booking.currency);
    if (isPayment(entry))
      return [
        t(entry.body.kind === 'deposit' ? 'Security deposit' : 'Payment'),
        amount(),
        labelize(String(entry.body.method)),
      ].join(' · ');
    if (isRefund(entry)) return t('Refund') + ' · ' + amount();
    if (isDelete(entry))
      return t(
        entry.path.startsWith('/payments') ? 'Delete payment' : 'Delete',
      );
    if (isBill(entry))
      return t('Create bill') + ' · ' + String(entry.body.month);
    if (isStatus(entry))
      return bookingStatusLabel(
        entry.body.status as BookingStatus,
        booking.kind,
      );
    if (isInvoice(entry))
      return t(
        isIssue(entry)
          ? 'Issue invoice'
          : entry.path.endsWith('/cancel')
            ? 'Cancel invoice'
            : entry.method === 'put'
              ? 'Edit draft'
              : 'Create invoice',
      );
    return t(forms[entry.path] ?? (isCreate(entry) ? 'New' : 'Edit'));
  }
  const time = new Intl.DateTimeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <Dialog
      title={t(
        entries.some((entry) => entry.state === 'attention')
          ? 'Please check before this is saved'
          : 'Changes on this device',
      )}
      onClose={onClose}
      onSubmit={submit}
      submit={t('Sync now')}
      submitDisabled={!entries.some((entry) => entry.state === 'pending')}
      pending={pending}
    >
      {!entries.length && <p>{t('Everything is synced.')}</p>}
      <ul className="sync-list">
        {entries.map((entry) => (
          <li key={entry.seq}>
            <div>
              <strong>{nameOf(entry.record)}</strong>{' '}
              <SyncTag state={entry.state} />
              <small>
                {describe(entry)} · {time.format(entry.createdAt)}
              </small>
              {entry.error && <p className="form-error">{t(entry.error)}</p>}
            </div>
            {entry.state === 'attention' && (
              <ClashReview entry={entry} onDiscard={remove} />
            )}
            <div className="mini-actions">
              {entry.state === 'attention' &&
                !isClash(entry) &&
                entry.code !== 'NOT_FOUND' && (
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
                !isClash(entry) && (
                  <Link
                    className="button secondary"
                    to={'/bookings/' + entry.entityId + '/edit'}
                    onClick={onClose}
                  >
                    {t('Fix')}
                  </Link>
                )}
              {!(entry.state === 'attention' && isClash(entry)) && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => remove(entry)}
                >
                  {t('Discard')}
                </button>
              )}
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
