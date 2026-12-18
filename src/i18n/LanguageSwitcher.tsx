import { Globe2 } from 'lucide-react';
import { setLanguage, translate } from './language';
import { useLanguage } from './useLanguage';

export function LanguageSwitcher() {
  const language = useLanguage();

  return (
    <label className="language-switcher">
      <Globe2 size={16} aria-hidden="true" />
      <select
        aria-label={translate('Language')}
        value={language}
        onChange={(event) =>
          setLanguage(event.currentTarget.value === 'ta' ? 'ta' : 'en')
        }
      >
        <option value="en" lang="en">
          English
        </option>
        <option value="ta" lang="ta">
          தமிழ்
        </option>
      </select>
    </label>
  );
}
