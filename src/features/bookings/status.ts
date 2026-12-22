import { translate as t } from '@/i18n/language';
import type { Booking, BookingStatus } from '@/types/workspace';
import { labelize } from '@/utils/format';

export function bookingStatusLabel(
  status: BookingStatus,
  kind?: Booking['kind'],
  cancellation?: Booking['cancellation'],
) {
  if (cancellation?.earlyCheckout) return t('Checked out early');
  if (cancellation?.cause === 'no-show') return t('No-show');
  if (status === 'in_progress') {
    if (!kind) return t('Checked in / In progress');
    return kind === 'venue' ? t('Event in progress') : t('Checked in');
  }
  if (status === 'completed') {
    if (!kind) return t('Checked out / Completed');
    return kind === 'venue' ? t('Event completed') : t('Checked out');
  }
  return labelize(status);
}
