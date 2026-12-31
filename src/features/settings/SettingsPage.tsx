import { savedToast } from '@/components/common/savedToast';
import { demoMode } from '@/services/demoMode';
import {
  defaultInvoiceFooter,
  invoiceBusinessDetails,
} from '@/config/business';
import { useTranslation } from '@/i18n/useLanguage';
import { SampleFillButton } from '@/components/forms/SampleFillButton';
import { Save, Upload } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { errorMessage, save } from '@/services/api';
import type { Settings } from '@/types/workspace';

export function SettingsPage() {
  const t = useTranslation();
  const record = useQuery<Settings>('/settings');
  const { refreshSettings } = useWorkspace();
  if (record.loading) return <Loading />;
  if (!record.data)
    return (
      <ErrorState
        message={record.error ?? t('Settings unavailable.')}
        retry={record.reload}
      />
    );
  return <SettingsForm initial={record.data} onSaved={refreshSettings} />;
}
function SettingsForm({
  initial,
  onSaved,
}: {
  initial: Settings;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const filled = (saved: Settings) => ({
    ...saved,
    invoice_footer: saved.invoice_footer.trim()
      ? saved.invoice_footer
      : defaultInvoiceFooter,
  });
  const [settings, setSettings] = useState(() => filled(initial));
  // The saved details this form is based on. Typing is never replaced.
  const [opened, setOpened] = useState(initial);
  const [typed, setTyped] = useState(false);
  if (initial !== opened && !typed) {
    setOpened(initial);
    setSettings(filled(initial));
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState('');
  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    setTyped(true);
    setSettings((prior) => ({ ...prior, [key]: value }));
  }
  function fillSample() {
    setError('');
    setTyped(true);
    setSettings((prior) => ({
      ...prior,
      ...invoiceBusinessDetails,
      invoice_prefix: 'DEMO',
      booking_prefix: 'TEST',
      invoice_footer: prior.invoice_footer.trim()
        ? prior.invoice_footer
        : defaultInvoiceFooter,
    }));
  }
  function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    if (
      file.size > 200_000 ||
      !['image/png', 'image/jpeg'].includes(file.type)
    ) {
      setLogoError(
        file.size > 200_000
          ? 'This file is too large. Choose a logo that is 200 KB or smaller.'
          : 'Choose a PNG or JPEG image.',
      );
      input.value = '';
      return;
    }
    setLogoError('');
    const reader = new FileReader();
    reader.onload = () => {
      change('logo', String(reader.result));
      input.value = '';
    };
    reader.onerror = () => {
      input.value = '';
      setLogoError('The logo could not be read.');
    };
    reader.readAsDataURL(file);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const { cancellation_policy, ...businessDetails } = settings;
      void cancellation_policy;
      const next = await save<Settings>(
        '/settings',
        businessDetails,
        'put',
        opened,
      );
      setSettings(filled(next));
      setTyped(false);
      onSaved();
      savedToast(next, t('Business settings saved'));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  function input(
    key:
      | 'name'
      | 'phone'
      | 'email'
      | 'gstin'
      | 'booking_prefix'
      | 'invoice_prefix'
      | 'rental_invoice_prefix',
    title: string,
    type = 'text',
    required = false,
  ) {
    return (
      <Field label={title}>
        <input
          value={settings[key] ?? ''}
          type={type}
          required={required}
          step={type === 'number' ? '.01' : undefined}
          min={type === 'number' ? 0 : undefined}
          max={type === 'number' ? 100 : undefined}
          onChange={(e) => change(key, e.target.value)}
        />
      </Field>
    );
  }
  function area(
    key: 'address' | 'bank_details' | 'invoice_footer',
    title: string,
    placeholder?: string,
  ) {
    return (
      <Field label={title} wide>
        <textarea
          value={settings[key]}
          placeholder={placeholder}
          onChange={(e) => change(key, e.target.value)}
          maxLength={2000}
        />
      </Field>
    );
  }
  return (
    <>
      <PageTitle
        title={t('Business details')}
        actions={<SampleFillButton onClick={fillSample} disabled={pending} />}
        description={t(
          'Set the business details and branding used on printed invoices.',
        )}
      />
      <form className="form-stack" onSubmit={submit}>
        <div className="details-grid">
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Business identity')}</h2>
            </div>
            <div className="panel-body input-grid">
              {input('name', t('Business name'), 'text', true)}
              {input('phone', t('Phone'))}
              {input('email', t('Email address'), 'email')}
              {input('gstin', t('GSTIN (if applicable)'))}
              {area('address', t('Business address'))}
              <div className="field field-wide">
                <span>{t('Business logo')}</span>
                <div className="logo-upload">
                  {settings.logo && (
                    <img
                      src={settings.logo}
                      className="logo-preview"
                      alt={t('Business logo preview')}
                    />
                  )}
                  <div className="logo-upload-actions">
                    <label className="button secondary logo-upload-button">
                      <Upload size={16} />
                      {settings.logo ? t('Change logo') : t('Upload logo')}
                      <input
                        className="logo-file-input"
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(e) => upload(e.currentTarget)}
                        aria-label={t('Upload logo')}
                        aria-invalid={Boolean(logoError)}
                        aria-describedby={logoError ? 'logo-error' : undefined}
                      />
                    </label>
                    {settings.logo && (
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => change('logo', '')}
                      >
                        {t('Remove logo')}
                      </button>
                    )}
                    <small>{t('PNG or JPEG up to 200 KB.')}</small>
                  </div>
                </div>
                {logoError && (
                  <p id="logo-error" className="form-error" role="alert">
                    {t(logoError)}
                  </p>
                )}
              </div>
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>{t('Printed invoice')}</h2>
            </div>
            <div className="panel-body input-grid">
              {input(
                'invoice_prefix',
                t('Booking invoice number prefix'),
                'text',
                true,
              )}
              {!demoMode &&
                input(
                  'rental_invoice_prefix',
                  t('Rental invoice number prefix'),
                  'text',
                  true,
                )}
              {input(
                'booking_prefix',
                t('Booking reference prefix'),
                'text',
                true,
              )}
              {area('bank_details', t('Bank or payment details'))}
              {area(
                'invoice_footer',
                t('Declaration and footer'),
                t(
                  'e.g. We confirm that the charges listed are correct. Thank you for choosing Sri Ranga Complex.',
                ),
              )}
            </div>
          </section>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="form-actions">
          <button className="button primary" disabled={pending}>
            <Save size={17} />
            {pending ? t('Saving…') : t('Save settings')}
          </button>
        </div>
      </form>
    </>
  );
}
