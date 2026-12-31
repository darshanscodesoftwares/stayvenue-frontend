/** Keeps this device's copy of the records up to date. */
import { api, isUnreachable } from '@/services/api';
import type { Invoice } from '@/types/workspace';
import { markOffline, markOnline } from './connection';
import { deleteCache, readCache } from './db';
import { announceChange, currentUser } from './outbox';
import { base, put, saveBase, snapshotPath, type World } from './world';

type Update = World & { partial: boolean; removed: string[] };

let checkedAt = 0;
let stale = false;
let running: Promise<boolean> | undefined;
let timer: number | undefined;

/** One change of the copy at a time, in every tab. */
const alone = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks
    ? (navigator.locks.request('src-snapshot', work) as Promise<T>)
    : work();

export const isStale = () => stale;

/** Something was saved on the server directly, so the copy is behind. */
export function saved() {
  stale = true;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void refresh(), 2000);
}

/** Loads what changed on the server. True when the copy was updated. */
export function refresh(maxAge = 0): Promise<boolean> {
  running ??= load(maxAge).finally(() => (running = undefined));
  return running;
}

async function load(maxAge: number) {
  const user = currentUser();
  if (!navigator.onLine || !user) return false;
  // Sign-out empties the device, so a missing copy is always loaded.
  const recent = !stale && Date.now() - checkedAt < maxAge;
  if (recent && (await readCache(snapshotPath))) return false;
  try {
    return await alone(async () => {
      stale = false;
      const prior = await base();
      const { data } = (
        await api.get<{ data: Update }>(snapshotPath, {
          params: { since: prior?.version },
        })
      ).data;
      // Signed out meanwhile: leave nothing behind.
      if (currentUser() !== user) return false;
      const { partial, removed, ...next } = data;
      if (partial && prior) {
        const gone = new Set(removed);
        const { bookings, invoices } = next;
        next.bookings = prior.bookings.filter(({ id }) => !gone.has(id));
        next.invoices = prior.invoices.filter(
          (invoice) =>
            ![invoice.id, invoice.booking_id, invoice.rental?.lease_id].some(
              (id) => id && gone.has(id),
            ),
        );
        bookings.forEach((booking) => put(next.bookings, booking));
        invoices.forEach((invoice) => put(next.invoices, invoice));
        for (const id of removed)
          for (const list of ['bookings', 'invoices'])
            await deleteCache(`/${list}/${id}`);
      }
      // The copy an earlier version of the app kept.
      if (!prior) await deleteCache('/offline/snapshot');
      await saveBase(next);
      checkedAt = Date.now();
      markOnline();
      return true;
    });
  } catch (error) {
    stale = true;
    if (isUnreachable(error)) markOffline();
    return false;
  }
}

/** Refreshes without holding up the screen, which reloads if it changed. */
export const refreshBehind = () =>
  void refresh(5000).then((updated) => updated && announceChange());

/** Records on the copy what the server has just confirmed. */
export const changeBase = (change: (world: World) => void) =>
  alone(async () => {
    const world = await base();
    if (!world) return;
    change(world);
    await saveBase(world);
  });

/** The logo is kept once, with the settings. */
export const withoutLogo = (invoice: Invoice): Invoice => ({
  ...invoice,
  business: { ...invoice.business, logo: '' },
});
