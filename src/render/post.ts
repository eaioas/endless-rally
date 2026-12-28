import {
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Quality } from '../core/save';
import type { Mood } from './mood';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Keeps only what should glow; alpha marks open sky around the sun, the source of the rays. */
const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 sun;
uniform float aspect;
void main() {
  vec3 c = min(texture2D(tColor, vUv).rgb, vec3(4.0));
  float l = max(c.r, max(c.g, c.b));
  float sky = step(0.99999, texture2D(tDepth, vUv).x);
  float d = length((vUv - sun) * vec2(aspect, 1.0));
  gl_FragColor = vec4(c * smoothstep(0.78, 1.25, l), sky * smoothstep(0.75, 0.0, d));
}`;

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tInput;
uniform vec2 dir;
void main() {
  vec4 s = texture2D(tInput, vUv) * 0.227;
  s += (texture2D(tInput, vUv + dir * 1.385) + texture2D(tInput, vUv - dir * 1.385)) * 0.316;
  s += (texture2D(tInput, vUv + dir * 3.231) + texture2D(tInput, vUv - dir * 3.231)) * 0.0702;
  gl_FragColor = s;
}`;

const RAYS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tInput;
uniform vec2 sun;
void main() {
  vec2 step = (sun - vUv) / 28.0 * 0.85;
  vec2 p = vUv;
  float light = 0.0;
  float power = 1.0;
  for (int i = 0; i < 28; i++) {
    light += texture2D(tInput, p).a * power;
    power *= 0.955;
    p += step;
  }
  gl_FragColor = vec4(vec3(light / 16.0), 1.0);
}`;

/** How much of the open sky a point misses because something stands close to it: dark corners, roots of the grass, the ground under the car. */
const NOOK = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform float near;
uniform float far;
uniform vec2 lens;
uniform vec2 pixel;
const float REACH = 1.5;
float away(vec2 uv) {
  return near * far / (far - texture2D(tDepth, uv).x * (far - near));
}
vec3 spot(vec2 uv) {
  // Exactly the middle of a point of the picture: a little beside it, a flat road would look bumpy.
  vec2 size = vec2(textureSize(tDepth, 0));
  uv = (floor(clamp(uv, 0.0, 0.9999) * size) + 0.5) / size;
  float z = away(uv);
  return vec3((uv * 2.0 - 1.0) * lens * z, -z);
}
void main() {
  vec3 p = spot(vUv);
  float z = -p.z;
  if (z > 110.0) { gl_FragColor = vec4(1.0); return; }
  // Of the two neighbours the closer one lies on the same surface.
  vec3 l = p - spot(vUv - vec2(pixel.x, 0.0));
  vec3 r = spot(vUv + vec2(pixel.x, 0.0)) - p;
  vec3 b = p - spot(vUv - vec2(0.0, pixel.y));
  vec3 t = spot(vUv + vec2(0.0, pixel.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  vec2 wide = min(REACH / (lens * 2.0 * z), vec2(0.16, 0.16 * lens.x / lens.y));
  // Sixteen turns of one spiral, laid out four by four: the final pass averages exactly such a square, so no grain is left.
  ivec2 c = ivec2(gl_FragCoord.xy) & 3;
  float turn = float(c.x + c.y * 4) * 0.3927;
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + 0.5) / 12.0;
    float a = float(i) * 2.39996 + turn;
    vec3 v = spot(vUv + vec2(cos(a), sin(a)) * wide * k) - p;
    float d = dot(v, v);
    float w = max(REACH * REACH - d, 0.0) / (REACH * REACH);
    sum += w * w * max(dot(v, n) - 0.02 - z * 0.0012, 0.0) / (d + 0.02);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - sum / 12.0 * 2.6, 0.0, 1.0)), 1.0);
}`;

const FINAL = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tGlow;
uniform sampler2D tRays;
uniform sampler2D tNook;
uniform vec2 nookPixel;
uniform float nook;
uniform ivec2 size;
uniform float near;
uniform float far;
uniform float ink;
uniform float glow;
uniform float rays;
uniform vec3 sunColor;
uniform vec3 shadowTint;
uniform vec3 lightTint;
uniform float saturation;
uniform float contrast;

// 1 / distance. On any flat surface it changes linearly across the screen, so its
// second difference is zero there and only real silhouettes stand out.
float closeness(ivec2 p) {
  float d = texelFetch(tDepth, clamp(p, ivec2(0), size - 1), 0).x;
  return (far - d * (far - near)) / (near * far);
}

