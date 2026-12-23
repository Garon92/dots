/** Fluorescence: no lamp at all, only what glows by itself. */
import type { Look } from './index';

export const fluo: Look = {
  eye: { white: [0.75, 1.0, 0.92], pupil: [0.0, 0.004, 0.01], line: [0.0, 0.0, 0.0], lid: 0.5 },
  table: `
vec3 table(vec2 p) { return vec3(0.0004, 0.0006, 0.0014); }`,
  drop: `
vec3 vivid(vec3 c) { return pow(c / max(max(c.r, max(c.g, c.b)), 0.02), vec3(1.9)); }
void main() {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  vec2 p = (vAt - view.xy) / view.z + box.xy;
  vec2 n;
  float gap = edge(vDish, p, n) * view.z / uPx;
  float cover = clamp(gap * uPx + 0.5, 0.0, 1.0);
  float soft = 1.0 + uBlur / uPx;
  vec3 water = vec3(0.0006, 0.0012, 0.0036) * (0.6 + 0.9 * fbm(p * 0.4 + uTime * 0.02));
  water += vec3(0.02, 0.05, 0.16) * exp(-pow((gap - 1.5) / (1.6 * soft), 2.0)) / soft;
  water += vec3(0.004, 0.012, 0.05) * smoothstep(40.0, 0.0, gap) * 0.5;
  Body b = body(vAt);
  float d = b.d / uPx, unit = view.z / uPx;
  vec3 col = vivid(b.col);
  // light leaks a little way out of a body
  water += col * exp(min(d, 0.0) / (0.09 * unit + 2.0)) * smoothstep(0.15, 1.2, b.deep) * 0.05;
  float in_ = smoothstep(-1.4 * soft, 1.4 * soft, d) * dish(vDish, 23).y;
  if (in_ > 0.001) {
    float grain = fbm(p * 9.0 - uTime * 0.06);
    water += col * in_ * (0.05 + 0.1 * grain * smoothstep(0.0, 0.3 * unit, d));
    water += col * in_ * 0.5 * exp(-pow((d - 1.2) / (1.2 * soft), 2.0)) / soft;
  }
  o = vec4(water * cover, cover) * view.w;
}`,
  dot: `
void main() {
  float r = length(vP), R = vInfo.x / uPx;
  float share = vInfo.w;
  vec3 c = vCol.rgb;
  vec3 col = pow(c / max(max(c.r, max(c.g, c.b)), 0.02), vec3(1.9));
  float aa = 1.1 / vInfo.x;
  float bead = smoothstep(1.0 + aa, 1.0 - aa, r);
  // dots in a crowd lie over each other: the smaller they are on the screen, the less light each may add
  float few = smoothstep(0.8, 4.0, R);
  vec3 light = (col * mix(0.62, 1.3, few) + mix(0.03, 0.4, few) * exp(-r * r * 6.0)) * exp(-r * r * 1.7) * bead;
  float near = smoothstep(4.5, 9.0, R) * step(0.5, share + 0.5);
  if (near > 0.0) {
    Shell s = shell(vP, vTurn, int(vInfo.y + 0.5), 1.4 / vInfo.x);
    vec3 fine = col * (0.1 * s.body + 1.1 * s.wall + 0.45 * s.marks) + mix(col, vec3(1.0), 0.45) * s.core * 1.1;
    light = mix(light, fine, near);
  }
  float lost = 1.0 - smoothstep(0.35, 0.9, share);
  light = mix(light, col * bead * share * 2.2, lost);
  o = vec4(light, bead * 0.55 * (1.0 - lost)) * vCol.a;
}`,
  finish: `
vec3 finish(vec2 at) {
  vec3 s = texture(uScene, at).rgb + texture(uGlow, at).rgb * 0.4;
  // a cooled camera: the dark is never quite still
  float n = hash1(floor(gl_FragCoord.xy / uPx * 0.75) + floor(uTime * 12.0) * 7.0);
  s += vec3(0.0035, 0.0045, 0.009) * n * n * n;
  return 1.0 - exp(-s * 1.5);
}`,
};
