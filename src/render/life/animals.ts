import { Color, IcosahedronGeometry, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Vector3, type InstancedMesh } from 'three';
import { clamp, lerp } from '../../core/rng';
import type { Beast } from '../../modes/company';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import type { NatureVoice } from '../../audio/natureVoices';
import { CALLS, REST, type Cry, type Hour } from './calls';
import { grown, live, type Habit, type Moment } from './habits';
import { SPECIES, type SpeciesName, type Species } from './species';
import { weave } from '../atmosphere';
import { paint } from '../shapes';
import { Troupe } from './troupe';

export interface Animal {
  kind: SpeciesName;
  x: number;
  z: number;
  y: number;
  heading: number;
  /** Direction away from the road: the only way it will ever run. */
  out: number;
  fear: number;
  gait: number;
  pace: number;
  size: number;
  mood: number;
  stretch: number;
  tame: boolean;
  /** Seals flee into the water, and there they stay. */
  hole?: { x: number; z: number };
  gone?: boolean;
  /** Those with a life of their own, see habits.ts. */
  habit?: Habit;
  /** Colour of its coat; without it one of its kind's own. */
  coat?: Color;
}

const LIMIT = 48;
/** Pairs of eyes that can shine at once. */
const EYES = 40;
/** Hunters look back green, crocodiles red, all others amber. */
const GLEAM = { hunter: new Color(1.3, 1.9, 0.8), grazer: new Color(1.9, 1.25, 0.5), crocodile: new Color(2.2, 0.55, 0.25) };
/** Small ones: close to the lens their eyes shrink to beads of about their own size, further off they shine like all the others. */
const BEADY: SpeciesName[] = ['eagle', 'roadrunner', 'armadillo', 'raccoon', 'raccoonup', 'raccoonwash', 'jerboa'];
const BEAD = `vec3 beadAt = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  transformed *= min(1.0, clamp((distance(cameraPosition, beadAt) - 4.0) * 0.0028, 0.012, 0.09) / length(instanceMatrix[0].xyz));`;
/** Those who are met only at night and would be black outside the lamps: a little light of their own. */
const MOONLIT: Partial<Record<SpeciesName, number>> = { jerboa: 0x43301a };
const HUNTERS: SpeciesName[] = ['raccoon', 'raccoonup', 'raccoonwash', 'wolf', 'coyote', 'lynx', 'fennec', 'tiger', 'snowleopard', 'puma', 'cat', 'dog', 'husky', 'arcticfox', 'snowowl'];
const COMMON: SpeciesName[] = ['deer', 'fox', 'hare', 'cow', 'sheep'];

/** All animals of one kind: their shapes, and how many are drawn in this frame. */
interface Look {
  sp: Species;
  body: InstancedMesh;
  legs: InstancedMesh;
  head: InstancedMesh | null;
  tail: InstancedMesh | null;
  wings: InstancedMesh | null;
  coats: Color[];
  n: number;
  flying: number;
}

const WHITE = new Color(0xffffff);
const HARE = new Color(0xb49a7c);
/** Red in summer, silver in winter. */
const SQUIRREL = [new Color(0xcf6a2c), new Color(0x9aa0a6)];

/** Herds graze, wild animals run from the car, always away from the road. */
export class Animals extends Troupe {
  readonly list: Animal[] = [];
  /** Made when the first of a kind is met: most kinds are never seen on one drive. */
  private readonly looks = new Map<SpeciesName, Look>();
  private readonly moment: Moment;
  /** What has been said since the game listened last. */
  readonly cries: Cry[] = [];
  /** Until when each voice is silent. */
  private readonly silent = new Map<NatureVoice, number>();
  readonly hour: Hour = { night: false, season: 'summer' };
  private readonly m3 = new Matrix4();
  /** Eyes in the light of the lamps; made at once, so that nothing has to be prepared when the first wolf looks up. */
  private readonly eyes: InstancedMesh | null;
  private readonly beads: InstancedMesh | null;
  private lit = 0;
  private small = 0;
  private readonly moonlit: MeshLambertMaterial[] = [];
  private readonly axes = [new Vector3(), new Vector3(), new Vector3()] as const;

