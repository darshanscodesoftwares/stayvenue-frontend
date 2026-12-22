import { Badge } from '@/components/ui/Workspace';
import { useTranslation } from '@/i18n/useLanguage';
import type { CancellationPreview } from '@/utils/cancellation';
import { currency } from '@/utils/format';

export function CancellationBadge({
  total,
  paid,
}: {
  total: number;
  paid: number;
}) {
  const t = useTranslation();
  const balance = Math.round((total - paid) * 100);
  return balance === 0 ? (
    <Badge value="paid" label={t('Settled')} />
  ) : (
    <Badge
      value="unpaid"
      label={t(balance < 0 ? 'Refund due' : 'Balance due')}
    />
  );
}

export function CancellationTotals({
  review,
  paid,
  code,
}: {
  review: CancellationPreview;
  paid: number;
  code: string;
}) {
  const difference = Math.round((review.total - paid) * 100) / 100;
  const t = useTranslation();
  return (
    <dl className="summary-list">
      <div>
        <dt>{t('Used stay and services')}</dt>
        <dd>{currency(review.used, code)}</dd>
      </div>
      <div>
        <dt>
          {t('Cancellation fee')} ({review.rate}%)
        </dt>
        <dd>{currency(review.fee, code)}</dd>
      </div>
      <div>
        <dt>{t('Final charge')}</dt>
        <dd>{currency(review.total, code)}</dd>
      </div>
      <div>
        <dt>{t('Payments received')}</dt>
        <dd>{currency(paid, code)}</dd>
      </div>
      <div>
        <dt>
          {difference < 0
            ? t('Refund due')
            : difference > 0
              ? t('Balance due')
              : t('Settled')}
        </dt>
        <dd>{currency(Math.abs(difference), code)}</dd>
      </div>
    </dl>
  );
}
