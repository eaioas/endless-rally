import { BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Points, BufferGeometry, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import { clamp } from '../core/rng';
import type { SeasonMix } from '../world/climate';

/** Soft billows of dust, snow and spray: camera-facing quads with ragged edges, lit from the sun's side. */
export class Puffs {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly count = 520;
  private readonly pos = new Float64Array(this.count * 3);
  private readonly vel = new Float32Array(this.count * 3);
  private readonly age = new Float32Array(this.count).fill(1);
  private readonly life = new Float32Array(this.count).fill(1);
  private readonly size = new Float32Array(this.count);
  private readonly grow = new Float32Array(this.count);
  private readonly weight = new Float32Array(this.count);
  private readonly drag = new Float32Array(this.count);
  private readonly alpha = new Float32Array(this.count);
  private readonly aPlace: InstancedBufferAttribute;
  private readonly aColor: InstancedBufferAttribute;
  private next = 0;

  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPlace = new InstancedBufferAttribute(new Float32Array(this.count * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.aColor = new InstancedBufferAttribute(new Float32Array(this.count * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    g.setAttribute('aPlace', this.aPlace);
    g.setAttribute('aColor', this.aColor);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { fill: { value: new Color() }, sun: { value: new Color() }, sunView: { value: new Vector3() } },
        vertexShader: /* glsl */ `
          attribute vec4 aPlace; attribute vec4 aColor;
          varying vec2 vQ; varying vec4 vC; varying float vSeed;
          void main() {
            vQ = position.xy; vC = aColor; vSeed = float(gl_InstanceID) * 1.37;
            vec4 v = modelViewMatrix * vec4(aPlace.xyz, 1.0);
            v.xy += position.xy * aPlace.w;
            // Fade puffs that would fill the whole screen.
            vC.a *= smoothstep(0.6, 2.6, -v.z);
            gl_Position = projectionMatrix * v;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 fill; uniform vec3 sun; uniform vec3 sunView;
          varying vec2 vQ; varying vec4 vC; varying float vSeed;
          float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            float d = length(vQ);
            float lumps = n(vQ * 2.3 + vSeed * 7.0) * 0.65 + n(vQ * 5.0 - vSeed * 3.0) * 0.35;
            float body = smoothstep(1.0, 0.35, d + lumps * 0.55);
            float a = body * vC.a;
            if (a < 0.01) discard;
            vec3 normal = vec3(vQ, sqrt(max(0.0, 1.0 - d * d)));
            float lit = clamp(dot(normal, sunView) * 0.5 + 0.5 + (lumps - 0.5) * 0.5, 0.0, 1.0);
            // Looking through dust towards the sun makes it glow.
            float through = pow(max(-sunView.z, 0.0), 2.0) * (1.0 - body) * 1.2;
            gl_FragColor = vec4(vC.rgb * (fill + sun * (lit * lit + through)), a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  spawn(at: Vector3, v: Vector3, color: Color, size: number, grow: number, life: number, weight: number, drag: number, alpha: number) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.pos.set([at.x, at.y, at.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.weight[i] = weight;
    this.drag[i] = drag;
    this.alpha[i] = alpha;
    this.aColor.setXYZ(i, color.r, color.g, color.b);
  }

  update(dt: number, base: Vector3, wind: Vector3, camera: PerspectiveCamera, sunDir: Vector3, sun: Color, fill: Color) {
    this.mesh.position.copy(base);
    const u = this.mesh.material.uniforms;
    u.sun.value.copy(sun);
    u.fill.value.copy(fill);
    u.sunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    const { pos, vel } = this;
    for (let i = 0; i < this.count; i++) {
      const t = (this.age[i] += dt) / this.life[i];
      if (t >= 1) {
        this.aPlace.setW(i, 0);
        this.aColor.setW(i, 0);
        continue;
      }
      const k = i * 3;
      const slow = Math.exp(-this.drag[i] * dt);
      vel[k] = (vel[k] - wind.x) * slow + wind.x;
      vel[k + 1] = vel[k + 1] * slow - this.weight[i] * dt;
      vel[k + 2] = (vel[k + 2] - wind.z) * slow + wind.z;
      pos[k] += vel[k] * dt;
      pos[k + 1] += vel[k + 1] * dt;
      pos[k + 2] += vel[k + 2] * dt;
      this.aPlace.setXYZW(i, pos[k] - base.x, pos[k + 1] - base.y, pos[k + 2] - base.z, this.size[i] * (1 + this.grow[i] * Math.sqrt(t)));
      this.aColor.setW(i, this.alpha[i] * Math.min(1, t * 9) * (1 - t) ** 1.3);
    }
    this.aPlace.needsUpdate = true;
    this.aColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const BOX = new Vector3(30, 11, 30);
const hex = (h: number) => new Color(h);
const MOTES = {
  pollen: [hex(0xfff0b8), hex(0xffe08a)],
  petals: [hex(0xffd3e4), hex(0xffffff)],
  leaves: [hex(0xe99a2c), hex(0xc9502a)],
  glitter: [hex(0xf4fbff), hex(0xcfe6ff)],
  fireflies: [hex(0xd8ff6a), hex(0xa8f04a)],
};

/** What floats in the air: pollen in summer, petals in spring, leaves in autumn, ice glitter, fireflies at night. */
export class Motes {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly count = 620;
  private readonly fallen = new Vector3();
  private kind: keyof typeof MOTES = 'pollen';
  private strength = 0;

  constructor() {
    const g = new BufferGeometry();
    const p = new Float32Array(this.count * 3);
    const r = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      p.set([Math.random(), Math.random(), Math.random()], i * 3);
      r[i] = Math.random();
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('roll', new BufferAttribute(r, 1));
    this.points = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          box: { value: BOX },
          shift: { value: new Vector3() },
          time: { value: 0 },
          size: { value: 3 },
          sway: { value: 0.4 },
          blink: { value: 0 },
          tumble: { value: 0 },
          a: { value: new Color() },
          b: { value: new Color() },
          light: { value: 1 },
          alpha: { value: 1 },
        },
        vertexShader: /* glsl */ `
          uniform vec3 box; uniform vec3 shift; uniform float time; uniform float size; uniform float sway; uniform float blink; uniform float tumble;
          attribute float roll; varying float vRoll; varying float vGlow;
          void main() {
            vRoll = roll;
            vec3 p = position * box + shift;
            p.x += sin(time * (0.7 + roll) + roll * 40.0) * sway;
            p.z += cos(time * (0.6 + roll * 0.8) + roll * 70.0) * sway;
            p.y += sin(time * 0.9 + roll * 90.0) * sway * 0.4;
            p = mod(p, box) - box * 0.5;
            vec4 v = modelViewMatrix * vec4(p, 1.0);
            float turn = mix(1.0, 0.35 + 0.65 * abs(sin(time * (2.0 + roll * 3.0) + roll * 20.0)), tumble);
            vGlow = mix(1.0, smoothstep(0.25, 1.0, sin(time * (1.2 + roll * 1.4) + roll * 60.0)), blink);
            float edge = smoothstep(0.5, 0.38, length(p.xz) / box.x);
            vGlow *= edge * smoothstep(0.5, 1.6, -v.z);
            gl_PointSize = clamp(size * (0.6 + roll * 0.8) * turn * 9.0 / -v.z, 1.0, size * 3.0);
            gl_Position = projectionMatrix * v;
          }`,
        fragmentShader: 'uniform vec3 a; uniform vec3 b; uniform float light; uniform float alpha; varying float vRoll; varying float vGlow; void main() { gl_FragColor = vec4(mix(a, b, step(0.5, vRoll)) * light, alpha * vGlow);\n#include <colorspace_fragment>\n}',
      }),
    );
    this.points.frustumCulled = false;
  }

  update(dt: number, camera: PerspectiveCamera, season: SeasonMix, dark: number, fall: number, wind: number, daylight: number, dot: number) {
    const night = dark > 0.62;
    let kind: keyof typeof MOTES;
    let amount: number;
    if (season.winter > 0.5) {
      kind = 'glitter';
      amount = night ? 0 : 0.5;
    } else if (season.autumn > 0.4) {
      kind = 'leaves';
      amount = 0.34 + wind * 0.4;
    } else if (night) {
      kind = 'fireflies';
      amount = 0.32;
    } else if (season.spring > 0.4) {
      kind = 'petals';
      amount = 0.42;
    } else {
      kind = 'pollen';
      amount = 0.62;
    }
    if (kind !== 'leaves') amount *= Math.max(0, 1 - fall * 1.6);
    // Fade one kind out completely before the next appears.
    if (kind !== this.kind) {
      this.strength -= dt * 0.8;
      if (this.strength <= 0) this.kind = kind;
    } else this.strength += clamp(amount - this.strength, -dt * 0.5, dt * 0.5);
    this.strength = clamp(this.strength, 0, 1);

    const u = this.points.material.uniforms;
    const falling = this.kind === 'leaves' ? 1.5 : this.kind === 'petals' ? 0.7 : this.kind === 'glitter' ? 0.35 : 0.05;
    this.fallen.x += dt * wind * 6;
    this.fallen.y -= dt * falling;
    this.fallen.z += dt * wind * 2.4;
    const wrap = (v: number, c: number, s: number) => ((((v - c) % s) + s) % s);
    this.points.position.copy(camera.position);
    u.shift.value.set(wrap(this.fallen.x, camera.position.x, BOX.x), wrap(this.fallen.y, camera.position.y, BOX.y), wrap(this.fallen.z, camera.position.z, BOX.z));
    u.time.value += dt;
    u.a.value.copy(MOTES[this.kind][0]);
    u.b.value.copy(MOTES[this.kind][1]);
    u.size.value = dot * (this.kind === 'leaves' ? 1.5 : this.kind === 'petals' ? 1.1 : this.kind === 'fireflies' ? 1.1 : 0.5);
    u.sway.value = this.kind === 'fireflies' ? 1.4 : this.kind === 'leaves' ? 0.9 : 0.5;
    u.blink.value = this.kind === 'fireflies' ? 1 : this.kind === 'glitter' ? 0.9 : 0;
    u.tumble.value = this.kind === 'leaves' || this.kind === 'petals' ? 1 : 0;
    u.light.value = this.kind === 'fireflies' ? 3 : Math.max(0.25, daylight);
    u.alpha.value = this.kind === 'pollen' ? 0.75 : 1;
    this.points.geometry.setDrawRange(0, Math.floor(this.count * this.strength));
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
