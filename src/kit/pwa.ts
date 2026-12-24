/**
 * vite-plugin-pwa options for a g92 app — one line in vite.config.ts:
 *
 *   import { VitePWA } from 'vite-plugin-pwa';
 *   import { g92Pwa } from './src/kit/pwa';   // or './src/kit/pwa.ts' (needs allowImportingTsExtensions)
 *   export default defineConfig({ base: '/tanky/', plugins: [VitePWA(g92Pwa('tanky'))] });
 *
 * Icons expected in public/: favicon.svg, pwa-192.png, pwa-512.png, pwa-maskable-512.png, apple-touch-icon.png
 * Generate them (from the registry icon + accent):
 *   node --experimental-strip-types ~/AI/Garon/g92-kit/kit/scripts/pwa-icons.mjs tanky ./public
 * and add to index.html <head>:
 *   <link rel="icon" href="/tanky/favicon.svg" type="image/svg+xml">   (Vite rewrites %BASE_URL% too)
 *   <link rel="apple-touch-icon" href="/tanky/apple-touch-icon.png">
 *   <meta name="theme-color" content="<accent>">
 * This file must stay free of DOM APIs (it runs in Node inside vite.config).
 */
// NB: no imports here — Vite's native config loader (future default) wants import paths with extensions,
// which not every app tsconfig allows. The table below mirrors apps.ts; tests/pwa.test.ts keeps them in sync.
type AppId = 'anglictina' | 'tanky' | 'ryby' | 'komari' | 'spojovacka' | 'dots';
interface PwaApp {
  id: AppId;
  name: string;
  tagline: string;
  description: string;
  category: 'learn' | 'play' | 'hub';
  accent: string;
  path: `/${string}/`;
}
export const PWA_APPS: Record<AppId, PwaApp> = {
  anglictina: { id: 'anglictina', name: 'Angličtina', tagline: 'Příprava na maturitu', description: 'Slovíčka, gramatika, čtení s porozuměním a cvičné testy k maturitě.', category: 'learn', accent: '#3b82f6', path: '/anglictina/' },
  tanky: { id: 'tanky', name: 'Tanky', tagline: 'Tanková bitva', description: 'Plechové tanky ze stavebnice: zamiř, vystřel a přechytrač soupeře.', category: 'play', accent: '#ef5350', path: '/tanky/' },
  ryby: { id: 'ryby', name: 'Ryby', tagline: 'Dědův rybářský deník', description: 'Čtyři české vody, 59 druhů ryb, jeden prut a kocour Mourek.', category: 'play', accent: '#0ea5e9', path: '/ryby/' },
  komari: { id: 'komari', name: 'Komáři', tagline: 'Nevzbuď tátu!', description: 'Noční komiks s plácačkou: šest pokojů, šest záporáků a jeden táta, který spí opravdu lehce.', category: 'play', accent: '#ff4757', path: '/komari/' },
  spojovacka: { id: 'spojovacka', name: 'Spojovačka', tagline: 'Zašij, co sežrali moli', description: 'Moli sežrali babiččinu deku. Spojuj knoflíky, zašívej díry a vrať na ni celý svět.', category: 'play', accent: '#f59e0b', path: '/spojovacka/' },
  dots: { id: 'dots', name: 'Dots', tagline: 'Život v kapce vody', description: 'Kapka vody pod mikroskopem. Z teček se v ní samy skládají housenky, planety i velryby. Hledej je, foť do atlasu a šlechti nové.', category: 'play', accent: '#14b8a6', path: '/dots/' },
};

