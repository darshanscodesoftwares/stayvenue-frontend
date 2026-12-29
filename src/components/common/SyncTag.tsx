import { useTranslation } from '@/i18n/useLanguage';

export function SyncTag({ state }: { state: 'pending' | 'attention' }) {
  const t = useTranslation();
  return (
    <span className={'sync-tag sync-' + state}>
      {t(state === 'pending' ? 'Pending sync' : 'Needs attention')}
    </span>
  );
}
