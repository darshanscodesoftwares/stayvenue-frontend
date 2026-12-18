import { useTranslation } from '@/i18n/useLanguage';
import type { Pricing } from '@/utils/pricing';
import { Field } from '@/components/ui/Workspace';

export function PricingFields({
  value,
  onChange,
  currency,
}: {
  value: Pricing;
  onChange: (value: Pricing) => void;
  currency: string;
}) {
  const t = useTranslation();
  return (
    <div className="input-grid">
      <Field
        label={t('Negotiated package total ({0})', currency)}
        hint={t(
          'Optional. Replaces the line subtotal before discount and tax.',
        )}
      >
        <input
          type="number"
          min="0"
          step=".01"
          inputMode="decimal"
          value={value.package_price}
          onChange={(e) =>
            onChange({ ...value, package_price: e.target.value })
          }
          placeholder={t('Use line subtotal')}
        />
      </Field>
      <Field label={t('Discount type')}>
        <select
          value={value.discount_type}
          onChange={(e) =>
            onChange({
              ...value,
              discount_type: e.target.value === 'percent' ? 'percent' : 'fixed',
            })
          }
        >
          <option value="fixed">{t('Fixed amount')}</option>
          <option value="percent">{t('Percentage')}</option>
        </select>
      </Field>
      <Field
        label={
          value.discount_type === 'percent'
            ? t('Discount (%)')
            : t('Discount ({0})', currency)
        }
      >
        <input
          type="number"
          min="0"
          max={value.discount_type === 'percent' ? 100 : undefined}
          step=".01"
          value={value.discount_value}
          onChange={(e) =>
            onChange({ ...value, discount_value: e.target.value })
          }
        />
      </Field>
      <Field
        label={t('Tax rate (%)')}
        hint={t('Use zero for non-tax billing.')}
      >
        <input
          type="number"
          min="0"
          max="100"
          step=".01"
          value={value.tax_rate}
          onChange={(e) => onChange({ ...value, tax_rate: e.target.value })}
        />
      </Field>
    </div>
  );
}