export interface G92PwaOverrides {
  name?: string;
  shortName?: string;
  description?: string;
  /** 'standalone' (default) or 'fullscreen' for games that want it */
  display?: 'standalone' | 'fullscreen' | 'minimal-ui';
  orientation?: 'any' | 'portrait' | 'landscape';
  /** colour of the system bars (default: the accent of the app) */
  themeColor?: string;
  /** what fills the screen while an installed app starts */
  backgroundColor?: string;
  /** extra glob patterns to precache (default covers js/css/html/svg/png/webp/woff2/json/mp3) */
  globPatterns?: string[];
  /** extra files NOT to precache (italic Nunito and 404.html are always ignored) */
  globIgnores?: string[];
  /** big assets (MB) allowed in precache (default 6) */
  maxFileSizeMB?: number;
  /** runtime caching rules passed to workbox (workbox RuntimeCaching[]) */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  runtimeCaching?: any[];
  /** paths that must not fall back to index.html (multi-page apps) */
  navigateFallbackDenylist?: RegExp[];
  /** disable the SPA navigate fallback (multi-page apps) */
  noNavigateFallback?: boolean;
  /** the new version replaces pages of the one before it right away – needs g92Renew() among the plugins */
  renew?: boolean;
  /** passed through to VitePWA (merged last) */
  extra?: Record<string, unknown>;
}

/** Where "Menu" leads — the same as MENU_URL in nav.ts (no imports allowed in this file). */
const MENU_URL = 'https://garon.cz/deti/';

/** Family title format for <title> and the manifest: "‹Name› – ‹tagline›" (en dash). */
export function pwaTitle(appId: AppId): string {
  const app = PWA_APPS[appId];
  return `${app.name} – ${app.tagline}`;
}

export function g92Pwa(appId: AppId, o: G92PwaOverrides = {}) {
  const app = PWA_APPS[appId];
  if (!app) throw new Error(`g92Pwa: unknown app "${appId}"`);
  const scope = app.path;
  // anglictina is maturita prep for a teen, not a kids' app
  const categories = app.id === 'anglictina' ? ['education'] : app.category === 'learn' ? ['education', 'kids'] : app.category === 'play' ? ['games', 'kids', 'entertainment'] : ['kids', 'education', 'games'];
  return {
    registerType: 'autoUpdate' as const,
    injectRegister: 'auto' as const,
    includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
    manifest: {
      id: scope,
      name: o.name ?? pwaTitle(app.id),
      short_name: o.shortName ?? app.name,
      description: o.description ?? app.description,
      lang: 'cs',
      dir: 'ltr' as const,
      start_url: scope,
      scope,
      display: o.display ?? ('standalone' as const),
      orientation: o.orientation ?? ('any' as const),
      theme_color: o.themeColor ?? app.accent,
      background_color: o.backgroundColor ?? '#f5f6fb',
      categories,
      icons: [
        { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      ],
    },
    workbox: {
      globPatterns: o.globPatterns ?? ['**/*.{js,css,html,svg,png,jpg,jpeg,webp,avif,woff2,json,mp3,ogg,wav,ico,webmanifest}'],
      // italic Nunito is never used by default — don't precache it (+ the 404 page)
      globIgnores: ['**/nunito*italic*', '**/404.html', ...(o.globIgnores ?? [])],
      maximumFileSizeToCacheInBytes: (o.maxFileSizeMB ?? 6) * 1024 * 1024,
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      ...(o.noNavigateFallback ? { navigateFallback: null } : { navigateFallback: 'index.html', navigateFallbackDenylist: o.navigateFallbackDenylist ?? [] }),
      ...(o.runtimeCaching ? { runtimeCaching: o.runtimeCaching } : {}),
      ...(o.renew ? { importScripts: [RENEW_FILE] } : {}),
    },
    devOptions: { enabled: false },
    ...(o.extra ?? {}),
  };
}

// ---------------------------------------------------------------------------
// Pages of the versions before 3.0 (the games in their old looks)
// ---------------------------------------------------------------------------

const RENEW_FILE = 'obnova.js';
/**
 * Old pages do not know how to turn themselves over (game/renew.ts does it since 3.0), so the first worker of the new
 * version does it for them, once: it remembers that by an empty store. A plain address is loaded again; one with
 * a hash needs ?nova, because going to the same address with a hash only scrolls.
 */
const RENEW = `let before = false;
self.addEventListener('install', () => { before = !!self.registration.active; });
self.addEventListener('activate', (e) => {
  const mark = 'g92-obnova ' + self.registration.scope;
  e.waitUntil(caches.has(mark).then(async (known) => {
    if (known) return;
    await caches.open(mark);
    if (!before) return;
    await self.clients.claim();
    for (const page of await self.clients.matchAll({ type: 'window' })) {
      const [url, hash] = page.url.split('#');
      // not awaited: the page waits for this worker to be ready
      if (page.navigate) page.navigate(hash ? url.split('?')[0] + '?nova#' + hash : page.url).catch(() => {});
    }
  }));
});
`;

/** Vite plugin for \`g92Pwa(app, { renew: true })\`: emits the piece of the worker described above. */
export function g92Renew() {
  return {
    name: 'g92-renew',
    apply: 'build' as const,
    generateBundle(this: EmitCtx) {
      this.emitFile({ type: 'asset', fileName: RENEW_FILE, source: RENEW });
    },
  };
}

// ---------------------------------------------------------------------------
// Czech 404 page per app (GitHub Pages serves /<app>/404.html for unknown paths)
// ---------------------------------------------------------------------------

interface EmitCtx {
  emitFile(file: { type: 'asset'; fileName: string; source: string | Uint8Array }): string;
  warn?(msg: string): void;
}
type BundleItem = { type: string; fileName?: string; source?: string | Uint8Array };

/**
 * Vite plugin: emits dist/404.html.
 *   plugins: [VitePWA(g92Pwa('tanky')), g92NotFoundPage('tanky')]
 * `spa: true` (apps with path routes, e.g. angličtina) copies the built index.html, so deep links render the
 * app instead of GitHub's English error page. Otherwise a small Czech page with a big "Zpět do aplikace" button.
 */
export function g92NotFoundPage(appId: AppId, o: { spa?: boolean } = {}) {
  const app = PWA_APPS[appId];
  return {
    name: 'g92-404',
    apply: 'build' as const,
    enforce: 'post' as const,
    generateBundle(this: EmitCtx, _options: unknown, bundle: Record<string, BundleItem>) {
      if (o.spa) {
        const index = bundle['index.html'];
        if (index && index.source !== undefined) {
          this.emitFile({ type: 'asset', fileName: '404.html', source: index.source });
          return;
        }
        this.warn?.('g92NotFoundPage: index.html not found in bundle, emitting the static 404 page');
      }
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundHtml(app) });
    },
  };
}