void main() {
  ivec2 p = min(ivec2(gl_FragCoord.xy), size - 1);
  vec2 uv = (vec2(p) + 0.5) / vec2(size);
  vec3 c = max(texelFetch(tColor, p, 0).rgb, 0.0);

  if (nook > 0.0) {
    // Four looks between the points, each of them a mean of four: the whole square of sixteen turns.
    float open = 0.0;
    for (int i = 0; i < 4; i++) open += texture(tNook, uv + (vec2(i & 1, i >> 1) * 2.0 - 0.5) * nookPixel).r * 0.25;
    // The haze lies between the eye and a far corner.
    float close = smoothstep(105.0, 35.0, 1.0 / closeness(p));
    c *= mix(vec3(1.0), vec3(0.36, 0.34, 0.46), (1.0 - open) * nook * close);
  }

  if (ink > 0.0) {
    float here = closeness(p);
    float bend = max(
      2.0 * here - closeness(p + ivec2(1, 0)) - closeness(p - ivec2(1, 0)),
      2.0 * here - closeness(p + ivec2(0, 1)) - closeness(p - ivec2(0, 1)));
    float line = smoothstep(0.08, 0.24, bend / here) * smoothstep(0.008, 0.03, here);
    // Coloured shadow rather than black ink keeps the picture painterly.
    c *= mix(vec3(1.0), vec3(0.5, 0.46, 0.58), line * ink);
  }

  c += texture(tGlow, uv).rgb * glow;
  c += sunColor * texture(tRays, uv).r * rays;
  // Highlights roll off softly instead of clipping to flat white.
  c = mix(c, 0.72 + (1.0 - exp(-(c - 0.72) / 0.28)) * 0.28, step(0.72, c));

  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += shadowTint * (1.0 - l) * (1.0 - l) + lightTint * l * l;
  l = dot(c, vec3(0.299, 0.587, 0.114));
  float dull = 1.0 - (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)));
  c = mix(vec3(l), c, 1.0 + (saturation - 1.0) * (0.45 + 0.55 * dull));
  vec2 v = uv - 0.5;
  c *= 1.0 - 0.5 * pow(dot(v, v) * 1.7, 1.6);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Turns the raw picture into the final one: glow, sun rays, colour grading and, if wanted, chunky pixels. */
export class Painter {
  /** Picture height in chunky pixels; 0 = full resolution. */
  lines = 540;
  quality: Quality = 'high';
  /** How dark corners get, 0..1. */
  shade = 1;
  /** Looks per point at the edges of things. */
  smooth = 4;
  private readonly color: WebGLRenderTarget;
  private readonly a: WebGLRenderTarget;
  private readonly b: WebGLRenderTarget;
  private readonly rays: WebGLRenderTarget;
  private readonly nook: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly full = new Vector2();
  private readonly sun = new Vector3();
  private readonly bright: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly beams: ShaderMaterial;
  private readonly corners: ShaderMaterial;
  private readonly final: ShaderMaterial;

