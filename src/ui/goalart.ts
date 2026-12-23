/** A small coloured drawing of what a puzzle wants, for everybody who would rather look than read. */
import type { Goal } from '../world/goals';

const INK = '#2b1c10';
const f = (v: number): string => v.toFixed(1);

function eyes(x: number, y: number, r: number): string {
  return [-1, 1].map((k) => `<circle cx="${f(x + k * r * 1.02)}" cy="${f(y)}" r="${f(r)}" fill="#fffdf4" stroke="${INK}" stroke-width=".9"/><circle cx="${f(x + k * r * 1.02 + r * 0.28)}" cy="${f(y + r * 0.1)}" r="${f(r * 0.5)}" fill="${INK}"/>`).join('');
}
const disc = (x: number, y: number, r: number, c: string, w = 1.6): string => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}" stroke="${INK}" stroke-width="${w}"/>`;
const speck = (x: number, y: number, c: string, r = 2.3): string => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" stroke="${INK}" stroke-width=".8"/>`;
/** a ball where all colours are mixed */
function mixed(x: number, y: number, r: number, colors: readonly string[]): string {
  let s = disc(x, y, r, '#fbf2da');
  let k = 0;
  for (let ring = 0; ring * 5 < r - 2.5; ring++) {
    const n = ring ? ring * 6 : 1;
    for (let i = 0; i < n; i++, k++) {
      const a = (i / n) * Math.PI * 2 + ring;
      s += `<circle cx="${f(x + Math.cos(a) * ring * 5)}" cy="${f(y + Math.sin(a) * ring * 5)}" r="2" fill="${colors[k % colors.length]}"/>`;
    }
  }
  return s;
}
/** what it does: a trail, an arrow around, bubbles */
function doing(nature: number | undefined, x: number, y: number, r: number): string {
  const line = `fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"`;
  if (nature === 1) return `<path d="M${f(x - r - 11)} ${f(y - 7)}h7M${f(x - r - 14)} ${f(y)}h10M${f(x - r - 11)} ${f(y + 7)}h7" ${line}/>`;
  if (nature === 2) {
    const q = r + 6;
    const at = (a: number): string => `${f(x + Math.cos(a) * q)} ${f(y + Math.sin(a) * q)}`;
    const head = (a: number): string => {
      const [px, py] = [x + Math.cos(a) * q, y + Math.sin(a) * q];
      const t = a + Math.PI / 2;
      const wing = (d: number): string => `${f(px - Math.cos(t + d) * 5)} ${f(py - Math.sin(t + d) * 5)}`;
      return `<path d="M${wing(0.62)}L${f(px)} ${f(py)}L${wing(-0.62)}" ${line}/>`;
    };
    return `<path d="M${at(-2.5)}A${f(q)} ${f(q)} 0 0 1 ${at(-0.7)}" ${line}/>${head(-0.7)}<path d="M${at(0.64)}A${f(q)} ${f(q)} 0 0 1 ${at(2.44)}" ${line}/>${head(2.44)}`;
  }
  if (nature === 3) return [-2.4, -1.57, -0.74].map((a, i) => `<path d="M${f(x + Math.cos(a) * (r + 4))} ${f(y + Math.sin(a) * (r + 4))}l${f(Math.cos(a) * 3 - 2.2)} ${f(Math.sin(a) * 3)}l4.400 ${i === 1 ? -1 : 0}l${f(Math.cos(a) * 3 - 2.2)} ${f(Math.sin(a) * 3)}" ${line} stroke-linejoin="round"/>`).join('');
  return '';
}

