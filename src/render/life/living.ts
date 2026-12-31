import { AdditiveBlending, BoxGeometry, BufferAttribute, Color, DoubleSide, MeshBasicMaterial, MeshLambertMaterial, type BufferGeometry, type InstancedMesh, type Vector3 } from 'three';
import type { NatureVoice } from '../../audio/natureVoices';
import { clamp, hashInts, smoothstep } from '../../core/rng';
import type { Car } from '../../physics/car';
import type { Weather } from '../../world/climate';
import { STRETCH, type PropKind } from '../../world/props';
import { ROAD_STEP } from '../../world/road';
import { settlementAt } from '../../world/settlement';
import type { World } from '../../world/world';
import { RISE_BODY, RISE_HEAD, air, weave } from '../atmosphere';
import { LIVE } from '../finds';
import { REACH } from '../propField';
import { paint } from '../shapes';
import type { Cry } from './calls';
import { Troupe } from './troupe';

/**
 * plain = flat shaded like props; soft = smooth like foliage; glow = lit by itself, the same by day and night;
 * lamp = like the windows of houses: dark glass by day, warm light at night; beam = light in the air: added to what is behind it, black is nothing; smoke = thin and soft, as from the chimneys of villages;
 * glass = seen through, thicker towards its edges. Its normals have to be smooth; lit = smooth, and after dusk warmed from below
 * by a lamp that stands under it.
 */
export type Glow = 'plain' | 'soft' | 'glow' | 'lamp' | 'beam' | 'smoke' | 'glass' | 'lit';

export interface LivePart {
  /** Vertex-coloured, from shapes.ts. */
  geometry: BufferGeometry;
  look: Glow;
  /** How many copies, default 1. */
  count?: number;
  /** Default true for plain and soft. */
  shadow?: boolean;
}

export interface LiveNow {
  /** Seconds; time = of the game clock. */
  dt: number;
  time: number;
  /** Metres from the car to the middle of the thing. */
  near: number;
  /** The car in the coordinates of the thing: x = its left, z = towards the road, as in the shapes. */
  carX: number;
  carZ: number;
  /** Of the car, m/s. */
  speed: number;
  /** It is inside the view of the camera. */
  seen: boolean;
  /** 0..1 how much the headlights fall on it. */
  lit: number;
  dark: number;
  hour: number;
  rain: number;
  winter: number;
  wind: number;
  /** Seconds since the car came within 30 m for the first time, 0 before. */
  met: number;
  /** Of this thing, from the seed: the same calls in the same order give the same numbers in every frame. */
  rng: () => number;
}

/** The hands of a design. Coordinates are those of the thing; a copy that is not put is not drawn. */
export interface Puppet {
  /** Turns are in the order 'YXZ'. `size` may be one number or three. */
  put(part: number, copy: number, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number, size?: number | readonly [number, number, number], colour?: number | Color): void;
  /** A sound from where the thing stands. */
  say(voice: NatureVoice, level: number, x?: number, y?: number, z?: number): void;
}

export interface LiveDesign {
  parts: () => LivePart[];
  /** Called every frame while the thing is within reach. `mind` = memory of this one thing, starts empty. */
  move: (now: LiveNow, puppet: Puppet, mind: Record<string, number>) => void;
}

/** What the game knows about the eyes and the lamps; all of it may be missing. */
export interface Onlooker {
  /** Way the camera points. */
  look?: Vector3;
  /** How bright the headlights are. */
  beams?: number;
  /** Time of day, hours. */
  clock?: number;
}

/** Shapes are made when the car first comes this close, metres. */
const SOON = 900;
const WHITE = new Color(1, 1, 1);
/** Seconds and metres after which it is looked again what is around. */
const LOOK_AGAIN = 0.5;
const WAY = 30;
const SOLID: Glow[] = ['plain', 'soft', 'lit'];
const LAMPLIGHT = new Color(0xffc27a);

interface Thing {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  turn: number;
  seed: number;
  met: number;
  mind: Record<string, number>;
  /** Number of the last look that found it. */
  stamp: number;
}

interface Cast {
  design: LiveDesign;
  meshes: InstancedMesh[];
}

/** What moves and shines at the finds and at the prides of villages near the car. The still parts stand among the props. */
export class Living extends Troupe implements Puppet {
  private readonly things = new Map<string, Thing>();
  private readonly casts = new Map<PropKind, Cast>();
  private readonly wanted = new Set<PropKind>();
  private readonly materials: Record<Glow, MeshLambertMaterial | MeshBasicMaterial>;
  private readonly lamp: MeshLambertMaterial;
  private readonly uLamplight = { value: new Color(0, 0, 0) };
  private looks = 0;
  private looked = -Infinity;
  private lookedAt = Infinity;
  /** The one whose move() is running, and its cast. */
  private thing!: Thing;
  private cast!: Cast;
  private rise = 1;
  private draws = 0;
  private readonly now: LiveNow = { dt: 0, time: 0, near: 0, carX: 0, carZ: 0, speed: 0, seen: false, lit: 0, dark: 0, hour: 12, rain: 0, winter: 0, wind: 0, met: 0, rng: () => hashInts(this.thing.seed, this.draws++) / 4294967296 };