  constructor(world: World, base: Vector3) {
    super(world, base);
    this.moment = { world, car: null as unknown as Car, dt: 0, time: 0, speed: 0, dx: 0, dz: 1, s: 0, winter: 0, cry: (voice, a, level = 1) => this.cry(voice, a, level) };
    // These live everywhere, and on the roads of the timed runs nobody else does.
    for (const kind of COMMON) this.meet(kind);
    const glow = (key: string, vertexBody?: string) => this.make(paint(new IcosahedronGeometry(1, 0), 0xffffff), EYES * 2, weave(new MeshBasicMaterial({ vertexColors: true }), { key, bright: true, vertexBody }), false);
    this.eyes = world.terrain.lands.varied ? glow('gleam') : null;
    this.beads = world.terrain.lands.varied ? glow('bead', BEAD) : null;
  }

  private cry(voice: NatureVoice, a: Animal, level: number) {
    const { time } = this.moment;
    if ((this.silent.get(voice) ?? -1) > time) return;
    this.silent.set(voice, time + (REST[voice] ?? 1.7) * (0.8 + Math.random() * 0.5));
    // Nobody may be listening, for example while a photograph is taken in the menu.
    if (this.cries.length < 8) this.cries.push({ voice, x: a.x, z: a.z, level });
  }

  /** Says something from time to time, those of its kind each on their own. */
  private speak(a: Animal, h: Habit, d: number, dt: number) {
    const call = CALLS[a.kind];
    if (!call || d > call.reach || h.asleep || h.up > 0 || h.sunk > 0 || a.fear > 0) return;
    if (Math.random() > (dt * call.often(this.hour, a)) / 60) return;
    if (call.howl && a.pace > 0.6) return;
    const before = this.cries.length;
    this.cry(call.voice, a, call.level);
    if (call.howl && this.cries.length > before) h.howl = call.howl;
  }

