/** Browser-local storage for the standalone proof of concept. */
const databaseName = 'stayvenue-demo';
const storeName = 'records';

export type DemoRecord = Record<string, unknown> & { id: string };

let connection: Promise<IDBDatabase> | undefined;

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName, {
          keyPath: ['collection', 'id'],
        });
        store.createIndex('collection', 'collection');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error('Close other StayVenue tabs and try again.'));
    }).catch((error: unknown) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

type StoredRecord = { collection: string; id: string; value: DemoRecord };

export async function readCollection(
  collection: string,
): Promise<DemoRecord[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readonly');
    const request = transaction
      .objectStore(storeName)
      .index('collection')
      .getAll(collection);
    request.onsuccess = () =>
      resolve((request.result as StoredRecord[]).map((entry) => entry.value));
    request.onerror = () => reject(request.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function writeRecord(
  collection: string,
  value: DemoRecord,
): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    transaction
      .objectStore(storeName)
      .put({ collection, id: value.id, value } satisfies StoredRecord);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Apply one operation atomically, including across multiple browser tabs. */
export async function updateDemoState<T>(
  initial: DemoRecord,
  update: (state: DemoRecord) => T,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    const request = store.get(['state', 'workspace']);
    let result: T;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const state =
          (request.result as StoredRecord | undefined)?.value ??
          structuredClone(initial);
        result = update(state);
        store.put({
          collection: 'state',
          id: 'workspace',
          value: state,
        } satisfies StoredRecord);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(failure ?? transaction.error);
    transaction.onabort = () => reject(failure ?? transaction.error);
  });
}
