/** A thin layer over WebGL 2: programs with cached uniforms, textures, targets. */

export type GL = WebGL2RenderingContext;
type Value = number | readonly number[] | Float32Array | Tex;

export class Tex {
  constructor(
    readonly gl: GL,
    readonly handle: WebGLTexture,
    readonly w: number,
    readonly h: number,
    readonly fmt: Format,
  ) {}
  /** Writes a rectangle of pixels. */
  put(x: number, y: number, w: number, h: number, data: ArrayBufferView): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, this.fmt.format, this.fmt.type, data);
  }
  free(): void {
    this.gl.deleteTexture(this.handle);
  }
}

interface Format {
  internal: number;
  format: number;
  type: number;
}
export type FormatName = 'rgba32ui' | 'rgba32f' | 'rgba16f' | 'rg16f' | 'r16f' | 'rgba8ui' | 'rgba8' | 'r8';

export function formats(gl: GL): Record<FormatName, Format> {
  return {
    rgba32ui: { internal: gl.RGBA32UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_INT },
    rgba32f: { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT },
    rgba16f: { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT },
    rg16f: { internal: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT },
    r16f: { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT },
    rgba8ui: { internal: gl.RGBA8UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_BYTE },
    rgba8: { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE },
    r8: { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE },
  };
}

export function texture(gl: GL, name: FormatName, w: number, h: number, o: { smooth?: boolean; repeat?: boolean; mips?: boolean; data?: ArrayBufferView | null } = {}): Tex {
  const f = formats(gl)[name];
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, o.data ?? null);
  const filter = o.smooth ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return new Tex(gl, t, w, h, f);
}

/** Something to draw into. */
export class Target {
  readonly fbo: WebGLFramebuffer;
  constructor(
    readonly gl: GL,
    readonly texs: readonly Tex[],
  ) {
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.handle, 0));
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  }
  get tex(): Tex {
    return this.texs[0]!;
  }
  get w(): number {
    return this.tex.w;
  }
  get h(): number {
    return this.tex.h;
  }
  get ok(): boolean {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    return this.gl.checkFramebufferStatus(this.gl.FRAMEBUFFER) === this.gl.FRAMEBUFFER_COMPLETE;
  }
  bind(): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.w, this.h);
  }
  clear(): void {
    this.bind();
    this.gl.clearBufferfv(this.gl.COLOR, 0, [0, 0, 0, 0]);
  }
  free(): void {
    this.gl.deleteFramebuffer(this.fbo);
    for (const t of this.texs) t.free();
  }
}
export const target = (gl: GL, name: FormatName, w: number, h: number, smooth = true): Target => new Target(gl, [texture(gl, name, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { smooth })]);

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
float sq(float x) { return x * x; }
// a direction as an angle: in the very middle there is none and atan() would answer with nonsense
float angle(vec2 v) { return dot(v, v) > 0.0 ? atan(v.y, v.x) : 0.0; }
`;

export class Program {
  private readonly handle: WebGLProgram;
  private readonly at = new Map<string, { loc: WebGLUniformLocation; type: number; size: number; unit: number }>();
  private readonly shaders: WebGLShader[];

  /** The driver may still be compiling when this returns, `ready` waits for it. */
  constructor(
    readonly gl: GL,
    readonly name: string,
    vs: string,
    fs: string,
  ) {
    const make = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, HEAD + src);
      gl.compileShader(s);
      return s;
    };
    this.shaders = [make(gl.VERTEX_SHADER, vs), make(gl.FRAGMENT_SHADER, fs)];
    this.handle = gl.createProgram()!;
    for (const s of this.shaders) gl.attachShader(this.handle, s);
    gl.linkProgram(this.handle);
  }

  /** Is it compiled? Asking does not make anybody wait. */
  get ready(): boolean {
    const ext = this.gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    return this.linked || !ext || !!this.gl.getProgramParameter(this.handle, ext.COMPLETION_STATUS_KHR);
  }
  private linked = false;
  private link(): void {
    if (this.linked) return;
    this.linked = true;
    const { gl, handle } = this;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = [...this.shaders.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(handle)].filter(Boolean).join('\n');
      throw new Error(`${this.name}: ${log}`);
    }
    for (const s of this.shaders) gl.deleteShader(s);
    let unit = 0;
    const n = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    gl.useProgram(handle);
    for (let i = 0; i < n; i++) {
      const u = gl.getActiveUniform(handle, i)!;
      const loc = gl.getUniformLocation(handle, u.name)!;
      const sampler = u.type === gl.SAMPLER_2D || u.type === gl.UNSIGNED_INT_SAMPLER_2D;
      this.at.set(u.name.replace('[0]', ''), { loc, type: u.type, size: u.size, unit: sampler ? unit : -1 });
      if (sampler) gl.uniform1i(loc, unit++);
    }
  }

  use(values: Record<string, Value>): void {
    this.link();
    const { gl } = this;
    gl.useProgram(this.handle);
    for (const k in values) this.set(k, values[k]!);
  }
  private set(k: string, v: Value): void {
    const u = this.at.get(k);
    if (!u) return;
    const { gl } = this;
    if (v instanceof Tex) {
      gl.activeTexture(gl.TEXTURE0 + u.unit);
      gl.bindTexture(gl.TEXTURE_2D, v.handle);
      return;
    }
    const a = typeof v === 'number' ? [v] : v;
    switch (u.type) {
      case gl.FLOAT:
        return gl.uniform1fv(u.loc, a);
      case gl.FLOAT_VEC2:
        return gl.uniform2fv(u.loc, a);
      case gl.FLOAT_VEC3:
        return gl.uniform3fv(u.loc, a);
      case gl.FLOAT_VEC4:
        return gl.uniform4fv(u.loc, a);
      case gl.INT:
      case gl.BOOL:
        return gl.uniform1iv(u.loc, a as readonly number[]);
      case gl.INT_VEC2:
        return gl.uniform2iv(u.loc, a as readonly number[]);
      default:
        throw new Error(`${this.name}.${k}: uniform type ${u.type}`);
    }
  }
}

/** One triangle over the whole target; `at` goes 0…1. */
export const FULL = `
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;
export const full = (gl: GL): void => gl.drawArrays(gl.TRIANGLES, 0, 3);
