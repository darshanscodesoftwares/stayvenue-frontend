import { savedToast } from '@/components/common/savedToast';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import {
  CancellationBadge,
  CancellationTotals,
} from '@/components/tables/CancellationTotals';
import {
  cancellationLocalTime,
  cancellationPolicy,
  cancellationPreview,
  type CancellationCause,
  type CancellationPreview,
} from '@/utils/cancellation';
import { useTranslation } from '@/i18n/useLanguage';
import { displayDate, labelize } from '@/utils/format';
import { FilePlus2, FileText, Pencil, Plus } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import toast from 'react-hot-toast';
import { RecordPayment } from '@/components/forms/RecordPayment';
import {
  FinancialLines,
  FinancialSummary,
} from '@/components/tables/FinancialLines';
import {
  Badge,
  Dialog,
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { PaymentsTable } from '@/features/payments/PaymentsPage';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { api, errorMessage, save } from '@/services/api';
import { demoMode } from '@/services/demoMode';
import { clearDraft } from '@/services/formDrafts';
import {
  getConnection,
  subscribeConnection,
} from '@/services/offline/connection';
import { offlineInvoiceId } from '@/services/offline/invoices';
import { invoiceForBooking } from '@/services/offline/answers';
import { printOnDevice } from '@/services/offline/print';
import type { Booking, BookingStatus, Invoice } from '@/types/workspace';
import { bookingStatusLabel } from './status';

export function BookingDetail() {
  const t = useTranslation();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const result = useQuery<Booking>('/bookings/' + id);
  const { settings } = useWorkspace();
  const { online } = useSyncExternalStore(subscribeConnection, getConnection);
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<'cancel' | 'payment' | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [cause, setCause] = useState<CancellationCause>('guest');
  if (result.loading) return <Loading />;
  if (!result.data)
    return (
      <ErrorState
        message={result.error ?? t('Booking unavailable.')}
        retry={result.reload}
      />
    );
  const booking = result.data;
  const venueOnly = booking.kind === 'venue';
  const actions: Partial<Record<BookingStatus, [string, BookingStatus]>> = {
    pending: [t('Confirm booking'), 'confirmed'],
    confirmed: [venueOnly ? t('Start event') : t('Check in'), 'in_progress'],
    in_progress: [
      venueOnly ? t('Complete event') : t('Check out'),
      'completed',
    ],
  };
  const action =
    booking.sync === 'attention' ? undefined : actions[booking.status];
  const cancellable =
    booking.sync !== 'attention' &&
    ['pending', 'confirmed', 'in_progress'].includes(booking.status);
  const editable =
    ['pending', 'confirmed'].includes(booking.status) && !booking.invoice_id;
  const paymentDue =
    booking.invoice_status === 'issued' && !booking.cancellation
      ? (booking.invoice_balance ?? booking.balance)
      : booking.balance;
  const showAdvance =
    params.get('payment') === 'advance' &&
    booking.status !== 'cancelled' &&
    booking.invoice_status !== 'issued' &&
    Number(paymentDue) > 0;
  const current = dialog ?? (showAdvance ? 'payment' : null);
  function close() {
    setDialog(null);
    setError('');
    if (params.has('payment')) setParams({}, { replace: true });
  }
  let preview: CancellationPreview | undefined;
  let previewError = '';
  if (current === 'cancel' && settings) {
    try {
      preview = cancellationPreview(
        {
          ...booking,
          total:
            booking.invoice_status === 'issued'
              ? (booking.invoice_total ?? booking.total)
              : booking.total,
        },
        cancellationPolicy(
          booking.cancellation_policy ?? settings.cancellation_policy,
        ),
        cause,
        cancellationLocalTime(settings.timezone),
      );
    } catch (error) {
      previewError = errorMessage(error);
    }
  }
  async function updateStatus(status: BookingStatus, reason?: string) {
    setPending(true);
    setError('');
    try {
      const saved = await save<Booking>(
        '/bookings/' + booking.id + '/status',
        {
          status,
          reason,
          ...(status === 'cancelled'
            ? { cause, expected_total: preview?.total }
            : {}),
        },
        'post',
        status === 'cancelled' ? booking : undefined,
      );
      if (status === 'cancelled') clearDraft('cancel-booking:' + booking.id);
      close();
      result.reload();
      savedToast(
        saved,
        status === 'cancelled'
          ? t('Booking cancelled')
          : status === 'confirmed'
            ? t('Booking confirmed')
            : bookingStatusLabel(status, booking.kind),
      );
    } catch (cause) {
      if (status === 'cancelled') setError(errorMessage(cause));
      else toast.error(t(errorMessage(cause)));
    } finally {
      setPending(false);
    }
  }
  function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) return;
    void updateStatus(
      'cancelled',
      String(new FormData(event.currentTarget).get('reason')),
    );
  }
  async function invoice() {
    setPending(true);
    try {
      const draft = await save<Invoice>('/invoices/from-booking', {
        booking_id: booking.id,
      });
      navigate(
        '/invoices/' + (draft.sync ? offlineInvoiceId(booking.id) : draft.id),
      );
      toast.success(
        draft.sync
          ? t('Saved on this device. It will sync when the server is reached.')
          : t('Invoice draft ready'),
      );
    } catch (cause) {
      toast.error(t(errorMessage(cause)));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <PageTitle
        title={booking.reference}
        back="/bookings"
        description={t(
          '{0} · {1} booking',
          booking.customer_name,
          labelize(booking.kind),
        )}
        actions={
          <>
            {editable && (
              <Link
                className="button secondary"
                to={'/bookings/' + booking.id + '/edit'}
              >
                <Pencil size={16} /> {t('Edit booking')}
              </Link>
            )}
            {booking.sync !== 'attention' &&
              booking.kind !== 'lodging' &&
              booking.status !== 'cancelled' &&
              booking.invoice_status !== 'issued' &&
              !demoMode && (
                <a
                  className="button secondary"
                  href={api.getUri({ url: '/invoices/proforma/' + booking.id })}
                  onClick={(event) => {
                    if (online && !booking.sync) return;
                    event.preventDefault();
                    printOnDevice(invoiceForBooking(booking.id), true).catch(
                      (cause: unknown) => toast.error(t(errorMessage(cause))),
                    );
                  }}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={16} /> {t('Proforma')}
                </a>
              )}
            {booking.invoice_id ? (
              <Link
                className="button secondary"
                to={'/invoices/' + booking.invoice_id}
              >
                {t('View invoice')}
              </Link>
            ) : (
              booking.sync !== 'attention' &&
              (booking.status !== 'cancelled' ||
                Number(booking.cancellation?.total) > 0) && (
                <button
                  className="button secondary"
                  disabled={pending}
                  onClick={() => void invoice()}
                >
                  <FilePlus2 size={17} /> {t('Create invoice')}
                </button>
              )
            )}
            {action && (
              <button
                className="button primary"
                disabled={pending}
                onClick={() => void updateStatus(action[1])}
              >
                {action[0]}
              </button>
            )}
          </>
        }
      />
      {booking.sync && (
        <p className="notice mb-3" role="status">
          <SyncTag state={booking.sync} />{' '}
          {t(
            booking.sync === 'pending' && !booking.unsent_details
              ? 'This device still has to send changes to this booking. Receipt numbers appear once they sync.'
              : booking.sync === 'pending'
                ? 'This device still has to send this booking. The room is not guaranteed until it syncs, and the totals are estimates.'
                : 'The server did not accept the change. Open the sync list in the header to fix or discard it.',
          )}
        </p>
      )}
      <div className="details-grid">
        <div className="details-column">
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Reserved resources & services')}</h2>
              <Badge
                value={booking.status}
                label={bookingStatusLabel(
                  booking.status,
                  booking.kind,
                  booking.cancellation,
                )}
              />
            </div>
            <FinancialLines
              items={booking.items}
              code={booking.currency}
              withDates
            />
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Payments')}</h2>
              {(booking.cancellation ||
                (booking.status !== 'cancelled' &&
                  booking.invoice_status !== 'issued')) &&
                Number(paymentDue) > 0 && (
                  <button
                    className="button primary"
                    onClick={() => setDialog('payment')}
                    disabled={!settings}
                  >
                    <Plus size={16} />{' '}
                    {t(
                      booking.cancellation
                        ? 'Record payment'
                        : 'Record advance',
                    )}
                  </button>
                )}
            </div>
            <PaymentsTable
              items={booking.payments}
              afterChange={result.reload}
            />
          </section>
        </div>
        <div className="details-column">
          <section
            className={
              booking.cancellation ? 'panel cancellation-panel' : 'panel'
            }
          >
            <div className="panel-heading">
              <h2>
                {t(
                  booking.cancellation
                    ? 'Cancellation settlement'
                    : 'Booking totals',
                )}
              </h2>
              {booking.cancellation ? (
                <CancellationBadge
                  total={booking.cancellation.total}
                  paid={Number(booking.paid)}
                />
              ) : (
                <Badge value={booking.payment_status} />
              )}
            </div>
            <div className="panel-body">
              {booking.cancellation ? (
                <CancellationTotals
                  review={booking.cancellation}
                  paid={Number(booking.paid)}
                  code={booking.currency}
                />
              ) : (
                <FinancialSummary data={booking} />
              )}
              {!booking.cancellation &&
                booking.invoice_status === 'issued' &&
                Number(paymentDue) !== Number(booking.balance) && (
                  <p className="notice mt-3">
                    {t('The issued invoice uses adjusted charges.')}{' '}
                    <Link
                      className="record-link"
                      to={'/invoices/' + booking.invoice_id}
                    >
                      {t('View the final invoice balance')}
                    </Link>
                    .
                  </p>
                )}
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Booking details')}</h2>
            </div>
            <div className="panel-body">
              <dl className="summary-list">
                <div>
                  <dt>{t('Customer')}</dt>
                  <dd>
                    <Link
                      className="record-link"
                      to={'/customers/' + booking.customer_id}
                    >
                      {booking.customer_name}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt>
                    {booking.kind === 'combined'
                      ? t('Event guests')
                      : t('Guests')}
                  </dt>
                  <dd>{booking.guests}</dd>
                </div>
                {booking.lodging_guests !== null &&
                  booking.lodging_guests !== undefined && (
                    <div>
                      <dt>{t('Lodging guests')}</dt>
                      <dd>{booking.lodging_guests}</dd>
                    </div>
                  )}
                <div>
                  <dt>{t('Starts')}</dt>
                  <dd>{displayDate(booking.starts_local)}</dd>
                </div>
                <div>
                  <dt>{t('Ends')}</dt>
                  <dd>{displayDate(booking.ends_local)}</dd>
                </div>
                {booking.event_name && (
                  <div>
                    <dt>{t('Event')}</dt>
                    <dd>{booking.event_name}</dd>
                  </div>
                )}
                {booking.event_type && (
                  <div>
                    <dt>{t('Event type')}</dt>
                    <dd>{booking.event_type}</dd>
                  </div>
                )}
                {booking.notes && (
                  <div>
                    <dt>{t('Notes')}</dt>
                    <dd>{booking.notes}</dd>
                  </div>
                )}
                {booking.cancelled_reason && (
                  <div className="cancellation-reason">
                    <dt>{t('Cancellation reason')}</dt>
                    <dd>{booking.cancelled_reason}</dd>
                  </div>
                )}
              </dl>
              <div className="mini-actions mt-4">
                {cancellable && (
                  <button
                    className="button secondary"
                    disabled={pending}
                    onClick={() => setDialog('cancel')}
                  >
                    {t('Cancel booking')}
                  </button>
                )}
                <DeleteButton
                  path={'/bookings/' + booking.id}
                  record={booking}
                  name={booking.reference}
                  label="Delete booking"
                  note="Any draft invoice for it is deleted too. To keep a record of it, cancel the booking instead."
                  onDeleted={() => navigate('/bookings', { replace: true })}
                />
              </div>
            </div>
          </section>
        </div>
      </div>
      {current === 'payment' && settings && (
        <RecordPayment
          key={current}
          parentId={booking.id}
          parentType="booking"
          payments={booking.payments}
          amountDue={paymentDue}
          code={booking.currency}
          methods={settings.payment_methods}
          onClose={close}
          onSaved={() => {
            close();
            result.reload();
          }}
        />
      )}
      {current === 'cancel' && (
        <Dialog
          draftKey={'cancel-booking:' + booking.id}
          title={t('Review cancellation')}
          onClose={close}
          onSubmit={cancel}
          submit={
            booking.status === 'in_progress'
              ? 'Confirm early checkout'
              : t('Cancel booking')
          }
          submitDisabled={!preview}
          sample={{ reason: 'Sample booking cancellation.' }}
          pending={pending}
          error={error}
        >
          {
            <>
              <Field label="Who cancelled?">
                <select
                  value={cause}
                  onChange={(event) => {
                    setCause(event.target.value as CancellationCause);
                    setError('');
                  }}
                >
                  <option value="guest">Guest</option>
                  <option value="property">SRC</option>
                  <option value="no-show">Guest did not arrive</option>
                </select>
              </Field>
              {previewError && (
                <p className="form-error" role="alert">
                  {previewError}
                </p>
              )}
              {preview && (
                <CancellationTotals
                  review={preview}
                  paid={Number(booking.paid)}
                  code={booking.currency}
                />
              )}
              {booking.invoice_status === 'issued' && (
                <p className="notice">
                  The issued invoice stays in the billing history. Use the
                  booking to settle the revised amount.
                </p>
              )}
            </>
          }
          <p>
            {t(
              'Cancelling releases the rooms and venues for other bookings. Record refunds separately for any money already received.',
            )}
          </p>
          <Field label={t('Cancellation reason')}>
            <input name="reason" required maxLength={160} />
          </Field>
        </Dialog>
      )}
    </>
  );
}