  constructor() {
    const soft = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.color = new WebGLRenderTarget(4, 4, {
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthTexture: new DepthTexture(4, 4, FloatType),
    });
    this.a = soft();
    this.b = soft();
    this.rays = soft();
    this.nook = new WebGLRenderTarget(4, 4, { format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const make = (fragmentShader: string, uniforms: Record<string, unknown>) =>
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      });
    this.bright = make(BRIGHT, { tColor: this.color.texture, tDepth: this.color.depthTexture, sun: new Vector2(), aspect: 1 });
    this.blur = make(BLUR, { tInput: null, dir: new Vector2() });
    this.beams = make(RAYS, { tInput: null, sun: new Vector2() });
    this.corners = make(NOOK, { tDepth: this.color.depthTexture, near: 0.1, far: 1000, lens: new Vector2(), pixel: new Vector2() });
    this.final = make(FINAL, {
      tColor: this.color.texture,
      tDepth: this.color.depthTexture,
      tGlow: this.a.texture,
      tRays: this.rays.texture,
      tNook: this.nook.texture,
      nookPixel: new Vector2(),
      nook: 0,
      size: [4, 4],
      near: 0.1,
      far: 1000,
      ink: 0.6,
      glow: 0.6,
      rays: 0.4,
      sunColor: new Vector3(),
      shadowTint: new Vector3(),
      lightTint: new Vector3(),
      saturation: 1.2,
      contrast: 0.2,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Bytes of all pictures on the way to the screen: colour, its depth, the small ones for the glow, and the canvas. */
  get weight(): number {
    const { color, a } = this;
    return color.width * color.height * (12 * Math.max(1, color.samples) + (color.samples ? 12 : 0) + 8) + a.width * a.height * 8 * 3 + this.nook.width * this.nook.height;
  }

  /** Prepares every graphics program now, so none is built in the middle of a drive, where it would be felt as a jerk. */
  warm(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    renderer.setRenderTarget(this.color);
    renderer.compile(scene, camera);
    for (const material of [this.bright, this.blur, this.beams, this.corners]) {
      this.quad.material = material;
      renderer.setRenderTarget(this.a);
      renderer.compile(this.scene, this.camera);
    }
    renderer.setRenderTarget(null);
  }

  private pass(renderer: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, mood: Mood) {
    // With chunky pixels the canvas itself is that small, see Stage.resize.
    renderer.getDrawingBufferSize(this.full);
    const { x: w, y: h } = this.full;
    // Smooth edges with chunky pixels too: the pixels stay, but thin things no longer break up and flicker.
    const samples = this.quality === 'high' ? this.smooth : this.quality === 'medium' ? Math.min(this.smooth, this.lines > 0 ? 2 : 4) : 0;
    if (this.color.width !== w || this.color.height !== h || this.color.samples !== samples) {
      this.color.samples = samples;
      this.color.dispose();
      this.color.setSize(w, h);
      const quarter = Math.max(2, Math.round(h / 180));
      for (const t of [this.a, this.b, this.rays]) t.setSize(Math.ceil(w / quarter), Math.ceil(h / quarter));
      const share = Math.max(1, Math.round(h / 600));
      this.nook.setSize(Math.ceil(w / share), Math.ceil(h / share));
    }
    renderer.setRenderTarget(this.color);
    renderer.render(scene, camera);

    const fine = this.quality !== 'low';
    const u = this.final.uniforms;
    let beams = 0;
    if (fine) {
      this.sun.copy(mood.sunDir).transformDirection(camera.matrixWorldInverse).multiplyScalar(100);
      const ahead = this.sun.z < -5;
      this.sun.applyMatrix4(camera.projectionMatrix);
      const at = [this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5] as const;
      const off = Math.max(Math.abs(this.sun.x), Math.abs(this.sun.y));
      beams = ahead ? mood.rays * Math.max(0, Math.min(1, (1.9 - off) / 0.8)) : 0;
      this.bright.uniforms.sun.value.set(...at);
      this.bright.uniforms.aspect.value = w / h;
      this.pass(renderer, this.bright, this.a);
      if (beams > 0.01) {
        this.beams.uniforms.tInput.value = this.a.texture;
        this.beams.uniforms.sun.value.set(...at);
        this.pass(renderer, this.beams, this.rays);
      }
      for (const step of [1, 2.2]) {
        this.smear(renderer, this.a.texture, this.b, step / this.a.width, 0);
        this.smear(renderer, this.b.texture, this.a, 0, step / this.a.height);
      }
    }
    const deep = this.quality === 'high' && this.shade > 0;
    if (deep) {
      const n = this.corners.uniforms;
      n.near.value = camera.near;
      n.far.value = camera.far;
      const high = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      n.lens.value.set(high * camera.aspect, high);
      n.pixel.value.set(1 / this.nook.width, 1 / this.nook.height);
      this.pass(renderer, this.corners, this.nook);
    }
    u.size.value = [w, h];
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.ink.value = this.lines > 0 ? 0.62 : 0.25;
    u.glow.value = fine ? 0.55 : 0;
    u.nook.value = deep ? this.shade : 0;
    u.nookPixel.value.set(1 / this.nook.width, 1 / this.nook.height);
    u.rays.value = beams;
    u.sunColor.value.set(mood.sun.r, mood.sun.g, mood.sun.b);
    u.shadowTint.value.copy(mood.shadowTint);
    u.lightTint.value.copy(mood.lightTint);
    u.saturation.value = mood.saturation;
    u.contrast.value = mood.contrast;
    this.pass(renderer, this.final, null);
  }

  private smear(renderer: WebGLRenderer, from: Texture, to: WebGLRenderTarget, x: number, y: number) {
    this.blur.uniforms.tInput.value = from;
    this.blur.uniforms.dir.value.set(x, y);
    this.pass(renderer, this.blur, to);
  }
}
