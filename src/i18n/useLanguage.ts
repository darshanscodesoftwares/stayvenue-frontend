import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, translate } from './language';

export function useLanguage() {
  return useSyncExternalStore(subscribeLanguage, getLanguage);
}

export function useTranslation() {
  useLanguage();
  return translate;
}
