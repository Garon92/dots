/**
 * A new version of the game. The worker downloads it in the background while the old one already runs from the store,
 * so without this the player would see it only the next time.
 *
 *   renewWhen(() => ui.current === 'title' && !ui.covered);
 *
 * The page turns itself over at once when nobody plays yet, otherwise as soon as the player is back on the first page.
 */
const KEY = 'g92:renewed';
/** For a while after a release the servers can hand out both versions in turns, that must not turn into a carousel. */
const REST = 10 * 60_000;

export function renewWhen(idle: () => boolean): void {
  // pages of versions without this file come through ?nova, see g92Renew() in pwa.ts
  if (location.search === '?nova') history.replaceState(history.state, '', location.pathname + location.hash);
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  // with no worker in charge this is the first visit, and the one that comes has the same files
  if (!sw?.controller) return;
  sw.addEventListener(
    'controllerchange',
    () => {
      if (Date.now() - last() < REST) return;
      const t = setInterval(() => {
        if (!idle()) return;
        clearInterval(t);
        note();
        location.reload();
      }, 300);
    },
    { once: true },
  );
}

function last(): number {
  try {
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}
function note(): void {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // a browser that keeps nothing: at worst the page turns over once more
  }
}
