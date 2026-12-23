/** An engraving on old paper that somebody has coloured by hand. */
import type { Look } from './index';

const INK = `
const vec3 PAPER = vec3(0.80, 0.70, 0.52);
const vec3 INK = vec3(0.045, 0.026, 0.017);
float line(float v, float w, float px) { return smoothstep(w + px, w - px, v); }
/** parallel lines of the graver; the darker, the thicker */
float hatch(vec2 p, vec2 dir, float gap, float dark, float px) {
  float w = dot(p, vec2(-dir.y, dir.x)) + 0.7 * sin(dot(p, dir) * 0.02 + 1.0);
  float f = abs(fract(w / gap) - 0.5) * gap;
  float t = clamp(dark, 0.0, 1.0) * gap * 0.42;
  return smoothstep(t + px, t - px, gap * 0.5 - f) * step(0.02, dark);
}
`;
export const etch: Look = {
  eye: { white: [0.93, 0.87, 0.74], pupil: [0.035, 0.02, 0.014], line: [0.045, 0.026, 0.017], lid: 0.85 },
  table: `${INK}
vec3 table(vec2 p) {
  vec2 q = p / uPx;
  vec2 c = (p - uView * 0.5) / max(uView.x, uView.y);
  float fibre = fbm(q * vec2(0.05, 0.05)) * 0.6 + fbm(q * vec2(0.9, 0.35)) * 0.4;
  float spots = smoothstep(0.74, 0.86, fbm(q * 0.021 + 31.0)) * 0.12;
  vec3 paper = PAPER * (0.93 + 0.12 * fibre);
  paper = mix(paper, vec3(0.5, 0.33, 0.16), spots);
  return paper * (1.0 - 0.75 * dot(c, c));
}`,
  drop: `${INK}
void main() {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  vec2 p = (vAt - view.xy) / view.z + box.xy;
  vec2 n;
  float gap = edge(vDish, p, n) * view.z / uPx;
  float soft = 1.0 + uBlur / uPx, unit = view.z / uPx, px = 0.6 / uPx + 0.35 * (soft - 1.0);
  vec2 q = vAt / uPx;
  vec2 lamp = normalize(vec2(-0.55, 0.83));
  float lit = dot(-n, lamp);
  // the drop: a thick line on the shadow side, a hair line around, a few strokes of shade
  float ink = line(abs(gap - 0.4), 0.55 + 0.75 * max(0.0, -lit), px) * 0.95;
  ink = max(ink, line(abs(gap + 4.0), 0.32, px) * 0.6);
  float inside = step(0.0, gap);
  float shade = inside * smoothstep(34.0, 0.0, gap) * max(0.0, 0.18 - 0.65 * lit);
  ink = max(ink, hatch(q, lamp.yx * vec2(1.0, -1.0), 3.4, shade * 0.85, px) * 0.62);
  vec3 wash = vec3(0.0);
  float paint = 0.0;
  vec3 light = PAPER * 1.13;
  paint = inside * 0.34;
  wash = light;

  Body b = body(vAt);
  float d = b.d / uPx, jelly = dish(vDish, 23).y;
  float in_ = smoothstep(-0.7 * soft, 0.7 * soft, d) * jelly * clamp(gap + 0.5, 0.0, 1.0);
  if (in_ > 0.001) {
    float side = dot(-b.n, lamp);
    float rim = exp(-max(d, 0.0) / (0.11 * unit + 1.5));
    // water colour: thicker where it dried at the edge
    float blot = fbm(p * 1.6 + 5.0);
    vec3 tint = mix(PAPER * 1.12, pow(b.col, vec3(0.8)) * vec3(0.86, 0.78, 0.66), 0.42 + 0.22 * blot + 0.24 * rim);
    wash = mix(wash, tint, in_);
    paint = mix(paint, 0.93, in_);
    float dark = rim * clamp(0.36 - 0.8 * side, 0.0, 1.0);
    vec2 along = normalize(vec2(0.86, 0.5));
    ink = mix(ink, hatch(q, along, 2.9, dark, px) * 0.8, in_);
    ink = max(ink, hatch(q, vec2(-along.y, along.x), 2.9, (dark - 0.42) * 1.1, px) * 0.7 * in_);
  }
  float skin = line(abs(d - 0.5), 0.5 + 0.6 * max(0.0, -dot(-b.n, lamp)), px) * jelly * clamp(gap + 0.5, 0.0, 1.0) * smoothstep(0.5, 1.4, b.deep);
  ink = max(ink, skin);
  float a = max(paint, ink);
  vec3 c = mix(wash, INK, ink);
  o = vec4(c * a, a) * view.w;
}`,
  dot: `${INK}
void main() {
  float r = length(vP), R = vInfo.x / uPx, share = vInfo.w;
  float aa = 1.1 / vInfo.x;
  vec3 col = pow(vCol.rgb, vec3(0.85)) * vec3(0.8, 0.7, 0.58);
  float bead = smoothstep(1.0 + aa, 1.0 - aa, r);
  // small: a full point; bigger: a circle with a painted middle
  float ring = smoothstep(1.6, 3.2, R);
  float wall = smoothstep(1.0 - 1.15 / max(R, 1.2) - aa, 1.0 - 1.15 / max(R, 1.2) + aa, r);
  vec3 c = mix(mix(col, INK, 0.5), mix(mix(col, PAPER, 0.18), INK, wall), ring);
  float cover = bead;
  float near = smoothstep(4.5, 9.0, R) * step(0.5, share + 0.5);
  if (near > 0.0) {
    Shell s = shell(vP, vTurn, int(vInfo.y + 0.5), 1.4 / vInfo.x);
    float lines = smoothstep(0.10 + aa, 0.05, abs(s.r - 0.93)) + s.marks * 0.8 + s.core * (0.55 + 0.45 * smoothstep(-0.2, 0.3, vP.x - vP.y));
    vec3 fine = mix(mix(col, PAPER * 1.1, 0.35), INK, clamp(lines, 0.0, 1.0));
    fine = mix(fine, PAPER * 1.15, s.spark * s.core);
    c = mix(c, fine, near);
    cover = mix(cover, s.body, near);
  }
  float lost = 1.0 - smoothstep(0.35, 0.9, share);
  c = mix(c, col, lost);
  cover = mix(cover, bead * min(1.0, share * 1.4), lost);
  o = vec4(c * cover, cover) * vCol.a;
}`,
  finish: `
vec3 finish(vec2 at) {
  vec3 s = texture(uScene, at).rgb;
  float grain = noise(gl_FragCoord.xy / uPx * 1.4) * 0.6 + noise(gl_FragCoord.xy / uPx * 0.5) * 0.4;
  return s * (0.94 + 0.1 * grain);
}`,
};
