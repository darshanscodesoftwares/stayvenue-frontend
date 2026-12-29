import { useTranslation } from '@/i18n/useLanguage';
import { SampleFillButton } from '@/components/forms/SampleFillButton';
import { findSampleCustomer, sampleCustomer } from '@/utils/sampleData';
import { currency, labelize, nextDay } from '@/utils/format';
import { BedDouble, Plus, Theater, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CustomerPicker } from '@/components/forms/CustomerPicker';
import { pricingPayload } from '@/utils/pricing';
import {
  ErrorState,
  Field,
  Loading,
  PageTitle,
} from '@/components/ui/Workspace';
import { useQuery } from '@/hooks/useQuery';
import { useWorkspace } from '@/hooks/useWorkspace';
import { errorMessage, get, query, save } from '@/services/api';
import type {
  Booking,
  Customer,
  Kind,
  Resource,
  Settings,
} from '@/types/workspace';

type Line = {
  key: string;
  kind: Kind;
  resource_id: string;
  service_id: string;
  description: string;
  start: string;
  end: string;
  quantity: string;
  unit: string;
  unit_price: string;
  original?: string;
};

export function BookingEditor() {
  const t = useTranslation();
  const { id } = useParams();
  const { settings, settingsError, refreshSettings } = useWorkspace();
  const booking = useQuery<Booking>(id ? '/bookings/' + id : null);
  if (booking.loading || (!settings && !settingsError && !booking.error))
    return <Loading />;
  if (booking.error || !settings)
    return (
      <ErrorState
        message={
          booking.error ?? settingsError ?? t('Business settings unavailable.')
        }
        retry={booking.error ? booking.reload : refreshSettings}
      />
    );
  return <BookingForm settings={settings} prior={booking.data} />;
}

