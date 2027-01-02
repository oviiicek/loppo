import { lookAt, mul, ortho, perspective, project, type Mat4 } from '../core/math.ts';
import { STRIDE, type Vertices } from './geometry.ts';
import { cutUp, HEAD, HIDES, pyramid, reaches, SHADES, sunward, type Pieces, type Planes } from './pieces.ts';
import * as SH from './shaders.ts';
import type { Skin } from './skin.ts';

export interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  count: number;
}
export interface Chunk extends Mesh, Pieces {
  minX: number; minZ: number; maxX: number; maxZ: number;
}
export type InstKind = 'vehicle' | 'person';
export interface Instanced {
  kind: InstKind;
  vao: WebGLVertexArrayObject;
  /** how many corners to draw, and how many of them are enough for a shadow */
  count: number;
  solid: number;
  /** people share their corners: then those two are counted in here, and this is how many the phone really has to work out */
  index: WebGLBuffer | null;
  corners: [all: number, solid: number];
  inst: WebGLBuffer;
  data: Float32Array;
  n: number;
  /** how far from its spot any part of it gets */
  reach: number;
  /** half the length and width of what stands on the ground: a car, a tram */
  foot: [number, number] | null;
  /** what this frame needs of them: so many are on the display, and so many (those included) throw a shadow into it */
  seen: number;
  shading: number;
}
export const INST_FLOATS = 16;
/** a call costs more than this many vertices, so shorter gaps between the pieces of the town are drawn as well */
const GAP = 720;
const TILT = 0.4;
export const SPRITE_FLOATS = 12;
/** how many people fit into one picture */
const CROWD = 160;

/** a growable list of fixed-size float records, refilled every frame */
export class Batch {
  data: Float32Array;
  n = 0;
  readonly size: number;
  constructor(size: number, capacity: number) {
    this.size = size;
    this.data = new Float32Array(size * capacity);
  }
  clear() {
    this.n = 0;
  }
  push(...v: number[]) {
    if ((this.n + 1) * this.size > this.data.length) return;
    this.data.set(v, this.n * this.size);
    this.n++;
  }
}

export interface Marker { x: number; z: number; r: number; h: number; color: [number, number, number] }

export interface Env {
  sunDir: [number, number, number];
  sunCol: [number, number, number];
  skyCol: [number, number, number];
  groundCol: [number, number, number];
  fogCol: [number, number, number];
  tint: [number, number, number];
  night: number;
  wet: number;
  sat: number;
  bloom: number;
}

export interface Frame {
  time: number;
  env: Env;
  targetX: number;
  targetZ: number;
  /** how many metres the shorter side of the screen shows */
  span: number;
  shakeX: number;
  shakeZ: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  lights: Batch;
  particles: Batch;
  markers: Marker[];
  damage: number;
  gray: number;
}

export interface Quality {
  scale: number;
  maxDpr: number;
  msaa: number;
  shadow: number;
  light: number;
}

interface Target {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program { p: WebGLProgram; u: Uniforms }

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  private quality: Quality;
  private hdr: boolean;
  private programs = new Map<string, Program>();
  private using: Program | null = null;
  /** by their source: programs that share a half compile it once */
  private shaders = new Map<string, WebGLShader>();
  private texArray!: WebGLTexture;
  private texSigns!: WebGLTexture;
  private shadowTex!: WebGLTexture;
  private shadowFbo!: WebGLFramebuffer;
  private lightT!: Target;
  private sceneMs: { fbo: WebGLFramebuffer; color: WebGLRenderbuffer | null; depth: WebGLRenderbuffer } | null = null;
  private scene!: Target;
  private bright!: Target;
  private blurA!: [Target, Target];
  private blurB!: [Target, Target];
  private lightVao!: WebGLVertexArrayObject;
  private lightBuf!: WebGLBuffer;
  private partVao!: WebGLVertexArrayObject;
  private partBuf!: WebGLBuffer;
  private decalVao!: WebGLVertexArrayObject;
  private decalBuf!: WebGLBuffer;
  private decalData: Float32Array;
  private decalHead = 0;
  private decalUsed = 0;
  private decalDirty: [number, number] | null = null;
  /** everything in the town that the ground is darker round, see feet.ts, and as much of it and of the cars as a frame needs */
  feet: Float32Array = new Float32Array(0);
  private shaded = new Batch(SPRITE_FLOATS, 1500);
  private markerVao!: WebGLVertexArrayObject;
  private markerCount = 0;
  private emptyVao!: WebGLVertexArrayObject;
  /** the instances of one kind that this frame needs */
  private picked = new Float32Array(0);
  private around = new Float32Array(6);
  /** the bones and the colours of everybody in the picture, a row for each: see PERSON in worldVS, and bones() in bones.ts */
  readonly crowd: { row: number; data: Float32Array; n: number; tex: WebGLTexture };
  /** the lowest spot of the town, where the last shadow can fall */
  private floor = 0;
  chunks: Chunk[] = [];
  instanced: Instanced[] = [];
  width = 1;
  height = 1;
  viewProj: Mat4 = new Float32Array(16);
  camPos: [number, number, number] = [0, 50, 0];
  private lost = false;
  /** ground area visible right now */
  view = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  static readonly DECAL_QUADS = 2500;
  private static readonly DECAL_FLOATS = 11;

