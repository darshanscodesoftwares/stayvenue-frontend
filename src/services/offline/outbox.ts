/** The persistent queue of changes made on this device. */
import { store } from '@/store';
import type { RecordData } from '@/types/workspace';
import { putOutbox, readOutbox, replaceOutbox } from './db';

export type SyncState = 'pending' | 'attention';

export type Entry = {
  seq?: number;
  /** Sent as the Idempotency-Key: the server applies each one once. */
  id: string;
  userId: string;
  method: 'post' | 'put' | 'patch' | 'delete';
  path: string;
  body: Record<string, unknown>;
  /** The saved fields this change was typed on top of. */
  before?: Record<string, unknown>;
  /** A booking's invoice belongs to the booking, so both sync in order. */
  entity: 'customer' | 'booking' | 'invoice' | 'record';
  entityId: string;
  /** How the record looks on this device until the server has it. */
  record: RecordData;
  createdAt: number;
  attempts: number;
  state: SyncState;
  error?: string;
  code?: string;
};

type Routed = Pick<Entry, 'path' | 'method'>;
const collections = new Set([
  '/customers',
  '/bookings',
  '/rooms',
  '/event-halls',
  '/services',
  '/shops',
  '/expenses',
  '/rentals/leases',
  '/invoices',
]);
export const isDelete = ({ method }: Routed) => method === 'delete';
export const isPayment = ({ path }: Routed) => path === '/payments';
export const isRefund = ({ path }: Routed) => path.endsWith('/refunds');
export const isStatus = ({ path }: Routed) => path.endsWith('/status');
/** Creates a shop's bill for a month. */
export const isBill = ({ path }: Routed) => path === '/rentals/bills';
/** Creates, changes, issues or cancels an invoice. */
export const isInvoice = (entry: Routed) =>
  /^\/invoices(\/|$)/.test(entry.path) && !isDelete(entry);
/** Creates a record other than an invoice, or replaces its details. */
export const isEdit = (entry: Routed) =>
  ![isDelete, isPayment, isRefund, isStatus, isBill, isInvoice].some((is) =>
    is(entry),
  );
export const isCreate = ({ path, method }: Routed) =>
  method === 'post' && collections.has(path);
/** Saves a whole form, so saving again replaces an earlier refused one. */
export const isDetails = (entry: Routed) =>
  isEdit(entry) ||
  (isInvoice(entry) &&
    /^\/invoices(\/(?!from-booking)[^/]+)?$/.test(entry.path));

// Changes that build on each other share a key, and sync in order.
type Linked = Pick<Entry, 'path' | 'method' | 'body' | 'entity' | 'entityId'>;
const invoiceKey = (entry: Linked) => 'invoice:' + entry.entityId;
const paymentKey = (id: unknown) => 'payment:' + String(id);
// Edits of one record wait for each other, without holding up what uses it.
const editKey = (entry: Linked) =>
  isEdit(entry) || (isDelete(entry) && !entry.path.startsWith('/payments'))
    ? ['edit:' + entry.entityId]
    : [];
/** What exists only once this change is on the server. */
export function creates(entry: Linked): string[] {
  if (isCreate(entry) || isBill(entry)) return [entry.entityId];
  if (entry.path === '/invoices/from-booking') return [invoiceKey(entry)];
  return isPayment(entry) ? [paymentKey(entry.body.request_id)] : [];
}
/** What must be on the server before this change can be sent. */
export function needs(entry: Linked): string[] {
  const { body, path } = entry;
  const lines = (body.items ?? []) as Record<string, unknown>[];
  const payment = /^\/payments\/([^/]+)/.exec(path)?.[1];
  return [
    entry.entityId,
    body.customer_id,
    body.shop_id,
    body.lease_id,
    ...lines.flatMap((line) => [line.resource_id, line.service_id]),
    ...(path.startsWith('/invoices') ? [invoiceKey(entry)] : []),
    ...(payment ? [paymentKey(payment)] : []),
    ...editKey(entry),
  ].filter((key): key is string => typeof key === 'string');
}
/** What must wait while this change waits, or because it was refused. */
export function holds(entry: Linked, refused: boolean): string[] {
  const invoice = entry.path.startsWith('/invoices') ? [invoiceKey(entry)] : [];
  if (!refused) return [entry.entityId, ...invoice, ...creates(entry)];
  // A refused payment or booking invoice holds nothing else up. A shop bill
  // does, because it takes payments only once issued.
  const whole =
    (entry.entity === 'booking' && (isEdit(entry) || isStatus(entry))) ||
    (entry.entity === 'invoice' && isInvoice(entry));
  return [
    ...(whole ? [entry.entityId] : []),
    ...editKey(entry),
    ...invoice,
    ...creates(entry),
  ];
}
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

/** What goes when an entry is discarded: also the later ones built on it. */
export function dropped(entry: Entry, list: Entry[]) {
  const gone = new Set(creates(entry));
  return list.filter((other) => {
    if (other.seq === entry.seq) return true;
    if (other.seq! < entry.seq!) return false;
    const same = other.entityId === entry.entityId;
    const goes =
      needs(other).some((key) => gone.has(key)) ||
      // Money already collected goes only when the booking itself does.
      (same &&
        ((isEdit(entry) && isEdit(other)) ||
          (isStatus(entry) && isStatus(other)) ||
          // A shop bill takes payments only once it is issued.
          (isInvoice(entry) &&
            (isInvoice(other) || entry.entity === 'invoice'))));
    if (goes) creates(other).forEach((key) => gone.add(key));
    return goes;
  });
}
export async function discard(entry: Entry) {
  const list = await reloadOutbox();
  await removeEntries(dropped(entry, list).map((other) => other.seq!));
}

void reloadOutbox();
