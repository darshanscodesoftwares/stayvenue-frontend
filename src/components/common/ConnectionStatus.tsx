import { useSyncExternalStore } from 'react';
import { getLocale } from '@/i18n/language';
import { useTranslation } from '@/i18n/useLanguage';
import {
  getConnection,
  subscribeConnection,
} from '@/services/offline/connection';

export function ConnectionStatus() {
  const t = useTranslation();
  const { online, savedAt } = useSyncExternalStore(
    subscribeConnection,
    getConnection,
  );
  const saved =
    savedAt &&
    new Intl.DateTimeFormat(getLocale(), {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(savedAt);
  return (
    <span
      className={'connection' + (online ? '' : ' connection-offline')}
      role="status"
      title={saved ? t('Showing data saved {0}', saved) : undefined}
    >
      {online ? t('Online') : t('Offline')}
      {saved && <small>{t('Saved {0}', saved)}</small>}
    </span>
  );
}
