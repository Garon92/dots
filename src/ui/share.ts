/** A drop for somebody else: a link that opens it, or a picture with a label. */
import { h } from '../kit/dom';
import { toHash, type Slide } from '../world/link';
import type { Bench } from './bench';

const touch = (): boolean => matchMedia('(pointer: coarse)').matches;

export async function sendLink(o: Bench, s: Slide): Promise<void> {
  const url = `${location.origin}${location.pathname}${toHash(s)}`;
  if (touch() && navigator.share) {
    try {
      return await navigator.share({ title: `${s.name} – Dots`, url });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    o.ui.toast({ text: 'Odkaz je ve schránce', sub: 'Kdo ho otevře, uvidí stejnou kapku', ms: 3000 });
  } catch {
    const field = h('input', { class: 'field', type: 'text', readonly: true, value: url, 'aria-label': 'Odkaz na kapku' }) as HTMLInputElement;
    void o.ui.sheet({ title: 'Odkaz na kapku', body: field, className: 'gk-sheet--small', dismiss: 'ok', actions: [{ label: 'Hotovo', value: 'ok', kind: 'main' }] });
    field.select();
  }
}

const slug = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kapka';

export function savePicture(o: Bench, name: string): void {
  o.sound('photo');
  o.stage.flash();
  o.stage.picture((shot) => {
    const { width: W, height: H } = shot;
    const strip = Math.round(Math.min(W, H) * 0.105);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H + strip;
    const g = c.getContext('2d')!;
    g.drawImage(shot, 0, 0);
    // a paper label under the picture
    const paper = g.createLinearGradient(0, H, 0, H + strip);
    paper.addColorStop(0, '#f8edd2');
    paper.addColorStop(1, '#e4d2a8');
    g.fillStyle = paper;
    g.fillRect(0, H, W, strip);
    g.fillStyle = '#2b1c10';
    g.textBaseline = 'middle';
    g.font = `700 ${strip * 0.42}px "Old Standard TT", serif`;
    g.fillText(name, strip * 0.4, H + strip * 0.52, W * 0.6);
    g.textAlign = 'right';
    g.font = `italic 400 ${strip * 0.3}px "Old Standard TT", serif`;
    g.fillText('garon.cz/dots', W - strip * 0.4, H + strip * 0.53);
    c.toBlob((blob) => blob && void hand(blob, `dots-${slug(name)}.png`), 'image/png');
  });
}
async function hand(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (touch() && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }) as HTMLAnchorElement;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