function BookingForm({
  settings,
  prior,
}: {
  settings: Settings;
  prior?: Booking;
}) {
  const t = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const preselectedId = prior?.customer_id ?? params.get('customer') ?? '';
  const preselected = useQuery<{ customer: Customer }>(
    preselectedId ? '/customers/' + preselectedId + '/history' : null,
  );
  const [selected, setSelected] = useState<Customer>();
  // The version this form started from, even if the record reloads meanwhile.
  const [baseVersion] = useState(prior?.updated_at);
  const [customerDraft, setCustomerDraft] = useState<typeof sampleCustomer>();
  const [details, setDetails] = useState({
    customer_id: preselectedId,
    guests: String(prior?.guests ?? 1),
    lodging_guests: String(prior?.lodging_guests ?? 1),
    status: prior?.status === 'pending' ? 'pending' : 'confirmed',
    event_name: prior?.event_name ?? '',
    event_type: prior?.event_type ?? '',
    notes: prior?.notes ?? '',
  });
  const [packagePrice, setPackagePrice] = useState(
    String(prior?.package_price ?? ''),
  );
  const taxRate = String(prior?.tax_rate ?? settings.tax_rate);
  const initialLine = (kind: Kind, day = settings.today): Line => ({
    key: crypto.randomUUID(),
    kind,
    resource_id: '',
    service_id: '',
    description: '',
    start: day + 'T' + (kind === 'lodging' ? settings.check_in : '17:00'),
    end:
      kind === 'lodging'
        ? nextDay(day) + 'T' + settings.check_out
        : day + 'T20:00',
    quantity: kind === 'service' ? '1' : '',
    unit: 'item',
    unit_price: '',
  });
  const [lines, setLines] = useState<Line[]>(() =>
    prior
      ? prior.items.map((item) => ({
          key: item.id,
          kind: item.kind,
          resource_id: item.room_id ?? item.hall_id ?? '',
          service_id: item.service_id ?? '',
          description: item.description,
          start: item.start ?? '',
          end: item.end ?? '',
          quantity: String(item.quantity),
          unit: item.unit,
          unit_price: String(item.unit_price),
          original: item.room_id ?? item.hall_id ?? undefined,
        }))
      : [],
  );
  const [pending, setPending] = useState(false);
  const [fillingSample, setFillingSample] = useState(false);
  const [sampleNotice, setSampleNotice] = useState('');
  const [error, setError] = useState('');
  const code = prior?.currency ?? settings.currency;
  const venueSelected = lines.some((line) => line.kind === 'venue');
  const isCombined =
    venueSelected && lines.some((line) => line.kind === 'lodging');
  const hasResources = lines.some((line) => line.kind !== 'service');
  const hasPackage = isCombined || prior?.package_price != null;
  const hasPricing =
    hasPackage || Number(taxRate) > 0 || Number(prior?.discount_value) > 0;
  const update = (key: string, changes: Partial<Line>) => {
    setSampleNotice('');
    setLines((list) =>
      list.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    );
  };
  function add(kind: Kind) {
    setSampleNotice('');
    setLines((list) => [...list, initialLine(kind)]);
  }
  async function autofillSample() {
    setFillingSample(true);
    setSampleNotice('');
    setError('');
    const day = nextDay(settings.today);
    const room = initialLine('lodging', day);
    const venue = initialLine('venue', day);
    const availability = (line: Line) =>
      get<Resource[]>(
        query('/availability', { start: line.start, end: line.end }),
      );
    try {
      const [roomOptions, venueOptions, existing] = await Promise.all([
        availability(room),
        availability(venue),
        details.customer_id ? undefined : findSampleCustomer(),
      ]);
      const availableRoom = roomOptions.find(
        (entry) => entry.kind === 'lodging' && entry.available,
      );
      const availableVenue = venueOptions.find(
        (entry) => entry.kind === 'venue' && entry.available,
      );
      const sampleLines: Line[] = [];
      if (availableRoom)
        sampleLines.push({
          ...room,
          resource_id: availableRoom.id,
          unit_price: availableRoom.default_price,
        });
      if (availableVenue)
        sampleLines.push({
          ...venue,
          resource_id: availableVenue.id,
          unit_price: availableVenue.default_price,
        });
      setLines(sampleLines.length ? sampleLines : [room]);
      if (!sampleLines.length) {
        setSampleNotice(
          'No room or venue was available for the sample times. Select different dates or add inventory in Setup.',
        );
      }
      if (existing) setSelected(existing);
      else if (!details.customer_id) setCustomerDraft(sampleCustomer);
      setDetails((current) => ({
        ...current,
        customer_id: existing?.id ?? current.customer_id,
        guests: String(
          availableVenue
            ? Math.min(20, availableVenue.capacity)
            : Math.min(2, availableRoom?.capacity ?? 2),
        ),
        lodging_guests: String(Math.min(2, availableRoom?.capacity ?? 2)),
        status: 'pending',
        event_name:
          current.event_name || (availableVenue ? 'Sample reception' : ''),
        notes: current.notes || 'Sample booking for testing.',
      }));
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
    const submitter = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const items = lines.map((line) =>
      line.kind === 'service'
        ? {
            kind: line.kind,
            service_id: line.service_id || undefined,
            description: line.description || undefined,
            quantity: line.quantity,
            unit: line.unit || 'item',
            unit_price: line.unit_price || undefined,
          }
        : {
            kind: line.kind,
            resource_id: line.resource_id,
            start: line.start,
            end: line.end,
            quantity: line.quantity || undefined,
            unit_price: line.unit_price || undefined,
          },
    );
    try {
      const result = await save<Booking>(
        prior ? '/bookings/' + prior.id : '/bookings',
        {
          ...details,
          base_updated_at: baseVersion,
          lodging_guests: isCombined ? details.lodging_guests : undefined,
          ...pricingPayload({
            package_price: hasPackage ? packagePrice : '',
            discount_type: prior?.discount_type ?? 'fixed',
            discount_value: String(prior?.discount_value ?? '0'),
            tax_rate: taxRate,
          }),
          items,
        },
        prior ? 'put' : 'post',
      );
      toast.success(
        result.sync
          ? t('Saved on this device. It will sync when the server is reached.')
          : prior
            ? t('Booking updated')
            : t('Booking created'),
      );
      // Payments are recorded against synced bookings only.
      navigate(
        '/bookings/' +
          result.id +
          (submitter?.value === 'advance' && !result.sync
            ? '?payment=advance'
            : ''),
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
        title={prior ? t('Edit {0}', prior.reference) : t('New booking')}
        back={prior ? '/bookings/' + prior.id : '/bookings'}
        description={t(
          'Reserve rooms, an event venue, or both under one booking.',
        )}
        actions={
          (prior || !lines.length) && (
            <SampleFillButton
              disabled={fillingSample || pending}
              onClick={() => {
                if (prior)
                  setDetails((current) => ({
                    ...current,
                    notes: 'Sample booking note for testing.',
                  }));
                else void autofillSample();
              }}
            >
              {fillingSample
                ? t('Checking availability…')
                : t('Auto-fill sample')}
            </SampleFillButton>
          )
        }
      />
      <form className="form-stack" onSubmit={submit}>
        <fieldset className="form-stack min-w-0" disabled={fillingSample}>
          {sampleNotice && (
            <p className="notice" role="status">
              {t(sampleNotice)}
            </p>
          )}
          <div className={hasPricing ? 'details-grid' : 'form-stack'}>
            <div className="details-column">
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('Customer and booking details')}</h2>
                </div>
                <div className="panel-body form-stack">
                  <CustomerPicker
                    value={details.customer_id}
                    draft={customerDraft}
                    onDismissDraft={() => setCustomerDraft(undefined)}
                    selected={selected ?? preselected.data?.customer}
                    onChange={(customer) => {
                      setSelected(customer);
                      setDetails({ ...details, customer_id: customer.id });
                    }}
                  />
                  <div className="input-grid">
                    <Field
                      label={venueSelected ? t('Event guests') : t('Guests')}
                    >
                      <input
                        type="number"
                        min="1"
                        max="100000"
                        required
                        value={details.guests}
                        onChange={(e) =>
                          setDetails({ ...details, guests: e.target.value })
                        }
                      />
                    </Field>
                    {isCombined && (
                      <Field label={t('Lodging guests')}>
                        <input
                          type="number"
                          min="1"
                          max="100000"
                          required
                          value={details.lodging_guests}
                          onChange={(e) =>
                            setDetails({
                              ...details,
                              lodging_guests: e.target.value,
                            })
                          }
                        />
                      </Field>
                    )}
                    <Field label={t('Booking status')}>
                      <select
                        value={details.status}
                        onChange={(e) =>
                          setDetails({ ...details, status: e.target.value })
                        }
                      >
                        <option
                          value="pending"
                          disabled={prior?.status === 'confirmed'}
                        >
                          {t('Pending')}
                        </option>
                        <option value="confirmed">{t('Confirmed')}</option>
                      </select>
                    </Field>
                    {venueSelected && (
                      <>
                        <Field label={t('Event name')}>
                          <input
                            value={details.event_name}
                            onChange={(e) =>
                              setDetails({
                                ...details,
                                event_name: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label={t('Event type')}>
                          <input
                            value={details.event_type}
                            onChange={(e) =>
                              setDetails({
                                ...details,
                                event_type: e.target.value,
                              })
                            }
                            placeholder={t('Reception, conference…')}
                          />
                        </Field>
                      </>
                    )}
                    <Field label={t('Booking notes')} wide>
                      <textarea
                        value={details.notes}
                        onChange={(e) =>
                          setDetails({ ...details, notes: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                </div>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('Rooms, venues, and add-ons')}</h2>
                </div>
                <div className="panel-body">
                  {lines.map((line) => (
                    <BookingLine
                      key={line.key}
                      line={line}
                      code={code}
                      update={(changes) => update(line.key, changes)}
                      remove={() =>
                        setLines((list) =>
                          list.filter((entry) => entry.key !== line.key),
                        )
                      }
                    />
                  ))}
                  <div className="mini-actions">
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => add('lodging')}
                    >
                      <BedDouble size={17} /> {t('Add room')}
                    </button>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => add('venue')}
                    >
                      <Theater size={17} /> {t('Add venue')}
                    </button>
                    <button
                      className="button secondary"
                      type="button"
                      disabled={!hasResources}
                      onClick={() => add('service')}
                    >
                      <Plus size={17} /> {t('Add charge')}
                    </button>
                  </div>
                </div>
              </section>
            </div>
            {hasPricing && (
              <section className="panel self-start">
                <div className="panel-heading">
                  <h2>{t('Pricing')}</h2>
                </div>
                <div className="panel-body form-stack">
                  {hasPackage && (
                    <Field
                      label={t('Combined price ({0})', code)}
                      hint={t(
                        'Optional. Covers all room, venue, and add-on charges before tax.',
                      )}
                    >
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        value={packagePrice}
                        placeholder={t('Use individual prices')}
                        onChange={(event) =>
                          setPackagePrice(event.target.value)
                        }
                      />
                    </Field>
                  )}
                  <p className="text-muted">
                    GST is 18% on rooms and hall rental. Prices exclude GST.
                  </p>
                  {Number(prior?.discount_value) > 0 && (
                    <p>{t('The saved booking discount applies.')}</p>
                  )}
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
            {!prior && (
              <button
                className="button secondary"
                type="submit"
                value="advance"
                disabled={pending || !hasResources}
              >
                {t('Save & collect advance')}
              </button>
            )}
            <button
              className="button primary"
              type="submit"
              disabled={pending || !hasResources}
            >
              {pending
                ? t('Saving…')
                : prior
                  ? t('Save changes')
                  : t('Create booking')}
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}
function BookingLine({
  line,
  code,
  update,
  remove,
}: {
  line: Line;
  code: string;
  update: (changes: Partial<Line>) => void;
  remove: () => void;
}) {
  const t = useTranslation();
  const search =
    line.kind !== 'service' && line.start && line.end > line.start
      ? query('/availability', { start: line.start, end: line.end })
      : null;
  const options = useQuery<Resource[]>(search);
  const available =
    options.data?.filter((option) => option.kind === line.kind) ?? [];
  const selected = available.find((option) => option.id === line.resource_id);
  return (
    <div className="line-editor">
      <div className="line-editor-header">
        <h3>
          {line.kind === 'lodging'
            ? t('Room stay')
            : line.kind === 'venue'
              ? t('Venue reservation')
              : t('Additional service')}
        </h3>
        <button
          className="icon-button"
          type="button"
          onClick={remove}
          aria-label={t(
            'Remove {0}',
            t(line.kind === 'lodging' ? 'room' : line.kind),
          )}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div className="input-grid">
        {line.kind === 'service' ? (
          <Field label={t('Charge description')}>
            <input
              required
              value={line.description}
              onChange={(e) => update({ description: e.target.value })}
            />
          </Field>
        ) : (
          <>
            <Field
              label={line.kind === 'lodging' ? t('Check-in') : t('Event start')}
            >
              <input
                type="datetime-local"
                required
                value={line.start}
                onChange={(e) =>
                  update({ start: e.target.value, quantity: '' })
                }
              />
            </Field>
            <Field
              label={line.kind === 'lodging' ? t('Check-out') : t('Event end')}
            >
              <input
                type="datetime-local"
                required
                value={line.end}
                min={line.start || undefined}
                onChange={(e) => update({ end: e.target.value, quantity: '' })}
              />
            </Field>
            <Field
              label={line.kind === 'lodging' ? t('Room') : t('Venue')}
              wide
            >
              <select
                value={line.resource_id}
                required
                onChange={(e) =>
                  update({
                    resource_id: e.target.value,
                    unit_price: String(
                      options.data?.find(
                        (resource) => resource.id === e.target.value,
                      )?.default_price ?? '',
                    ),
                    quantity: '',
                  })
                }
              >
                <option value="">
                  {options.loading
                    ? t('Checking availability…')
                    : search
                      ? t('Choose an available resource')
                      : t('Enter valid dates first')}
                </option>
                {line.resource_id && !selected && (
                  <option value={line.resource_id}>
                    {options.loading
                      ? t('Loading selection…')
                      : t('Previously selected resource')}
                  </option>
                )}
                {available.map((entry) => (
                  <option
                    disabled={
                      !entry.available &&
                      line.original !== entry.id &&
                      line.resource_id !== entry.id
                    }
                    value={entry.id}
                    key={entry.id}
                  >
                    {entry.label} · {entry.capacity} {t('guests ·')}{' '}
                    {currency(entry.default_price, code)} /{' '}
                    {entry.pricing_type === 'custom'
                      ? 'booking'
                      : labelize(entry.pricing_type).toLowerCase()}
                    {!entry.available && line.original !== entry.id
                      ? ' · unavailable'
                      : ''}
                  </option>
                ))}
              </select>
            </Field>
            {options.error && (
              <p className="form-error field-wide">{options.error}</p>
            )}
            {options.data &&
              !available.some((entry) => entry.available) &&
              !line.resource_id && (
                <p className="notice field-wide">
                  {t('No availability for this time range.')}
                </p>
              )}
          </>
        )}
        <Field label={t('Unit price ({0})', code)}>
          <input
            type="number"
            min="0"
            step=".01"
            required={line.kind === 'service'}
            value={line.unit_price}
            placeholder={
              selected
                ? String(selected.default_price)
                : line.kind === 'service'
                  ? undefined
                  : t('Use standard rate')
            }
            onChange={(e) => update({ unit_price: e.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}
