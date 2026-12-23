/** Bright field: a lamp below, bodies are stained like in an old teaching slide. */
import type { Look } from './index';

export const bright: Look = {
  eye: { white: [0.98, 0.97, 0.94], pupil: [0.05, 0.04, 0.05], line: [0.14, 0.1, 0.1], lid: 0.72 },
  table: `
vec3 table(vec2 p) {
  vec2 c = (p - uView * 0.5) / max(uView.x, uView.y);
  float v = 1.0 - dot(c, c) * 0.9;
  return vec3(0.62, 0.59, 0.5) * v * (0.96 + 0.07 * fbm(p / uPx * 0.006));
}`,
  drop: `
void main() {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  vec2 p = (vAt - view.xy) / view.z + box.xy;
  vec2 n;
  float gap = edge(vDish, p, n) * view.z / uPx;
  float cover = clamp(gap * uPx + 0.5, 0.0, 1.0);
  float soft = 1.0 + uBlur / uPx;
  float lit = dot(-n, normalize(vec2(-0.55, 0.83)));
  // the shadow the drop throws, longer on the dark side
  float dark = exp(gap / (9.0 + 9.0 * max(0.0, -lit))) * (0.2 + 0.24 * max(0.0, -lit)) * step(gap, 0.0);
  vec2 q = (p - box.xy) / max(box.z, box.w);
  vec3 water = mix(vec3(0.8, 0.83, 0.76), vec3(0.95, 0.955, 0.9), exp(-dot(q, q) * 1.1));
  water *= 0.975 + 0.045 * fbm(p * 0.3 + uTime * 0.015);
  vec2 g = p * 0.55 + vec2(uTime * 0.01, -uTime * 0.014), id = floor(g), f = fract(g) - 0.5;
  vec2 h = hash2(id);
  float r0 = length(f - (h - 0.5) * 0.6), r1 = 0.05 + 0.09 * h.y;
  water *= 1.0 - 0.09 * step(0.7, hash1(id + 3.1)) * smoothstep(0.03, 0.0, abs(r0 - r1));
  // a thick glassy rim
  float inner = smoothstep(30.0, 0.0, gap);
  water *= 1.0 - 0.34 * pow(inner, 2.5) * (0.65 - 0.5 * lit);
  water = mix(water, vec3(0.2, 0.24, 0.24), exp(-pow((gap - 1.0) / (0.9 * soft), 2.0)) / soft * 0.75);
  water += vec3(0.3) * exp(-pow((gap - 7.0) / 3.0, 2.0)) * pow(max(0.0, lit), 6.0);

  Body b = body(vAt);
  float d = b.d / uPx;
  float in_ = smoothstep(-0.8 * soft, 0.8 * soft, d) * dish(vDish, 23).y;
  float unit = view.z / uPx;
  // the shadow of a body on the glass below
  Body s = body(vAt + vec2(-1.0, 1.4) * (1.5 + 0.05 * unit) * uPx);
  water *= 1.0 - 0.13 * smoothstep(-3.0, 3.0, s.d / uPx) * (1.0 - in_);
  if (in_ > 0.001) {
    vec3 col = b.col;
    float light = 0.5 + 0.5 * dot(-b.n, normalize(vec2(-0.55, 0.83)));
    float rim = exp(-max(d, 0.0) / (0.06 * unit + 1.2));
    float grain = fbm(p * 6.0 + uTime * 0.04);
    vec3 stain = mix(vec3(1.0), pow(col, vec3(0.75)), 0.34 + 0.12 * grain + 0.36 * rim);
    water = mix(water, water * stain, in_);
    water += vec3(0.13) * rim * light * in_;
    float skin = exp(-pow((d - 0.8) / (0.8 * soft), 2.0)) / soft * dish(vDish, 23).y;
    water = mix(water, col * col * 0.34, skin * (0.9 - 0.35 * light));
  }
  o = vec4(mix(vec3(0.0), water, cover) , max(cover, dark)) * view.w;
}`,
  dot: `
void main() {
  float r = length(vP), R = vInfo.x / uPx;
  float aa = 1.1 / vInfo.x;
  float share = vInfo.w;
  vec3 col = vCol.rgb;
  vec3 deep = col * col * 0.5 + col * 0.16;
  float bead = smoothstep(1.0 + aa, 1.0 - aa, r);
  vec3 ink = mix(deep * 1.25, deep * 0.72, smoothstep(0.35, 0.95, r));
  float cover = bead * 0.92;
  float near = smoothstep(4.5, 9.0, R) * step(0.5, share + 0.5);
  if (near > 0.0) {
    Shell s = shell(vP, vTurn, int(vInfo.y + 0.5), 1.4 / vInfo.x);
    vec3 fine = mix(mix(vec3(0.97), col, 0.55), deep * 0.45, max(s.wall, max(s.core * 0.85, s.marks * 0.7)));
    fine = mix(fine, vec3(1.0), s.spark * 0.8);
    ink = mix(ink, fine, near);
    cover = mix(cover, s.body * (0.6 + 0.4 * max(s.wall, s.core)), near);
  }
  float lost = 1.0 - smoothstep(0.35, 0.9, share);
  ink = mix(ink, deep, lost);
  cover = mix(cover, bead * min(1.0, share * 1.3) * (0.8 + 0.4 * smoothstep(0.7, 0.98, r)), lost);
  o = vec4(ink * cover, cover) * vCol.a;
}`,
  finish: `
vec3 finish(vec2 at) {
  vec2 c = at - 0.5;
  vec2 off = c * dot(c, c) * 0.005;
  vec3 s = texture(uScene, at).rgb;
  s.r = texture(uScene, at + off).r;
  s.b = texture(uScene, at - off).b;
  s = mix(s, texture(uGlow, at).rgb * 0.3, 0.14);
  return s * (1.0 - 0.42 * smoothstep(0.3, 0.95, length(c)));
}`,
};
