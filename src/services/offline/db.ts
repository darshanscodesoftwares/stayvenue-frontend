/** Device storage for offline use, in native IndexedDB. */
const databaseName = 'src-offline';

export type Cached = { path: string; data: unknown; savedAt: number };

let connection: Promise<IDBDatabase> | undefined;

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2);
    request.onupgradeneeded = () => {
      const { result } = request;
      const has = (name: string) => result.objectStoreNames.contains(name);
      if (!has('cache')) result.createObjectStore('cache', { keyPath: 'path' });
      if (!has('meta')) result.createObjectStore('meta', { keyPath: 'key' });
      // Changes waiting to reach the server, oldest first.
      if (!has('outbox'))
        result.createObjectStore('outbox', {
          keyPath: 'seq',
          autoIncrement: true,
        });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function run<T>(
  store: 'cache' | 'meta' | 'outbox',
  mode: IDBTransactionMode,
  work: (target: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = work(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

// Storage can be unavailable (private windows, full disk). Online use must not
// depend on it, so these helpers report "nothing saved" instead of failing.
export const readCache = (path: string) =>
  run<Cached | undefined>('cache', 'readonly', (store) =>
    store.get(path),
  ).catch(() => undefined);

export const writeCache = (path: string, data: unknown) =>
  run('cache', 'readwrite', (store) =>
    store.put({ path, data, savedAt: Date.now() } satisfies Cached),
  ).catch(() => undefined);

/** Single records under an address, saved after a given time. */
export async function cachedSince<T>(prefix: string, since: number) {
  const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
  const found = await run<Cached[]>('cache', 'readonly', (store) =>
    store.getAll(range),
  ).catch(() => []);
  return found
    .filter(
      ({ path, savedAt }) =>
        savedAt > since && /^\/[a-z]+\/[0-9a-f-]{36}$/.test(path),
    )
    .map(({ data }) => data as T);
}

export const deleteCache = (path: string) =>
  run('cache', 'readwrite', (store) => store.delete(path)).catch(
    () => undefined,
  );

export const clearCache = () =>
  run('cache', 'readwrite', (store) => store.clear()).catch(() => undefined);

export const readMeta = <T>(key: string) =>
  run<{ key: string; value: T } | undefined>('meta', 'readonly', (store) =>
    store.get(key),
  )
    .then((entry) => entry?.value)
    .catch(() => undefined);

export const writeMeta = (key: string, value: unknown) =>
  run('meta', 'readwrite', (store) => store.put({ key, value })).catch(
    () => undefined,
  );

export const deleteMeta = (key: string) =>
  run('meta', 'readwrite', (store) => store.delete(key)).catch(() => undefined);

// The queue holds work that exists nowhere else, so these fail loudly.
export const readOutbox = <T>() =>
  run<T[]>('outbox', 'readonly', (store) => store.getAll());

export const putOutbox = (entry: object) =>
  run('outbox', 'readwrite', (store) => store.put(entry));

/** Remove some entries and add one, all or nothing. */
export async function replaceOutbox(remove: number[], add?: object) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('outbox', 'readwrite');
    const store = transaction.objectStore('outbox');
    remove.forEach((seq) => store.delete(seq));
    if (add) store.add(add);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}
