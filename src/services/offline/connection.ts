/** Whether the server can be reached, and whether saved data is on screen. */
export type Connection = { online: boolean; savedAt: number | null };

let state: Connection = { online: navigator.onLine, savedAt: null };
const listeners = new Set<() => void>();
let timer: number | undefined;
let healthUrl = '';

function set(next: Connection) {
  if (next.online === state.online && next.savedAt === state.savedAt) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export const getConnection = () => state;
export function subscribeConnection(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function markOnline() {
  window.clearInterval(timer);
  timer = undefined;
  set({ online: true, savedAt: null });
}

export function markOffline(savedAt: number | null = state.savedAt) {
  set({ online: false, savedAt });
  timer ??= window.setInterval(() => void probe(), 20_000);
}

/** navigator.onLine only knows about the network, so ask the server itself. */
async function probe() {
  if (!navigator.onLine) return;
  try {
    // A free Render service can take about a minute to wake.
    const response = await fetch(healthUrl, {
      signal: AbortSignal.timeout(90_000),
    });
    if (response.ok) markOnline();
  } catch {
    // Still unreachable. The next timer tick tries again.
  }
}

export function watchConnection(apiBase: string) {
  healthUrl = apiBase + '/health';
  window.addEventListener('offline', () => markOffline());
  window.addEventListener('online', () => void probe());
  if (!navigator.onLine) markOffline();
}
