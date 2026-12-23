// node lab/ikona.mjs   – prints the icon of the app into public/ (needs the dev server and ImageMagick)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.LAB ?? 'http://localhost:5178/dots/lab/ikona.html';
const b = process.env.WS ? await chromium.connect(readFileSync(process.env.WS, 'utf8').trim()) : await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const dir = mkdtempSync(join(tmpdir(), 'dots-ikona-'));
for (const [id, query] of [['ikona', ''], ['maska', '?maska']]) {
  await p.goto(url + query);
  // the eyes open and look up
  await p.waitForFunction(() => window.stage?.bodies.length && window.stage.clock > 2.5, null, { timeout: 60000 });
  await p.screenshot({ path: join(dir, `${id}.png`) });
}
await ctx.close();
await b.close();
// brass is all gradients, without dithering it would get stripes
const small = ['-dither', 'FloydSteinberg', '-colors', '256', '-define', 'png:compression-level=9', '-define', 'png:compression-filter=5'];
const save = (from, size, to, round) =>
  execFileSync('magick', [
    join(dir, `${from}.png`),
    ...(round ? ['(', '-size', '1024x1024', 'xc:none', '-fill', 'white', '-draw', 'roundrectangle 0,0 1023,1023 232,232', ')', '-compose', 'DstIn', '-composite'] : []),
    '-filter', 'Lanczos', '-resize', `${size}x${size}`, ...small, '-strip', to,
  ]);
save('ikona', 192, 'public/pwa-192.png', true);
save('ikona', 512, 'public/pwa-512.png', true);
save('maska', 512, 'public/pwa-maskable-512.png', false);
save('ikona', 180, 'public/apple-touch-icon.png', false);
rmSync(dir, { recursive: true });
