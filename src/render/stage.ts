import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type InstancedMesh,
  type PerspectiveCamera,
} from 'three';
import { approach } from '../core/rng';
import type { Quality } from '../core/save';
import { air } from './atmosphere';
import { Clouds } from './clouds';
import { newMood, type Mood } from './mood';
import { Painter } from './post';

/**
 * Most pixels of the picture per point of the page. Without the pixel filter the edges are smoothed on top of it, so more is hardly seen.
 * With it this only matters on small screens, where a chunky pixel is not larger than one of the screen.
 */
const SHARP: Record<Quality, number> = { high: 1.5, medium: 1.25, low: 1 };
const SHARP_CHUNKY: Record<Quality, number> = { high: 2, medium: 1.5, low: 1.25 };

const SKY = /* glsl */ `
uniform vec3 low;
uniform vec3 high;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform vec3 cloudColor;
uniform float cover;
uniform float stars;
uniform float time;
uniform vec3 hazeSun;
uniform vec3 mountain;
uniform float peaks;
uniform float mist;
uniform float open;
uniform vec3 slide;
uniform float aurora;
uniform float rainbow;
uniform vec3 shootFrom;
uniform vec3 shootTo;
uniform float shoot;
varying vec3 dir;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Broken lines instead of smooth noise: ridges drawn with a ruler, like the rest of the world.
float ridge(float a, float cells, float seed) {
  float x = a * cells;
  float i = floor(x);
  float f = x - i;
  float l = hash(vec2(mod(i, cells), seed));
  float r = hash(vec2(mod(i + 1.0, cells), seed));
  return mix(l, r, f);
}
float facet(float a, float cells, float seed) {
  return ridge(a, cells, seed) * 0.66 + ridge(a, cells * 3.0, seed + 1.0) * 0.27;
}
float range(float a, float cells, float seed) {
  return facet(a, cells, seed) + ridge(a, cells * 9.0, seed + 2.0) * 0.07;
}
void main() {
  vec3 d = normalize(dir);
  float h = d.y;
  vec3 c = mix(low, high, smoothstep(0.02, 0.55, h));
  float s = max(dot(d, sunDir), 0.0);
  float bare = 1.0 - cover * 0.92;
  c += sunColor * (smoothstep(0.9982, 0.9988, s) * 0.9 + pow(s, 40.0) * 0.22) * bare;
  vec2 cell = floor(d.xz / (abs(h) + 0.35) * 120.0);
  c += vec3(0.85, 0.9, 1.0) * step(0.9955, hash(cell)) * stars * smoothstep(0.08, 0.4, h) * bare;
  vec2 q = d.xz / (max(h, 0.0) + 0.14) * 1.3 + vec2(time * 0.012, time * 0.004);
  float n = noise(q) * 0.55 + noise(q * 2.3) * 0.3 + noise(q * 5.1) * 0.15;
  float edge = mix(0.74, 0.22, cover);
  c = mix(c, cloudColor, smoothstep(edge, edge + 0.14, n) * smoothstep(0.02, 0.2, h) * 0.85);
  vec3 glow = mix(low, hazeSun, pow(s, 5.0) * 0.8);
  c = mix(c, glow, smoothstep(0.2, 0.0, h) * 0.75);
  if (h < 0.4 && h > -0.2 && open < 1.0) {
    float a = atan(d.x, d.z) / 6.2831853 + 0.5;
    float y = h / length(d.xz);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float cells = 13.0 + k * 6.0;
      float at = a + (i == 0 ? slide.x : i == 1 ? slide.y : slide.z);
      float top = mix(0.2, 0.055, k / 2.0) * range(at, cells, 3.0 + k * 11.0) + mix(0.035, 0.012, k / 2.0);
      top = mix(top, -0.03, open);
      if (y < top) {
        // Two tones per slope: the side facing the sun and the side facing away.
        float turn = facet(at + 0.0008, cells, 3.0 + k * 11.0) - facet(at - 0.0008, cells, 3.0 + k * 11.0);
        float lit = step(0.0, turn * (sunDir.x * d.z - sunDir.z * d.x > 0.0 ? 1.0 : -1.0));
        vec3 rock = mountain * (0.78 + 0.34 * lit);
        float cap = smoothstep(0.55, 0.85, top / 0.2 + peaks * 0.35 - 0.3 + (ridge(at, cells * 5.0, 9.0) - 0.5) * 0.3);
        rock = mix(rock, cloudColor * (0.86 + 0.2 * lit), cap * step(0.02, peaks) * smoothstep(top * 0.35, top, y));
        float veil = mix(0.66, 0.36, k / 2.0) + smoothstep(top, 0.0, y) * 0.34;
        c = mix(rock, glow, clamp(veil + mist, 0.0, 1.0));
      }
    }
  }
  if (aurora > 0.0 && h > 0.03) {
    // Two curtains of light with a sharp lower hem that wander slowly.
    float a = atan(d.x, d.z) * 3.0;
    float w1 = noise(vec2(a * 1.6 + 3.0 + time * 0.02, 2.0 + time * 0.03)) * 0.22 + 0.16;
    float w2 = noise(vec2(a * 2.3 + 9.0 - time * 0.015, 5.0 + time * 0.02)) * 0.2 + 0.3;
    float ray = 0.55 + 0.45 * noise(vec2(a * 26.0 + time * 0.25, 1.0));
    float b1 = smoothstep(w1 - 0.015, w1 + 0.01, h) * exp(-max(h - w1, 0.0) * 9.0);
    float b2 = smoothstep(w2 - 0.015, w2 + 0.01, h) * exp(-max(h - w2, 0.0) * 7.0);
    vec3 veil = vec3(0.08, 0.85, 0.42) * b1 + mix(vec3(0.1, 0.75, 0.6), vec3(0.55, 0.2, 0.75), smoothstep(w2, w2 + 0.25, h)) * b2 * 0.8;
    c += veil * ray * 0.75 * aurora;
  }
  if (rainbow > 0.0 && h > -0.06) {
    // Always ahead of the road, on the side away from the sun.
    vec3 bow = normalize(vec3(sunDir.x > 0.0 ? -0.6 : 0.6, -0.2, 0.8));
    float a = acos(clamp(dot(d, bow), -1.0, 1.0));
    float b = (a - 0.69) / 0.055;
    float b2 = (0.93 - a) / 0.07;
    vec3 hue = clamp(vec3(b * 2.6 - 0.9, 1.5 - abs(b - 0.5) * 3.2, 1.35 - b * 2.4), 0.0, 1.0) * smoothstep(0.0, 0.16, b) * smoothstep(1.0, 0.84, b);
    vec3 hue2 = clamp(vec3(b2 * 2.6 - 0.9, 1.5 - abs(b2 - 0.5) * 3.2, 1.35 - b2 * 2.4), 0.0, 1.0) * smoothstep(0.0, 0.16, b2) * smoothstep(1.0, 0.84, b2);
    c += (hue * 0.42 + hue2 * 0.12) * rainbow * smoothstep(-0.06, 0.06, h);
    c += vec3(0.05) * smoothstep(0.69, 0.5, a) * rainbow;
  }
  if (shoot > 0.0) {
    vec3 way = shootTo - shootFrom;
    float t = clamp(dot(d - shootFrom, way) / dot(way, way), 0.0, 1.0);
    float off = length(d - (shootFrom + way * t));
    c += vec3(0.95, 0.97, 1.0) * smoothstep(0.0032, 0.0008, off) * t * t * shoot;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Renderer, light and sky. Everything in the world hangs under `root`, which is shifted so the car stays near zero. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly root = new Group();
  readonly painter = new Painter();
  readonly clouds = new Clouds();
  private mood: Mood = newMood();
  private readonly drift = new Vector3();
  /** How far the haze lets one see, and where it is heading after a change of detail. */
  sight = 608;
  private goal = 608;
  private quality: Quality = 'high';
  private readonly fog = new Fog(0xffffff, 100, 400);
  private readonly fill = new HemisphereLight(0xffffff, 0x888888, 1.5);
  private readonly sun = new DirectionalLight(0xffffff, 2.7);
  private readonly sunDir = new Vector3(0.5, 0.7, 0.4);
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;

  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene.fog = this.fog;
    this.scene.add(this.root);
    this.root.add(this.fill);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -62;
    cam.right = cam.top = 62;
    cam.near = 10;
    cam.far = 300;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 1.8;
    this.root.add(this.sun, this.sun.target);

    this.sky = new Mesh(
      new SphereGeometry(1000, 24, 12),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: {
          low: { value: new Color() },
          high: { value: new Color() },
          sunColor: { value: new Color() },
          sunDir: { value: this.sunDir },
          cloudColor: { value: new Color() },
          cover: { value: 0 },
          stars: { value: 0 },
          time: { value: 0 },
          hazeSun: { value: new Color() },
          mountain: { value: new Color() },
          peaks: { value: 0 },
          mist: { value: 0 },
          open: { value: 0 },
          slide: { value: new Vector3() },
          aurora: { value: 0 },
          rainbow: { value: 0 },
          shootFrom: { value: new Vector3() },
          shootTo: { value: new Vector3(0, 1, 0) },
          shoot: { value: 0 },
        },
        vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SKY,
      }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.root.add(this.sky, this.clouds.mesh);
  }

  /** Shadow sharpness and sight distance for a level of detail; resize() has to follow. smoothly = somebody is looking: the haze moves slowly. */
  setQuality(quality: Quality, land: number, smoothly = false) {
    this.painter.quality = this.quality = quality;
    this.goal = land - 12;
    if (!smoothly) this.sight = this.goal;
    const size = quality === 'high' ? 2048 : quality === 'medium' ? 1536 : 1024;
    const { shadow } = this.sun;
    if (shadow.mapSize.x !== size) {
      shadow.mapSize.set(size, size);
      shadow.map?.dispose();
      shadow.map = null;
    }
  }

  /** Call when a new world is in place, before anybody drives. */
  warm(camera: PerspectiveCamera) {
    this.painter.warm(this.renderer, this.scene, camera);
  }

  resize(camera: PerspectiveCamera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { lines } = this.painter;
    const ratio = window.devicePixelRatio;
    const { style } = this.renderer.domElement;
    const scale = lines > 0 ? Math.max(1, Math.round((h * ratio) / lines)) : 1;
    if (scale > 1) {
      // The canvas is as small as the picture, and the browser enlarges it for free: to fill a sharp screen
      // ourselves took half of the time of the graphics card. Whole-number scale only, otherwise some pixels come out fatter than others.
      const [pw, ph] = [Math.ceil((w * ratio) / scale), Math.ceil((h * ratio) / scale)];
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(pw, ph, false);
      style.width = `${(pw * scale) / ratio}px`;
      style.height = `${(ph * scale) / ratio}px`;
      style.imageRendering = 'pixelated';
    } else {
      this.renderer.setPixelRatio(Math.min(ratio, (lines > 0 ? SHARP_CHUNKY : SHARP)[this.quality]));
      this.renderer.setSize(w, h);
      style.imageRendering = '';
    }
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  /** Roughly how much lies in the memory of the graphics card: shapes, pictures being drawn, shadows. Bytes. */
  weight(): number {
    const seen = new Set<unknown>();
    let sum = this.painter.weight + this.sun.shadow.mapSize.x ** 2 * 4;
    const count = (a: { array?: ArrayBufferView } | null | undefined) => {
      if (!a?.array || seen.has(a)) return;
      seen.add(a);
      sum += a.array.byteLength;
    };
    this.scene.traverse((o) => {
      const mesh = o as Mesh & Partial<InstancedMesh>;
      if (!mesh.geometry) return;
      count(mesh.geometry.index);
      for (const a of Object.values(mesh.geometry.attributes)) count(a as { array?: ArrayBufferView });
      count(mesh.instanceMatrix);
      count(mesh.instanceColor);
    });
    return sum;
  }

  apply(mood: Mood, time: number, dt: number, wind: number, around: Vector3) {
    this.mood = mood;
    air.uTime.value = time;
    air.uWind.value = wind;
    air.uSunDir.value.copy(mood.sunDir);
    air.uHazeSun.value.copy(mood.hazeSun);
    air.uValley.value.set(-4, mood.valley);
    air.uShade.value = mood.shade;
    air.uThrough.value.copy(mood.through);
    air.uSkyLow.value.copy(mood.low);
    air.uSkyHigh.value.copy(mood.high);
    air.uGlint.value.copy(mood.sun).multiplyScalar(mood.sunPower * 0.4);
    this.drift.x += dt * (3 + wind * 9);
    this.drift.z += dt * (1 + wind * 3);
    this.clouds.update(dt, around, mood.cloud, wind, mood.cloudColor);
    this.sight = approach(this.sight, this.goal, dt * 45);
    air.uEdge.value = this.sight - 10;
    this.fog.color.copy(mood.low);
    this.fog.far = Math.min(mood.fogFar, this.sight);
    this.fog.near = mood.fogNear * (this.fog.far / mood.fogFar);
    this.fill.color.copy(mood.skyFill);
    this.fill.groundColor.copy(mood.groundFill);
    this.fill.intensity = mood.fill;
    this.sun.color.copy(mood.sun);
    this.sun.intensity = mood.sunPower;
    this.sunDir.copy(mood.sunDir);
    const u = this.sky.material.uniforms;
    u.low.value.copy(mood.low);
    u.high.value.copy(mood.high);
    u.sunColor.value.copy(mood.sun);
    u.cloudColor.value.copy(mood.cloudColor);
    u.cover.value = mood.cloud;
    u.stars.value = mood.stars;
    u.time.value = time;
    u.hazeSun.value.copy(mood.hazeSun);
    u.mountain.value.copy(mood.mountain);
    u.peaks.value = mood.peaks;
    u.open.value = mood.open;
    u.aurora.value = mood.aurora;
    u.rainbow.value = mood.rainbow;
    this.shoot(dt, mood.meteors);
    u.mist.value = Math.min(1, Math.max(0, (600 - mood.fogFar) / 330));
    // Nearer ranges slide faster as the road wanders sideways.
    u.slide.value.set(around.x / 90000, around.x / 45000, around.x / 22000);
  }

  /** Where in the sky a star is falling right now, in the middle of its way; null otherwise. */
  get falling(): Vector3 | null {
    return this.star.age > 0.24 && this.star.age < 0.42 ? this.sky.material.uniforms.shootTo.value : null;
  }

  /** A falling star: runs across a piece of the sky in half a second and fades. */
  private shoot(dt: number, often: number) {
    const u = this.sky.material.uniforms;
    this.star.wait -= dt;
    if (often > 0.3 && this.star.wait < 0) {
      this.star.wait = 0.5 + Math.random() * 2.6;
      this.star.age = 0;
      const a = (Math.random() - 0.5) * 2.4;
      const h = 0.25 + Math.random() * 0.3;
      this.star.from.set(Math.sin(a), h, Math.cos(a)).normalize();
      const slide = (Math.random() < 0.5 ? 1 : -1) * (0.12 + Math.random() * 0.2);
      this.star.to.set(Math.sin(a + slide), h - 0.06 - Math.random() * 0.14, Math.cos(a + slide)).normalize();
    }
    this.star.age += dt;
    const t = this.star.age / 0.75;
    u.shoot.value = t < 1 ? Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * (1 - t) * 1.6 : 0;
    // The tail follows the head.
    u.shootFrom.value.lerpVectors(this.star.from, this.star.to, Math.max(0, t * 1.3 - 0.45));
    u.shootTo.value.lerpVectors(this.star.from, this.star.to, Math.min(1, t * 1.3 + 0.05));
  }
  private readonly star = { wait: 1, age: 9, from: new Vector3(), to: new Vector3() };

  /** focus = where shadows are needed most, a little ahead of the car; car = where distances of detail are measured from. */
  render(camera: PerspectiveCamera, focus: Vector3, car: Vector3) {
    // Whole steps only: a constantly sliding origin would make shadow edges swim.
    this.root.position.set(-Math.round(focus.x / 512) * 512, 0, -Math.round(focus.z / 512) * 512);
    air.uCar.value.copy(car).add(this.root.position);
    const snap = 124 / 2048 / Math.max(this.sunDir.y, 0.2);
    const tx = Math.round(focus.x / snap) * snap;
    const tz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(tx, focus.y, tz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 140);
    this.sky.position.copy(camera.position);
    // The cloud shadow pattern repeats every 5120 m, so the shifted origin can be folded into it.
    const { x, z } = this.root.position;
    air.uDrift.value.set((((-x - this.drift.x) % 5120) + 5120) % 5120, (((-z - this.drift.z) % 5120) + 5120) % 5120);
    this.painter.render(this.renderer, this.scene, camera, this.mood);
  }
}
