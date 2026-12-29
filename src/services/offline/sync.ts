/** Sends queued changes to the server, oldest first. */
import axios from 'axios';
import { api, isUnreachable } from '@/services/api';
import type { Booking, Payment } from '@/types/workspace';
import { markOffline, markOnline } from './connection';
import { writeCache } from './db';
import { localPayment, withPayment } from './local';
import {
  currentUser,
  isEdit,
  isPayment,
  isStatus,
  myEntries,
  reloadOutbox,
  removeEntries,
  updateEntry,
  type Entry,
} from './outbox';
import { knownBooking } from './overlay';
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

/** The oldest change that does not wait for another one. */
function nextToSend(entries: Entry[]) {
  const held = new Set<string>();
  for (const entry of entries) {
    if (entry.state === 'attention') {
      // A refused payment holds nothing else up.
      if (!isPayment(entry)) held.add(entry.entityId);
    } else if (
      // A booking waits for its new customer.
      held.has(entry.entityId) ||
      (isEdit(entry) && held.has(String(entry.body.customer_id)))
    )
      held.add(entry.entityId);
    else return entry;
  }
  return undefined;
}

async function send() {
  let sent = 0;
  for (;;) {
    // Read again each time: the previous step may have changed later entries.
    const entry = nextToSend(myEntries(await reloadOutbox()));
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
    }
  }
  if (sent) await prefetch(true);
}

async function finish(entry: Entry, result: unknown) {
  if (isPayment(entry)) {
    // Saved with its receipt number, so it cannot look unpaid if the
    // connection drops before the booking is loaded again.
    const known = await knownBooking(entry.entityId);
    if (known)
      await writeCache(
        '/bookings/' + entry.entityId,
        withPayment(known, {
          ...localPayment(entry, known.currency),
          ...(result as Payment),
          sync: undefined,
        }),
      );
  } else if (entry.entity === 'booking') {
    const booking = result as Booking & { replaced_version?: string };
    await writeCache('/bookings/' + booking.id, booking);
    // Later edits of this booking now build on the version just saved.
    for (const later of myEntries(await reloadOutbox()))
      if (
        later.entityId === entry.entityId &&
        later.seq! > entry.seq! &&
        isEdit(later) &&
        // If someone else edited it in between, leave the edit stale so the
        // server refuses it.
        (!isStatus(entry) ||
          booking.replaced_version === later.body.base_updated_at)
      )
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