function notFoundHtml(app: PwaApp): string {
  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Stránka nenalezena – ${app.name}</title>
<link rel="icon" href="${app.path}favicon.svg" type="image/svg+xml">
<style>
:root{--a:${app.accent};--bg:#f5f6fb;--s:#fff;--t:#161a2e;--m:#595f7a;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0c0f1d;--s:#161a2f;--t:#eef0fb;--m:#a6acc8}}
*{box-sizing:border-box;margin:0}
body{min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(60rem 30rem at 50% -10rem,color-mix(in oklab,var(--a) 18%,transparent),transparent 70%),var(--bg);color:var(--t);font:500 17px/1.5 'Nunito Variable',Nunito,ui-rounded,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center}
main{max-width:26rem;padding:36px 28px;border-radius:32px;background:var(--s);box-shadow:0 20px 50px -20px rgb(0 0 0/.25)}
.i{font-size:64px;line-height:1}
h1{margin:12px 0 6px;font-size:28px;font-weight:900;letter-spacing:-.02em}
p{color:var(--m)}
a{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;margin-top:22px;border-radius:18px;font-weight:900;text-decoration:none}
.p{background:var(--a);color:#fff;font-size:20px;box-shadow:inset 0 -4px 0 rgb(0 0 0/.15)}
.s{min-height:48px;margin-top:10px;color:var(--t);border:2px solid color-mix(in oklab,var(--t) 15%,transparent)}
</style>
</head>
<body>
<main>
<div class="i" aria-hidden="true">🧭</div>
<h1>Tahle stránka tu není</h1>
<p>Možná se změnila adresa. Nevadí — pokračuj v aplikaci ${app.name}.</p>
<a class="p" href="${app.path}">Zpět do aplikace</a>
<a class="s" href="${MENU_URL}">Menu – všechny hry a cvičení</a>
</main>
</body>
</html>
`;
}
