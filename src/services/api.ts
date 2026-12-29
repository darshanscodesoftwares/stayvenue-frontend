import axios from 'axios';
import { demoMode } from './demoMode';
import { demoRequest } from './demoApi';
import { env } from '@/config/env';

export const api = axios.create({
  baseURL: env.data?.VITE_API_BASE_URL,
  // The free Render service can take about a minute to wake up.
  timeout: 90_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

api.interceptors.response.use(undefined, (error: unknown) => {
  if (
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    !error.config?.url?.startsWith('/auth/')
  ) {
    window.dispatchEvent(new Event('stayvenue:session-expired'));
  }
  return Promise.reject(error);
});

type Envelope<T> = { success: true; data: T };

export async function get<T>(path: string, signal?: AbortSignal) {
  if (demoMode) return (await demoRequest('get', path)) as T;
  return (await api.get<Envelope<T>>(path, { signal })).data.data;
}
export async function save<T>(
  path: string,
  data?: unknown,
  method: 'post' | 'put' | 'patch' = 'post',
) {
  if (demoMode) return (await demoRequest(method, path, data)) as T;
  return (await api[method]<Envelope<T>>(path, data)).data.data;
}

export function errorMessage(error: unknown) {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return (
      error.response?.data?.error?.message ??
      (error.response
        ? 'The request could not be completed.'
        : 'The API could not be reached. Check that the backend is running.')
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
