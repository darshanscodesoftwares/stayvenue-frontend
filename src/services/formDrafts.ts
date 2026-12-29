/** What was typed in a popup, kept until it is saved or cleared. */
import { store } from '@/store';

// In memory only, and per person, so nothing is left behind on the device.
const drafts = new Map<string, Record<string, string>>();
const own = (key: string) => store.getState().session.account?.id + ':' + key;

export const readDraft = (key: string) => drafts.get(own(key));
export const clearDraft = (key: string) => void drafts.delete(own(key));
export const writeDraft = (key: string, values: Record<string, string>) =>
  void drafts.set(own(key), values);

/** The named fields of a form. Passwords and files are never kept. */
export function draftFields(form: HTMLFormElement) {
  return [...form.elements].filter(
    (field): field is HTMLInputElement | HTMLSelectElement =>
      (field instanceof HTMLInputElement ||
        field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement) &&
      Boolean(field.name) &&
      !['password', 'file', 'checkbox', 'radio'].includes(field.type),
  );
}
export const fieldValues = (form: HTMLFormElement) =>
  Object.fromEntries(
    draftFields(form).map((field) => [field.name, field.value]),
  );
export function fillFields(
  form: HTMLFormElement,
  values: Record<string, string>,
) {
  for (const field of draftFields(form)) {
    const value = values[field.name];
    if (value !== undefined) field.value = value;
  }
}
