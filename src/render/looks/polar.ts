/** Polarised light: two crossed filters, whatever is ordered inside lights up in the colours of a soap bubble. */
import type { Look } from './index';

const HUES = `
/** colours of thin layers, one order after another */
vec3 order(float t) {
  vec3 c = 0.5 - 0.5 * cos(6.2832 * t * vec3(0.86, 1.0, 1.24));
  return c * c * mix(1.0, 0.72, smoothstep(1.0, 3.0, t));
}
`;
export const polar: Look = {
  eye: { white: [0.95, 0.94, 1.0], pupil: [0.02, 0.01, 0.05], line: [0.06, 0.03, 0.1], lid: 0.6 },
  table: `
vec3 table(vec2 p) {
  vec2 c = (p - uView * 0.5) / max(uView.x, uView.y);
  return vec3(0.012, 0.008, 0.02) * (1.0 - dot(c, c) * 1.6) * (0.8 + 0.5 * fbm(p / uPx * 0.01));
}`,
  drop: `${HUES}
void main() {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  vec2 p = (vAt - view.xy) / view.z + box.xy;
  vec2 n;
  float gap = edge(vDish, p, n) * view.z / uPx;
  float cover = clamp(gap * uPx + 0.5, 0.0, 1.0);
  float soft = 1.0 + uBlur / uPx, unit = view.z / uPx;
  float turn = uTime * 0.05;
  float a = atan(n.y, n.x) + turn;
  float cross_ = pow(abs(sin(2.0 * a)), 1.4);
  vec3 water = vec3(0.0055, 0.004, 0.0125) * (0.7 + 0.7 * fbm(p * 0.3 + uTime * 0.02));
  // strain in the edge of the drop
  water += order(0.25 + gap / 30.0) * exp(-gap / 9.0) * cross_ * 0.22;
  water += vec3(0.75, 0.7, 0.95) * exp(-pow((gap - 1.3) / (1.0 * soft), 2.0)) / soft * (0.18 + 0.5 * cross_);
  vec3 outside = vec3(0.1, 0.06, 0.2) * exp(gap / 18.0) * 0.1 * step(gap, 0.0);
  Body b = body(vAt);
  float d = b.d / uPx;
  float jelly = dish(vDish, 23).y;
  float in_ = smoothstep(-0.8 * soft, 0.8 * soft, d) * jelly;
  if (in_ > 0.001) {
    // direction of the fibres: straight out from the middle, so a round body shows a dark cross
    float f = atan(b.n.y, b.n.x) + turn;
    float w = 0.12 + 0.88 * pow(abs(sin(2.0 * f)), 1.25);
    float t = 0.42 + max(d, 0.0) / (0.24 * unit + 3.0) + 0.22 * fbm(p * 2.2) + dot(b.col, vec3(0.2, 0.35, 0.5));
    vec3 light = order(t) * (0.6 + 0.4 * exp(-max(d, 0.0) / (0.3 * unit)));
    light = mix(light, light * (0.3 + b.col * 1.2), 0.3);
    water = mix(water, water * 0.4 + light * w * 0.95 + b.col * 0.015, in_);
    float skin = exp(-pow((d - 0.9) / (0.95 * soft), 2.0)) / soft * jelly;
    water += (order(t + 0.4) * 0.7 + 0.18) * skin * (0.12 + 0.8 * w);
  }
  o = vec4(mix(outside, water, cover), cover) * view.w;
}`,
  dot: `${HUES}
void main() {
  float R = vInfo.x / uPx, share = vInfo.w, aa = 1.1 / vInfo.x;
  // little crystals that blink as they turn
  vec2 q = vec2(vP.x * vTurn.x - vP.y * vTurn.y, vP.x * vTurn.y + vP.y * vTurn.x);
  float sides = 4.0 + floor(vInfo.y * 0.5);
  float a = atan(q.y, q.x), step_ = 6.2832 / sides;
  float r = mix(length(vP), length(q) * cos(mod(a + step_ * 0.5, step_) - step_ * 0.5) * 1.12, smoothstep(2.5, 5.0, R));
  float bead = smoothstep(1.0 + aa, 1.0 - aa, r);
  float blink = 0.35 + 0.65 * abs(vTurn.x * vTurn.y) * 2.0;
  vec3 col = mix(vCol.rgb, order(0.45 + vInfo.z * 0.9 + r * 0.8) * 1.3, 0.55);
  // far away they are only a hint, the bodies show the colours
  float few = smoothstep(1.2, 4.5, R);
  vec3 light = col * bead * blink * (1.3 - 0.5 * r) * mix(0.55, 1.0, few);
  float near = smoothstep(4.5, 9.0, R) * step(0.5, share + 0.5);
  light += near * bead * (order(r * 1.6 + vInfo.z) * 0.5 * blink + 0.8 * smoothstep(0.16, 0.0, abs(r - 0.93)));
  float cover = bead * mix(0.12, 0.7, few);
  float lost = 1.0 - smoothstep(0.35, 0.9, share);
  float disc = smoothstep(1.0 + aa, 1.0 - aa, length(vP));
  light = mix(light, vCol.rgb * disc * share * 1.6, lost);
  cover = mix(cover, disc * share, lost);
  o = vec4(light, cover) * vCol.a;
}`,
  finish: `
vec3 finish(vec2 at) {
  vec2 c = at - 0.5;
  vec2 off = c * dot(c, c) * 0.006;
  vec3 s = texture(uScene, at).rgb;
  s.r = texture(uScene, at + off).r;
  s.b = texture(uScene, at - off).b;
  vec3 col = s + texture(uGlow, at).rgb * 0.26;
  col *= 1.0 - 0.5 * smoothstep(0.25, 0.9, length(c));
  return 1.0 - exp(-col * 1.45);
}`,
};