/** Square of 72 × 72. */
const inner = (g: Goal, colors: readonly string[]): string => goalArt(g, colors).replace(/^<svg[^>]*>|<\/svg>$/g, '');
export function goalArt(g: Goal, colors: readonly string[]): string {
  const c = (i: number): string => colors[i % colors.length]!;
  let s = '';
  if (g.want === 'cell') s = disc(36, 36, 22, c(g.coat)) + disc(36, 36, 12.5, c(g.core), 1.2) + eyes(36, 34, 4.6);
  else if (g.want === 'both') return `<svg viewBox="0 0 72 72" aria-hidden="true"><g transform="translate(-4 -6) scale(.68)">${inner(g.a, colors)}</g><g transform="translate(27 29) scale(.62)">${inner(g.b, colors)}</g></svg>`;
  else if (g.want === 'ark') {
    const wave = (y: number, w: number): string => `<path d="M3 ${y}c4-5 7-5 11 0s7 5 11 0 7-5 11 0 7 5 11 0 7-5 11 0 7 5 11 0" fill="none" stroke="${INK}" stroke-width="${w + 1.8}" stroke-linecap="round"/><path d="M3 ${y}c4-5 7-5 11 0s7 5 11 0 7-5 11 0 7 5 11 0 7-5 11 0 7 5 11 0" fill="none" stroke="${c(0)}" stroke-width="${w}" stroke-linecap="round"/>`;
    s = `<path d="M20 38V24h32v14Z" fill="${c(1)}" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/><path d="M15 25 36 10l21 15Z" fill="${c(2)}" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>${eyes(36, 30, 4)}<path d="M6 37h60c-1 13-8 22-17 23H23C14 59 7 50 6 37Z" fill="#c58a4a" stroke="${INK}" stroke-width="1.700" stroke-linejoin="round"/><path d="M9 45h54M14 53h44" stroke="${INK}" stroke-width="1" opacity=".45"/>${wave(60, 3.6)}`;
  } else if (g.want === 'held') s = [[23, 25, 13.5], [50, 26, 11.5], [36, 51, 12.5]].map(([x, y, r], i) => disc(x!, y!, r!, c(i % 2)) + eyes(x!, y! - 1, 3.4)).join('');
  else if (g.want === 'apart') {
    const spots = colors.length > 2 ? [[24, 25, 14], [50, 31, 11.5], [31, 53, 11.5]] : [[25, 27, 15.5], [49, 48, 13.5]];
    s = spots.map(([x, y, r], i) => disc(x!, y!, r!, c(i)) + eyes(x!, y! - 1, 3.6)).join('');
  } else if (g.want === 'together') s = mixed(27, 29, 16.5, colors) + eyes(27, 27, 4) + mixed(52, 51, 11.5, colors) + eyes(52, 49.5, 3.1);
  else if (g.want === 'loose') {
    const rest = colors.map((_, i) => i).filter((i) => i !== g.color);
    s = disc(28, 29, 15.5, c(rest[0]!)) + eyes(28, 28, 3.9) + (rest[1] !== undefined ? disc(50, 50, 11.5, c(rest[1])) + eyes(50, 49, 3.1) : '') + [[53, 14], [59, 28], [49, 31], [11, 50], [24, 53], [14, 61], [30, 63], [62, 62], [9, 12], [40, 9]].filter((_, i) => rest.length < 2 || i !== 7).map(([x, y]) => speck(x!, y!, c(g.color))).join('');
  } else if (g.want === 'kind') {
    const k = g.nature;
    switch (g.build ?? -1) {
      case 0:
        s = [[20, 21], [48, 16], [33, 38], [57, 38], [16, 53], [44, 57]].map(([x, y], i) => [[-3.200, 1.8], [3.200, 1.8], [0, -3.600]].map(([dx, dy], j) => speck(x! + dx!, y! + dy!, c(i + j), 3)).join('')).join('');
        break;
      case 1:
        s = doing(k, 38, 36, 17) + mixed(38, 36, 17, colors) + eyes(38, 34, 4.4);
        break;
      case 2:
        s = doing(k, 38, 36, 18) + disc(38, 36, 18, c(1)) + disc(38, 36, 10.5, c(0), 1.2) + eyes(38, 34.5, 4);
        break;
      case 3: {
        const bands = [0, 1, 0, 1, 0, 1].map((q, i) => `<rect x="${f(9 + i * 9)}" y="24" width="9.500" height="24" fill="${c(colors.length > 2 ? i : q)}"/>`).join('');
        s = `<g transform="rotate(${k === 2 ? -24 : -9} 36 36)">${k === 2 ? '' : doing(k, 36, 36, 20)}<clipPath id="gb"><rect x="9" y="25" width="54" height="22" rx="11"/></clipPath><g clip-path="url(#gb)">${bands}</g><rect x="9" y="25" width="54" height="22" rx="11" fill="none" stroke="${INK}" stroke-width="1.700"/>${eyes(52, 34, 4)}</g>${k === 2 ? doing(2, 36, 36, 25) : ''}`;
        break;
      }
      case 4:
        s = `<path d="M10 45C17 27 25 27 33 38s16 11 27-9" fill="none" stroke="${INK}" stroke-width="15.500" stroke-linecap="round"/><path d="M10 45C17 27 25 27 33 38s16 11 27-9" fill="none" stroke="${c(0)}" stroke-width="12.300" stroke-linecap="round"/>${eyes(58, 30, 3.8)}${k ? doing(k, 36, 36, 23) : ''}`;
        break;
      case 5:
        s = `${doing(k, 38, 36, 21)}<path d="M22 27c-7 8-3 14 2 17s1 12 10 13 9-6 16-6 15-5 10-13-6-9-6-15-8-11-14-7-12 4-18 11Z" fill="${c(0)}" stroke="${INK}" stroke-width="1.700" stroke-linejoin="round"/>${eyes(39, 33, 4.4)}`;
        break;
      case 6:
        s = `${doing(k, 37, 36, 23)}<circle cx="37" cy="36" r="17" fill="none" stroke="${INK}" stroke-width="14.500"/><circle cx="37" cy="36" r="17" fill="none" stroke="${c(0)}" stroke-width="11.300"/>${eyes(37, 19.500, 3.7)}`;
        break;
      case 7:
        s = doing(k, 38, 37, 23) + mixed(38, 37, 23, colors) + eyes(38, 32, 5.6);
        break;
      default:
        s = doing(k, 38, 36, 17) + disc(38, 36, 17, c(0)) + eyes(38, 34, 4.4);
    }
  }
  return `<svg viewBox="0 0 72 72" aria-hidden="true">${s}</svg>`;
}
