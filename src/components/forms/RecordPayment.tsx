import { savedToast } from '@/components/common/savedToast';
import { useTranslation } from '@/i18n/useLanguage';
import { currency, labelize } from '@/utils/format';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Dialog, Field } from '@/components/ui/Workspace';
import { errorMessage, save } from '@/services/api';
import { clearDraft } from '@/services/formDrafts';
import type { Payment } from '@/types/workspace';

export function RecordPayment({
  parentId,
  parentType,
  payments,
  amountDue,
  code,
  methods,
  onClose,
  onSaved,
  deposit = false,
}: {
  parentId: string;
  parentType: 'booking' | 'invoice';
  /** The payments shown, so one that others record meanwhile is noticed. */
  payments: Payment[];
  amountDue: string | number;
  code: string;
  methods: string[];
  onClose: () => void;
  onSaved: () => void;
  deposit?: boolean;
}) {
  const t = useTranslation();
  // Kept with the draft, so trying again after a lost reply records it once.
  const [requestId] = useState(() => crypto.randomUUID());
  const [known] = useState(() => payments.map(({ id }) => id));
  const draftKey = `payment:${parentId}:${deposit}`;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const saved = await save<Payment>('/payments', {
        ...payload,
        parent_id: parentId,
        parent_type: parentType,
        kind: deposit ? 'deposit' : 'payment',
        known,
      });
      clearDraft(draftKey);
      savedToast(
        saved,
        deposit ? t('Security deposit recorded') : t('Payment recorded'),
      );
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  const sampleAmount = deposit ? 500 : Math.min(Number(amountDue), 500);
  return (
    <Dialog
      draftKey={draftKey}
      title={deposit ? t('Record security deposit') : t('Record payment')}
      onClose={onClose}
      onSubmit={submit}
      submit={t('Record')}
      pending={pending}
      sample={
        sampleAmount > 0 && methods[0]
          ? {
              amount: sampleAmount.toFixed(2),
              method: methods[0],
              reference: 'DEMO-' + requestId.slice(0, 8).toUpperCase(),
              notes: 'Sample payment for testing.',
            }
          : undefined
      }
      error={error}
    >
      <input type="hidden" name="request_id" defaultValue={requestId} />
      <p className="notice">
        {deposit
          ? t('Security deposits are tracked separately from invoice payments.')
          : t('Outstanding balance {0}', currency(amountDue, code))}
      </p>
      <div className="input-grid">
        <Field label={t('Amount ({0})', code)}>
          <input
            name="amount"
            required
            type="number"
            min=".01"
            max={deposit ? undefined : Number(amountDue)}
            step=".01"
            inputMode="decimal"
            // Starts at the full balance; typing replaces it for a part payment.
            defaultValue={
              !deposit && Number(amountDue) > 0 ? Number(amountDue) : undefined
            }
            onFocus={(event) => event.currentTarget.select()}
          />
        </Field>
        <Field label={t('Payment method')}>
          <select name="method" required>
            {methods.map((method) => (
              <option key={method} value={method}>
                {labelize(method)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Transaction reference')}>
          <input name="reference" maxLength={200} />
        </Field>
        <Field label={t('Notes')} wide>
          <textarea name="notes" maxLength={2000} />
        </Field>
      </div>
    </Dialog>
  );
}

export function RefundPayment({
  payment,
  onClose,
  onSaved,
}: {
  payment: Payment;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslation();
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [opened] = useState(payment);
  const draftKey = 'refund:' + payment.id;
  const available = Number(payment.refundable_amount ?? payment.net);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const saved = await save(
        '/payments/' + payment.id + '/refunds',
        payload,
        'post',
        opened,
      );
      clearDraft(draftKey);
      savedToast(saved, t('Refund recorded'));
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      draftKey={draftKey}
      title={t('Record refund')}
      onClose={onClose}
      onSubmit={submit}
      submit={t('Record refund')}
      pending={pending}
      sample={
        available > 0
          ? {
              amount: Math.min(available, 100).toFixed(2),
              reference: 'DEMO-' + requestId.slice(0, 8).toUpperCase(),
              reason: 'Sample refund for testing.',
            }
          : undefined
      }
      error={error}
    >
      <input type="hidden" name="request_id" defaultValue={requestId} />
      <p className="notice">
        {t('Available to refund on')} {payment.receipt_number || t('Payment')}{' '}
        {currency(available, payment.currency)}
      </p>
      <div className="input-grid">
        <Field label={t('Amount ({0})', payment.currency)}>
          <input
            name="amount"
            required
            type="number"
            min=".01"
            max={available}
            step=".01"
            inputMode="decimal"
          />
        </Field>
        <Field label={t('Transaction reference')}>
          <input name="reference" maxLength={200} />
        </Field>
        <Field label={t('Reason')} wide>
          <input name="reason" required maxLength={160} />
        </Field>
      </div>
    </Dialog>
  );
}
