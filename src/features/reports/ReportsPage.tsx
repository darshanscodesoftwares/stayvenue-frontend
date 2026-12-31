import { DataTable } from '@/components/tables/DataTable';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize } from '@/utils/format';
import { Download, Printer, Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Empty,
  ErrorState,
  Loading,
  PageTitle,
  Pagination,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { download, errorMessage, query } from '@/services/api';
import type { Page } from '@/types/workspace';

const reports = [
  ['daily', 'Daily revenue'],
  ['monthly', 'Monthly revenue'],
  ['collections', 'Payment collections'],
  ['pending', 'Outstanding balances'],
  ['occupancy', 'Room occupancy'],
  ['bookings', 'Bookings'],
  ['expenses', 'Expenses'],
  ['income', 'Income vs. expenses'],
] as const;
type Report = Page<Record<string, unknown>> & {
  columns: string[];
  currency: string;
  currencies: string[];
  from: string;
  to: string;
  totals: Record<string, number>;
};
const labels: Record<string, string> = {
  day: 'Date / Period',
  invoiced: 'Invoiced revenue',
  lodging: 'Lodging revenue',
  venue: 'Venue revenue',
  services: 'Services revenue',
  rent: 'Shop rent',
  collected: 'Collections',
  refunded: 'Refunds',
  cash_net: 'Net cash',
  room_inventory: 'Bookable rooms',
  reserved_rooms: 'Reserved rooms',
};
const moneyColumns = new Set([
  'total',
  'paid',
  'balance',
  'amount',
  'invoiced',
  'lodging',
  'venue',
  'services',
  'rent',
  'collected',
  'refunded',
  'expenses',
  'cash_net',
]);
function displayCell(key: string, value: unknown, code: string) {
  if (moneyColumns.has(key)) return currency(value, code);
  if (key === 'day' && String(value).length === 10) return displayDate(value);
  if (key === 'method' || key === 'status' || key === 'kind')
    return labelize(String(value ?? ''));
  return String(value ?? '—');
}
export function ReportsPage() {
  const t = useTranslation();
  const [params] = useSearchParams();
  const { settings } = useWorkspace();
  const [filters, setFilters] = useState(() => ({
    report: params.get('report') ?? 'daily',
    from: '',
    to: '',
    q: '',
    currency: '',
    page: 1,
  }));
  const [pending, setPending] = useState(false);
  const data = useQuery<Report>(query('/reports', filters));
  function change(
    key: 'report' | 'from' | 'to' | 'q' | 'currency',
    value: string,
  ) {
    setFilters({ ...filters, [key]: value, page: 1 });
  }
  async function exportCsv() {
    setPending(true);
    try {
      await download(
        query('/reports', { ...filters, export: 'csv' }),
        `stayvenue-${filters.report}.csv`,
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
        title={t('Reports')}
        description={t(
          'Track invoiced revenue, cash collections, bookings, and expenses.',
        )}
        actions={
          <>
            <button
              className="button secondary"
              onClick={() => window.print()}
              disabled={!data.data}
            >
              <Printer size={17} /> {t('Print')}
            </button>
            <button
              className="button primary"
              onClick={() => void exportCsv()}
              disabled={pending || !data.data}
            >
              <Download size={17} /> {t('Export CSV')}
            </button>
          </>
        }
      />
      {data.data && (
        <div className="metric-grid report-metrics">
          {['invoiced', 'collected', 'expenses', 'cash_net'].map((key) => (
            <article className="panel metric" key={key}>
              <div className="metric-copy">
                <p>{labels[key] ? t(labels[key]) : labelize(key)}</p>
                <strong>
                  {currency(data.data?.totals[key], data.data?.currency)}
                </strong>
              </div>
            </article>
          ))}
        </div>
      )}
      <section className="panel">
        <div className="toolbar">
          <select
            aria-label={t('Report type')}
            value={filters.report}
            onChange={(e) => change('report', e.target.value)}
          >
            {reports.map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label={t('From date')}
            value={filters.from || data.data?.from || ''}
            onChange={(e) => change('from', e.target.value)}
          />
          <input
            type="date"
            aria-label={t('Through date')}
            min={filters.from || undefined}
            value={filters.to || data.data?.to || ''}
            onChange={(e) => change('to', e.target.value)}
          />
          <select
            aria-label={t('Currency')}
            value={filters.currency || settings?.currency || 'INR'}
            onChange={(e) => change('currency', e.target.value)}
          >
            {(data.data?.currencies ?? [settings?.currency ?? 'INR']).map(
              (code) => (
                <option value={code} key={code}>
                  {code}
                </option>
              ),
            )}
          </select>
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search report')}
              placeholder={t('Search report')}
              value={filters.q}
              onChange={(e) => change('q', e.target.value)}
            />
          </label>
        </div>
        {data.data && (
          <div className="panel-heading">
            <div>
              <h2>
                {t(
                  reports.find(([key]) => key === filters.report)?.[1] ??
                    'Report',
                )}
              </h2>
              <p>
                {displayDate(data.data.from)} – {displayDate(data.data.to)} ·{' '}
                {data.data.currency}
              </p>
            </div>
          </div>
        )}
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState message={data.error} retry={data.reload} />
        ) : data.data?.items.length ? (
          <div className="table-scroll report-table">
            <DataTable>
              <thead>
                <tr>
                  {data.data.columns.map((key) => (
                    <th key={key}>
                      {labels[key] ? t(labels[key]) : labelize(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.data.items.map((row, index) => (
                  <tr key={index}>
                    {data.data?.columns.map((key) => (
                      <td key={key}>
                        {displayCell(
                          key,
                          row[key],
                          data.data?.currency ?? 'INR',
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <Empty title={t('No report entries for this period')} />
        )}
        {data.data && (
          <Pagination
            {...data.data}
            onChange={(page) => setFilters({ ...filters, page })}
          />
        )}
      </section>
    </>
  );
}