  constructor(
    world: World,
    base: Vector3,
    private readonly cries: Cry[],
    private readonly designs: Partial<Record<PropKind, LiveDesign>> = LIVE,
  ) {
    super(world, base);
    const rise = { vertexHead: RISE_HEAD, vertexBody: RISE_BODY };
    this.lamp = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x2d4450, emissive: 0xffc56b, emissiveIntensity: 0 }), { ...rise, bright: true, key: 'window' });
    this.materials = {
      plain: weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), { ...rise, key: 'prop' }),
      soft: weave(new MeshLambertMaterial({ vertexColors: true }), { ...rise, key: 'prop' }),
      glow: weave(new MeshBasicMaterial({ vertexColors: true }), { ...rise, bright: true, key: 'prop' }),
      lamp: this.lamp,
      smoke: weave(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.26, depthWrite: false }), rise),
      lit: weave(new MeshLambertMaterial({ vertexColors: true }), {
        ...rise,
        key: 'lit',
        uniforms: { uLamplight: this.uLamplight },
        fragmentHead: 'uniform vec3 uLamplight;',
        fragmentBody: 'outgoingLight += diffuseColor.rgb * uLamplight * (0.6 - 0.4 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));',
      }),
      // No haze: added to the picture it would turn into a light of its own.
      beam: weave(new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false }), { ...rise, bright: true, key: 'prop' }),
      // Seen straight through it is hardly there, at a slant it gathers its colour.
      glass: weave(new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.2 }), {
        ...rise,
        key: 'glass',
        fragmentBody: 'float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));\ndiffuseColor.a *= 0.55 + 3.4 * rim * rim;',
      }),
    };
    // One unseen copy of every look, so that their graphics programs are ready at the start.
    for (const look of Object.keys(this.materials) as Glow[]) this.instances(paint(new BoxGeometry(0.1, 0.1, 0.1), 0), 1, look, 0, SOLID.includes(look)).visible = false;
  }

  private instances(geometry: BufferGeometry, limit: number, look: Glow, reach: number, shadow: boolean): InstancedMesh {
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const span = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < span.length; i += 3) span.set([0, reach, 1], i);
    geometry.setAttribute('span', new BufferAttribute(span, 3));
    const mesh = this.make(geometry, limit, this.materials[look], shadow);
    mesh.receiveShadow = SOLID.includes(look);
    return mesh;
  }

  update(dt: number, time: number, car: Car, dark: number, weather: Weather, skies?: Onlooker & { hour: number; wind: number }) {
    const { x, z } = car.position;
    if (time - this.looked > LOOK_AGAIN || Math.abs(z - this.lookedAt) > WAY) {
      this.looked = time;
      this.lookedAt = z;
      this.lookAround(x, z);
    }
    // At most one design is shaped in a frame.
    const [next] = this.wanted;
    if (next) this.shape(next);
    for (const cast of this.casts.values()) for (const mesh of cast.meshes) mesh.count = 0;
    this.lamp.emissiveIntensity = clamp(dark * 1.6 - 0.4, 0, 1.2);
    this.uLamplight.value.copy(LAMPLIGHT).multiplyScalar(smoothstep(0.35, 0.75, dark) * 0.36);

    const { now } = this;
    const winter = this.world.climate.winter(this.world.routeAt(z));
    now.dt = dt;
    now.time = time;
    now.speed = Math.abs(car.speed);
    now.dark = dark;
    now.hour = skies?.clock ?? skies?.hour ?? 12;
    now.winter = winter;
    now.rain = winter > 0.5 ? 0 : weather.fall;
    now.wind = skies?.wind ?? weather.wind;
    const look = skies?.look;
    const flat = look ? Math.hypot(look.x, look.z) || 1 : 1;
    const [fx, fz] = [Math.sin(car.heading), Math.cos(car.heading)];

    for (const thing of this.things.values()) {
      const [dx, dz] = [thing.x - x, thing.z - z];
      const d = Math.hypot(dx, dz);
      if (d < 30 || thing.met > 0) thing.met += dt;
      const cast = this.casts.get(thing.kind);
      const last = Math.min(REACH[thing.kind] ?? 230, air.uSpan.value.y);
      // The same as the shader does with every copy, here for the places of the copies.
      this.rise = 1 - smoothstep(last * 0.84, last, d);
      if (!cast || this.rise <= 0) continue;
      this.thing = thing;
      this.cast = cast;
      this.draws = 0;
      const [cos, sin] = [Math.cos(thing.turn), Math.sin(thing.turn)];
      const away = Math.max(d, 0.1);
      now.near = d;
      now.carX = -dx * cos + dz * sin;
      now.carZ = -dx * sin - dz * cos;
      now.seen = d < 10 || !look || (dx * look.x + dz * look.z) / (away * flat) > 0.55;
      now.lit = clamp(skies?.beams ?? 0, 0, 1) * smoothstep(0.7, 0.93, (dx * fx + dz * fz) / away) * smoothstep(55, 22, d);
      now.met = thing.met;
      cast.design.move(now, this, thing.mind);
    }
    for (const cast of this.casts.values()) for (const mesh of cast.meshes) this.flush(mesh, mesh.count);
  }

  put(part: number, _copy: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size: number | readonly [number, number, number] = 1, colour: number | Color = WHITE) {
    const mesh = this.cast.meshes[part];
    const n = mesh.count;
    if (n >= mesh.instanceMatrix.count) return;
    const { thing, rise } = this;
    const [cos, sin] = [Math.cos(thing.turn), Math.sin(thing.turn)];
    // Props are baked a little into the ground, see PropField.bake.
    this.p.set(thing.x + (cos * x + sin * z) * rise - this.base.x, thing.y - 0.06 + y * rise, thing.z + (cos * z - sin * x) * rise - this.base.z);
    if (typeof size === 'number') this.s.setScalar(size);
    else this.s.set(size[0], size[1], size[2]);
    mesh.setMatrixAt(n, this.m.compose(this.p, this.q.setFromEuler(this.e.set(rx, ry + thing.turn, rz, 'YXZ')), this.s));
    mesh.setColorAt(n, typeof colour === 'number' ? this.c.setHex(colour) : colour);
    mesh.count = n + 1;
  }

  say(voice: NatureVoice, level: number, x = 0, _y = 1, z = 0) {
    if (this.cries.length >= 8) return;
    const { thing } = this;
    const [cos, sin] = [Math.cos(thing.turn), Math.sin(thing.turn)];
    this.cries.push({ voice, level, x: thing.x + cos * x + sin * z, z: thing.z + cos * z - sin * x });
  }

  private shape(kind: PropKind) {
    this.wanted.delete(kind);
    const design = this.designs[kind]!;
    const meshes = design.parts().map((p) => {
      // Two of a kind at once is as many as there will ever be.
      const mesh = this.instances(p.geometry, (p.count ?? 1) * 2, p.look, REACH[kind] ?? 230, p.shadow ?? SOLID.includes(p.look));
      mesh.visible = false;
      return mesh;
    });
    this.casts.set(kind, { design, meshes });
  }

  /** Finds and prides around: they are things from now on. */
  private lookAround(x: number, z: number) {
    const { terrain } = this.world;
    const { road, deeds, land } = terrain;
    const s = road.indexAtZ(z) * ROAD_STEP;
    const stretch = (at: number) => Math.floor(at / ROAD_STEP / STRETCH);
    this.looks++;
    for (const f of deeds?.findsBetween(s - SOON, s + SOON) ?? []) this.note(f.kind, stretch(f.s), 1, f.pad.x, f.pad.z, x, z);
    for (let twin = Math.max(0, stretch(s - SOON) >> 1); twin <= stretch(s + SOON) >> 1; twin++) {
      if (land.plot(twin * 2, 1) !== 'village' && land.plot(twin * 2, -1) !== 'village') continue;
      const { pride, middle } = settlementAt(terrain, twin * 2, STRETCH);
      if (!this.designs[pride.kind]) continue;
      road.ensureLength((middle + STRETCH) * ROAD_STEP);
      this.note(pride.kind, twin * 2, 2, road.x[middle], road.z[middle], x, z);
    }
    for (const [key, thing] of this.things) if (thing.stamp !== this.looks) this.things.delete(key);
  }

  /** Something of this kind stands on one of these stretches, about at px, pz. Its exact place is asked from the props once it is near. */
  private note(kind: PropKind, stretch: number, stretches: number, px: number, pz: number, x: number, z: number) {
    if (!this.designs[kind]) return;
    const d = Math.hypot(px - x, pz - z);
    if (d > SOON) return;
    if (!this.casts.has(kind)) this.wanted.add(kind);
    const key = `${kind} ${stretch}`;
    const known = this.things.get(key);
    if (known) {
      known.stamp = this.looks;
      return;
    }
    // Props far off are laid out by the builder of the picture; no need to ask for them yet.
    if (d > (REACH[kind] ?? 230) + 140) return;
    for (let k = stretch; k < stretch + stretches; k++) {
      const p = this.world.stretchProps(k).find((q) => q.kind === kind);
      if (!p) continue;
      this.things.set(key, { kind, x: p.x, y: p.y, z: p.z, turn: p.turn, seed: hashInts(this.world.seed, 1411, Math.round(p.x), Math.round(p.z)), met: 0, mind: {}, stamp: this.looks });
      return;
    }
  }

  dispose() {
    super.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
  }
}
