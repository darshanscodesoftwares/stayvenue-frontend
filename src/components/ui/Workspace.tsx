import { useTranslation } from '@/i18n/useLanguage';
import { SampleFillButton } from '@/components/forms/SampleFillButton';
import { labelize } from '@/utils/format';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Inbox,
  LoaderCircle,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, FormEventHandler, ReactNode } from 'react';
import {
  clearDraft,
  fieldValues,
  fillFields,
  readDraft,
  writeDraft,
} from '@/services/formDrafts';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

export function PageTitle({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: string;
}) {
  const t = useTranslation();
  return (
    <header className="page-title">
      <div>
        {back && (
          <Link to={back} className="back-link">
            <ArrowLeft size={15} /> {t('Back')}
          </Link>
        )}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
export function Loading({ label = 'Loading…' }: { label?: string }) {
  const t = useTranslation();
  return (
    <div className="state-box" role="status">
      <LoaderCircle size={23} className="spinner" />
      <p>{t(label)}</p>
    </div>
  );
}
export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  const t = useTranslation();
  return (
    <div className="state-box error-state" role="alert">
      <AlertCircle size={23} />
      <p>{t(message)}</p>
      {retry && (
        <button className="button secondary" onClick={retry}>
          {t('Try again')}
        </button>
      )}
    </div>
  );
}
export function Empty({
  title = 'No records found',
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  const t = useTranslation();
  return (
    <div className="state-box">
      <span className="state-icon">
        <Inbox size={22} />
      </span>
      <strong>{t(title)}</strong>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function RecordViewLink({ to, label }: { to: string; label: string }) {
  const t = useTranslation();
  return (
    <Link className="text-button record-view" to={to} aria-label={label}>
      {t('View')} <ArrowRight size={15} aria-hidden="true" />
    </Link>
  );
}

export function Badge({ value, label }: { value: string; label?: string }) {
  useTranslation();
  return (
    <span className={`badge badge-${value}`}>{label ?? labelize(value)}</span>
  );
}
export function Field({
  label,
  children,
  wide,
  hint,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
  hint?: string;
}) {
  return (
    <label className={`field${wide ? ' field-wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Pagination({
  page,
  limit,
  total,
  onChange,
}: {
  page: number;
  limit: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const t = useTranslation();
  const pages = Math.max(1, Math.ceil(total / limit));
  if (!total) return null;
  return (
    <footer className="pagination">
      <span>
        {t(
          '{0}–{1} of {2}',
          (page - 1) * limit + 1,
          Math.min(page * limit, total),
          total,
        )}
      </span>
      <div>
        <button
          className="icon-button"
          type="button"
          aria-label={t('Previous page')}
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          className="icon-button"
          type="button"
          aria-label={t('Next page')}
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </footer>
  );
}
export function Dialog({
  title,
  children,
  onClose,
  onSubmit,
  submit = 'Save',
  submitDisabled = false,
  danger = false,
  pending = false,
  wide = false,
  error,
  sample,
  onClear,
  clearDisabled = false,
  draftKey,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  submit?: string;
  submitDisabled?: boolean;
  danger?: boolean;
  pending?: boolean;
  wide?: boolean;
  error?: string;
  sample?: Record<string, string> | (() => Record<string, string> | void);
  onClear?: () => void;
  clearDisabled?: boolean;
  /** Keeps what is typed in the form's named fields under this key. */
  draftKey?: string;
}) {
  const t = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogId = useId();
  const form = useRef<HTMLFormElement>(null);
  const initial = useRef<Record<string, string>>(undefined);
  const [drafted, setDrafted] = useState(() =>
    Boolean(draftKey && readDraft(draftKey)),
  );
  useEffect(() => {
    if (!draftKey || !form.current) return;
    initial.current ??= fieldValues(form.current);
    fillFields(form.current, readDraft(draftKey) ?? {});
  }, [draftKey]);
  function keepDraft(event: FormEvent<HTMLFormElement>) {
    // A popup opened from inside this one has a form of its own.
    const target = event.target as HTMLInputElement;
    if (!draftKey || target.form !== event.currentTarget) return;
    const values = fieldValues(event.currentTarget);
    const changed = Object.entries(values).some(
      ([name, value]) => value !== initial.current?.[name],
    );
    if (changed) writeDraft(draftKey, values);
    else clearDraft(draftKey);
    setDrafted(changed);
  }
  function clear() {
    if (onClear) return onClear();
    if (!draftKey) return;
    if (form.current) fillFields(form.current, initial.current ?? {});
    clearDraft(draftKey);
    setDrafted(false);
  }
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className={`dialog${wide ? ' dialog-wide' : ''}`}
      aria-labelledby={dialogId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <form
        ref={form}
        onInput={keepDraft}
        onSubmit={onSubmit ?? ((event) => event.preventDefault())}
      >
        <header className="dialog-header">
          <h2 id={dialogId}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t('Close dialog')}
            onClick={onClose}
            disabled={pending}
          >
            <X size={19} />
          </button>
        </header>
        <div className="dialog-body">
          {children}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <footer className="dialog-footer">
          {sample && (
            <SampleFillButton
              disabled={pending}
              onClick={(event) => {
                const values = typeof sample === 'function' ? sample() : sample;
                if (!values) return;
                const fields = event.currentTarget.form?.elements;
                for (const [name, value] of Object.entries(values)) {
                  const field = fields?.namedItem(name);
                  if (
                    (field instanceof HTMLInputElement &&
                      field.type !== 'file') ||
                    field instanceof HTMLSelectElement ||
                    field instanceof HTMLTextAreaElement
                  ) {
                    if (!field.disabled) field.value = value;
                  }
                }
              }}
            />
          )}
          {(onClear || draftKey) && (
            <button
              type="button"
              className="button secondary mr-auto"
              onClick={clear}
              disabled={pending || (onClear ? clearDisabled : !drafted)}
            >
              {t('Clear all')}
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={pending}
          >
            {onSubmit ? t('Cancel') : t('Close')}
          </button>
          {onSubmit && (
            <button
              type="submit"
              className={danger ? 'button danger' : 'button primary'}
              disabled={pending || submitDisabled}
            >
              {pending && <LoaderCircle size={16} className="spinner" />}
              {t(submit)}
            </button>
          )}
        </footer>
      </form>
    </dialog>,
    document.body,
  );
}
