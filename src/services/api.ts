import axios from 'axios';
import { demoMode } from './demoMode';
import { demoRequest } from './demoApi';
import { env } from '@/config/env';
import { markOffline, markOnline, watchConnection } from './offline/connection';
import { deleteCache, readCache, writeCache } from './offline/db';
import { forgetAccount } from './offline/session';
import { answer } from './offline/answers';
import { isClash } from './offline/clash';
import { myEntries, reloadOutbox } from './offline/outbox';
import { reportCsv } from './offline/reports';
import { isStale, refresh, refreshBehind } from './offline/snapshot';
import { current, snapshotAge } from './offline/world';
import { queueable, realId, saveChange, type Change } from './offline/write';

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

// Single answers kept for a device that has no full copy of the records yet.
const saved =
  /^\/(settings|dashboard|bookings|customers|rooms|event-halls|services|invoices|shops|rentals)([/?]|$)/;

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (demoMode) return (await demoRequest('get', path)) as T;
  const id = /^\/invoices\/([^/?]+)$/.exec(path)?.[1];
  if (id) path = '/invoices/' + (await realId(id));
  const fromDevice = async (cause: unknown) => {
    const answered = await answer(path);
    const entry =
      answered === undefined && saved.test(path)
        ? await readCache(path)
        : undefined;
    markOffline(entry?.savedAt ?? (await snapshotAge()));
    const data = answered ?? entry?.data;
    if (data === undefined) throw cause;
    return data as T;
  };
  if (!navigator.onLine)
    return fromDevice(new OfflineError('This is not saved for offline use.'));
  // While changes wait to be sent, only this device knows the full picture.
  const waiting = myEntries(await reloadOutbox()).length > 0;
  if (waiting || id?.startsWith('offline-')) {
    if (isStale()) await refresh();
    else refreshBehind();
    const answered = await answer(path);
    if (answered !== undefined) return answered as T;
    if (id?.startsWith('offline-'))
      throw new OfflineError('This invoice is no longer on this device.');
  }
  try {
    const { data } = (await api.get<Envelope<T>>(path, { signal })).data;
    markOnline();
    if (saved.test(path)) await writeCache(path, data);
    return data;
  } catch (error) {
    if (isUnreachable(error)) return fromDevice(error);
    throw error;
  }
}

async function send(
  change: Pick<Change, 'method' | 'path' | 'body'>,
  key?: string,
) {
  const response = await api.request<Envelope<unknown>>({
    method: change.method,
    url: change.path,
    data: change.body,
    headers: key ? { 'Idempotency-Key': key } : {},
  });
  markOnline();
  return response.data.data;
}
const failure = (error: unknown) =>
  isUnreachable(error)
    ? ('offline' as const)
    : axios.isAxiosError(error) && error.response?.status === 401
      ? ('signed-out' as const)
      : axios.isAxiosError<{ error?: { code?: string } }>(error) &&
          isClash(error.response?.data?.error ?? {})
        ? ('clash' as const)
        : undefined;

export async function save<T>(
  path: string,
  data?: unknown,
  method: Change['method'] = 'post',
  /** The record as the form or popup showed it. */
  opened?: object,
) {
  if (demoMode) return (await demoRequest(method, path, data)) as T;
  if (queueable(method, path, data))
    return (await saveChange(method, path, data, send, failure, opened)) as T;
  if (!navigator.onLine)
    throw new OfflineError(
      'Signing in, new staff logins and passwords need the internet.',
    );
  try {
    return (await send({
      method,
      path,
      body: data as Record<string, unknown>,
    })) as T;
  } catch (error) {
    if (isUnreachable(error)) markOffline();
    throw error;
  }
}

/** Deletes a record. Says if it still has to reach the server. */
export async function remove(path: string, opened?: object) {
  const result = await save<{ sync?: string } | undefined>(
    path,
    undefined,
    'delete',
    opened,
  );
  if (result?.sync !== 'attention') await deleteCache(path);
  return result;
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

/** Reports are also made on this device. PDFs only on the server. */
async function file(path: string) {
  const onDevice = async (cause: unknown) => {
    const world = path.startsWith('/reports') && (await current());
    if (!world) throw cause;
    const params = new URL(path, 'http://local').searchParams;
    return new Blob([reportCsv(world, params)], {
      type: 'text/csv;charset=utf-8',
    });
  };
  const waiting = myEntries(await reloadOutbox()).length > 0;
  if (!navigator.onLine || (waiting && path.startsWith('/reports')))
    return onDevice(new OfflineError('This is not saved for offline use.'));
  try {
    return (await api.get<Blob>(path, { responseType: 'blob' })).data;
  } catch (error) {
    if (isUnreachable(error)) return onDevice(error);
    throw error;
  }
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
  const url = URL.createObjectURL(await file(path));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
