import { tamil } from './ta';

export type Language = 'en' | 'ta';

const storageKey = 'stayvenue.language';
const listeners = new Set<() => void>();

function initialLanguage(): Language {
  try {
    return localStorage.getItem(storageKey) === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en';
  }
}

let language = initialLanguage();
document.documentElement.lang = language;

export function getLanguage() {
  return language;
}

export function getLocale() {
  return language === 'ta' ? 'ta-IN' : 'en-IN';
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    // The selected language still applies for this visit.
  }
  listeners.forEach((listener) => listener());
}

export function translate(message: string, ...values: unknown[]) {
  const text =
    language === 'ta' && Object.hasOwn(tamil, message)
      ? (tamil[message] ?? message)
      : message;
  return values.length
    ? text.replace(/\{(\d+)\}/g, (_, index: string) =>
        String(values[Number(index)] ?? ''),
      )
    : text;
}
