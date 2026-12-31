import { RefreshCw } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useTranslation } from '@/i18n/useLanguage';
import { subscribeUpdate, updateReady } from '@/services/appUpdate';

export function UpdateNotice() {
  const t = useTranslation();
  if (!useSyncExternalStore(subscribeUpdate, updateReady)) return null;
  return (
    <div className="notice update-notice" role="status">
      <span>
        {t('A new version is ready. Save what you are typing, then update.')}
      </span>
      <button
        type="button"
        className="button primary"
        onClick={() => window.location.reload()}
      >
        <RefreshCw size={16} /> {t('Update now')}
      </button>
    </div>
  );
}
