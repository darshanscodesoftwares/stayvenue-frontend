import { useCallback, useEffect, useState } from 'react';
import { errorMessage, get } from '@/services/api';

type Result<T> = { key: string; data?: T; error?: string };
export function useQuery<T>(path: string | null) {
  const [result, setResult] = useState<Result<T>>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const key = `${path}:${revision}`;
  // After a sync or a local change, reload without clearing what is shown.
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const changed = () => setRefresh((value) => value + 1);
    window.addEventListener('src:changed', changed);
    return () => window.removeEventListener('src:changed', changed);
  }, []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const load = () => {
      void get<T>(path, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, data });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setResult({ key, error: errorMessage(error) });
        });
    };
    const timer = /[?&]q=/.test(path)
      ? window.setTimeout(load, 160)
      : undefined;
    if (timer === undefined) load();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [path, key, refresh]);
  const current = result?.key === key ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: Boolean(path && !current),
    reload,
  };
}
