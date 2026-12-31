import { useEffect, useState, type ReactNode } from 'react';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import { bookingStatusLabel } from '@/features/bookings/status';
import {
  compare,
  involved,
  isCancel,
  isClash,
  keepMine,
  lastChanges,
  savedRecord,
  type Comparison,
  type LastChange,
} from '@/services/offline/clash';
import {
  isDelete,
  isPayment,
  isRefund,
  isStatus,
  type Entry,
} from '@/services/offline/outbox';
import { sync } from '@/services/offline/sync';
import { base, type World } from '@/services/offline/world';
import type { Booking, BookingStatus, Item } from '@/types/workspace';
import { currency, displayDate, labelize } from '@/utils/format';

const labels: Record<string, string> = {
  customer_id: 'Customer',
  number: 'Number or name',
  category_name: 'Room type',
  default_price: 'Price',
  gstin: 'GSTIN',
  kind: 'List under',
  mobile: 'Mobile number',
  starts_on: 'Start date',
  ends_on: 'End date',
  monthly_rent: 'Monthly rent',
  monthly_maintenance: 'Monthly maintenance',
  items: 'Rooms, venue and services',
  graceHours: 'Free cancellation · Hours',
  graceFee: 'Free cancellation · Fee (%)',
  beforeArrival: 'Before arrival · Fee (%)',
  lateHours: 'Late cancellation · Hours',
  lateFee: 'Late cancellation · Fee (%)',
  afterArrival: 'After arrival · Fee (%)',
  noShowHours: 'No-show · Hours',
  noShowFee: 'No-show · Fee (%)',
  propertyFee: 'Cancelled by SRC · Fee (%)',
};
const amounts = new Set([
  'default_price',
  'amount',
  'refunded',
  'monthly_rent',
  'monthly_maintenance',
  'security_deposit',
  'package_price',
]);
const choices = new Set([
  'status',
  'pricing_type',
  'method',
  'kind',
  'role',
  'discount_type',
]);

type Found = { world: World; result: Comparison; changes: LastChange[] };

/** What is saved now next to a change of this device, and the choice. */
export function ClashReview({
  entry,
  onDiscard,
}: {
  entry: Entry;
  onDiscard: (entry: Entry) => void;
}) {
  const t = useTranslation();
  const [found, setFound] = useState<Found>();
  const [pending, setPending] = useState(false);
  const clash = isClash(entry);
  useEffect(() => {
    let left = false;
    void (async () => {
      const world = await base();
      if (!world) return;
      const result = compare(entry, world);
      const changes = await lastChanges(involved(entry, world, result));
      if (!left) setFound({ world, result, changes });
    })();
    return () => {
      left = true;
    };
  }, [entry]);

  const time = (value: string) =>
    new Intl.DateTimeFormat(getLocale(), {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(value));
  async function apply() {
    setPending(true);
    await keepMine(entry)
      .then(sync)
      .finally(() => setPending(false));
  }
  if (!found) return clash ? <p>{t('Checking what is saved…')}</p> : null;

  const { world, result, changes } = found;
  const code = String(entry.record.currency ?? world.settings.currency);
  const label = (key: string) =>
    t(
      key === 'items' && entry.path.startsWith('/invoices')
        ? 'Charges'
        : (labels[key] ?? labelize(key)),
    );
  const line = (item: Partial<Item> & { resource_id?: string }) => {
    const id = item.resource_id;
    const place =
      world.rooms.find((room) => room.id === id)?.number ??
      world['event-halls'].find((hall) => hall.id === id)?.name;
    return [
      place ?? item.description,
      item.start && `${displayDate(item.start)} – ${displayDate(item.end)}`,
      !place && Number(item.quantity) !== 1 && '× ' + Number(item.quantity),
      item.unit_price && currency(item.unit_price, code),
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const show = (key: string, value: unknown): ReactNode => {
    if (key === 'items')
      return ((value ?? []) as Item[]).map((item, index) => (
        <span className="block" key={index}>
          {line(item)}
        </span>
      ));
    if (value === null || value === undefined || value === '') return '—';
    if (key === 'logo')
      return <img src={String(value)} alt={t('Logo')} height={32} />;
    if (key === 'customer_id')
      return (
        world.customers.find((person) => person.id === value)?.name ??
        t('Someone new')
      );
    if (typeof value === 'boolean') return t(value ? 'Yes' : 'No');
    if (amounts.has(key)) return currency(value, code);
    if (Array.isArray(value)) return value.map(labelize).join(', ');
    if (/_(on|date)$/.test(key)) return displayDate(value);
    if (key === 'status' && entry.entity === 'booking')
      return bookingStatusLabel(
        value as BookingStatus,
        (savedRecord(world, entry) as Booking | undefined)?.kind ?? 'lodging',
      );
    return choices.has(key) ? labelize(String(value)) : String(value);
  };
  const last = [...changes].sort((a, b) => b.at.localeCompare(a.at))[0];
  const who = last && (
    <p>
      {last.by
        ? t('Last saved by {0}, {1}.', last.by, time(last.at))
        : t('Last saved automatically, {0}.', time(last.at))}
    </p>
  );
  if (!clash) return who ? <div className="clash">{who}</div> : null;

  const seen = isDelete(entry) || isRefund(entry) || isStatus(entry);
  const [keep, use] = isPayment(entry)
    ? ['Same payment, remove mine', 'Separate payment, record mine too']
    : isRefund(entry)
      ? ['Same refund, remove mine', 'Separate refund, record mine too']
      : isDelete(entry)
        ? ['Keep it', 'Delete anyway']
        : isCancel(entry)
          ? ['Keep the booking', 'Cancel it anyway']
          : ['Keep what is saved', 'Use my change'];
  return (
    <div className="clash">
      {result.gone ? (
        <p>{t('Someone else deleted this in the meantime.')}</p>
      ) : isPayment(entry) ? (
        <>
          <p>{t('Already recorded here:')}</p>
          <ul>
            {result.payments.map((payment) => {
              const by = changes.find(({ id }) => id === payment.id)?.by;
              return (
                <li key={payment.id}>
                  <strong>{currency(payment.amount, code)}</strong>
                  {' · '}
                  {[
                    labelize(payment.method),
                    payment.receipt_number,
                    payment.reference,
                    by,
                    time(payment.received_at),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </li>
              );
            })}
          </ul>
          <p>{t('Is this the same payment, or a separate one?')}</p>
        </>
      ) : (
        <>
          {who}
          {result.rows.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>{t(seen ? 'When you saw it' : 'Already saved')}</th>
                    <th>{t(seen ? 'Saved now' : 'Your change')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map(({ key, left, right }) => (
                    <tr key={key}>
                      <th scope="row">{label(key)}</th>
                      <td>{show(key, left)}</td>
                      <td>{show(key, right)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.kept.length > 0 && (
            <p>
              {t(
                'They also changed: {0}. That stays either way.',
                result.kept.map(label).join(', '),
              )}
            </p>
          )}
        </>
      )}
      <div className="mini-actions">
        <button
          type="button"
          className="button secondary"
          disabled={pending}
          onClick={() => onDiscard(entry)}
        >
          {t(result.gone ? 'Discard' : keep)}
        </button>
        {!result.gone && (
          <button
            type="button"
            className="button primary"
            disabled={pending}
            onClick={() => void apply()}
          >
            {t(use)}
          </button>
        )}
      </div>
    </div>
  );
}
