import { useTranslation } from '@/i18n/useLanguage';
import { Sparkles } from 'lucide-react';
import type { MouseEventHandler, ReactNode } from 'react';

export function SampleFillButton({
  onClick,
  disabled,
  children = 'Auto-fill sample',
}: {
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslation();
  if (!import.meta.env.DEV) return null;
  return (
    <button
      className="button secondary sample-fill"
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <Sparkles size={16} aria-hidden="true" />{' '}
      {typeof children === 'string' ? t(children) : children}
    </button>
  );
}
