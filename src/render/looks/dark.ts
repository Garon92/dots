/** Dark field: black water, whatever lives in it shines at its edges. */
import type { Look } from './index';

export const dark: Look = {
  table: `
vec3 table(vec2 p) {
  vec2 c = (p - uView * 0.5) / max(uView.x, uView.y);
  float v = 1.0 - dot(c, c) * 1.6;
  float dust = pow(noise(p / uPx * 0.9), 14.0) * 0.05;
  return vec3(0.0012, 0.0024, 0.0036) * v * (0.7 + 0.6 * fbm(p / uPx * 0.012)) + dust * 0.4 * vec3(0.5, 0.65, 0.7);
}`,
  drop: `
void main() {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  vec2 p = (vAt - view.xy) / view.z + box.xy;
  vec2 n;
  float gap = edge(vDish, p, n) * view.z / uPx; // points inside of the edge
  float cover = clamp(gap * uPx + 0.5, 0.0, 1.0);
  float soft = 1.0 + uBlur / uPx;
  // light around the drop
  vec3 outside = (vec3(0.05, 0.16, 0.19) * exp(gap / 14.0) * 0.22 + vec3(0.02, 0.07, 0.09) * exp(gap / 70.0) * 0.12) * step(gap, 0.0);
  float lit = dot(-n, normalize(vec2(-0.55, 0.83)));
  // water
  vec2 q = (p - box.xy) / max(box.z, box.w);
  float lamp = exp(-dot(q - vec2(0.05, -0.08), q - vec2(0.05, -0.08)) * 1.5);
  vec3 water = mix(vec3(0.0006, 0.0022, 0.0042), vec3(0.0022, 0.0105, 0.0155), lamp);
  float veil = fbm(p * 0.35 + vec2(uTime * 0.02, -uTime * 0.013));
  water *= 0.72 + 0.62 * veil;
  // specks of dust far below
  vec2 g = p * 0.62 + vec2(uTime * 0.012, uTime * 0.017), id = floor(g), f = fract(g) - 0.5;
  vec2 h = hash2(id);
  float speck = smoothstep(0.16 * (0.4 + h.y), 0.0, length(f - (h - 0.5) * 0.6)) * step(0.62, hash1(id + 3.1));
  water += vec3(0.02, 0.055, 0.065) * speck * 0.2;
  // the rim: dark inside, a bright line, more light on one side
  float inner = smoothstep(46.0, 0.0, gap);
  water *= 1.0 - 0.55 * smoothstep(34.0, 3.0, gap);
  water += vec3(0.03, 0.13, 0.16) * pow(inner, 6.0) * (0.35 + 0.65 * lit);
  float line = exp(-pow((gap - 1.6) / (1.1 * soft), 2.0)) / soft;
  water += vec3(0.55, 0.92, 1.0) * line * (0.16 + 0.75 * pow(max(0.0, lit), 3.0) + 0.3 * pow(max(0.0, -lit), 6.0));
  float shine = exp(-pow((gap - 9.0) / 3.2, 2.0)) * pow(max(0.0, lit), 14.0);
  water += vec3(0.8, 0.95, 1.0) * shine * 0.4;

  // bodies
  Body b = body(vAt);
  float d = b.d / uPx;
  float jelly = dish(vDish, 23).y;
  float in_ = smoothstep(-0.8 * soft, 0.8 * soft, d) * jelly;
  if (in_ > 0.001) {
    float unit = view.z / uPx;
    vec3 col = b.col;
    float glow = exp(-max(d, 0.0) / (0.075 * unit + 1.0));
    float light = 0.5 + 0.5 * dot(-b.n, normalize(vec2(-0.55, 0.83)));
    float grain = fbm(p * 7.0 + uTime * 0.05);
    vec3 flesh = col * (0.035 + 0.06 * grain) + col * glow * (0.16 + 0.34 * light);
    water = mix(water, water * 0.35 + flesh, in_);
    float skin = exp(-pow((d - 0.9) / (0.95 * soft), 2.0)) / soft * jelly;
    water += (col * 0.75 + 0.25) * skin * (0.32 + 0.85 * light);
  }
  vec3 c = mix(outside, water, cover);
  o = vec4(c, cover) * view.w;
  o.rgb = c * view.w;
}`,
  dot: `
const vec2 KIND[8] = vec2[8](vec2(0.0, 0.0), vec2(6.0, 0.07), vec2(3.0, 0.13), vec2(5.0, 0.15), vec2(2.0, 0.16), vec2(4.0, 0.1), vec2(8.0, 0.06), vec2(1.0, 0.0));
void main() {
  float r = length(vP), R = vInfo.x / uPx;
  float aa = 1.1 / vInfo.x;
  float share = vInfo.w;
  vec3 col = vCol.rgb;
  // far away: a bead of light
  float bead = smoothstep(1.0 + aa, 1.0 - aa, r);
  vec3 light = col * (1.25 - 0.7 * r * r) * bead;
  float cover = bead * 0.9;
  // close: a little shell with something inside
  float near = smoothstep(4.5, 9.0, R) * step(0.5, share + 0.5);
  if (near > 0.0) {
    int id = int(vInfo.y + 0.5);
    vec2 q = vec2(vP.x * vTurn.x - vP.y * vTurn.y, vP.x * vTurn.y + vP.y * vTurn.x);
    float a = atan(q.y, q.x);
    float edge = 0.86 + KIND[id].y * cos(KIND[id].x * a);
    float s = r / edge;
    float w = 1.4 / vInfo.x;
    float body = smoothstep(1.0 + w, 1.0 - w, s);
    float shell = exp(-pow((s - 0.9) / (0.09 + w), 2.0));
    vec2 off = vec2(0.16, 0.1);
    float core = smoothstep(0.42, 0.3, length(q - off * 0.6)) ;
    float spark = smoothstep(0.16, 0.04, length(q - off * 0.6 - vec2(-0.1, 0.12)));
    float marks = id == 0 ? 0.0 : smoothstep(0.35, 0.9, cos(KIND[id].x * a)) * smoothstep(0.2, 0.08, abs(s - 0.64));
    if (id == 7) { core = smoothstep(0.62, 0.5, length(q)) * smoothstep(0.46, 0.56, length(q - vec2(0.26, 0.0))); }
    vec3 fine = col * (0.16 * body + 0.95 * shell + 0.9 * core + 0.55 * marks) + vec3(1.0) * (0.35 * spark * core + 0.12 * shell);
    light = mix(light, fine, near);
    cover = mix(cover, body * (0.45 + 0.5 * max(shell, core)), near);
  }
  // out of focus: a flat disc of the same light
  float disc = bead * (0.75 + 0.5 * smoothstep(0.7, 0.98, r));
  float lost = 1.0 - smoothstep(0.35, 0.9, share);
  light = mix(light, col * disc * share * 1.7, lost);
  cover = mix(cover, bead * share, lost);
  light *= 0.86 + 0.3 * vInfo.z;
  o = vec4(light, cover) * vCol.a;
}`,
  finish: `
vec3 finish(vec2 at) {
  vec2 c = at - 0.5;
  vec3 s = texture(uScene, at).rgb;
  // the edges of a lens split the colours a little
  vec2 off = c * dot(c, c) * 0.006;
  s.r = texture(uScene, at + off).r;
  s.b = texture(uScene, at - off).b;
  vec3 g = texture(uGlow, at).rgb;
  vec3 col = s + g * 0.34;
  col *= 1.0 - 0.5 * smoothstep(0.25, 0.9, length(c * vec2(1.0, 1.0)));
  return 1.0 - exp(-col * 1.35);
}`,
};
