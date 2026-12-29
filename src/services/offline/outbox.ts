/** The persistent queue of changes made on this device. */
import { store } from '@/store';
import type { Booking, Customer } from '@/types/workspace';
import { putOutbox, readOutbox, replaceOutbox } from './db';

export type SyncState = 'pending' | 'attention';

export type Entry = {
  seq?: number;
  /** Sent as the Idempotency-Key: the server applies each one once. */
  id: string;
  userId: string;
  method: 'post' | 'put';
  path: string;
  body: Record<string, unknown>;
  entity: 'customer' | 'booking';
  entityId: string;
  /** How the record looks on this device until the server has it. */
  record: Booking | Customer;
  createdAt: number;
  attempts: number;
  state: SyncState;
  error?: string;
  code?: string;
};

let entries: Entry[] = [];
const listeners = new Set<() => void>();
const channel =
  'BroadcastChannel' in window ? new BroadcastChannel('src-outbox') : undefined;

/** Screens listen for this to reload their data in place. */
export const announceChange = () =>
  window.dispatchEvent(new Event('src:changed'));

export async function reloadOutbox() {
  entries = await readOutbox<Entry>().catch(() => entries);
  listeners.forEach((listener) => listener());
  return entries;
}
async function changed() {
  await reloadOutbox();
  channel?.postMessage('changed');
  announceChange();
}
if (channel) channel.onmessage = () => void reloadOutbox().then(announceChange);

export const getEntries = () => entries;
export function subscribeOutbox(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const currentUser = () => store.getState().session.account?.id ?? '';
/** Entries the signed-in person made. Others wait for their own sign-in. */
export const myEntries = (list = entries) =>
  list.filter((entry) => entry.userId === currentUser());

export async function removeEntries(seqs: number[]) {
  await replaceOutbox(seqs);
  await changed();
}
export async function addEntry(entry: Entry, replacing: number[] = []) {
  // Ask the browser not to clear this site's storage when space runs low.
  void navigator.storage?.persist?.();
  await replaceOutbox(replacing, entry);
  await changed();
}
export async function updateEntry(entry: Entry) {
  await putOutbox(entry);
  await changed();
}

/** Dropping a record's first change drops the later ones built on it. */
export async function discard(entry: Entry) {
  const list = await reloadOutbox();
  await removeEntries(
    list
      .filter(
        (other) =>
          other.entityId === entry.entityId && other.seq! >= entry.seq!,
      )
      .map((other) => other.seq!),
  );
}

void reloadOutbox();