  /** Makes the shapes of a kind while it is still far away. */
  meet(kind: SpeciesName): Look {
    let look = this.looks.get(kind);
    if (look) return look;
    const sp = SPECIES[kind]();
    let material = this.hard;
    if (MOONLIT[kind]) this.moonlit.push((material = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: MOONLIT[kind] }))));
    const part = (joint: { shape: Species['body'] } | undefined, many = 1) => (joint ? this.make(joint.shape, LIMIT * many, material) : null);
    look = { sp, body: this.make(sp.body, LIMIT, material), legs: this.make(sp.leg, LIMIT * sp.hips.length, material), head: part(sp.head), tail: part(sp.tail), wings: part(sp.wing, 2), coats: (sp.coats ?? []).map((c) => new Color(c)), n: 0, flying: 0 };
    this.looks.set(kind, look);
    return look;
  }

  /** led = animals that walk by themselves, see modes/company. */
  update(dt: number, car: Car, time: number, led: readonly Beast[]) {
    for (const look of this.looks.values()) look.n = look.flying = 0;
    this.lit = this.small = 0;
    const speed = car.velocity.length();
    const { moment } = this;
    Object.assign(moment, { car, dt, time, speed, s: this.world.routeAt(car.position.z) });
    moment.winter = this.world.climate.winter(moment.s);
    if (speed > 0.5) [moment.dx, moment.dz] = [car.velocity.x / speed, car.velocity.z / speed];
    for (const a of this.list) {
      if (a.gone) continue;
      const { sp } = this.meet(a.kind);
      const dx = a.x - car.position.x;
      const dz = a.z - car.position.z;
      const d = Math.hypot(dx, dz);
      if (a.habit) {
        // Far away they stand still: nobody could see it.
        if (d < 320 && dt > 0) {
          live(a, a.habit, sp, moment, d);
          this.speak(a, a.habit, d, dt);
        }
        if (d < 300 && !a.gone) this.pose(a, a.habit, grown(d), time);
        continue;
      }
      // A fast car is noticed from further away, so nobody is ever run over.
      if (d < sp.shy + speed * (a.tame ? 0.25 : 0.75) && speed > 2 && sp.run > 0) a.fear = Math.max(a.fear, a.tame ? 1.2 : 4.5);
      a.fear = Math.max(0, a.fear - dt);
      let wanted = 0;
      if (a.fear > 0) {
        wanted = sp.run;
        const [hx, hz] = a.hole ? [a.hole.x - a.x, a.hole.z - a.z] : [0, 0];
        if (a.hole && Math.hypot(hx, hz) < 0.7) {
          a.gone = true;
          continue;
        }
        let turn = (a.hole ? Math.atan2(hx, hz) : a.out + Math.sin(a.mood) * 0.35) - a.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        a.heading += clamp(turn, -7 * dt, 7 * dt);
      } else if (a.tame && sp.run > 0 && Math.sin(time * 0.21 + a.mood * 3) > 0.55) {
        wanted = 0.45;
        a.heading += Math.sin(time * 0.13 + a.mood) * dt * 0.4;
      }
      // Nobody runs through a wall or over a cliff: there they stop and wait until the car is gone.
      if (wanted > 1) {
        const [nx, nz, s] = [a.x + Math.sin(a.heading) * 2.5, a.z + Math.cos(a.heading) * 2.5, this.world.routeAt(a.z)];
        const { city, crossings } = this.world.terrain;
        if (city.taken(nx, nz, s, 0.6) || (crossings?.gorgeAt(nx, nz, s, 2) && !crossings.gorgeAt(a.x, a.z, s, -8))) wanted = a.pace = 0;
      }
      a.pace += (wanted - a.pace) * Math.min(1, dt * 5);
      if (a.pace > 0.05) {
        a.x += Math.sin(a.heading) * a.pace * dt;
        a.z += Math.cos(a.heading) * a.pace * dt;
        a.y = this.world.height(a.x, a.z);
        a.gait += dt * (a.pace > 2 ? 9 + a.pace * 0.5 : 5);
      }
      if (d < 260) this.show(a, a.y, time);
    }
    for (const b of led) if (Math.hypot(b.x - car.position.x, b.z - car.position.z) < 380) this.show(b, this.world.height(b.x, b.z), time);
    for (const { sp, body, legs, head, tail, wings, n, flying } of this.looks.values()) {
      this.flush(body, n);
      this.flush(legs, n * sp.hips.length);
      if (head) this.flush(head, n);
      if (tail) this.flush(tail, n);
      if (wings) this.flush(wings, flying * 2);
    }
    if (this.eyes) this.flush(this.eyes, this.lit * 2);
    if (this.beads) this.flush(this.beads, this.small * 2);
  }

  /** Shuts all shining eyes for a picture. */
  blink(on: boolean) {
    if (this.eyes) this.eyes.visible = !on && this.lit > 0;
    if (this.beads) this.beads.visible = !on && this.small > 0;
  }

  /** Two small lights where somebody looks into the lamps. Its head has just been put into m3. */
  private gleam(a: Animal, h: Habit, [x, y, z]: [number, number, number], time: number) {
    const fine = BEADY.includes(a.kind);
    const eyes = fine ? this.beads : this.eyes;
    if (!eyes) return;
    const { car, dx, dz } = this.moment;
    const [px, pz] = [a.x - car.position.x, a.z - car.position.z];
    const d = Math.hypot(px, pz);
    if (d > 120 || d < 4 || (fine ? this.small : this.lit) >= EYES || (px * dx + pz * dz) / d < 0.86) return;
    const way = a.heading + h.look;
    if ((-px * Math.sin(way) - pz * Math.cos(way)) / d < 0.25 || Math.sin(time * 0.9 + a.mood * 6) > 0.96) return;
    for (const side of [1, -1]) {
      const at = this.p.set(side * x, y, z).applyMatrix4(this.m3);
      // Never smaller than a point in the picture.
      this.m2.makeScale(1, 1, 1).scale(this.s.setScalar(Math.min(0.09, Math.max(0.028, d * 0.0024)))).setPosition(at);
      const n = (fine ? this.small : this.lit) * 2 + (side > 0 ? 0 : 1);
      eyes.setMatrixAt(n, this.m2);
      eyes.setColorAt(n, a.kind === 'crocodile' ? GLEAM.crocodile : HUNTERS.includes(a.kind) ? GLEAM.hunter : GLEAM.grazer);
    }
    if (fine) this.small++;
    else this.lit++;
  }

  dispose() {
    super.dispose();
    for (const m of this.moonlit) m.dispose();
  }

  private show(a: Beast | Animal, y: number, time: number) {
    const look = this.meet(a.kind);
    if (look.n >= LIMIT) return;
    const n = look.n++;
    const { sp, body, legs: limbs } = look;
    const hop = a.pace > 2 ? Math.abs(Math.sin(a.gait * 0.5)) * sp.leap : 0;
    const nod = a.pace < 0.1 ? 0.05 + 0.05 * Math.sin(time * 0.8 + a.mood) : a.pace > 2 ? Math.sin(a.gait) * 0.12 : 0;
    this.p.set(a.x - this.base.x, y + hop, a.z - this.base.z);
    this.m.compose(this.p, this.q.setFromEuler(this.e.set(nod, a.heading, 0, 'YXZ')), this.s.setScalar(a.size));
    body.setMatrixAt(n, this.m);
    if (a.kind === 'hare') this.c.copy(HARE).lerp(WHITE, this.world.climate.winter(this.world.routeAt(a.z)));
    else this.c.setScalar(lerp(0.88, 1.08, (a.mood * 0.37) % 1));
    body.setColorAt(n, this.c);
    sp.hips.forEach(([hx, hy, hz], i) => {
      const swing = Math.sin(a.gait + (sp.leap > 0.3 ? (i < 2 ? 0 : 2.4) : i === 0 || i === 3 ? 0 : Math.PI)) * Math.min(0.85, a.pace * 0.16);
      this.m2.compose(this.p.set(hx, hy, hz), this.q.setFromEuler(this.e.set(swing, 0, 0)), this.s.setScalar(1)).premultiply(this.m);
      limbs.setMatrixAt(n * 4 + i, this.m2);
      limbs.setColorAt(n * 4 + i, this.c);
    });
  }

  /** One with a head, a tail and wings that move by themselves. */
  private pose(a: Animal, h: Habit, size: number, time: number) {
    const look = this.meet(h.form ?? a.kind);
    if (look.n >= LIMIT || size <= 0) return;
    const n = look.n++;
    const { sp, body, legs, head, tail, wings, coats } = look;
    const high = sp.hips[0][1];
    const four = sp.hips.length === 4;
    const running = a.pace > 2.2;
    const hop = running ? Math.abs(Math.sin(a.gait * 0.5)) * sp.leap : 0;
    const breath = Math.sin(time * 1.4 + a.mood * 3);
    // A bird that walks nods with its whole body, a horse at a gallop rocks.
    const rock = running ? Math.sin(a.gait + 0.6) * 0.09 : 0;
    this.s.setScalar(a.size * size);
    if (h.trunk) {
      // Belly to the bark, head up or down.
      const [x, y, z] = this.axes;
      y.set(Math.sin(h.trunk.around), 0, Math.cos(h.trunk.around));
      z.set(0, a.heading >= 0 ? 1 : -1, 0);
      x.crossVectors(y, z);
      this.m.makeBasis(x, y, z).scale(this.s).setPosition(a.x - this.base.x, a.y, a.z - this.base.z);
    } else {
      const y = a.y + hop + (h.lift ?? 0) - (h.lying * high * 0.84 + h.sunk) * a.size + (h.rear * 0.6 - h.sit * 0.13) * high * a.size;
      this.m.compose(this.p.set(a.x - this.base.x, y, a.z - this.base.z), this.q.setFromEuler(this.e.set(rock + (h.tilt ?? 0) - h.rear * 1.2 - h.sit * 0.75, a.heading, 0, 'YXZ')), this.s);
    }
    body.setMatrixAt(n, this.m);
    this.c.setScalar(lerp(0.9, 1.08, (a.mood * 0.37) % 1));
    if (a.coat) this.c.multiply(a.coat);
    else if (coats.length) this.c.multiply(coats[Math.floor(a.mood * 7) % coats.length]);
    else if (a.kind === 'squirrel') this.c.copy(SQUIRREL[0]).lerp(SQUIRREL[1], this.world.climate.winter(this.world.routeAt(a.z)));
    body.setColorAt(n, this.c);

    const stride = Math.min(0.85, a.pace * (four ? 0.14 : 0.3) + (a.pace > 0.15 ? 0.12 : 0));
    const hidden = h.act === 'swim' && h.up === 0;
    for (let i = 0; i < sp.hips.length; i++) {
      const [hx, hy, hz] = sp.hips[i];
      let swing = Math.sin(a.gait + (four ? (sp.leap > 0.25 && running ? (i < 2 ? (i % 2) * 0.5 : 2.4 + (i % 2) * 0.5) : i === 0 || i === 3 ? 0 : Math.PI) : i * Math.PI)) * stride;
      // Lying: legs folded under or stretched out in front. Flying: stretched out behind.
      swing = lerp(swing, -1.45, h.lying);
      if (h.up > 0) swing = 1.4;
      if (h.rear > 0 && i < 2 && four) swing += h.rear * 0.9;
      // Sitting: forelegs upright, hind legs under it.
      if (h.sit > 0 && four) swing = lerp(swing, i < 2 ? 0.75 : -0.8, h.sit);
      if (h.limbs && h.up === 0) swing = h.limbs[i] ?? swing;
      this.s.setScalar(hidden ? 0.001 : 1);
      // Whoever stands in the water for hours keeps one foot dry.
      if (i === 1 && !four && h.act === 'stalk' && a.pace < 0.05 && h.up === 0 && a.mood > 4) this.s.y = 0.38;
      this.m2.compose(this.p.set(hx, hy, hz), this.q.setFromEuler(this.e.set(swing, 0, 0)), this.s).premultiply(this.m);
      legs.setMatrixAt(n * sp.hips.length + i, this.m2);
      legs.setColorAt(n * sp.hips.length + i, this.c);
    }
    if (head) this.joint(head, n, sp.head!.at, h.bow + 0.03 * breath + h.rear * 0.95 + h.sit * 0.7 - rock * 1.4, a.kind === 'crocodile' ? 0 : h.look, 0);
    if (sp.shine && this.hour.night && h.up === 0) this.gleam(a, h, sp.shine, time);
    if (tail) this.joint(tail, n, sp.tail!.at, h.wag ?? Math.min(1.15, a.pace * 0.1) + 0.05 * breath, Math.sin(time * (a.pace > 1 ? 5 : 1.9) + a.mood * 4) * (h.act === 'swim' ? 0.05 : 0.22), 0);
    if (wings && (h.up > 0 || (h.open ?? 0) > 0.02)) {
      const [x, y, z] = sp.wing!.at;
      const w = look.flying++;
      // An eagle beats slowly until it is up, then it only glides.
      const beat = h.up === 0 ? -1.4 + 1.9 * h.open! + Math.sin(time * 3 + a.mood) * 0.12 * h.open! : h.act === 'lookout' ? 0.16 + Math.sin(h.up * 6) * 0.6 * Math.max(0, 1 - h.up / 3.5) : 0.12 + Math.sin(h.up * (a.size * high > 0.4 ? 9 : 17)) * 0.75;
      // Spread on its rock it turns the wings up to the front, to be seen whole.
      const face = h.up === 0 ? -1.1 : 0;
      this.joint(wings, w * 2, [x, y, z], face, 0, beat);
      // The other side: the same wing turned over.
      this.joint(wings, w * 2 + 1, [-x, y, z], face, 0, Math.PI - beat);
    }
  }

  private joint(mesh: InstancedMesh, n: number, [x, y, z]: [number, number, number], bend: number, turn: number, roll: number) {
    this.m3.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(bend, turn, roll, 'YXZ')), this.s.setScalar(1)).premultiply(this.m);
    mesh.setMatrixAt(n, this.m3);
    mesh.setColorAt(n, this.c);
  }
}
