import axios from 'axios';
import { demoMode } from './demoMode';
import { demoRequest } from './demoApi';
import { env } from '@/config/env';
import { markOffline, markOnline, watchConnection } from './offline/connection';
import { deleteCache, readCache, writeCache } from './offline/db';
import { forgetAccount } from './offline/session';
import { fromSnapshot, localOnly, overlay } from './offline/overlay';
import { queueable, saveChange } from './offline/write';

export const api = axios.create({
  baseURL: env.data?.VITE_API_BASE_URL,
  // The free Render service can take about a minute to wake up.
  timeout: 90_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

if (!demoMode && env.data) watchConnection(env.data.VITE_API_BASE_URL);

export class OfflineError extends Error {}

/** True when the request got no answer from the application. */
export function isUnreachable(error: unknown) {
  if (error instanceof OfflineError) return true;
  return (
    axios.isAxiosError(error) &&
    error.code !== 'ERR_CANCELED' &&
    (!error.response || [502, 503, 504].includes(error.response.status))
  );
}

api.interceptors.response.use(undefined, (error: unknown) => {
  if (
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    !error.config?.url?.startsWith('/auth/')
  ) {
    void forgetAccount();
    window.dispatchEvent(new Event('stayvenue:session-expired'));
  }
  return Promise.reject(error);
});

type Envelope<T> = { success: true; data: T };

// Records that may be shown from this device. Reports are left out: an old
// answer there would mislead. Availability comes from the snapshot instead.
const saved =
  /^\/(settings|dashboard|bookings|customers|rooms|event-halls|services|invoices|shops|rentals|offline)([/?]|$)/;
const fromDevice = /^\/(settings|availability|bookings|customers)([/?]|$)/;

export async function get<T>(path: string, signal?: AbortSignal) {
  if (demoMode) return (await demoRequest('get', path)) as T;
  const fallback = async (cause: unknown) => {
    const entry = saved.test(path) ? await readCache(path) : undefined;
    const data = await overlay(
      path,
      entry?.data ??
        (fromDevice.test(path) ? await fromSnapshot(path) : undefined),
    );
    markOffline(entry?.savedAt);
    if (data !== undefined) return data as T;
    throw cause;
  };
  // A record not yet synced exists only here.
  if (/^\/(bookings|customers)\//.test(path) && (await localOnly(path)))
    return (await overlay(path, undefined)) as T;
  if (!navigator.onLine)
    return fallback(new OfflineError('This is not saved for offline use.'));
  try {
    const { data } = (await api.get<Envelope<T>>(path, { signal })).data;
    markOnline();
    if (saved.test(path)) await writeCache(path, data);
    return (await overlay(path, data)) as T;
  } catch (error) {
    if (isUnreachable(error)) return fallback(error);
    throw error;
  }
}
export async function save<T>(
  path: string,
  data?: unknown,
  method: 'post' | 'put' | 'patch' = 'post',
) {
  if (demoMode) return (await demoRequest(method, path, data)) as T;
  const change = queueable(method, path, data);
  if (change)
    return saveChange<T>(
      change,
      async (next, key) => {
        const response = await api[next.method]<Envelope<T>>(
          next.path,
          next.body,
          { headers: { 'Idempotency-Key': key } },
        );
        markOnline();
        return response.data.data;
      },
      (error) =>
        isUnreachable(error)
          ? 'offline'
          : axios.isAxiosError(error) && error.response?.status === 401
            ? 'signed-out'
            : undefined,
    );
  if (!navigator.onLine)
    throw new OfflineError('You are offline. This cannot be saved yet.');
  try {
    const result = (await api[method]<Envelope<T>>(path, data)).data.data;
    markOnline();
    return result;
  } catch (error) {
    if (isUnreachable(error)) markOffline();
    throw error;
  }
}

/** Deleting needs the server, which knows what still uses the record. */
export async function remove(path: string) {
  if (!navigator.onLine)
    throw new OfflineError('You are offline. Deleting needs the internet.');
  try {
    await api.delete(path);
    markOnline();
  } catch (error) {
    if (isUnreachable(error)) markOffline();
    throw error;
  }
  await deleteCache(path);
  await deleteCache(path + '/history');
}

export function errorMessage(error: unknown) {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return (
      error.response?.data?.error?.message ??
      (error.response
        ? 'The request could not be completed.'
        : 'The server could not be reached. Check whether your change was saved before trying again.')
    );
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function query(
  path: string,
  filters: Record<string, string | number | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== '' && value !== undefined) params.set(key, String(value));
  const suffix = params.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export async function download(path: string, filename: string) {
  if (demoMode) {
    if (path.startsWith('/reports')) {
      const report = (await demoRequest('get', path)) as {
        columns: string[];
        items: Record<string, unknown>[];
      };
      const quote = (value: unknown) => {
        const raw = String(value ?? '');
        const safe =
          /^[\s]*[=+@-]/.test(raw) && !/^-\d+(\.\d+)?$/.test(raw)
            ? "'" + raw
            : raw;
        return '"' + safe.replaceAll('"', '""') + '"';
      };
      const csv = [
        report.columns.map(quote).join(','),
        ...report.items.map((row) =>
          report.columns.map((column) => quote(row[column])).join(','),
        ),
      ].join('\r\n');
      const url = URL.createObjectURL(
        new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    throw new Error('This document is not yet available in demo mode.');
  }
  const response = await api.get<Blob>(path, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
