import { DataTable } from '@/components/tables/DataTable';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import { demoMode } from '@/services/demoMode';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize } from '@/utils/format';
import { Download, RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import toast from 'react-hot-toast';
import { RefundPayment } from '@/components/forms/RecordPayment';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  PageTitle,
  Pagination,
} from '@/components/ui/Workspace';
import { useAppSelector } from '@/hooks/store';
import { useQuery } from '@/hooks/useQuery';
import { download, errorMessage, isUnreachable, query } from '@/services/api';
import { getConnection } from '@/services/offline/connection';
import { printReceipt } from '@/services/offline/print';
import type { Page, Payment } from '@/types/workspace';

export function PaymentsTable({
  items,
  afterChange,
  label = 'No payments recorded',
  showCustomer = false,
  actions,
}: {
  items: Payment[];
  afterChange: () => void;
  label?: string;
  showCustomer?: boolean;
  actions?: ReactNode;
}) {
  const t = useTranslation();
  const admin = useAppSelector(
    (state) => state.session.account?.role === 'admin',
  );
  const [refund, setRefund] = useState<Payment | null>(null);
  const [downloading, setDownloading] = useState('');
  async function receipt(item: Payment) {
    // The server makes the PDF, so without it the browser prints instead.
    if (item.sync || !getConnection().online) {
      printReceipt(item.id).catch((cause: unknown) =>
        toast.error(t(errorMessage(cause))),
      );
      return;
    }
    setDownloading(item.id);
    try {
      await download(
        '/payments/' + item.id + '/receipt',
        item.receipt_number.replaceAll('/', '-') + '.pdf',
      );
    } catch (cause) {
      toast.error(
        t(
          isUnreachable(cause)
            ? 'The server could not be reached. Press the button again to print it from this device.'
            : errorMessage(cause),
        ),
      );
    } finally {
      setDownloading('');
    }
  }
  return (
    <>
      {actions}
      {items.length ? (
        <div className="table-scroll">
          <DataTable>
            <thead>
              <tr>
                <th>{t('Receipt')}</th>
                {showCustomer && <th>{t('Customer')}</th>}
                <th>{t('Type')}</th>
                <th>{t('Method')}</th>
                <th>{t('Amount')}</th>
                <th>{t('Refunded')}</th>
                <th>{t('Date')}</th>
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const receiptName = item.receipt_number || t('Payment');
                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.receipt_number}</strong>
                      {item.sync && <SyncTag state={item.sync} />}
                      {item.target_reference && (
                        <small className="block text-muted">
                          {item.target_reference}
                        </small>
                      )}
                    </td>
                    {showCustomer && <td>{item.customer_name}</td>}
                    <td>
                      <Badge value={item.kind ?? 'payment'} />
                    </td>
                    <td>{labelize(item.method)}</td>
                    <td>{currency(item.amount, item.currency)}</td>
                    <td>{currency(item.refunded, item.currency)}</td>
                    <td>{displayDate(item.received_at)}</td>
                    <td>
                      <div className="row-actions">
                        {!demoMode && (
                          <button
                            className="icon-button"
                            aria-label={t('Download receipt {0}', receiptName)}
                            onClick={() => void receipt(item)}
                            disabled={downloading === item.id}
                          >
                            <Download size={16} />
                          </button>
                        )}
                        {admin &&
                          Number(item.refundable_amount ?? item.net) > 0 && (
                            <button
                              className="icon-button"
                              aria-label={t('Refund {0}', receiptName)}
                              onClick={() => setRefund(item)}
                            >
                              <RotateCcw size={16} />
                            </button>
                          )}
                        <DeleteButton
                          path={'/payments/' + item.id}
                          record={item}
                          name={receiptName}
                          note={
                            Number(item.refunded) > 0
                              ? 'The refunds recorded on it are deleted too, and the balance goes back up. This only removes the entry; no money moves.'
                              : 'The balance goes back up. This only removes the entry; no money moves.'
                          }
                          onDeleted={afterChange}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </div>
      ) : (
        <Empty title={label} />
      )}
      {refund && (
        <RefundPayment
          payment={refund}
          onClose={() => setRefund(null)}
          onSaved={() => {
            setRefund(null);
            afterChange();
          }}
        />
      )}
    </>
  );
}
export function PaymentsPage() {
  const t = useTranslation();
  const [filter, setFilter] = useState({
    q: '',
    method: '',
    from: '',
    to: '',
    page: 1,
  });
  const data = useQuery<Page<Payment>>(query('/payments', filter));
  function change(key: 'q' | 'method' | 'from' | 'to', value: string) {
    setFilter({ ...filter, [key]: value, page: 1 });
  }
  return (
    <>
      <PageTitle
        title={t('Payments')}
        description={t(
          'Review advances, settlements, security deposits, and refunds.',
        )}
      />
      <section className="panel">
        <div className="toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search payments')}
              placeholder={t('Receipt, customer or reference')}
              value={filter.q}
              onChange={(e) => change('q', e.target.value)}
            />
          </label>
          <select
            aria-label={t('Payment method')}
            value={filter.method}
            onChange={(e) => change('method', e.target.value)}
          >
            <option value="">{t('All methods')}</option>
            {['cash', 'upi', 'card', 'bank_transfer'].map((method) => (
              <option value={method} key={method}>
                {labelize(method)}
              </option>
            ))}
          </select>
          <input
            aria-label={t('From date')}
            type="date"
            value={filter.from}
            onChange={(e) => change('from', e.target.value)}
          />
          <input
            aria-label={t('Through date')}
            type="date"
            min={filter.from || undefined}
            value={filter.to}
            onChange={(e) => change('to', e.target.value)}
          />
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState message={data.error} retry={data.reload} />
        ) : (
          <PaymentsTable
            items={data.data?.items ?? []}
            afterChange={data.reload}
            showCustomer
          />
        )}
        {data.data && (
          <Pagination
            {...data.data}
            onChange={(page) => setFilter({ ...filter, page })}
          />
        )}
      </section>
    </>
  );
}
