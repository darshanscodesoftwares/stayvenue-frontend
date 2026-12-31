import { DataTable } from '@/components/tables/DataTable';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  FileText,
  LogIn,
  LogOut,
  Plus,
  Wallet,
} from 'lucide-react';
import { useId } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Link } from 'react-router-dom';
import { ErrorState, Loading } from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { currency, displayDate } from '@/utils/format';
import type { Booking, Page } from '@/types/workspace';

type DailyRevenue = {
  day: string;
  invoiced: number;
  collected: number;
  refunded: number;
};

type Today = {
  today: string;
  business: string;
  currency: string;
  capacity: { available: number; occupied: number };
  balances: { amount: string; count: number };
  counts: {
    bookings: number;
    check_ins: number;
    check_outs: number;
    upcoming_events: number;
  };
  daily: DailyRevenue[];
  totals: Pick<DailyRevenue, 'invoiced' | 'collected' | 'refunded'>;
  upcoming: {
    id: string;
    starts_local: string;
    description: string;
    event_name: string;
    customer_name: string;
  }[];
};

export function DashboardPage() {
  const t = useTranslation();
  const today = useQuery<Today>('/dashboard');
  const balances = useQuery<Page<Booking>>(
    '/bookings?balance_due=true&limit=5',
  );
  if (today.loading) return <Loading label={t('Loading Today…')} />;
  if (!today.data)
    return (
      <ErrorState
        message={today.error ?? t('Today is unavailable.')}
        retry={today.reload}
      />
    );
  const {
    counts,
    upcoming,
    business,
    capacity,
    currency: code,
    daily,
  } = today.data;
  const date = today.data.today;
  const latest = daily.at(-1);
  const metrics = [
    {
      label: t("Today's bookings"),
      value: counts.bookings,
      detail: t('{0} upcoming venue events', counts.upcoming_events),
      icon: CalendarDays,
      tint: 'rose',
    },
    {
      label: t('Rooms available'),
      value: capacity.available,
      detail: t('{0} occupied now', capacity.occupied),
      icon: BedDouble,
      tint: 'green',
    },
    {
      label: t("Today's collections"),
      value: currency((latest?.collected ?? 0) - (latest?.refunded ?? 0), code),
      detail: t('After refunds'),
      icon: Wallet,
      tint: 'amber',
    },
    {
      label: t('Outstanding balance'),
      value: currency(today.data.balances.amount, code),
      detail: t('{0} open records · {1}', today.data.balances.count, code),
      icon: FileText,
      tint: 'violet',
    },
  ];
  return (
    <>
      <header className="dashboard-hero">
        <div className="hero-content">
          <p className="hero-date">
            <CalendarDays size={15} />
            {displayDate(date)}
          </p>
          <h1>{t('Front desk overview')}</h1>
          <p className="hero-business">{business}</p>
          <Link className="button hero-button" to="/bookings/new">
            <Plus size={17} /> {t('New booking')}
          </Link>
        </div>
      </header>
      <section className="metric-grid" aria-label={t("Today's figures")}>
        {metrics.map(({ label, value, detail, icon: Icon, tint }) => (
          <article className="panel metric" key={label}>
            <span className={`metric-icon tint-${tint}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <div className="metric-copy">
              <p>{label}</p>
              <strong>{value}</strong>
              <small>{detail}</small>
            </div>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <RevenuePanel daily={daily} totals={today.data.totals} code={code} />
        <section className="panel schedule-panel">
          <div className="panel-heading">
            <h2>{t('Arrivals and departures')}</h2>
          </div>
          <div className="activity-pair">
            <Link to={`/bookings?from=${date}&to=${date}&flow=arrivals`}>
              <span className="tint-green">
                <LogIn size={17} />
              </span>
              <div>
                <strong>{counts.check_ins}</strong>
                <small>{t('Check-ins')}</small>
              </div>
            </Link>
            <Link to={`/bookings?from=${date}&to=${date}&flow=departures`}>
              <span className="tint-amber">
                <LogOut size={17} />
              </span>
              <div>
                <strong>{counts.check_outs}</strong>
                <small>{t('Check-outs')}</small>
              </div>
            </Link>
          </div>
          <div className="schedule">
            <div className="panel-heading">
              <h3>{t('Upcoming events')}</h3>
              <Link
                className="text-button"
                to="/bookings?view=calendar&kind=venue"
              >
                {t('Calendar')} <ArrowRight size={15} />
              </Link>
            </div>
            {upcoming.length ? (
              <div className="today-events">
                {upcoming.map((event) => (
                  <Link
                    key={event.id + event.starts_local + event.description}
                    className="schedule-entry"
                    to={'/bookings/' + event.id}
                  >
                    <span className="metric-icon tint-rose">
                      <CalendarDays size={17} />
                    </span>
                    <span>
                      <strong>{event.event_name || event.customer_name}</strong>
                      <small>
                        {event.description} · {displayDate(event.starts_local)}
                      </small>
                    </span>
                    <ArrowRight size={15} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="today-events">{t('No upcoming events.')}</p>
            )}
          </div>
        </section>
      </div>
      <section className="panel history-group">
        <div className="panel-heading">
          <h2>{t('Bookings with a balance due')}</h2>
          <Link className="text-button" to="/bookings?balance_due=true">
            {t('View all')} <ArrowRight size={15} />
          </Link>
        </div>
        {balances.loading ? (
          <Loading />
        ) : balances.error ? (
          <ErrorState message={balances.error} retry={balances.reload} />
        ) : balances.data?.items.length ? (
          <div className="table-scroll">
            <DataTable>
              <thead>
                <tr>
                  <th>{t('Booking')}</th>
                  <th>{t('Customer')}</th>
                  <th>{t('Balance')}</th>
                </tr>
              </thead>
              <tbody>
                {balances.data.items.map((booking) => (
                  <tr key={booking.id}>
                    <td>
                      <Link
                        className="record-link"
                        to={'/bookings/' + booking.id}
                      >
                        {booking.reference}
                      </Link>
                    </td>
                    <td>{booking.customer_name}</td>
                    <td>{currency(booking.balance, booking.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : (
          <p className="today-balance-empty">
            {t('No bookings with a balance due.')}
          </p>
        )}
      </section>
    </>
  );
}

function RevenuePanel({
  daily,
  totals,
  code,
}: {
  daily: DailyRevenue[];
  totals: Today['totals'];
  code: string;
}) {
  const t = useTranslation();
  const gradient = useId();
  const entries = daily.map((entry) => ({
    ...entry,
    net: entry.collected - entry.refunded,
  }));
  const hasActivity = daily.some(
    (entry) => entry.invoiced || entry.collected || entry.refunded,
  );
  const formatAmount = (value: number | string | undefined) =>
    currency(value ?? 0, code);
  return (
    <section className="panel revenue-panel">
      <div className="panel-heading">
        <div>
          <h2>{t('Revenue and collections')}</h2>
          <p>{t('Month to date')}</p>
        </div>
      </div>
      <div className="today-revenue-totals">
        <div>
          <p>
            <i className="legend-invoiced" /> {t('Invoiced')}
          </p>
          <strong>{formatAmount(totals.invoiced)}</strong>
        </div>
        <div>
          <p>
            <i className="legend-collected" /> {t('Net collected')}
          </p>
          <strong>{formatAmount(totals.collected - totals.refunded)}</strong>
        </div>
      </div>
      <div
        className="revenue-chart"
        aria-label={t('Daily invoiced revenue and collections after refunds')}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={entries}
            margin={{ top: 10, right: 12, bottom: 0, left: 5 }}
          >
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a84f55" stopOpacity={0.24} />
                <stop offset="100%" stopColor="#a84f55" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="#eee5e2"
              strokeDasharray="4 4"
              vertical={false}
            />
            <XAxis
              dataKey="day"
              tickFormatter={(day: string) => day.slice(-2)}
              axisLine={false}
              tickLine={false}
              fontSize={11}
              minTickGap={16}
            />
            <YAxis
              domain={hasActivity ? ['auto', 'auto'] : [0, 1]}
              ticks={hasActivity ? undefined : [0]}
              width={45}
              tickFormatter={(value: number) =>
                Intl.NumberFormat(getLocale(), { notation: 'compact' }).format(
                  value,
                )
              }
              axisLine={false}
              tickLine={false}
              fontSize={11}
            />
            {hasActivity && (
              <Tooltip
                formatter={(value) => formatAmount(Number(value))}
                labelFormatter={(day) => displayDate(day)}
              />
            )}
            <Area
              type="monotone"
              dataKey="invoiced"
              name={t('Invoiced')}
              stroke="#a84f55"
              strokeWidth={2}
              fill={`url(#${gradient})`}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="net"
              name={t('Net collected')}
              stroke="#5e796d"
              strokeWidth={2}
              fill="none"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
        {!hasActivity && (
          <p className="today-chart-empty">
            {t('No invoices or payments recorded this month.')}
          </p>
        )}
      </div>
    </section>
  );
}
