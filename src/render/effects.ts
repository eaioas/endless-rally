import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { clamp, lerp } from '../core/rng';
import type { Car } from '../physics/car';
import type { RoadState, SeasonMix, Weather } from '../world/climate';
import { newSample, type GroundSample } from '../world/terrain';
import type { World } from '../world/world';
import type { Mood } from './mood';
import { Motes, Puffs } from './puffs';
import type { WorldView } from './worldView';

/** Fixed pool of little cubes: dust, spray, clods. The oldest one is reused when the pool is full. */
class Debris {
  readonly mesh: InstancedMesh;
  private readonly pos: Float64Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly grow: Float32Array;
  private readonly weight: Float32Array;
  private readonly drag: Float32Array;
  private readonly spin: Quaternion[] = [];
  private next = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();

  constructor(
    private readonly count: number,
    /** Hot debris glows by itself: flames and sparks. */
    hot = false,
  ) {
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      hot ? new MeshBasicMaterial({ fog: false }) : new MeshLambertMaterial({ flatShading: true }),
      count,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.pos = new Float64Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1);
    this.life = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.grow = new Float32Array(count);
    this.weight = new Float32Array(count);
    this.drag = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.spin.push(new Quaternion(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize());
    }
  }

  spawn(at: Vector3, v: Vector3, color: Color, size: number, grow: number, life: number, weight: number, drag: number) {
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
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number, base: Vector3, wind: Vector3) {
    this.mesh.position.copy(base);
    const { pos, vel } = this;
    for (let i = 0; i < this.count; i++) {
      const t = (this.age[i] += dt) / this.life[i];
      if (t >= 1) {
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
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
      // Swell quickly, then shrink to nothing instead of fading.
      const size = this.size[i] * (1 + this.grow[i] * Math.sqrt(t)) * Math.min(1, (1 - t) * 2.2);
      this.p.set(pos[k] - base.x, pos[k + 1] - base.y, pos[k + 2] - base.z);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.spin[i], this.s.setScalar(size)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial | MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}

/** Tyre marks: a ring of flat quads laid on the ground behind each wheel. */
class Tracks {
  readonly mesh: Mesh;
  private readonly count = 2600;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly last = [0, 1, 2, 3].map(() => ({ on: false, l: new Vector3(), r: new Vector3(), a: 0 }));
  private next = 0;
  private readonly base = new Vector3(Infinity, 0, 0);
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor() {
    this.pos = new Float32Array(this.count * 12);
    this.col = new Float32Array(this.count * 16);
    const index = new Uint16Array(this.count * 6);
    for (let i = 0; i < this.count; i++) index.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    // Lit like the ground it lies on, so marks do not glow at night.
    const up = new Float32Array(this.count * 12);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('normal', new BufferAttribute(up, 3));
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      g,
      new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    );
    this.mesh.frustumCulled = false;
  }

  clear() {
    this.col.fill(0);
    this.mesh.geometry.attributes.color.needsUpdate = true;
    for (const w of this.last) w.on = false;
  }

  lay(i: number, contact: Vector3, side: Vector3, color: Color, strength: number) {
    const w = this.last[i];
    if (strength < 0.03) {
      w.on = false;
      return;
    }
    if (Math.abs(contact.x - this.base.x) + Math.abs(contact.z - this.base.z) > 900) {
      this.base.copy(contact);
      this.mesh.position.copy(contact);
      this.clear();
    }
    const l = this.a.copy(contact).addScaledVector(side, 0.11);
    const r = this.b.copy(contact).addScaledVector(side, -0.11);
    l.y += 0.025;
    r.y += 0.025;
    l.sub(this.base);
    r.sub(this.base);
    if (w.on) {
      const d = w.l.distanceTo(l);
      if (d < 0.35) return;
      if (d < 4) {
        const n = this.next;
        this.next = (n + 1) % this.count;
        this.pos.set([w.l.x, w.l.y, w.l.z, w.r.x, w.r.y, w.r.z, l.x, l.y, l.z, r.x, r.y, r.z], n * 12);
        const { r: cr, g: cg, b: cb } = color;
        this.col.set([cr, cg, cb, w.a, cr, cg, cb, w.a, cr, cg, cb, strength, cr, cg, cb, strength], n * 16);
        this.mesh.geometry.attributes.position.needsUpdate = true;
        this.mesh.geometry.attributes.color.needsUpdate = true;
      }
    }
    w.on = true;
    w.l.copy(l);
    w.r.copy(r);
    w.a = strength;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
  }
}

const BOX = new Vector3(34, 18, 34);

/** Rain streaks and snowflakes: a box of drops that wraps around the camera, moved entirely on the GPU. */
class Precipitation {
  readonly group = new Group();
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly snow: Points<BufferGeometry, ShaderMaterial>;
  private readonly fallen = new Vector3();
  private readonly drops = 1500;
  private readonly flakes = 2200;

  constructor() {
    const seeds = (n: number, copies: number) => {
      const p = new Float32Array(n * copies * 3);
      const end = new Float32Array(n * copies);
      for (let i = 0; i < n; i++) {
        const v = [Math.random(), Math.random(), Math.random()];
        for (let c = 0; c < copies; c++) {
          p.set(v, (i * copies + c) * 3);
          end[i * copies + c] = c;
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p, 3));
      g.setAttribute('end', new BufferAttribute(end, 1));
      return g;
    };
    const uniforms = () => ({
      box: { value: BOX },
      shift: { value: new Vector3() },
      streak: { value: new Vector3() },
      color: { value: new Color() },
      alpha: { value: 1 },
      dot: { value: 2 },
    });
    const vertexShader = /* glsl */ `
      uniform vec3 box; uniform vec3 shift; uniform vec3 streak; uniform float dot;
      attribute float end;
      void main() {
        vec3 p = mod(position * box + shift, box) - box * 0.5;
        p += streak * end;
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(dot * 9.0 / -v.z, 1.0, dot * 2.5);
        gl_Position = projectionMatrix * v;
      }`;
    const fragmentShader = 'uniform vec3 color; uniform float alpha; void main() { gl_FragColor = vec4(color, alpha);\n#include <colorspace_fragment>\n}';
    const material = () => new ShaderMaterial({ uniforms: uniforms(), vertexShader, fragmentShader, transparent: true, depthWrite: false });
    this.rain = new LineSegments(seeds(this.drops, 2), material());
    this.snow = new Points(seeds(this.flakes, 1), material());
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    this.group.add(this.rain, this.snow);
  }

  update(dt: number, camera: PerspectiveCamera, cameraSpeed: Vector3, weather: Weather, winter: number, light: Color, dot: number) {
    this.group.position.copy(camera.position);
    const isSnow = winter > 0.5;
    const windX = weather.wind * (isSnow ? 9 : 5);
    const v = isSnow ? new Vector3(windX, -2.4 - weather.wind * 2, windX * 0.4) : new Vector3(windX, -21, windX * 0.4);
    this.fallen.addScaledVector(v, dt);
    const wrap = (value: number, size: number) => ((value % size) + size) % size;
    const target = isSnow ? this.snow : this.rain;
    this.rain.visible = !isSnow && weather.fall > 0.02;
    this.snow.visible = isSnow && weather.fall > 0.02;
    if (!target.visible) return;
    const u = target.material.uniforms;
    u.shift.value.set(
      wrap(this.fallen.x - camera.position.x, BOX.x),
      wrap(this.fallen.y - camera.position.y, BOX.y),
      wrap(this.fallen.z - camera.position.z, BOX.z),
    );
    // Streaks lean against the movement of the camera, which is what makes rain look fast.
    u.streak.value.copy(v).sub(cameraSpeed).multiplyScalar(0.03);
    u.color.value.copy(light).lerp(new Color(1, 1, 1), 0.45);
    u.alpha.value = isSnow ? 0.95 : 0.5;
    u.dot.value = dot;
    const share = clamp(weather.fall, 0, 1);
    target.geometry.setDrawRange(0, Math.floor((isSnow ? this.flakes : this.drops) * share) * (isSnow ? 1 : 2));
  }

  dispose() {
    for (const o of [this.rain, this.snow]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}

const SPLASH = new Color(0xa9bcc6);
const GRASS_BIT = new Color(0x6d6a38);
const POWDER = new Color(0xf4f8fa);
const DUST = new Color(0xf3e3c4);
const LEAVES = [new Color(0xe0a035), new Color(0xc8572b), new Color(0xdcbc45)];

/** Everything the car and the weather throw into the air or leave on the ground. */
export class Effects {
  readonly root = new Group();
  private readonly puffs = new Puffs();
  private readonly motes = new Motes();
  private readonly hard = new Debris(420);
  private readonly hot = new Debris(90, true);
  /** How dirty the car is, 0..1, and with what. */
  dirt = 0;
  readonly dirtColor = new Color(0x8a6a48);
  private readonly sunLight = new Color();
  private readonly fillLight = new Color();
  private readonly tracks = new Tracks();
  private readonly fall = new Precipitation();
  private readonly due = [0, 0, 0, 0];
  private readonly g: GroundSample = newSample();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly color = new Color();
  private readonly c2 = new Color();
  private readonly at = new Vector3();
  private readonly v = new Vector3();
  private readonly side = new Vector3();
  private readonly wind = new Vector3();
  private readonly lastCamera = new Vector3();
  private readonly cameraSpeed = new Vector3();

  constructor(
    private readonly world: World,
    private readonly view: WorldView,
  ) {
    this.root.add(this.tracks.mesh, this.hard.mesh, this.hot.mesh, this.puffs.mesh, this.motes.points, this.fall.group);
  }

  reset() {
    this.tracks.clear();
  }

  update(dt: number, car: Car, position: Vector3, camera: PerspectiveCamera, weather: Weather, season: SeasonMix, mood: Mood, light: Color, dot: number) {
    if (dt > 0) {
      this.cameraSpeed.copy(camera.position).sub(this.lastCamera).divideScalar(dt).clampLength(0, 70);
      this.wheels(dt, car);
      this.wind.set(weather.wind * 5, 0, weather.wind * 2);
      this.sunLight.copy(mood.sun).multiplyScalar(mood.sunPower * 0.24);
      this.fillLight.copy(mood.skyFill).multiplyScalar(mood.fill * 0.3);
      this.puffs.update(dt, position, this.wind, camera, mood.sunDir, this.sunLight, this.fillLight);
      this.hard.update(dt, position, this.wind);
      this.hot.update(dt, position, this.wind);
      const daylight = Math.min(1.1, mood.sunPower * 0.28 + mood.fill * 0.22);
      this.motes.update(dt, camera, season, mood.dark, weather.fall, weather.wind, daylight, dot);
      this.soil(dt, car, weather);
    }
    this.lastCamera.copy(camera.position);
    const winter = this.world.climate.winter(this.world.routeAt(position.z));
    this.fall.update(dt, camera, this.cameraSpeed, weather, winter, light, dot);
  }

  private wheels(dt: number, car: Car) {
    const speed = car.velocity.length();
    this.side.set(1, 0, 0).applyQuaternion(car.rotation);
    car.wheels.forEach((w, i) => {
      if (!w.grounded) {
        this.tracks.lay(i, w.contact, this.side, this.color, 0);
        return;
      }
      const { x, z } = w.contact;
      const g = this.world.locate(x, z, this.g);
      const onRoad = g.d < g.halfWidth;
      const st = this.world.roadState(g.s, this.state);
      const snow = onRoad ? st.snow * (1 - st.ice) : this.world.snowAt(x, z);
      const mud = onRoad ? st.mud : 0;
      const spinning = Math.abs(w.omega * car.config.wheelRadius) > 2 || speed > 1;
      const slide = spinning ? clamp((w.slip - 0.7) / 1.4, 0, 1) : 0;
      this.view.colorAt(g, x, z, this.color);

      const mark = snow > 0.4 ? 0.5 : mud > 0.4 ? 0.55 : onRoad ? slide * 0.45 : 0.12 + slide * 0.4;
      this.c2.copy(this.color).multiplyScalar(snow > 0.4 ? 0.74 : 0.5);
      this.tracks.lay(i, w.contact, this.side, this.c2, st.ice > 0.4 && onRoad ? slide * 0.3 : mark);

      const roll = clamp((speed - 4) / 26, 0, 1);
      const rate = (roll * (w.front ? 0.2 : 0.62) + slide * 1.15) * 52;
      this.due[i] = Math.min(this.due[i] + rate * dt, 6);
      while (this.due[i] >= 1) {
        this.due[i] -= 1;
        this.throwUp(car, w.contact, onRoad, snow, mud, st, slide, speed);
      }
    });
  }

  private throwUp(car: Car, contact: Vector3, onRoad: boolean, snow: number, mud: number, st: RoadState, slide: number, speed: number) {
    const r = Math.random;
    this.at.copy(contact);
    this.at.x += (r() - 0.5) * 0.3;
    this.at.z += (r() - 0.5) * 0.3;
    this.at.y += 0.08;
    const power = 0.5 + slide + speed * 0.03;
    this.v.copy(car.velocity).multiplyScalar(0.12 + r() * 0.2);
    this.v.x += (r() - 0.5) * 2.4 * power;
    this.v.z += (r() - 0.5) * 2.4 * power;
    this.v.y = (0.5 + r() * 1.3) * power;
    const c = this.c2.copy(this.color);
    if (onRoad && st.leaves > 0.4 && r() < 0.16) {
      this.v.y += 1.6;
      this.hard.spawn(this.at, this.v, LEAVES[Math.floor(r() * 3)], 0.13, 0, 1.6, 2.6, 1.6);
      return;
    }
    if (snow > 0.4) {
      c.copy(POWDER);
      if (r() < 0.72) this.puffs.spawn(this.at, this.v, c, 0.2 + r() * 0.12, 2.6 + slide, 1.0 + r() * 0.5, 0.5, 1.6, 0.55);
      else this.hard.spawn(this.at, this.v.multiplyScalar(1.5), c, 0.1, 0, 0.7, 9, 0.4);
    } else if (onRoad && st.ice > 0.4) {
      if (slide > 0.3) this.hard.spawn(this.at, this.v, c.copy(POWDER), 0.06, 0, 0.5, 8, 0.5);
    } else if (mud > 0.4) {
      this.v.y *= 1.9;
      this.hard.spawn(this.at, this.v, c.multiplyScalar(0.8), 0.08 + r() * 0.08, 0, 0.9, 11, 0.2);
    } else if (onRoad && st.wet > 0.45) {
      this.v.y *= 1.7;
      if (r() < 0.6) this.puffs.spawn(this.at, this.v, c.copy(SPLASH), 0.16, 1.8, 0.5, 5, 0.8, 0.4);
      else this.hard.spawn(this.at, this.v, c.multiplyScalar(0.8), 0.07, 0, 0.7, 11, 0.2);
    } else if (!onRoad) {
      this.v.y *= 1.6;
      this.hard.spawn(this.at, this.v, r() < 0.5 ? c.multiplyScalar(0.9) : GRASS_BIT, 0.08, 0, 0.7, 10, 0.3);
    } else {
      // Dry road: light dust that hangs in the air behind the car.
      c.lerp(DUST, 0.45);
      this.puffs.spawn(this.at, this.v, c, 0.3 + r() * 0.2, lerp(3, 5, slide), 1.4 + r() * 1.5, -0.35, 1.4, lerp(0.5, 0.78, slide));
      if (r() < 0.12) this.hard.spawn(this.at, this.v.multiplyScalar(1.8), c.multiplyScalar(0.7), 0.05, 0, 0.6, 10, 0.2);
    }
  }

  /** Mud and dust stick to the car; rain and fords wash it. */
  private soil(dt: number, car: Car, weather: Weather) {
    const speed = car.velocity.length();
    const g = this.world.locate(car.position.x, car.position.z, this.g);
    if (car.depth > 0.05 && speed > 1) {
      this.dirt = Math.max(0, this.dirt - dt * 0.9);
      this.ford(car, speed);
      return;
    }
    const onRoad = g.d < g.halfWidth;
    const st = this.world.roadState(g.s, this.state);
    const mud = onRoad ? st.mud : 0;
    const snow = onRoad ? st.snow : this.world.snowAt(car.position.x, car.position.z);
    if (car.grounded && speed > 3) {
      const rate = (0.006 + mud * 0.05 + st.wet * 0.016 + snow * 0.016) * Math.min(1.5, speed / 20);
      this.dirt = Math.min(1, this.dirt + rate * dt);
      this.view.colorAt(g, car.position.x, car.position.z, this.color);
      if (snow < 0.4) this.color.multiplyScalar(0.72);
      this.dirtColor.lerp(this.color, Math.min(1, dt * 0.12));
    }
    this.dirt = Math.max(0, this.dirt - weather.fall * (1 - snow) * (1 - mud) * 0.014 * dt);
  }

  private ford(car: Car, speed: number) {
    const n = Math.min(5, Math.ceil(speed / 6));
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      this.at.copy(car.position).addScaledVector(this.side, s * 0.85);
      this.at.addScaledVector(car.forwardAxis as Vector3, 1.2 - Math.random() * 1.6);
      this.at.y -= 0.35;
      this.v.copy(car.velocity).multiplyScalar(0.35).addScaledVector(this.side, s * (1.5 + speed * 0.16) * (0.6 + Math.random()));
      this.v.y = 1.6 + Math.random() * (1 + speed * 0.12);
      if (Math.random() < 0.6) this.puffs.spawn(this.at, this.v, this.c2.set(0xdcecf2), 0.2, 2.4, 0.7, 6, 0.6, 0.6);
      else this.hard.spawn(this.at, this.v, this.c2.set(0xc4dde6), 0.07, 0, 0.8, 10, 0.2);
    }
  }

  /** Flame from the exhaust. at = tip of the pipe in the world. */
  flame(at: Vector3, car: Car) {
    const back = car.forwardAxis as Vector3;
    for (let i = 0; i < 8; i++) {
      this.v.copy(car.velocity).addScaledVector(back, -3 - Math.random() * 9);
      this.v.x += (Math.random() - 0.5) * 1.2;
      this.v.y += (Math.random() - 0.2) * 1.2;
      this.v.z += (Math.random() - 0.5) * 1.2;
      const heat = Math.random();
      this.c2.setRGB(4.5, lerp(0.9, 2.6, heat), lerp(0.1, 0.9, heat * heat));
      this.at.copy(at).addScaledVector(back, -0.15 - Math.random() * 0.45);
      this.hot.spawn(this.at, this.v, this.c2, 0.15 + Math.random() * 0.15, 0.6, 0.09 + Math.random() * 0.12, -1, 3);
    }
  }

  sparks(at: Vector3, car: Car, strength: number) {
    for (let i = 0; i < 5 + strength * 16; i++) {
      this.v.copy(car.velocity).multiplyScalar(0.5);
      this.v.x += (Math.random() - 0.5) * 9;
      this.v.y += 1 + Math.random() * 5;
      this.v.z += (Math.random() - 0.5) * 9;
      this.c2.setRGB(4, 2.2 + Math.random(), 0.5);
      this.hot.spawn(at, this.v, this.c2, 0.035 + Math.random() * 0.03, 0, 0.35 + Math.random() * 0.4, 12, 0.3);
    }
  }

  /** A burst when something is hit. */
  crash(at: Vector3, strength: number) {
    for (let i = 0; i < 6 + strength * 10; i++) {
      this.at.copy(at);
      this.v.set((Math.random() - 0.5) * 6, 1 + Math.random() * 4, (Math.random() - 0.5) * 6);
      this.hard.spawn(this.at, this.v, i % 2 ? GRASS_BIT : SPLASH, 0.06 + Math.random() * 0.08, 0, 0.9, 10, 0.2);
    }
  }

  dispose() {
    this.puffs.dispose();
    this.motes.dispose();
    this.hard.dispose();
    this.hot.dispose();
    this.tracks.dispose();
    this.fall.dispose();
    this.root.removeFromParent();
  }
}
