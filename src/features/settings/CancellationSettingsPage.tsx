import { ErrorState, Loading, PageTitle } from '@/components/ui/Workspace';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useTranslation } from '@/i18n/useLanguage';
import { errorMessage, save } from '@/services/api';
import { demoMode } from '@/services/demoMode';
import type { Settings } from '@/types/workspace';
import {
  cancellationPolicy,
  type CancellationPolicy,
} from '@/utils/cancellation';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';

type CancellationRule = {
  scenario: string;
  timing: string;
  hours?: keyof CancellationPolicy;
  fee?: keyof CancellationPolicy;
  basis?: string;
};

const scenarios: CancellationRule[] = [
  {
    scenario: 'Free cancellation',
    timing: 'After booking, before arrival',
    hours: 'graceHours',
  },
  {
    scenario: 'Standard cancellation',
    timing: 'After the free window, before the late cutoff',
    fee: 'beforeArrival',
    basis: 'Of the booking charge',
  },
  {
    scenario: 'Late cancellation',
    timing: 'Before scheduled arrival',
    hours: 'lateHours',
    fee: 'lateFee',
    basis: 'Of the booking charge',
  },
  {
    scenario: 'Early checkout',
    timing: 'After check-in',
    fee: 'afterArrival',
    basis: 'Of the unused charges',
  },
  {
    scenario: 'No-show',
    timing: 'After scheduled arrival with no check-in',
    hours: 'noShowHours',
    fee: 'noShowFee',
    basis: 'Of the booking charge',
  },
  { scenario: 'Cancelled by SRC', timing: 'Any time' },
];

export function CancellationSettingsPage() {
  const { settings, settingsError, refreshSettings } = useWorkspace();
  if (!settings && settingsError)
    return <ErrorState message={settingsError} retry={refreshSettings} />;
  if (!settings) return <Loading />;
  return (
    <CancellationForm
      saved={settings.cancellation_policy}
      onSaved={refreshSettings}
    />
  );
}

function CancellationForm({
  saved,
  onSaved,
}: {
  saved: string;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const [rules, setRules] = useState(() => cancellationPolicy(saved));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = Object.fromEntries(
      Array.from(data, ([key, value]) => [key, Number(value)]),
    );
    setPending(true);
    setError('');
    try {
      const updated = await save<Settings>(
        '/settings/cancellation-policy',
        next,
        'patch',
      );
      setRules(cancellationPolicy(updated.cancellation_policy));
      onSaved();
      toast.success(t('Cancellation fees saved'));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  function numberInput(
    key: keyof CancellationPolicy,
    label: string,
    unit: string,
  ) {
    return (
      <label className="cancellation-value">
        <input
          key={rules[key]}
          name={key}
          type="number"
          min={0}
          max={100}
          step={1}
          defaultValue={rules[key]}
          aria-label={label}
          required
        />
        <span aria-hidden="true">{unit}</span>
      </label>
    );
  }

  return (
    <>
      <PageTitle
        title={t('Cancellation fees')}
        description={t(
          'Set what guests pay when they cancel, leave early, or do not arrive.',
        )}
      />
      <form className="form-stack" onSubmit={submit}>
        <p className="notice">
          {t(
            demoMode
              ? 'New bookings use these rates. Bookings with a saved policy keep those rates. Older bookings without a saved policy use the current rates.'
              : 'These settings are saved for future use. Automatic cancellation fees currently apply in the browser demo.',
          )}
        </p>
        <section className="panel">
          <div className="table-scroll">
            <table
              className="cancellation-rules"
              aria-label={t('Cancellation fees')}
            >
              <thead>
                <tr>
                  <th scope="col">{t('Scenario')}</th>
                  <th scope="col">{t('When it applies')}</th>
                  <th scope="col">{t('Fee')}</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.map(({ scenario, timing, hours, fee, basis }) => (
                  <tr key={scenario}>
                    <th scope="row">{t(scenario)}</th>
                    <td>
                      {hours &&
                        numberInput(
                          hours,
                          t(scenario) + ' · ' + t('Hours'),
                          t('Hours'),
                        )}
                      <span>{t(timing)}</span>
                    </td>
                    <td>
                      {fee ? (
                        numberInput(
                          fee,
                          t(scenario) + ' · ' + t('Fee (%)'),
                          '%',
                        )
                      ) : (
                        <strong>0%</strong>
                      )}
                      {basis && (
                        <small className="block text-muted">{t(basis)}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="form-actions">
          <button className="button primary" disabled={pending}>
            {t(pending ? 'Saving…' : 'Save cancellation fees')}
          </button>
        </div>
      </form>
    </>
  );
}
