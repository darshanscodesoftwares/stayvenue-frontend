/** Sends queued changes to the server, oldest first. */
import axios from 'axios';
import { api, isUnreachable } from '@/services/api';
import type { Booking } from '@/types/workspace';
import { markOffline, markOnline } from './connection';
import { writeCache } from './db';
import {
  currentUser,
  myEntries,
  reloadOutbox,
  removeEntries,
  updateEntry,
  type Entry,
} from './outbox';
import { prefetch } from './prefetch';

let running: Promise<void> | undefined;

export function sync(): Promise<void> {
  running ??= (async () => {
    if (!navigator.onLine || !currentUser()) return;
    // One tab at a time. The server also ignores repeats.
    if (navigator.locks)
      await navigator.locks.request(
        'src-sync',
        { ifAvailable: true },
        (lock) => (lock ? send() : undefined),
      );
    else await send();
  })().finally(() => (running = undefined));
  return running;
}

async function send() {
  const held = new Set<string>();
  let sent = 0;
  for (;;) {
    // Read again each time: the previous step may have changed later entries.
    const entry = myEntries(await reloadOutbox()).find((candidate) => {
      if (held.has(candidate.entityId)) return false;
      if (candidate.state === 'attention') {
        held.add(candidate.entityId);
        return false;
      }
      // A booking waits for its new customer.
      return !held.has(String(candidate.body.customer_id));
    });
    if (!entry) break;
    try {
      const response = await api[entry.method]<{ data: { id: string } }>(
        entry.path,
        entry.body,
        { headers: { 'Idempotency-Key': entry.id } },
      );
      markOnline();
      await finish(entry, response.data.data);
      sent += 1;
    } catch (error) {
      if (!(await keep(entry, error))) break;
      held.add(entry.entityId);
    }
  }
  if (sent) await prefetch(true);
}

async function finish(entry: Entry, result: unknown) {
  if (entry.entity === 'booking') {
    const booking = result as Booking;
    await writeCache('/bookings/' + booking.id, booking);
    // Later edits of this booking now build on the version just saved.
    for (const later of myEntries(await reloadOutbox()))
      if (later.entityId === entry.entityId && later.seq! > entry.seq!)
        await updateEntry({
          ...later,
          body: { ...later.body, base_updated_at: booking.updated_at },
        });
  }
  await removeEntries([entry.seq!]);
}

/** Record why an entry stayed. False means stop and try the queue later. */
async function keep(entry: Entry, error: unknown) {
  if (isUnreachable(error)) {
    markOffline();
    return false;
  }
  if (!axios.isAxiosError<{ error?: { code: string; message: string } }>(error))
    return false;
  const status = error.response?.status ?? 0;
  // Signed out or rate limited: nothing is wrong with the change itself.
  if (status === 401 || status === 429) return false;
  const attempts = entry.attempts + 1;
  if (status >= 500 && attempts < 5) {
    await updateEntry({ ...entry, attempts });
    return false;
  }
  await updateEntry({
    ...entry,
    attempts,
    state: 'attention',
    code: error.response?.data?.error?.code,
    error:
      error.response?.data?.error?.message ??
      'The request could not be completed.',
  });
  return true;
}
