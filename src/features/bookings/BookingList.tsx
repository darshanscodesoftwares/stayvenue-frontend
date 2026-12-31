import { DataTable } from '@/components/tables/DataTable';
import { DeleteButton } from '@/components/common/DeleteButton';
import { SyncTag } from '@/components/common/SyncTag';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, displayDate, labelize, nextDay } from '@/utils/format';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
} from 'lucide-react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  PageTitle,
  Pagination,
  RecordViewLink,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { query } from '@/services/api';
import type { Booking, BookingStatus, Page } from '@/types/workspace';
import { bookingStatusLabel } from './status';

type CalendarEntry = {
  item_id: string;
  booking_id: string;
  reference: string;
  customer_name: string;
  event_name: string;
  status: BookingStatus;
  kind: string;
  description: string;
  starts_local: string;
  ends_local: string;
};
const bookingStatuses = [
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
] satisfies BookingStatus[];
const paymentStatuses = ['unpaid', 'partially_paid', 'paid', 'refunded'];
const iso = (date: Date) => date.toISOString().slice(0, 10);
function monthInfo(month: string) {
  const start = new Date(month + '-01T00:00:00Z');
  const prior = new Date(start);
  prior.setUTCMonth(prior.getUTCMonth() - 1);
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const first = nextDay(iso(start), -((start.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => nextDay(first, index));
  const label = new Intl.DateTimeFormat(getLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(start);
  return {
    days,
    label,
    prev: iso(prior).slice(0, 7),
    next: iso(next).slice(0, 7),
  };
}

export function BookingList() {
  const t = useTranslation();
  const [params, setParams] = useSearchParams();
  const { settings } = useWorkspace();
  const calendar = params.get('view') === 'calendar';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const kind = params.get('kind') ?? '';
  const selectedKind =
    kind === 'lodging' || kind === 'venue' || kind === 'combined'
      ? kind
      : undefined;
  const status = params.get('status') ?? '';
  const payment_status = params.get('payment_status') ?? '';
  const q = params.get('q') ?? '';
  const flow = params.get('flow') ?? '';
  const balance_due = params.get('balance_due') === 'true' ? 'true' : '';
  const rawMonth = params.get('month') ?? from.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)
    ? rawMonth
    : (settings?.today.slice(0, 7) ?? iso(new Date()).slice(0, 7));
  const calendarInfo = monthInfo(month);
  const filters = { q, kind, status, payment_status };
  const list = useQuery<Page<Booking>>(
    calendar
      ? null
      : query('/bookings', { ...filters, page, from, to, flow, balance_due }),
  );
  const agenda = useQuery<CalendarEntry[]>(
    calendar
      ? query('/bookings/calendar', {
          ...filters,
          from: calendarInfo.days[0],
          to: calendarInfo.days.at(-1),
        })
      : null,
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: key === 'q' });
  }
  return (
    <>
      <PageTitle
        title={t('Bookings')}
        description={t(
          'Manage room stays, party venue reservations, and combined bookings.',
        )}
        actions={
          <Link className="button primary" to="/bookings/new">
            <Plus size={17} /> {t('New booking')}
          </Link>
        }
      />
      <section className="panel">
        <div className="toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={t('Search bookings')}
              placeholder={t('Booking, customer or event')}
              value={q}
              onChange={(e) => update('q', e.target.value)}
            />
          </label>
          <select
            aria-label={t('Booking type')}
            value={kind}
            onChange={(e) => update('kind', e.target.value)}
          >
            <option value="">{t('All booking types')}</option>
            <option value="lodging">{t('Rooms')}</option>
            <option value="venue">{t('Party hall')}</option>
            <option value="combined">{t('Both')}</option>
          </select>
          <select
            aria-label={t('Booking status')}
            value={status}
            onChange={(e) => update('status', e.target.value)}
          >
            <option value="">{t('All statuses')}</option>
            {bookingStatuses.map((value) => (
              <option value={value} key={value}>
                {bookingStatusLabel(value, selectedKind)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('Payment status')}
            value={payment_status}
            onChange={(e) => update('payment_status', e.target.value)}
          >
            <option value="">{t('All payments')}</option>
            {paymentStatuses.map((value) => (
              <option value={value} key={value}>
                {labelize(value)}
              </option>
            ))}
          </select>
          <div className="segmented">
            <button
              aria-label={t('List view')}
              aria-pressed={!calendar}
              onClick={() => update('view', '')}
            >
              <List size={17} aria-hidden="true" />
            </button>
            <button
              aria-label={t('Calendar view')}
              aria-pressed={calendar}
              onClick={() => update('view', 'calendar')}
            >
              <CalendarDays size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
        {balance_due && !calendar && (
          <div className="toolbar">
            <span className="badge badge-unpaid">{t('Balance due')}</span>
            <button
              className="text-button"
              onClick={() => update('balance_due', '')}
            >
              {t('Clear balance filter')}
            </button>
          </div>
        )}
        {flow && !calendar && (
          <div className="toolbar">
            <span className="badge badge-ready">
              {flow === 'arrivals' ? t('Check-ins') : t('Check-outs')}
            </span>
            <button className="text-button" onClick={() => update('flow', '')}>
              {t('Clear arrival/departure filter')}
            </button>
          </div>
        )}
        {calendar ? (
          <>
            <div className="toolbar calendar-toolbar">
              <button
                className="icon-button"
                aria-label={t('Previous month')}
                onClick={() => update('month', calendarInfo.prev)}
              >
                <ChevronLeft size={18} />
              </button>
              <h2>{calendarInfo.label}</h2>
              <button
                className="icon-button"
                aria-label={t('Next month')}
                onClick={() => update('month', calendarInfo.next)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            {agenda.loading ? (
              <Loading />
            ) : agenda.error ? (
              <ErrorState message={agenda.error} retry={agenda.reload} />
            ) : (
              <div className="table-scroll">
                <div className="calendar">
                  {[
                    t('Mon'),
                    t('Tue'),
                    t('Wed'),
                    t('Thu'),
                    t('Fri'),
                    t('Sat'),
                    t('Sun'),
                  ].map((day) => (
                    <div key={day} className="calendar-heading">
                      {day}
                    </div>
                  ))}
                  {calendarInfo.days.map((day) => (
                    <div
                      key={day}
                      className={`calendar-cell${day.startsWith(month) ? '' : ' calendar-day-muted'}`}
                    >
                      <strong data-day={displayDate(day)}>
                        {Number(day.slice(-2))}
                        {day === settings?.today ? t(' · Today') : ''}
                      </strong>
                      {agenda.data
                        ?.filter(
                          (entry) =>
                            entry.starts_local < nextDay(day) + 'T00:00' &&
                            entry.ends_local > day + 'T00:00',
                        )
                        .map((entry) => (
                          <Link
                            key={entry.item_id}
                            className="calendar-event"
                            to={'/bookings/' + entry.booking_id}
                            title={`${entry.reference} · ${entry.description} · ${bookingStatusLabel(entry.status)}`}
                          >
                            {entry.status === 'cancelled'
                              ? t('Cancelled · ')
                              : ''}
                            {entry.starts_local.startsWith(day)
                              ? entry.starts_local.slice(11) + ' '
                              : ''}
                            {entry.event_name || entry.description}
                          </Link>
                        ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="toolbar booking-date-filters">
              <label className="field">
                <span>{t('From date')}</span>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => update('from', e.target.value)}
                />
              </label>
              <label className="field">
                <span>{t('Through date')}</span>
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => update('to', e.target.value)}
                />
              </label>
            </div>
            {list.loading ? (
              <Loading />
            ) : list.error ? (
              <ErrorState message={list.error} retry={list.reload} />
            ) : list.data?.items.length ? (
              <div className="table-scroll">
                <DataTable>
                  <thead>
                    <tr>
                      <th>{t('Reference')}</th>
                      <th>{t('Customer')}</th>
                      <th>{t('Type')}</th>
                      <th>{t('Start')}</th>
                      <th>{t('Status')}</th>
                      <th>{t('Payment')}</th>
                      <th>{t('Balance')}</th>
                      <th>{t('Details')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((entry) => (
                      <tr className="record-row" key={entry.id}>
                        <td className="font-semibold">
                          {entry.reference}
                          {entry.sync && <SyncTag state={entry.sync} />}
                        </td>
                        <td>{entry.customer_name}</td>
                        <td>{labelize(entry.kind)}</td>
                        <td>{displayDate(entry.starts_local)}</td>
                        <td>
                          <Badge
                            value={entry.status}
                            label={bookingStatusLabel(
                              entry.status,
                              entry.kind,
                              entry.cancellation,
                            )}
                          />
                        </td>
                        <td>
                          <Badge value={entry.payment_status} />
                        </td>
                        <td>{currency(entry.balance, entry.currency)}</td>
                        <td>
                          <div className="row-actions">
                            <RecordViewLink
                              to={'/bookings/' + entry.id}
                              label={t('View booking {0}', entry.reference)}
                            />
                            {entry.sync !== 'attention' && (
                              <DeleteButton
                                path={'/bookings/' + entry.id}
                                record={entry}
                                name={entry.reference}
                                note="Any draft invoice for it is deleted too. To keep a record of it, cancel the booking instead."
                                onDeleted={list.reload}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </div>
            ) : (
              <Empty
                title={
                  q || kind || status || from || to
                    ? t('No matching bookings')
                    : t('No bookings yet')
                }
              />
            )}
            {list.data && (
              <Pagination
                {...list.data}
                onChange={(newPage) => update('page', String(newPage))}
              />
            )}
          </>
        )}
      </section>
    </>
  );
}
