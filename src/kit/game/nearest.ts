/** Where an arrow key or a d-pad goes: which of the boxes is the next one in a direction. */

export type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/**
 * Index of the nearest box from `a` in a direction, −1 when there is none. What lies straight ahead wins over what is
 * closer but aside. A box that is more aside than ahead does not count: from a card in a grid Right goes to the card
 * next to it, never to a tab above it. Only Up and Down take it when there is nothing better, so that no row is lost.
 */
export function nearest(a: Box, list: readonly Box[], dir: readonly [number, number]): number {
  let best = -1;
  let cost = Infinity;
  list.forEach((b, i) => {
    const dx = (b.left + b.right - a.left - a.right) / 2;
    const dy = (b.top + b.bottom - a.top - a.bottom) / 2;
    const along = dx * dir[0] + dy * dir[1];
    if (along < 4) return;
    const aside = Math.abs(dir[0] ? dy : dx);
    // empty space between the two: ahead, and across the direction
    const gap = Math.max(0, dir[0] > 0 ? b.left - a.right : dir[0] < 0 ? a.left - b.right : dir[1] > 0 ? b.top - a.bottom : a.top - b.bottom);
    const across = Math.max(0, dir[0] ? Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom) : Math.max(a.left, b.left) - Math.min(a.right, b.right));
    const steep = across > 0 && along < aside * 0.5;
    if (steep && dir[0]) return;
    const c = gap + along * 0.2 + across * 3 + aside * 0.3 + (steep ? 1e5 : 0);
    if (c < cost) [cost, best] = [c, i];
  });
  return best;
}
