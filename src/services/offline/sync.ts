/** Sends queued changes to the server, oldest first. */
import axios from 'axios';
import { api, isUnreachable } from '@/services/api';
import type { Booking, Invoice, Payment } from '@/types/workspace';
import { markOffline, markOnline } from './connection';
import { writeMeta } from './db';
import { offlineInvoiceId } from './invoices';
import {
  currentUser,
  holds,
  isBill,
  isDelete,
  isInvoice,
  isPayment,
  isRefund,
  isStatus,
  myEntries,
  needs,
  reloadOutbox,
  removeEntries,
  updateEntry,
  type Entry,
} from './outbox';
import { settle } from './clash';
import { changeBase, refresh, withoutLogo } from './snapshot';
import { applyEntry, confirmPayment, put, targetOf } from './world';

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
    const refused = entry.state === 'attention';
    if (!refused && !needs(entry).some((key) => held.has(key))) return entry;
    holds(entry, refused).forEach((key) => held.add(key));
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
      const response = await api.request<{ data: unknown }>({
        method: entry.method,
        url: entry.path,
        data: entry.body,
        headers: { 'Idempotency-Key': entry.id },
      });
      markOnline();
      await finish(entry, response.data.data);
      sent += 1;
    } catch (error) {
      // Someone else deleted it already, which is what was wanted.
      if (
        isDelete(entry) &&
        axios.isAxiosError(error) &&
        error.response?.status === 404
      ) {
        await finish(entry, null);
        sent += 1;
      } else if (!(await keep(entry, error))) break;
    }
  }
  if (sent) await refresh();
}

async function finish(entry: Entry, result: unknown) {
  const saved = (result ?? {}) as { id?: string; updated_at?: string };
  // Until now this invoice had an address only this device knows.
  const renamed: [string, string] | undefined = isBill(entry)
    ? [
        entry.entityId,
        (result as { invoices: string[] }).invoices[0] ?? entry.entityId,
      ]
    : entry.path === '/invoices/from-booking'
      ? [offlineInvoiceId(entry.entityId), saved.id!]
      : undefined;

  await changeBase((world) => {
    try {
      applyEntry(world, entry);
    } catch {
      // The copy is loaded again once everything is sent.
    }
    if (renamed && renamed[0] !== renamed[1]) {
      const [from, to] = renamed;
      const known = world.invoices.some((invoice) => invoice.id === to);
      const local = world.invoices.findIndex((invoice) => invoice.id === from);
      if (local >= 0 && known) world.invoices.splice(local, 1);
      else if (local >= 0) world.invoices[local]!.id = to;
    }
    if (isDelete(entry) || isBill(entry) || isRefund(entry)) return;
    if (isPayment(entry))
      confirmPayment(world, String(entry.body.request_id), result as Payment);
    else if (isInvoice(entry))
      put(world.invoices, withoutLogo(result as Invoice));
    else if (entry.path.startsWith('/bookings'))
      put(world.bookings, result as Booking);
    else if (entry.path.startsWith('/settings'))
      Object.assign(world.settings, result);
    else Object.assign(targetOf(world, entry) ?? {}, result);
  });

  for (let later of myEntries(await reloadOutbox())) {
    if (later.seq! <= entry.seq!) continue;
    const before = later;
    if (renamed && renamed[0] !== renamed[1]) {
      const [from, to] = renamed;
      later = {
        ...later,
        path: later.path.replace(from, to),
        entityId: later.entityId === from ? to : later.entityId,
        body:
          later.body.parent_id === from
            ? { ...later.body, parent_id: to }
            : later.body,
      };
    }
    // Later edits of this record now build on the version just saved. If
    // someone else edited a booking in between, the edit stays stale, so the
    // server refuses it.
    if (
      (later.method === 'put' || 'base_updated_at' in later.body) &&
      saved.updated_at &&
      (later.path.split('/').includes(saved.id!) ||
        (later.entityId === 'settings' && entry.entityId === 'settings')) &&
      (!isStatus(entry) ||
        (result as { replaced_version?: string }).replaced_version ===
          later.body.base_updated_at)
    )
      later = {
        ...later,
        body: { ...later.body, base_updated_at: saved.updated_at },
      };
    if (later !== before) await updateEntry(later);
  }
  if (renamed && renamed[0] !== renamed[1])
    await writeMeta('renamed:' + renamed[0], renamed[1]);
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
  const code = error.response?.data?.error?.code;
  if (status === 409) {
    // See what others saved, and ask only when there is something to decide.
    await refresh();
    const settled = attempts < 5 ? await settle(entry, code) : undefined;
    if (settled === 'done') {
      await removeEntries([entry.seq!]);
      return true;
    }
    if (settled) {
      await updateEntry({ ...settled, attempts });
      return true;
    }
  }
  await updateEntry({
    ...entry,
    attempts,
    state: 'attention',
    code,
    error:
      status === 404
        ? 'Someone else deleted this in the meantime.'
        : (error.response?.data?.error?.message ??
          'The request could not be completed.'),
  });
  return true;
}
