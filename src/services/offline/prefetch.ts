import { get } from '@/services/api';
import { readCache } from './db';

// These match the first requests each screen makes.
const screens = [
  '/settings',
  '/dashboard',
  '/bookings?balance_due=true&limit=5',
  '/customers?kind=customer&limit=50',
  '/customers?kind=customer&page=1',
  '/customers?kind=tenant&page=1',
  '/rooms?page=1',
  '/event-halls?page=1',
  '/rentals',
  '/shops?page=1',
  '/offline/snapshot',
];
let lastRun = 0;

/** Save the main screens and recent records so they open without internet. */
export async function prefetch(now = false) {
  // Sign-out empties the device, so a missing snapshot is always fetched.
  const fresh = Date.now() - lastRun < 5 * 60_000;
  if (!now && fresh && (await readCache('/offline/snapshot'))) return;
  lastRun = Date.now();
  try {
    for (const path of screens) await get(path);
    // The snapshot already holds upcoming bookings.
    for (const type of ['booking', 'rental']) {
      const { items } = await get<{ items: { id: string }[] }>(
        `/invoices?type=${type}&page=1`,
      );
      for (const { id } of items) await get('/invoices/' + id);
    }
    await get('/bookings?page=1');
  } catch {
    lastRun = 0;
  }
}
