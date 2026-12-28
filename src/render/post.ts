import {
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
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

const FINAL = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tGlow;
uniform sampler2D tRays;
uniform ivec2 size;
uniform float near;
uniform float far;
uniform float levels;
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

float bayer(ivec2 p) {
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0 - 0.5;
}

void main() {
  ivec2 p = min(ivec2(gl_FragCoord.xy), size - 1);
  vec2 uv = (vec2(p) + 0.5) / vec2(size);
  vec3 c = max(texelFetch(tColor, p, 0).rgb, 0.0);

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
  if (levels > 0.0) c = floor(clamp(c + bayer(p) * 0.6 / levels, 0.0, 1.0) * levels + 0.5) / levels;
  gl_FragColor = vec4(c, 1.0);
}`;

/** Turns the raw picture into the final one: glow, sun rays, colour grading and, if wanted, chunky pixels. */
export class Painter {
  /** Picture height in chunky pixels; 0 = full resolution. */
  lines = 540;
  quality: Quality = 'high';
  private readonly color: WebGLRenderTarget;
  private readonly a: WebGLRenderTarget;
  private readonly b: WebGLRenderTarget;
  private readonly rays: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly full = new Vector2();
  private readonly sun = new Vector3();
  private readonly bright: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly beams: ShaderMaterial;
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
    this.final = make(FINAL, {
      tColor: this.color.texture,
      tDepth: this.color.depthTexture,
      tGlow: this.a.texture,
      tRays: this.rays.texture,
      size: [4, 4],
      near: 0.1,
      far: 1000,
      levels: 26,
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
    return color.width * color.height * (12 * Math.max(1, color.samples) + (color.samples ? 12 : 0) + 8) + a.width * a.height * 8 * 3;
  }

  /** Prepares every graphics program now, so none is built in the middle of a drive, where it would be felt as a jerk. */
  warm(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    renderer.setRenderTarget(this.color);
    renderer.compile(scene, camera);
    for (const material of [this.bright, this.blur, this.beams]) {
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
    const samples = this.lines === 0 && this.quality !== 'low' ? 4 : 0;
    if (this.color.width !== w || this.color.height !== h || this.color.samples !== samples) {
      this.color.samples = samples;
      this.color.dispose();
      this.color.setSize(w, h);
      const quarter = Math.max(2, Math.round(h / 180));
      for (const t of [this.a, this.b, this.rays]) t.setSize(Math.ceil(w / quarter), Math.ceil(h / quarter));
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
    u.size.value = [w, h];
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.levels.value = this.lines > 0 ? 26 : 0;
    u.ink.value = this.lines > 0 ? 0.62 : 0.25;
    u.glow.value = fine ? 0.55 : 0;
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
