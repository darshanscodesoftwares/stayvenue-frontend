import { savedToast } from '@/components/common/savedToast';
import { useTranslation } from '@/i18n/useLanguage';
import { SampleFillButton } from '@/components/forms/SampleFillButton';
import { findSampleCustomer, sampleCustomer } from '@/utils/sampleData';
import { labelize, rentalPeriod } from '@/utils/format';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CustomerPicker } from '@/components/forms/CustomerPicker';
import { PricingFields } from '@/components/forms/PricingFields';
import { pricingPayload, type Pricing } from '@/utils/pricing';
import {
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { errorMessage, save } from '@/services/api';
import type {
  Customer,
  Invoice,
  Kind,
  Page,
  Service,
  Settings,
} from '@/types/workspace';

type Line = {
  key: string;
  kind: Kind;
  description: string;
  quantity: string;
  unit: string;
  unit_price: string;
  hsn: string;
};
const emptyLine = (): Line => ({
  key: crypto.randomUUID(),
  kind: 'service',
  description: '',
  quantity: '1',
  unit: 'item',
  unit_price: '',
  hsn: '',
});
export function InvoiceEditor() {
  const t = useTranslation();
  const { id } = useParams();
  const { settings, settingsError, refreshSettings } = useWorkspace();
  const draft = useQuery<Invoice>(id ? '/invoices/' + id : null);
  if (draft.loading || (!settings && !settingsError && !draft.error))
    return <Loading />;
  if (draft.error || !settings)
    return (
      <ErrorState
        message={
          draft.error ?? settingsError ?? t('Business settings unavailable.')
        }
        retry={draft.error ? draft.reload : refreshSettings}
      />
    );
  if (draft.data && draft.data.status !== 'draft')
    return <ErrorState message={t('Only draft invoices can be edited.')} />;
  return <InvoiceForm settings={settings} prior={draft.data} />;
}

function InvoiceForm({
  settings,
  prior,
}: {
  settings: Settings;
  prior?: Invoice;
}) {
  const t = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const startingId = prior?.customer_id ?? params.get('customer') ?? '';
  const selected = useQuery<{ customer: Customer }>(
    !prior && startingId ? '/customers/' + startingId + '/history' : null,
  );
  const fromBooking = Boolean(prior?.booking_id);
  const services = useQuery<Page<Service>>(
    fromBooking ? null : '/services?limit=100',
  );
  // As this form started, even if the record reloads meanwhile.
  const [opened] = useState(prior);
  const [customer, setCustomer] = useState<Customer>();
  const [customerDraft, setCustomerDraft] = useState<typeof sampleCustomer>();
  const [customerId, setCustomerId] = useState(startingId);
  const [day, setDay] = useState(prior?.invoice_day ?? settings.today);
  const [lines, setLines] = useState<Line[]>(() =>
    prior
      ? prior.items.map((item) => ({
          key: item.id,
          kind: item.kind,
          description: item.description,
          quantity: String(item.quantity),
          unit: item.unit,
          unit_price: String(item.unit_price),
          hsn: item.hsn ?? '',
        }))
      : [emptyLine()],
  );
  const [pricing, setPricing] = useState<Pricing>({
    package_price: String(prior?.package_price ?? ''),
    discount_type: prior?.discount_type ?? 'fixed',
    discount_value: String(prior?.discount_value ?? '0'),
    tax_rate: String(prior?.tax_rate ?? settings.tax_rate),
  });
  const [pending, setPending] = useState(false);
  const [fillingSample, setFillingSample] = useState(false);
  const [error, setError] = useState('');
  const code = prior?.currency ?? settings.currency;
  function update(key: string, changes: Partial<Line>) {
    setLines((items) =>
      items.map((item) => (item.key === key ? { ...item, ...changes } : item)),
    );
  }
  async function fillSample() {
    setFillingSample(true);
    setError('');
    try {
      if (!customerId) {
        const existing = await findSampleCustomer();
        if (existing) {
          setCustomer(existing);
          setCustomerId(existing.id);
        } else setCustomerDraft(sampleCustomer);
      }
      setLines((current) => {
        const description = 'Sample decoration';
        const blank = current.findIndex(
          (line) => !line.description && !line.unit_price,
        );
        if (current.some((line) => line.description === description))
          return current;
        const line = { ...emptyLine(), description, unit_price: '500' };
        return blank === -1
          ? [...current, line]
          : current.map((item, index) => (index === blank ? line : item));
      });
      setDay((current) => current || settings.today);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setFillingSample(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const invoice = await save<Invoice>(
        prior ? '/invoices/' + prior.id : '/invoices',
        {
          customer_id: customerId,
          invoice_date: day,
          items: lines,
          ...pricingPayload(pricing),
        },
        prior ? 'put' : 'post',
        opened,
      );
      savedToast(invoice, t('Invoice draft saved'));
      navigate(
        (prior?.rental ? '/rental-invoices/' : '/invoices/') + invoice.id,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <PageTitle
        title={prior ? t('Edit invoice draft') : t('New direct invoice')}
        back={
          prior
            ? (prior.rental ? '/rental-invoices/' : '/invoices/') + prior.id
            : '/invoices'
        }
        actions={
          <SampleFillButton
            disabled={pending || fillingSample}
            onClick={() => void fillSample()}
          />
        }
        description={
          prior?.booking_reference
            ? t('Booking {0}', prior.booking_reference)
            : prior?.rental
              ? prior.rental.shop +
                ' · ' +
                rentalPeriod(prior.rental.month, prior.rental)
              : undefined
        }
      />
      <form className="form-stack" onSubmit={submit}>
        <fieldset className="form-stack min-w-0" disabled={fillingSample}>
          <div className={fromBooking ? 'form-stack' : 'details-grid'}>
            <div className="details-column">
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('Billing details')}</h2>
                </div>
                <div className="panel-body form-stack">
                  <CustomerPicker
                    value={customerId}
                    draft={customerDraft}
                    onDismissDraft={() => setCustomerDraft(undefined)}
                    disabled={Boolean(prior?.booking_id || prior?.rental)}
                    selected={
                      customer ??
                      (prior
                        ? { ...prior.customer, id: prior.customer_id }
                        : selected.data?.customer)
                    }
                    onChange={(entry) => {
                      setCustomer(entry);
                      setCustomerId(entry.id);
                    }}
                  />
                  <Field label={t('Invoice date')}>
                    <input
                      type="date"
                      required
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                    />
                  </Field>
                </div>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('Itemized charges')}</h2>
                </div>
                <div className="panel-body">
                  {lines.map((item, index) => (
                    <div className="line-editor" key={item.key}>
                      <div className="line-editor-header">
                        <h3>{t('Charge {0}', index + 1)}</h3>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={t('Remove charge {0}', index + 1)}
                          onClick={() =>
                            setLines(
                              lines.filter((entry) => entry.key !== item.key),
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <div className="input-grid">
                        <Field label={t('Description')} wide>
                          <input
                            value={item.description}
                            required
                            maxLength={160}
                            onChange={(e) =>
                              update(item.key, { description: e.target.value })
                            }
                          />
                        </Field>
                        {!fromBooking && (
                          <>
                            <Field label={t('Charge type')}>
                              <select
                                value={item.kind}
                                onChange={(e) =>
                                  update(item.key, {
                                    kind: e.target.value as Kind,
                                  })
                                }
                              >
                                {['lodging', 'venue', 'service', 'rent'].map(
                                  (kind) => (
                                    <option value={kind} key={kind}>
                                      {labelize(kind)}
                                    </option>
                                  ),
                                )}
                              </select>
                            </Field>
                            <Field label={t('Unit')}>
                              <input
                                value={item.unit}
                                required
                                maxLength={35}
                                onChange={(e) =>
                                  update(item.key, { unit: e.target.value })
                                }
                              />
                            </Field>
                          </>
                        )}
                        <Field label={t('HSN/SAC code (optional)')}>
                          <input
                            value={item.hsn}
                            inputMode="numeric"
                            pattern="\d{4,8}"
                            title={t('4 to 8 digits')}
                            maxLength={8}
                            onChange={(e) =>
                              update(item.key, { hsn: e.target.value })
                            }
                          />
                        </Field>
                        <Field label={t('Quantity')}>
                          <input
                            type="number"
                            min=".001"
                            step=".001"
                            required
                            value={item.quantity}
                            onChange={(e) =>
                              update(item.key, { quantity: e.target.value })
                            }
                          />
                        </Field>
                        <Field label={t('Unit price ({0})', code)}>
                          <input
                            type="number"
                            min="0"
                            step=".01"
                            required
                            value={item.unit_price}
                            onChange={(e) =>
                              update(item.key, { unit_price: e.target.value })
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  ))}
                  <div className="mini-actions">
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => setLines([...lines, emptyLine()])}
                    >
                      <Plus size={17} /> {t('Add custom charge')}
                    </button>
                    {!!services.data?.items.some(
                      (service) => service.active,
                    ) && (
                      <select
                        className="max-w-52"
                        aria-label={t('Add a saved service')}
                        value=""
                        onChange={(e) => {
                          const service = services.data?.items.find(
                            (item) => item.id === e.target.value,
                          );
                          if (service)
                            setLines([
                              ...lines,
                              {
                                ...emptyLine(),
                                description: service.name,
                                unit_price: String(service.default_price),
                              },
                            ]);
                        }}
                      >
                        <option value="">{t('Add a saved service')}</option>
                        {services.data.items
                          .filter((service) => service.active)
                          .map((service) => (
                            <option key={service.id} value={service.id}>
                              {service.name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                </div>
              </section>
            </div>
            {!fromBooking && (
              <section className="panel self-start">
                <div className="panel-heading">
                  <h2>{t('Pricing')}</h2>
                </div>
                <div className="panel-body form-stack">
                  <PricingFields
                    value={pricing}
                    onChange={setPricing}
                    currency={code}
                  />
                  <p className="notice">
                    {t('Review the saved totals before issuing the invoice.')}
                  </p>
                </div>
              </section>
            )}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
          <div className="form-actions">
            <button
              className="button primary"
              type="submit"
              disabled={pending || !lines.length}
            >
              {pending ? t('Saving…') : t('Save draft')}
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}
