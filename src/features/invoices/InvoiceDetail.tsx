import { DeleteButton } from '@/components/common/DeleteButton';
import {
  CancellationBadge,
  CancellationTotals,
} from '@/components/tables/CancellationTotals';
import { SyncTag } from '@/components/common/SyncTag';
import { demoMode } from '@/services/demoMode';
import {
  getConnection,
  subscribeConnection,
} from '@/services/offline/connection';
import { printOnDevice } from '@/services/offline/print';
import { printDemoInvoice } from '@/services/demoPrint';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, rentalPeriod } from '@/utils/format';
import { Download, FileText, Pencil, Plus, Printer } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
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
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { api, download, errorMessage, save } from '@/services/api';
import { clearDraft } from '@/services/formDrafts';
import type { Invoice } from '@/types/workspace';

export function InvoiceDetail() {
  const t = useTranslation();
  const { id } = useParams();
  const { settings } = useWorkspace();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const result = useQuery<Invoice>('/invoices/' + id);
  const { online } = useSyncExternalStore(subscribeConnection, getConnection);
  const [dialog, setDialog] = useState<'payment' | 'cancel' | 'issue' | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (result.loading) return <Loading />;
  if (!result.data)
    return (
      <ErrorState
        message={result.error ?? t('Invoice unavailable.')}
        retry={result.reload}
      />
    );
  const invoice = result.data;
  // Made on this device; the server does not have it yet.
  const unsent = invoice.id.startsWith('offline-');
  // The server makes the PDF, so without it the browser prints instead.
  const onDevice = !demoMode && (!online || Boolean(invoice.sync));
  function printHere(event: MouseEvent, proforma = false) {
    if (!onDevice) return;
    event.preventDefault();
    printOnDevice(invoice, proforma).catch((cause: unknown) =>
      toast.error(t(errorMessage(cause))),
    );
  }
  const list = invoice.rental ? '/rental-invoices' : '/invoices';
  // Keeps the right menu item highlighted, whichever link was followed.
  // An invoice made offline also gets its real address once it has synced.
  if (!pathname.startsWith(list + '/') || invoice.id !== id)
    return <Navigate to={`${list}/${invoice.id}`} replace />;
  function close() {
    setError('');
    setDialog(null);
  }
  async function action(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const cancel = dialog === 'cancel';
    const input = cancel
      ? Object.fromEntries(new FormData(event.currentTarget))
      : {
          booking_id: invoice.booking_id ?? undefined,
          expected_total: Number(invoice.total).toFixed(2),
          ...(unsent ? { issue: true } : {}),
        };
    try {
      const saved = await save<Invoice>(
        unsent && !cancel
          ? '/invoices/from-booking'
          : '/invoices/' + invoice.id + (cancel ? '/cancel' : '/issue'),
        input,
      );
      if (cancel) clearDraft('cancel-invoice:' + invoice.id);
      toast.success(
        saved.sync
          ? t(
              cancel
                ? 'Saved on this device. It will sync when the server is reached.'
                : 'Saved on this device. The invoice number comes when it syncs.',
            )
          : cancel
            ? t('Invoice cancelled')
            : t('Invoice issued'),
      );
      close();
      result.reload();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  const pdfPath = '/invoices/' + invoice.id + '/pdf';
  async function downloadInvoice() {
    setPending(true);
    try {
      if (demoMode) {
        printDemoInvoice(invoice);
        return;
      }
      await download(pdfPath, (invoice.number ?? 'draft-invoice') + '.pdf');
    } catch (cause) {
      toast.error(t(errorMessage(cause)));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageTitle
        title={
          invoice.number ??
          t(invoice.status === 'issued' ? 'Number after sync' : 'Draft invoice')
        }
        back={list}
        description={`${invoice.customer.name} · ${displayDate(invoice.invoice_day)}`}
        actions={
          <>
            {invoice.cancellation && (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  try {
                    printDemoInvoice(invoice, 'cancellation');
                  } catch (cause) {
                    toast.error(t(errorMessage(cause)));
                  }
                }}
              >
                <Printer size={16} /> {t('Print cancellation statement')}
              </button>
            )}
            {invoice.status === 'draft' && (
              <Link
                className="button secondary"
                to={`${list}/${invoice.id}/edit`}
              >
                <Pencil size={16} /> {t('Edit draft')}
              </Link>
            )}
            {!onDevice && (
              <button
                className="button secondary"
                disabled={pending}
                onClick={() => void downloadInvoice()}
              >
                <Download size={16} /> PDF
              </button>
            )}
            {demoMode ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => printDemoInvoice(invoice)}
              >
                <Printer size={16} /> {t('Print')}
              </button>
            ) : (
              <a
                className="button secondary"
                href={api.getUri({ url: pdfPath, params: { inline: true } })}
                onClick={(event) => printHere(event)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer size={16} /> {t('Print')}
              </a>
            )}
            {invoice.status === 'draft' &&
              !invoice.cancellation &&
              (invoice.rental ||
                invoice.items.some((item) => item.kind === 'venue')) &&
              !demoMode && (
                <a
                  className="button secondary"
                  href={api.getUri({
                    url: pdfPath,
                    params: { inline: true, proforma: true },
                  })}
                  onClick={(event) => printHere(event, true)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={16} /> {t('Proforma')}
                </a>
              )}
            {invoice.status === 'draft' && (
              <button
                className="button primary"
                disabled={pending}
                onClick={() => setDialog('issue')}
              >
                {t('Issue invoice')}
              </button>
            )}
            {invoice.status === 'issued' &&
              !invoice.cancellation &&
              Number(invoice.balance) > 0 && (
                <button
                  className="button primary"
                  disabled={!settings || pending}
                  onClick={() => setDialog('payment')}
                >
                  <Plus size={17} /> {t('Record payment')}
                </button>
              )}
          </>
        }
      />
      {invoice.sync && (
        <p className="notice mb-3" role="status">
          <SyncTag state={invoice.sync} />{' '}
          {t(
            invoice.sync === 'attention'
              ? 'The server did not accept the change. Open the sync list in the header to fix or discard it.'
              : invoice.status === 'issued' && !invoice.number
                ? 'Issued on this device. The official number comes when it syncs. Until then, print it as a provisional copy.'
                : 'This device still has to send changes to this invoice. Receipt numbers appear once they sync.',
          )}
        </p>
      )}
      <div className="details-grid">
        <div className="details-column">
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Itemized charges')}</h2>
              <Badge value={invoice.status} />
            </div>
            <FinancialLines items={invoice.items} code={invoice.currency} />
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Invoice payments')}</h2>
            </div>
            <PaymentsTable
              items={invoice.payments}
              afterChange={result.reload}
            />
          </section>
        </div>
        <div className="details-column">
          <section
            className={
              invoice.cancellation ? 'panel cancellation-panel' : 'panel'
            }
          >
            <div className="panel-heading">
              <h2>
                {t(
                  invoice.cancellation
                    ? 'Cancellation settlement'
                    : 'Invoice totals',
                )}
              </h2>
              {invoice.cancellation ? (
                <CancellationBadge
                  total={invoice.cancellation.total}
                  paid={Number(invoice.paid)}
                />
              ) : (
                <Badge value={invoice.payment_status} />
              )}
            </div>
            <div className="panel-body">
              {invoice.cancellation ? (
                <>
                  {Number(invoice.total) !== invoice.cancellation.total && (
                    <p className="mb-3 text-muted">
                      {t('Original invoice total')} ·{' '}
                      {currency(invoice.total, invoice.currency)}
                    </p>
                  )}
                  <CancellationTotals
                    review={invoice.cancellation}
                    paid={Number(invoice.paid)}
                    code={invoice.currency}
                  />
                </>
              ) : (
                <FinancialSummary data={invoice} />
              )}
              {invoice.cancellation && invoice.booking_id && (
                <p className="notice cancellation-notice mt-3">
                  This booking has a cancellation adjustment.{' '}
                  <Link
                    className="record-link"
                    to={'/bookings/' + invoice.booking_id}
                  >
                    View the booking settlement
                  </Link>
                </p>
              )}
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Billing details')}</h2>
            </div>
            <div className="panel-body">
              <dl className="summary-list">
                <div>
                  <dt>{t(invoice.rental ? 'Tenant' : 'Customer')}</dt>
                  <dd>
                    <Link
                      className="record-link"
                      to={
                        (invoice.rental ? '/tenants/' : '/customers/') +
                        invoice.customer_id
                      }
                    >
                      {invoice.customer.name}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt>{t('Invoice date')}</dt>
                  <dd>{displayDate(invoice.invoice_day)}</dd>
                </div>
                <div>
                  <dt>{t(invoice.rental ? 'Shop rental' : 'Booking')}</dt>
                  <dd>
                    {invoice.booking_id ? (
                      <Link
                        className="record-link"
                        to={'/bookings/' + invoice.booking_id}
                      >
                        {invoice.booking_reference}
                      </Link>
                    ) : invoice.rental ? (
                      <Link
                        className="record-link"
                        to={'/rentals?month=' + invoice.rental.month}
                      >
                        {invoice.rental.shop} ·{' '}
                        {rentalPeriod(invoice.rental.month, invoice.rental)}
                      </Link>
                    ) : (
                      t('Direct invoice')
                    )}
                  </dd>
                </div>
                {invoice.rental?.rental_ends && (
                  <div>
                    <dt>{t('Rental ends')}</dt>
                    <dd>{displayDate(invoice.rental.rental_ends)}</dd>
                  </div>
                )}
                {invoice.cancelled_reason && (
                  <div className="cancellation-reason">
                    <dt>{t('Cancellation reason')}</dt>
                    <dd>{invoice.cancelled_reason}</dd>
                  </div>
                )}
              </dl>
              <div className="mini-actions mt-4">
                {admin && invoice.status !== 'cancelled' && (
                  <button
                    className="button secondary"
                    disabled={pending}
                    onClick={() => setDialog('cancel')}
                  >
                    {t('Cancel invoice')}
                  </button>
                )}
                {!invoice.number && invoice.status !== 'issued' && (
                  <DeleteButton
                    path={'/invoices/' + invoice.id}
                    record={invoice}
                    name={t('Draft invoice')}
                    label="Delete draft"
                    onDeleted={() => navigate(list, { replace: true })}
                  />
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
      {dialog === 'payment' && settings && (
        <RecordPayment
          // A booking and its invoice share their payments.
          parentId={invoice.booking_id ?? invoice.id}
          parentType={invoice.booking_id ? 'booking' : 'invoice'}
          payments={invoice.payments}
          amountDue={invoice.balance}
          code={invoice.currency}
          methods={settings.payment_methods}
          onClose={close}
          onSaved={() => {
            close();
            result.reload();
          }}
        />
      )}
      {(dialog === 'cancel' || dialog === 'issue') && (
        <Dialog
          draftKey={
            dialog === 'cancel' ? 'cancel-invoice:' + invoice.id : undefined
          }
          title={dialog === 'cancel' ? t('Cancel invoice') : t('Issue invoice')}
          onClose={close}
          onSubmit={action}
          submit={
            dialog === 'cancel' ? t('Cancel invoice') : t('Issue invoice')
          }
          sample={
            dialog === 'cancel'
              ? { reason: 'Sample invoice cancellation.' }
              : undefined
          }
          pending={pending}
          error={error}
        >
          {dialog === 'cancel' ? (
            <>
              <p className="text-sm text-muted">
                {t(
                  'Use this for a duplicate invoice, an invoice issued to the wrong customer, or an invoice with incorrect charges.',
                )}
              </p>
              <p className="text-sm text-muted">
                {t(
                  'The invoice will remain in the billing history with its cancellation reason.',
                )}
              </p>
              <Field label={t('Cancellation reason')}>
                <input name="reason" required maxLength={160} />
              </Field>
            </>
          ) : (
            <p>
              {t(
                'Issuing assigns an invoice number and locks the itemized charges, customer details, and business details.',
              )}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
