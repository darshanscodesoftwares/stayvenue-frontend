/** Notices when a newer version of the app has been saved on this device. */
let ready = false;
const listeners = new Set<() => void>();

export const updateReady = () => ready;
export function subscribeUpdate(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** A refresh while online may already have opened the newer version. */
async function check() {
  const running = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  );
  const newest = (await caches.keys())
    .filter((key) => key.startsWith('src-app-'))
    .pop();
  const page = await (
    await caches.match('/index.html', { cacheName: newest, ignoreVary: true })
  )?.text();
  ready = Boolean(
    running && page && !page.includes(running.src.split('/').pop()!),
  );
  listeners.forEach((listener) => listener());
}

export function watchForUpdates() {
  const worker = navigator.serviceWorker;
  worker.addEventListener('controllerchange', () => void check());
  void worker.register('/sw.js').then((registration) => {
    // Browsers only look by themselves when a page is opened, and this one
    // may stay open for days.
    const look = () => {
      if (navigator.onLine && document.visibilityState === 'visible')
        registration.update().catch(() => undefined);
    };
    window.addEventListener('online', look);
    document.addEventListener('visibilitychange', look);
    window.setInterval(look, 15 * 60_000);
  });
}