  /** `row`: how many numbers the shader needs for one person */
  constructor(canvas: HTMLCanvasElement, quality: Quality, layers: { size: number; layers: number; data: Uint8Array }, signs: HTMLCanvasElement, row: number) {
    this.canvas = canvas;
    this.quality = quality;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    this.decalData = new Float32Array(Renderer.DECAL_QUADS * 6 * Renderer.DECAL_FLOATS);
    this.crowd = { row, data: new Float32Array(row * CROWD), n: 0, tex: gl.createTexture()! };
    this.initPrograms();
    this.initTextures(layers, signs);
    this.initBuffers();
    this.initShadow();
  }

  // ---------- setup ----------
  private compile(name: string, vs: string, fs: string) {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const known = this.shaders.get(src);
      if (known) return known;
      const s = gl.createShader(type)!;
      this.shaders.set(src, s);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
    const u: Uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const key = info.name.replace('[0]', '');
      u[key] = gl.getUniformLocation(p, info.name);
    }
    this.programs.set(name, { p, u });
  }

  private initPrograms() {
    for (const [name, def] of [['static', 'STATIC'], ['vehicle', 'VEHICLE'], ['person', 'PERSON']] as const) {
      this.compile(name, SH.worldVS([def]), SH.worldFS([def]));
      this.compile(name + 'Depth', SH.worldVS([def]), SH.depthFS);
    }
    // the town once more, for the few roofs and walls that may open over the hero. A shader that drops pixels
    // costs a phone its early depth test, so the rest of the town goes without
    this.compile('open', SH.worldVS(['STATIC']), SH.worldFS(['STATIC', 'OPEN']));
    this.compile('light', SH.lightVS, SH.lightFS);
    this.compile('decal', SH.decalVS, SH.decalFS);
    this.compile('part', SH.partVS, SH.partFS);
    this.compile('marker', SH.markerVS, SH.markerFS);
    this.compile('bright', SH.fsVS, SH.brightFS);
    this.compile('blur', SH.fsVS, SH.blurFS);
    this.compile('compose', SH.fsVS, SH.composeFS);
  }

  private initTextures(layers: { size: number; layers: number; data: Uint8Array }, signs: HTMLCanvasElement) {
    const gl = this.gl;
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.texArray = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    const levels = Math.log2(layers.size) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, layers.size, layers.size, layers.layers);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, layers.size, layers.size, layers.layers, gl.RGBA, gl.UNSIGNED_BYTE, layers.data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);

    this.texSigns = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texSigns);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, signs);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);

    gl.bindTexture(gl.TEXTURE_2D, this.crowd.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, this.crowd.row / 4, CROWD);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  private instanceAttribs(buf: WebGLBuffer, first: number, count: number, stride: number) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < count; i++) {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, 4, gl.FLOAT, false, stride * 4, i * 16);
      gl.vertexAttribDivisor(first + i, 1);
    }
  }

  private quadVao(): [WebGLVertexArrayObject, WebGLBuffer] {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const inst = gl.createBuffer()!;
    this.instanceAttribs(inst, 1, 3, SPRITE_FLOATS);
    gl.bindVertexArray(null);
    return [vao, inst];
  }

  private initBuffers() {
    const gl = this.gl;
    [this.lightVao, this.lightBuf] = this.quadVao();
    [this.partVao, this.partBuf] = this.quadVao();
    this.emptyVao = gl.createVertexArray()!;

    this.decalVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.decalVao);
    this.decalBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.decalBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.decalData.byteLength, gl.DYNAMIC_DRAW);
    const F = Renderer.DECAL_FLOATS * 4;
    const layout: [number, number][] = [[3, 0], [2, 12], [4, 20], [2, 36]];
    layout.forEach(([size, off], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, F, off);
    });

    // marker: ring on the ground + faint cylinder of light
    const v: number[] = [];
    const seg = 40;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const ring = (ang: number, r: number, f: number) => v.push(Math.cos(ang) * r, 0, Math.sin(ang) * r, f);
      ring(a, 1, 0.9); ring(b, 1, 0.9); ring(b, 0.78, 0.9); ring(a, 1, 0.9); ring(b, 0.78, 0.9); ring(a, 0.78, 0.9);
      const wall = (ang: number, y: number, f: number) => v.push(Math.cos(ang), y, Math.sin(ang), f);
      wall(a, 0, 0.45); wall(b, 0, 0.45); wall(b, 1, 0); wall(a, 0, 0.45); wall(b, 1, 0); wall(a, 1, 0);
    }
    this.markerCount = v.length / 4;
    this.markerVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.markerVao);
    const mb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, mb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
  }

  private initShadow() {
    const gl = this.gl;
    const s = this.quality.shadow;
    this.shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, s, s);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    this.lightT = this.target(this.quality.light, this.quality.light);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fbo, tex, w, h };
  }

  private freeTarget(t: Target | undefined) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  setQuality(q: Quality) {
    const gl = this.gl;
    const shadowChanged = q.shadow !== this.quality.shadow || q.light !== this.quality.light;
    this.quality = q;
    if (shadowChanged) {
      gl.deleteTexture(this.shadowTex);
      gl.deleteFramebuffer(this.shadowFbo);
      this.freeTarget(this.lightT);
      this.initShadow();
    }
    this.width = 0;
  }

  /** match the drawing buffer to the screen */
  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr) * this.quality.scale;
    const w = Math.max(2, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    for (const t of [this.scene, this.bright, ...(this.blurA ?? []), ...(this.blurB ?? [])]) this.freeTarget(t);
    if (this.sceneMs) {
      gl.deleteFramebuffer(this.sceneMs.fbo);
      gl.deleteRenderbuffer(this.sceneMs.color);
      gl.deleteRenderbuffer(this.sceneMs.depth);
    }
    this.scene = this.target(w, h);
    const half = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
    const q = [Math.max(1, w >> 2), Math.max(1, h >> 2)];
    const e = [Math.max(1, w >> 3), Math.max(1, h >> 3)];
    this.bright = this.target(half[0], half[1]);
    this.blurA = [this.target(q[0], q[1]), this.target(q[0], q[1])];
    this.blurB = [this.target(e[0], e[1]), this.target(e[0], e[1])];

    const fmt = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const maxS = Math.max(0, ...Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) as Int32Array));
    const samples = Math.min(this.quality.msaa, maxS);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    // (with no smoothing there is nothing to resolve, and the scene goes straight into its texture)
    const color = samples ? gl.createRenderbuffer() : null;
    if (color) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    } else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.scene.tex, 0);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    this.sceneMs = { fbo, color, depth };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------- geometry ----------
  private meshVao(data: Vertices): { vao: WebGLVertexArrayObject; buf: WebGLBuffer } {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = (loc: number, size: number, type: number, norm: boolean, off: number) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, norm, STRIDE, off);
    };
    at(0, 3, gl.FLOAT, false, 0);
    at(1, 4, gl.BYTE, true, 12);
    at(2, 2, gl.FLOAT, false, 16);
    at(3, 4, gl.UNSIGNED_BYTE, true, 24);
    at(4, 4, gl.UNSIGNED_BYTE, false, 28);
    gl.bindVertexArray(null);
    return { vao, buf };
  }

  addChunk(data: Vertices, minX: number, minZ: number, maxX: number, maxZ: number) {
    if (data.byteLength === 0) return;
    const pieces = cutUp(data);
    // (long things reach far out of their square: the tram rails cross the whole town)
    for (let o = 0; o < pieces.box.length; o += 6) {
      this.floor = Math.min(this.floor, pieces.box[o + 1]);
      minX = Math.min(minX, pieces.box[o]); maxX = Math.max(maxX, pieces.box[o + 3]);
      minZ = Math.min(minZ, pieces.box[o + 2]); maxZ = Math.max(maxZ, pieces.box[o + 5]);
    }
    this.chunks.push({ ...this.meshVao(data), ...pieces, count: data.byteLength / STRIDE, minX, minZ, maxX, maxZ });
  }

  /** people: soft skins on bones */
  addPeople({ data, index, solid }: Skin, capacity: number): Instanced {
    const gl = this.gl, it = this.addInstanced(data, 'person', capacity);
    it.index = gl.createBuffer()!;
    it.count = index.length;
    it.solid = solid;
    it.corners = [data.byteLength / STRIDE, new Set(index.subarray(0, solid)).size];
    gl.bindVertexArray(it.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return it;
  }

  addInstanced(data: Vertices, kind: InstKind, capacity: number): Instanced {
    const gl = this.gl;
    const m = this.meshVao(data);
    gl.bindVertexArray(m.vao);
    const inst = gl.createBuffer()!;
    const arr = new Float32Array(capacity * INST_FLOATS);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, arr.byteLength, gl.DYNAMIC_DRAW);
    this.instanceAttribs(inst, 5, 4, INST_FLOATS);
    gl.bindVertexArray(null);
    const v = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
    let reach = 0, long = 0, wide = 0;
    for (let o = 0; o < v.length; o += STRIDE / 4) {
      reach = Math.max(reach, Math.hypot(v[o], v[o + 1], v[o + 2]));
      long = Math.max(long, Math.abs(v[o]));
      wide = Math.max(wide, Math.abs(v[o + 2]));
    }
    const foot: Instanced['foot'] = long > 0.8 && kind === 'vehicle' ? [long, wide] : null;
    // (people lift their arms over the head and lose their hats, cars lean in a bend)
    reach += kind === 'person' ? 1 : 0.5;
    const count = data.byteLength / STRIDE;
    const it: Instanced = { kind, vao: m.vao, count, solid: count, index: null, corners: [count, count], inst, data: arr, n: 0, reach, foot, seen: 0, shading: 0 };
    this.instanced.push(it);
    if (arr.length > this.picked.length) this.picked = new Float32Array(arr.length);
    return it;
  }

  // ---------- decals ----------
  private decalQuad(p: number[][], uv: number[][], col: number[], k0: number, k1: number) {
    const F = Renderer.DECAL_FLOATS;
    const base = this.decalHead * 6 * F;
    const order = [0, 1, 2, 0, 2, 3];
    order.forEach((v, i) => {
      this.decalData.set([p[v][0], p[v][1], p[v][2], uv[v][0], uv[v][1], col[0], col[1], col[2], col[3], k0, k1], base + i * F);
    });
    const d = this.decalDirty;
    if (!d) this.decalDirty = [this.decalHead, this.decalHead + 1];
    else {
      d[0] = Math.min(d[0], this.decalHead);
      d[1] = Math.max(d[1], this.decalHead + 1);
    }
    this.decalHead = (this.decalHead + 1) % Renderer.DECAL_QUADS;
    this.decalUsed = Math.min(Renderer.DECAL_QUADS, this.decalUsed + 1);
  }

  addSkid(ax: number, az: number, bx: number, bz: number, width: number, alpha: number) {
    let dx = bx - ax, dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return;
    dx /= l; dz /= l;
    const px = -dz * width * 0.5, pz = dx * width * 0.5;
    const y = 0.03;
    this.decalQuad(
      [[ax + px, y, az + pz], [ax - px, y, az - pz], [bx - px, y, bz - pz], [bx + px, y, bz + pz]],
      [[0, 0], [1, 0], [1, 1], [0, 1]], [0.05, 0.05, 0.06, alpha], 0, 0);
  }

  addSplat(x: number, z: number, radius: number, color: [number, number, number], alpha: number, y = 0.04) {
    const a = Math.random() * Math.PI * 2;
    const c = Math.cos(a) * radius, s = Math.sin(a) * radius;
    this.decalQuad(
      [[x - c + s, y, z - s - c], [x + c + s, y, z + s - c], [x + c - s, y, z + s + c], [x - c - s, y, z - s + c]],
      [[0, 0], [1, 0], [1, 1], [0, 1]], [color[0], color[1], color[2], alpha], 1, Math.random() * 20);
  }

  clearDecals() {
    this.decalUsed = 0;
    this.decalHead = 0;
  }

  // ---------- camera ----------
  private updateCamera(f: Frame) {
    const aspect = this.width / this.height;
    const fov = aspect >= 1 ? 0.64 : 0.86;
    const vertical = f.span / Math.min(1, aspect);
    const d = vertical / (2 * Math.tan(fov / 2));
    const tilt = TILT;
    const tx = f.targetX + f.shakeX, tz = f.targetZ + f.shakeZ;
    const ey = d * Math.cos(tilt), ez = d * Math.sin(tilt);
    this.camPos = [tx, ey, tz + ez];
    const view = lookAt(tx, ey, tz + ez, tx, 0, tz, 0, 0, -1);
    const proj = perspective(fov, aspect, Math.max(2, d * 0.3), d * 2.4 + 60);
    this.viewProj = mul(proj, view);
    // footprint of the screen on the ground
    const th = Math.tan(fov / 2);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        // ray through a screen corner, in camera axes
        const fx = 0, fy = -Math.cos(tilt), fz = -Math.sin(tilt);
        const ux = 0, uy = Math.sin(tilt), uz = -Math.cos(tilt);
        const rx = fx + sx * th * aspect + sy * th * ux;
        const ry = fy + sy * th * uy;
        const rz = fz + sy * th * uz;
        const t = ry < -0.05 ? -ey / ry : d * 3;
        const x = tx + rx * t, z = tz + ez + rz * t;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
    this.view = { minX, maxX, minZ, maxZ };
  }

  /** world point -> CSS pixels */
  toScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const [nx, ny, , w] = project(this.viewProj, x, y, z);
    return {
      x: (nx * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (0.5 - ny * 0.5) * this.canvas.clientHeight,
      visible: w > 0 && Math.abs(nx) < 1.1 && Math.abs(ny) < 1.1,
    };
  }

  // ---------- frame ----------
  private use(name: string) {
    const p = this.programs.get(name)!;
    if (p !== this.using) this.gl.useProgram(p.p);
    this.using = p;
    return p.u;
  }

  private sharedUniforms(u: Uniforms, f: Frame, shadowMat: Mat4, lightArea: number[]) {
    const gl = this.gl;
    const e = f.env;
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
    gl.uniformMatrix4fv(u.uShadowMat, false, shadowMat);
    gl.uniform1f(u.uShadowTexel, 1 / this.quality.shadow);
    gl.uniform3fv(u.uSunDir, e.sunDir);
    gl.uniform3fv(u.uSunCol, e.sunCol);
    gl.uniform3fv(u.uSkyCol, e.skyCol);
    gl.uniform3fv(u.uGroundCol, e.groundCol);
    gl.uniform3fv(u.uFogCol, e.fogCol);
    gl.uniform3fv(u.uCamPos, this.camPos);
    gl.uniform3f(u.uTarget, f.targetX, 0, f.targetZ);
    gl.uniform4fv(u.uLightArea, lightArea);
    gl.uniform2f(u.uFog, f.span * 2.4 + 40, f.span * 4.2 + 90);
    gl.uniform1f(u.uNight, e.night);
    gl.uniform1f(u.uWet, e.wet);
    gl.uniform1f(u.uTime, f.time);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uSigns, 1);
    gl.uniform1i(u.uLight, 2);
    gl.uniform1i(u.uShadow, 3);
  }

  /** upload the cars and people this frame needs: those on the display first, then those that only throw a shadow into it */
  private pickInstances(seen: Planes, shading: Planes) {
    const gl = this.gl, b = this.around;
    for (const it of this.instanced) {
      it.seen = it.shading = 0;
      if (!it.n) continue;
      const late: number[] = [];
      const take = (o: number) => this.picked.set(it.data.subarray(o, o + INST_FLOATS), it.shading++ * INST_FLOATS);
      for (let o = 0; o < it.n * INST_FLOATS; o += INST_FLOATS) {
        for (let i = 0; i < 3; i++) {
          b[i] = it.data[o + i] - it.reach;
          b[i + 3] = it.data[o + i] + it.reach;
        }
        if (reaches(seen, b, 0)) take(o);
        else if (reaches(shading, b, 0)) late.push(o);
      }
      it.seen = it.shading;
      late.forEach(take);
      if (!it.shading) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, it.inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.picked, 0, it.shading * INST_FLOATS);
    }
  }

  /** what darkens the ground in sight: the town, and the cars and people in it */
  private pickFeet() {
    const { minX, maxX, minZ, maxZ } = this.view, out = this.shaded, all = this.feet;
    const near = (x: number, z: number, r: number) => x + r > minX && x - r < maxX && z + r > minZ && z - r < maxZ;
    out.clear();
    for (let o = 0; o < all.length; o += SPRITE_FLOATS)
      if (near(all[o], all[o + 1], all[o + 2] + all[o + 6] + Math.max(all[o + 4], all[o + 5]))) out.push(...all.subarray(o, o + SPRITE_FLOATS));
    for (const { kind, foot, data: d, n } of this.instanced) {
      if (!foot && kind !== 'person') continue;
      for (let o = 0; o < n * INST_FLOATS; o += INST_FLOATS) {
        // (what is held in a hand or rides on a roof is not on the ground)
        if (d[o + 1] > 0.3 || !near(d[o], d[o + 2], foot ? foot[0] + 1 : 1)) continue;
        if (foot) out.push(d[o], d[o + 2], 0.8, 2, foot[0] - 0.4, foot[1] - 0.4, 0.35, 0.62, Math.cos(d[o + 3]), Math.sin(d[o + 3]), 0, 0);
        // (somebody lying down darkens as much of it as he is long)
        else out.push(d[o], d[o + 2], 0.6, 2, d[o + 6], 0, 0.2, 0.45, Math.cos(d[o + 7]), Math.sin(d[o + 7]), 0, 0);
      }
    }
  }

  /**
   * Draw the pieces of a chunk that reach into the planes: in the order they were built, in as few calls as it takes.
   * For the picture, those that reach into `over` too get the program that can open them over the hero.
   * With no `over` it is for the shadows, and flat ground is left out.
   */
  private drawPieces(c: Chunk, planes: Planes, over?: Planes) {
    const gl = this.gl;
    // the stretch being put together, and where the last piece of it that has to open ends
    let a = 0, b = 0, open = 0;
    const flush = (end = b) => {
      if (end <= a) return;
      if (over) this.use(open ? 'open' : 'static');
      gl.drawArrays(gl.TRIANGLES, a, end - a);
      a = end;
    };
    gl.bindVertexArray(c.vao);
    for (let i = 0; i < c.can.length; i++) {
      const from = c.from[i], to = c.from[i + 1], can = c.can[i];
      const flat = !over && !(can & SHADES);
      if (!flat && !reaches(planes, c.box, i * 6)) continue;
      const hides = !!over && !!(can & HIDES) && reaches(over, c.box, i * 6);
      if (flat || from - b > GAP || (hides && !open && b - a > GAP)) {
        flush();
        a = b = from;
        open = 0;
        if (flat) continue;
      } else if (open && !hides && to - open > GAP) {
        flush(open);
        open = 0;
      }
      if (a === b) a = from;
      b = to;
      if (hides) open = to;
    }
    flush();
  }

  render(f: Frame) {
    if (this.lost) return;
    const gl = this.gl;
    this.resize();
    this.updateCamera(f);

    const v = this.view;
    const margin = 26;
    const visible = (c: Chunk, x0: number, x1: number, z0: number, z1: number) => c.maxX >= x0 && c.minX <= x1 && c.maxZ >= z0 && c.minZ <= z1;

    // ---- shadow map ----
    const cx = (v.minX + v.maxX) / 2, cz = (v.minZ + v.maxZ) / 2;
    const half = Math.max(v.maxX - v.minX, v.maxZ - v.minZ) / 2 + 14;
    const sd = f.env.sunDir;
    const sView = lookAt(cx + sd[0] * 220, sd[1] * 220, cz + sd[2] * 220, cx, 0, cz, 0, 0, -1);
    const sProj = ortho(-half, half, -half, half, 40, 460);
    const shadowMat = mul(sProj, sView);
    // snap to whole texels so shadow edges do not crawl
    const texel = 2 / this.quality.shadow;
    const o = project(shadowMat, 0, 0, 0);
    shadowMat[12] += Math.round(o[0] / texel) * texel - o[0];
    shadowMat[13] += Math.round(o[1] / texel) * texel - o[1];

    const seen = pyramid(this.viewProj);
    // (a shadow has soft edges a few texels wide)
    const shading = sunward(seen, sd, this.floor, 0.3 + 2.5 * half * texel);
    this.pickInstances(seen, shading);
    const { crowd } = this;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    if (crowd.n) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, crowd.row / 4, crowd.n, gl.RGBA, gl.FLOAT, crowd.data);
    const draw = (it: Instanced, corners: number, n: number) => {
      gl.bindVertexArray(it.vao);
      if (it.index) gl.drawElementsInstanced(gl.TRIANGLES, corners, gl.UNSIGNED_SHORT, 0, n);
      else gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, n);
    };

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.quality.shadow, this.quality.shadow);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    let u = this.use('staticDepth');
    gl.uniformMatrix4fv(u.uViewProj, false, shadowMat);
    gl.uniform1f(u.uTime, f.time);
    for (const c of this.chunks) {
      if (visible(c, cx - half - 20, cx + half + 20, cz - half - 20, cz + half + 20)) this.drawPieces(c, shading);
    }
    for (const kind of ['vehicle', 'person'] as const) {
      u = this.use(kind + 'Depth');
      gl.uniformMatrix4fv(u.uViewProj, false, shadowMat);
      gl.uniform1i(u.uCrowd, 4);
      for (const it of this.instanced) if (it.kind === kind && it.shading) draw(it, it.solid, it.shading);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // ---- light map ----
    const size = Math.ceil((half * 2 + 16) / 8) * 8;
    const step = size / this.quality.light;
    const lx = Math.round((cx - size / 2) / step) * step;
    const lz = Math.round((cz - size / 2) / step) * step;
    const lightArea = [lx, lz, 1 / size, 1 / size];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightT.fbo);
    gl.viewport(0, 0, this.lightT.w, this.lightT.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    u = this.use('light');
    gl.uniform4fv(u.uLightArea, lightArea);
    gl.bindVertexArray(this.lightVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lightBuf);
    const splat = ({ data, n }: Batch) => {
      if (!n) return;
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * SPRITE_FLOATS), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    };
    // the feet go first and into the alpha. Where two houses meet the darker one counts, not both together
    this.pickFeet();
    gl.blendEquation(gl.MIN);
    splat(this.shaded);
    gl.blendEquation(gl.FUNC_ADD);
    splat(f.lights);
    gl.disable(gl.BLEND);

    // ---- scene ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneMs!.fbo);
    gl.viewport(0, 0, this.width, this.height);
    const fog = f.env.fogCol;
    gl.clearColor(fog[0], fog[1], fog[2], 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texSigns);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.lightT.tex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    u = this.use('static');
    this.sharedUniforms(u, f, shadowMat, lightArea);
    u = this.use('open');
    this.sharedUniforms(u, f, shadowMat, lightArea);
    const { playerX: px, playerY: py, playerZ: pz } = f, cam = this.camPos;
    const ps = project(this.viewProj, px, py, pz);
    const cutR = Math.min(this.width, this.height) * 0.19;
    const far = Math.hypot(cam[0] - px, cam[1] - py, cam[2] - pz);
    gl.uniform2f(u.uPlayerScr, (ps[0] * 0.5 + 0.5) * this.width, (ps[1] * 0.5 + 0.5) * this.height);
    gl.uniform3f(u.uPlayerPos, px, py, pz);
    gl.uniform1f(u.uCutR, cutR);
    gl.uniform1f(u.uPlayerDist, far);
    // the space where something would open, see worldFS: round the hero on the display, above his head, on the camera's side of him and nearer to it
    const rx = (2 * cutR) / this.width, ry = (2 * cutR) / this.height, side = Math.sign(cam[2] - pz);
    const over = pyramid(this.viewProj, ps[0] - rx, ps[0] + rx, ps[1] - ry, ps[1] + ry);
    over.push(0, 1, 0, -HEAD, 0, 0, side, 0.3 - side * pz);
    over.push((cam[0] - px) / far, (cam[1] - py) / far, (cam[2] - pz) / far, (px * (px - cam[0]) + py * (py - cam[1]) + pz * (pz - cam[2])) / far - 1.4);
    for (const c of this.chunks) {
      if (visible(c, v.minX - margin, v.maxX + margin, v.minZ - margin, v.maxZ + margin)) this.drawPieces(c, seen, over);
    }
    for (const kind of ['vehicle', 'person'] as const) {
      u = this.use(kind);
      this.sharedUniforms(u, f, shadowMat, lightArea);
      gl.uniform1i(u.uCrowd, 4);
      for (const it of this.instanced) if (it.kind === kind && it.seen) draw(it, it.count, it.seen);
    }

    // ---- transparent things ----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    if (this.decalUsed) {
      u = this.use('decal');
      this.sharedUniforms(u, f, shadowMat, lightArea);
      gl.bindVertexArray(this.decalVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.decalBuf);
      if (this.decalDirty) {
        const per = 6 * Renderer.DECAL_FLOATS;
        const [a, b] = this.decalDirty;
        gl.bufferSubData(gl.ARRAY_BUFFER, a * per * 4, this.decalData, a * per, (b - a) * per);
        this.decalDirty = null;
      }
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -4);
      gl.drawArrays(gl.TRIANGLES, 0, this.decalUsed * 6);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (f.markers.length) {
      u = this.use('marker');
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform1f(u.uTime, f.time);
      gl.bindVertexArray(this.markerVao);
      for (const m of f.markers) {
        gl.uniform4f(u.uMarker, m.x, m.z, m.r, m.h);
        gl.uniform3fv(u.uColor, m.color);
        gl.drawArrays(gl.TRIANGLES, 0, this.markerCount);
      }
    }
    if (f.particles.n) {
      u = this.use('part');
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3f(u.uRight, 1, 0, 0);
      gl.uniform3f(u.uUp, 0, Math.sin(TILT), -Math.cos(TILT));
      const e = f.env;
      gl.uniform3f(u.uAmbient,
        Math.min(1, e.skyCol[0] + e.sunCol[0] * 0.5), Math.min(1, e.skyCol[1] + e.sunCol[1] * 0.5), Math.min(1, e.skyCol[2] + e.sunCol[2] * 0.5));
      gl.bindVertexArray(this.partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
      gl.bufferData(gl.ARRAY_BUFFER, f.particles.data.subarray(0, f.particles.n * SPRITE_FLOATS), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, f.particles.n);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // ---- resolve + bloom + compose ----
    // Phones draw tile by tile and move whole pictures between the tiles and the memory. Whatever nobody will read
    // is therefore thrown away, and so is what a pass is about to paint over
    // (the canvas itself is left alone, the browser wipes it before every frame).
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneMs!.fbo);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    if (this.sceneMs!.color) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo);
      gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
      gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    }
    gl.bindVertexArray(this.emptyVao);
    const pass = (name: string, src: WebGLTexture, dst: Target, set: (u: Uniforms) => void) => {
      const uu = this.use(name);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src);
      gl.uniform1i(uu.uSrc, 0);
      set(uu);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass('bright', this.scene.tex, this.bright, (uu) => {
      gl.uniform2f(uu.uTexel, 0.5 / this.bright.w, 0.5 / this.bright.h);
      gl.uniform1f(uu.uThreshold, this.hdr ? 0.92 : 0.78);
    });
    const [a0, a1] = this.blurA, [b0, b1] = this.blurB;
    pass('blur', this.bright.tex, a0, (uu) => gl.uniform2f(uu.uDir, 1 / a0.w, 0));
    pass('blur', a0.tex, a1, (uu) => gl.uniform2f(uu.uDir, 0, 1 / a0.h));
    pass('blur', a1.tex, b0, (uu) => gl.uniform2f(uu.uDir, 1 / b0.w, 0));
    pass('blur', b0.tex, b1, (uu) => gl.uniform2f(uu.uDir, 0, 1 / b0.h));

    u = this.use('compose');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, a1.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, b1.tex);
    gl.uniform1i(u.uScene, 0);
    gl.uniform1i(u.uBloomA, 1);
    gl.uniform1i(u.uBloomB, 2);
    gl.uniform3fv(u.uTint, f.env.tint);
    gl.uniform1f(u.uBloom, f.env.bloom);
    gl.uniform1f(u.uSat, f.env.sat);
    gl.uniform1f(u.uContrast, 1.06);
    gl.uniform1f(u.uDamage, f.damage);
    gl.uniform1f(u.uGray, f.gray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
