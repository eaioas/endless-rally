import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { approach, clamp, lerp } from '../core/rng';
import type { SeasonMix } from '../world/climate';
import { landMix } from '../world/lands';
import { POLE_STEP, STRETCH, polesAt, type Prop, type PropKind } from '../world/props';
import type { World } from '../world/world';
import type { Touch } from '../world/year';
import { NEAREST, RISE_BODY, RISE_HEAD, air, weave } from './atmosphere';
import type { Task } from './builder';
import { hex } from './color';
import { HAY } from './groundPaint';
import { propParts, type Part, type Role } from './propShapes';

/** Leaves of the later trees: summer, then the colours they turn to. */
const FOLIAGE: Partial<Record<PropKind, { summer: Color; autumn: Color[] }>> = {
  larch: { summer: hex(0x8fb04a), autumn: [hex(0xf2c23c), hex(0xe5a52f)] },
  poplar: { summer: hex(0x6d9a45), autumn: [hex(0xf0cc48), hex(0xdcb23c)] },
  willow: { summer: hex(0x9db765), autumn: [hex(0xd9c25a), hex(0xc7b04c)] },
  rowan: { summer: hex(0x6b9640), autumn: [hex(0xe0672c), hex(0xd4452a)] },
  apple: { summer: hex(0x6f9c3c), autumn: [hex(0xd9b23c), hex(0xc99a34)] },
  maple: { summer: hex(0x74a03a), autumn: [hex(0xe0482a), hex(0xf08a2c)] },
  palm: { summer: hex(0x83ad3c), autumn: [hex(0x83ad3c), hex(0x9bb548)] },
  kapok: { summer: hex(0x47832f), autumn: [hex(0x47832f), hex(0x5a9438)] },
  treefern: { summer: hex(0x5da03c), autumn: [hex(0x5da03c), hex(0x76b048)] },
  acacia: { summer: hex(0x8a9c4a), autumn: [hex(0x8a9c4a), hex(0xa3a854)] },
  baobab: { summer: hex(0x92a850), autumn: [hex(0x92a850), hex(0xaab458)] },
  banana: { summer: hex(0x6db238), autumn: [hex(0x6db238), hex(0x86bf45)] },
};
/** Colours of village things; every house picks its own by its tint. */
const PAINTS: Partial<Record<Role, Color[]>> = {
  wall: [hex(0xf0e6cf), hex(0xdcb562), hex(0x7fa6bd), hex(0x93b07e), hex(0xcf9474), hex(0xe9e6de)],
  log: [hex(0x8f6340), hex(0xa1764c), hex(0x74502f), hex(0x9a8468)],
  roof: [hex(0xa8452f), hex(0x5c7d5b), hex(0x5f676e), hex(0x7d4b36), hex(0x3c677c)],
  plaster: [hex(0xd6cdb8), hex(0xc4a98c), hex(0xa7b6b8), hex(0xc7a99c), hex(0xb9bda2), hex(0xcfc9bd)],
  faded: [hex(0x8fa7ad), hex(0xb0654a), hex(0xc7b48a), hex(0x7f8f6a), hex(0xa9a69c), hex(0x9a5a3c)],
  case: [hex(0xe8702a), hex(0x2f7fb8), hex(0xf0b52c), hex(0xd23f35)],
  trim: [hex(0x3f7fa6), hex(0x4d8f5f), hex(0xf1ede2), hex(0xc9573f), hex(0xd9a93c)],
};
const PUMPKIN = hex(0xe8812a);
const PETALS = [hex(0xffc4d6), hex(0xfff2f4), hex(0xff9fbe)];
const DROUGHT = hex(0x9a9a45);
const SAGE = hex(0x7f8a5a);
const RED_STONE = hex(0xa9553a);
const DRAB = hex(0x7d6a50);
/** They know neither autumn nor winter. */
const EVERGREEN = new Set<PropKind>(['palm', 'kapok', 'treefern', 'banana', 'hibiscus', 'acacia', 'baobab']);
const SAND_STONE = hex(0xc79a62);
const GRANITE = hex(0xb79478);
const MOSS_STONE = hex(0x6c7d55);
const LUSH = hex(0x4f8f35);
const CANYON_STONE = { red: hex(0xc26c40), gorge: hex(0x8f9591) };
const BERRY = hex(0xd6301f);
const BLOSSOM = hex(0xf7ecee);
const FADED = hex(0xb09a78);
const LEAF = { spring: hex(0xa6d257), summer: hex(0x82ab3f), oak: hex(0x5f8f38), autumn: [hex(0xf0b63a), hex(0xe08a2e), hex(0xcf5228)] };
const NEEDLE = [hex(0x336b41), hex(0x4f8245)];
const PINE = hex(0x47793a);
const JUNIPER = hex(0x4c7a5c);
const TWIGS = hex(0x877b78);
const VINE = [hex(0xb23a2c), hex(0xd0632e)];
const BUSH = { spring: hex(0x8bb14a), summer: hex(0x758f3a), autumn: hex(0xb4722f) };
const STONE = hex(0x928e84);
const WHITE = hex(0xf3f7f9);

const PROP_DISTANCE = 600;
/** How far each kind of thing is drawn; anything not listed is small and disappears early. */
export const REACH: Partial<Record<PropKind, number>> = {
  spruce: PROP_DISTANCE, pine: PROP_DISTANCE, birch: PROP_DISTANCE, oak: PROP_DISTANCE, dead: 420, mesa: 610,
  acacia: PROP_DISTANCE, baobab: PROP_DISTANCE, kopje: 610, termite: 360, aloe: 320, rondavel: 610, granary: 420, boma: 320,
  palm: PROP_DISTANCE, kapok: PROP_DISTANCE, treefern: 360, banana: 300, cactus: 520, hibiscus: 200, bones: 260, mouth: 610, ring: 420, crag: 420, bin: 260, boulder: 420, toros: PROP_DISTANCE, berg: 610, bergGate: 610, schooner: 610, icebreaker: 610, panel5: 610, ruin5: 610, panel9: 610, cinema: 610, store: 420, factory: 610, depot: 610, tank: 610, stack: 610, cooler: 610, ferris: 610, lastLight: 420, lantern: 420, lanternBent: 420, curb: 130, pavement: 110, sedan: 300, estate: 300, tram: 420, slabFence: 360, slabFallen: 260, swing: 230, rocketSlide: 260, pipes: 420, pipeGate: 610, crates: 420, gantry: 520, scrap: 260,
  wand: 420, sprig: 420, hole: 200, module: 610, radome: 610, aerial: 610, crawler: 360, axis: 610, adobe: 610, domed: 610, windTower: 610, hut: 610, longhouse: 610, totem: 420,
  larch: PROP_DISTANCE, poplar: PROP_DISTANCE, willow: PROP_DISTANCE, rowan: PROP_DISTANCE, maple: PROP_DISTANCE,
  house: 610, barn: 610, mill: 610, izba: 610, cottage: 610, church: 610, shop: 610, farmhouse: 610, stilt: 610, chalet: 610, barrack: 610, saloon: 610, dacha: 520,
  silo: 610, windpump: 520, tower: 610, headframe: 610, lighthouse: 610, sawmill: 520, pylon: 420, xmasTree: 420, bale: 320, greenhouse: 300, logstack: 320, stall: 300,
  archStart: 610, archEnd: 610, radar: 420, flag: 420, mark10: 320, mark20: 320, mark30: 320, mark40: 320, mark50: 320, mark60: 320, mail: 420,
  long400: 420, long500: 420, long600: 420, long700: 420, long800: 420, long900: 420, long1000: 420,
  oldBus: 520, stones: 520, beacon: 610, biplane: 520, treeHouse: 610, piano: 320, giant: 520, door: 420, oldTrain: 520, chair: 610,
  legHut: 610, circles: 520, floater: 610, meteor: 520, goldCart: 520, whale: 610, temple: 610, paintings: 520, submarine: 520, sodaMachine: 520, termiteCastle: 610, phoneBox: 520, chess: 520, robot: 520, driveIn: 610, carousel: 610,
  satellite: 520, clock: 610, scarecrow: 520, dragonEgg: 520, sword: 520, shipBottle: 520, bathtub: 520, television: 520, findSign: 360, slab: 260, warn: 360, fallen: 520, busStop: 420, tunnel: 610, festoon: 520,
  samovar: 520, goose: 520, rocket: 610, busHouse: 420, ship: 610, saucer: 520, dolls: 520, boot: 520, bigPumpkin: 520, dino: 520, toadstool: 520, bigCat: 520, accordion: 520, bigLamp: 610, birdTower: 610, dumpling: 610, pike: 610, shed: 420, apple: 360, lamp: 320, tractor: 320, pole: 480, nest: 480, lodge: 420, haystack: 420, tent: 420, banner: 320,
};
const SMALL = 230;
/** Share of the distance of detail for low plants: a bush is only a few pixels high long before a tree is. */
const LOW: Partial<Record<PropKind, number>> = { bush: 0.4, briar: 0.4, hibiscus: 0.4, fireweed: 0.4 };
/** Metres the car may travel before the lists are renewed, and how much further they reach because of it. */
const STRIDE = 20;
const SPARE = 32;
/** Half the side of the shadow map with room for tall trees and for the way driven between two fillings. */
const SHADE = 62 + 26;
/** Things closer than this are listed even behind the camera. */
const BEHIND = 34;

/** All things of one kind in one place, reduced to numbers that can be copied quickly. */
interface Batch {
  props: Prop[];
  /** x, y, z from the middle of the place, then turn as cosine and sine, both times the scale, and the scale. */
  body: Float32Array;
  /** For every part of this kind: red, green, blue, size. */
  looks: Float32Array[];
}
interface Place {
  x: number;
  z: number;
  radius: number;
  batches: Map<PropKind, Batch>;
}
type FieldPart = Part & {
  mesh: InstancedMesh;
  /** Which of the parts of its kind this is. */
  order: number;
  reach: number;
  /** Share of the distance of detail, see LOW. */
  near: number;
  /** The car's position when the list was filled: instances are counted from here to stay precise. */
  base: Vector3;
  /** Where breakable things stand in the list. */
  slots: Map<Prop, number>;
  /** The first so many instances of the list can throw a shadow that is seen. */
  shady: number;
};

/** Trees, rocks, houses, signs and wires: one instanced mesh per part, refilled as the car moves on. */
export class PropField {
  readonly root = new Group();
  /** Drawing distances wanted: everything, and the detailed versions. */
  reach = { props: 600, detail: 165 };
  /** The same as shown now: after a change of detail the forest follows within two or three seconds. */
  private readonly shown = { props: 0, detail: 0 };
  private readonly parts: FieldPart[] = [];
  private readonly kinds = new Map<PropKind, FieldPart[]>();
  /** How many of each kind are around: most kinds are absent most of the time. */
  private readonly census = new Map<PropKind, number>();
  private readonly places = new Map<string, Place>();
  /** Parts still to be filled in this round, and whether another round is needed after it. */
  private left = 0;
  private stale = true;
  private waited = 0;
  private readonly wires = new Map<number, LineSegments>();
  private readonly wireLook = new LineBasicMaterial({ color: 0x2a2f33 });
  private readonly windows = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x2d4450, emissive: 0xffc56b, emissiveIntensity: 0 }), { bright: true, key: 'window', vertexHead: RISE_HEAD, vertexBody: RISE_BODY });
  /** Bleached bone holds some of the sun even in its own shade. */
  private readonly bone = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x6a5436 }), { key: 'prop', vertexHead: RISE_HEAD, vertexBody: RISE_BODY });
  private readonly falling: Prop[] = [];
  /** Where the last round began. */
  /** Holiday lights shine by themselves. */
  private readonly lights = weave(new MeshBasicMaterial({ vertexColors: true }), { bright: true, key: 'prop', vertexHead: RISE_HEAD, vertexBody: RISE_BODY });
  private readonly from = new Vector3(Infinity, 0, 0);
  private readonly look = new Vector3(0, 0, 1);
  private readonly lookFrom = new Vector3();
  private readonly sunSide = new Vector3();
  private readonly sunUp = new Vector3();
  private readonly touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  private readonly mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  private readonly color = new Color();
  private readonly lands = landMix();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly e = new Euler();
  private readonly sc = new Vector3();

  constructor(private readonly world: World) {
    const rise = { vertexHead: RISE_HEAD, vertexBody: RISE_BODY };
    const hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), { ...rise, key: 'prop' });
    const foliage = weave(new MeshLambertMaterial({ vertexColors: true }), { ...rise, key: 'prop', sway: 'tree', leaf: true });
    for (const part of propParts()) {
      const green = part.role === 'leaf' || part.role === 'needle' || part.role === 'bush' || part.role === 'berry' || part.role === 'bloom';
      const material = part.role === 'window' ? this.windows : part.role === 'garland' ? this.lights : part.role === 'bone' ? this.bone : green || part.role === 'hay' ? foliage : hard;
      const mesh = this.makeInstances(part.geometry, material, green ? 512 : 128);
      // Far trees are outside the shadow area anyway.
      mesh.castShadow = part.lod !== 'far' && part.role !== 'window' && part.role !== 'garland' && part.kind !== 'garden' && part.kind !== 'mushroom';
      mesh.receiveShadow = part.lod !== 'far';
      const reach = REACH[part.kind] ?? SMALL;
      const lod = part.lod === 'near' ? 1 : part.lod === 'far' ? 2 : 0;
      const near = LOW[part.kind] ?? 1;
      const span = new Float32Array(part.geometry.attributes.position.count * 3);
      for (let i = 0; i < span.length; i += 3) span.set([lod, reach, near], i);
      part.geometry.setAttribute('span', new BufferAttribute(span, 3));
      const family = this.kinds.get(part.kind) ?? [];
      const made: FieldPart = { ...part, mesh, order: family.length, reach, near, base: new Vector3(), slots: new Map(), shady: 0 };
      this.shadeLess(made);
      family.push(made);
      this.kinds.set(part.kind, family);
      this.parts.push(made);
      this.root.add(mesh);
    }
    // Stands for the wires until the first ones are hung, so that their graphics program is ready at the start.
    const sample = new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(6), 3)), this.wireLook);
    sample.visible = false;
    this.wires.set(-1, sample);
    this.root.add(sample);
  }

  get count(): number {
    return this.parts.reduce((n, p) => n + p.mesh.count, 0);
  }

  /** How far things are drawn at the moment. */
  get far(): number {
    return Math.max(this.shown.props, this.reach.props);
  }

  /** 0 = day, 1 = night: lights up the windows, the street lamps and the holiday lights. */
  setNight(dark: number) {
    this.windows.emissiveIntensity = clamp(dark * 1.6 - 0.4, 0, 1.2);
    // At night it is only what the moon and the lamps make of it.
    this.bone.emissiveIntensity = 1 - clamp(dark * 1.6, 0, 1);
    this.bone.color.setScalar(1 - 0.3 * dark);
  }

  /** In the shadow pass only the front of the list is drawn. */
  private shadeLess(part: FieldPart) {
    const { mesh } = part;
    let full = 0;
    mesh.onBeforeShadow = () => {
      full = mesh.count;
      mesh.count = part.shady;
    };
    mesh.onAfterShadow = () => {
      mesh.count = full;
    };
  }

  has(key: string): boolean {
    return this.places.has(key);
  }

  drop(key: string) {
    const place = this.places.get(key);
    if (!place) return;
    for (const [kind, batch] of place.batches) this.census.set(kind, this.census.get(kind)! - batch.props.length);
    this.places.delete(key);
    this.stale = true;
  }

  /** Learns what stands in one place. Everything slow is done here, once. */
  *bake(key: string, props: readonly Prop[], x: number, z: number, radius: number): Task {
    if (this.places.has(key)) return;
    const batches = new Map<PropKind, Batch>();
    const sorted = new Map<PropKind, Prop[]>();
    for (const p of props) {
      const list = sorted.get(p.kind);
      if (list) list.push(p);
      else sorted.set(p.kind, [p]);
    }
    let n = 0;
    for (const [kind, list] of sorted) {
      // Some things are only there to be run into.
      const family = this.kinds.get(kind);
      if (!family) continue;
      const batch: Batch = { props: list, body: new Float32Array(list.length * 6), looks: family.map(() => new Float32Array(list.length * 4)) };
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        batch.body.set([p.x - x, p.y - 0.06, p.z - z, Math.cos(p.turn) * p.scale, Math.sin(p.turn) * p.scale, p.scale], i * 6);
        for (const part of family) {
          const size = this.dress(part.role, part.lod === 'far', p, this.color);
          batch.looks[part.order].set([this.color.r, this.color.g, this.color.b, size], i * 4);
        }
        if (++n % 24 === 0) yield;
      }
      batches.set(kind, batch);
      this.census.set(kind, (this.census.get(kind) ?? 0) + list.length);
    }
    this.places.set(key, { x, z, radius, batches });
    this.stale = true;
  }

  /** Keeps the lists of visible things fresh, a few parts in every frame. budget = milliseconds, look = where the camera points. */
  update(x: number, z: number, dt: number, budget: number, look: Vector3) {
    const { shown, reach } = this;
    if (shown.props === 0 || budget === Infinity) Object.assign(shown, { props: reach.props, detail: reach.detail });
    else if (shown.props !== reach.props || shown.detail !== reach.detail) {
      shown.props = approach(shown.props, reach.props, dt * 60);
      shown.detail = approach(shown.detail, reach.detail, dt * 24);
      this.stale = true;
      this.waited += dt * 3;
    }
    air.uSpan.value.set(shown.detail, shown.props);
    const level = Math.hypot(look.x, look.z) || 1;
    this.look.set(look.x / level, 0, look.z / level);
    this.waited += dt;
    const way = Math.hypot(x - this.from.x, z - this.from.z);
    const turned = this.look.dot(this.lookFrom) < 0.97;
    if ((this.left === 0 && (turned || way > STRIDE || (this.stale && (way > STRIDE / 2 || this.waited > 0.5)))) || budget === Infinity) {
      this.lookFrom.copy(this.look);
      this.left = this.parts.length;
      this.stale = false;
      this.waited = 0;
      this.from.set(x, 0, z);
    }
    // A whole round takes about ten frames, less than the car needs to use up the spare distance.
    let share = budget === Infinity ? this.left : Math.min(this.left, Math.ceil(this.parts.length / 10));
    while (share-- > 0) this.fill(this.parts[--this.left], x, z);
    this.knockOver(x, z, dt);
  }

  private makeInstances(geometry: BufferGeometry, material: MeshLambertMaterial | MeshBasicMaterial, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.setColorAt(0, new Color(1, 1, 1));
    return mesh;
  }

  /** Lists everything of one part that can be seen from here. */
  private fill(part: FieldPart, x: number, z: number) {
    if (!this.census.get(part.kind)) {
      part.mesh.count = part.shady = 0;
      part.mesh.visible = false;
      part.slots.clear();
      return;
    }
    const { props } = this.shown;
    const detail = Math.max(this.shown.detail * part.near, NEAREST);
    const max = (part.lod === 'near' ? detail * 1.05 + 4 : Math.min(part.reach, props)) + SPARE;
    const min = part.lod === 'far' ? Math.max(0, detail * 0.95 - 4 - SPARE) : 0;
    let room = part.mesh.instanceMatrix.count;
    let need = 0;
    for (const place of this.places.values()) if (Math.hypot(place.x - x, place.z - z) < max + place.radius) need += place.batches.get(part.kind)?.props.length ?? 0;
    if (need > room) {
      this.enlarge(part, Math.ceil(need * 1.3));
      room = part.mesh.instanceMatrix.count;
    }
    const { mesh, slots } = part;
    const m = mesh.instanceMatrix.array as Float32Array;
    const c = mesh.instanceColor!.array as Float32Array;
    part.base.set(x, 0, z);
    mesh.position.copy(part.base);
    slots.clear();
    const { look: ahead, sunSide, sunUp } = this;
    // Axes of the shadow map on the ground, see Stage.render().
    const sun = air.uSunDir.value;
    sunSide.set(sun.z, 0, -sun.x).normalize();
    sunUp.crossVectors(sun, sunSide);
    const casts = mesh.castShadow;
    let n = 0;
    let shady = 0;
    for (const place of need > 0 ? this.places.values() : []) {
      const ox = place.x - x;
      const oz = place.z - z;
      const far = Math.hypot(ox, oz);
      // Too far, or nothing of it in front of the camera and no shadow of it in sight.
      if (far > max + place.radius || (far > place.radius + SHADE * 1.6 && ox * ahead.x + oz * ahead.z < -place.radius - 0.12 * far)) continue;
      const batch = place.batches.get(part.kind);
      if (!batch) continue;
      const { body, props: list } = batch;
      const look = batch.looks[part.order];
      for (let i = 0; i < list.length; i++) {
        const b = i * 6;
        const px = body[b] + ox;
        const pz = body[b + 2] + oz;
        const d2 = px * px + pz * pz;
        if (d2 > max * max || d2 < min * min) continue;
        const fx = px - ahead.x * 26;
        const fz = pz - ahead.z * 26;
        const shades = casts && Math.abs(fx * sunSide.x + fz * sunSide.z) < SHADE && Math.abs(fx * sunUp.x + fz * sunUp.z) < SHADE;
        if (!shades && d2 > BEHIND * BEHIND && px * ahead.x + pz * ahead.z < -0.12 * Math.sqrt(d2)) continue;
        const p = list[i];
        const size = look[i * 4 + 3];
        let at = n;
        if (shades) {
          // Those that throw shadows stand first: the one in the way moves to the end.
          at = shady++;
          if (at < n) {
            m.copyWithin(n * 16, at * 16, at * 16 + 16);
            c.copyWithin(n * 3, at * 3, at * 3 + 3);
          }
        }
        const o = at * 16;
        if (p.fall) this.propMatrix(p, part.base, size).toArray(m, o);
        else {
          m[o] = m[o + 10] = body[b + 3] * size;
          m[o + 8] = body[b + 4] * size;
          m[o + 2] = -m[o + 8];
          m[o + 5] = body[b + 5] * size;
          m[o + 1] = m[o + 3] = m[o + 4] = m[o + 6] = m[o + 7] = m[o + 9] = m[o + 11] = 0;
          m[o + 12] = px;
          m[o + 13] = body[b + 1];
          m[o + 14] = pz;
          m[o + 15] = 1;
        }
        c[at * 3] = look[i * 4];
        c[at * 3 + 1] = look[i * 4 + 1];
        c[at * 3 + 2] = look[i * 4 + 2];
        n++;
        if (p.type !== 'breakable') continue;
        if (at < n - 1) for (const [q, k] of slots) if (k === at) slots.set(q, n - 1);
        slots.set(p, at);
      }
    }
    part.shady = shady;
    mesh.count = n;
    // An empty list still costs a draw call, twice with shadows.
    mesh.visible = n > 0;
    if (n === 0) return;
    for (const [a, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * size);
      a.needsUpdate = true;
    }
  }

  private enlarge(part: FieldPart, capacity: number) {
    const old = part.mesh;
    part.mesh = this.makeInstances(part.geometry, old.material as MeshLambertMaterial, capacity);
    part.mesh.castShadow = old.castShadow;
    part.mesh.receiveShadow = old.receiveShadow;
    this.root.remove(old);
    old.dispose();
    this.root.add(part.mesh);
    this.shadeLess(part);
  }

  /** Sagging cables between the poles of one stretch. */
  hangWires(k: number) {
    const { terrain } = this.world;
    const { road } = terrain;
    const pts: number[] = [];
    const top = (i: number, side: number, out: Vector3) => {
      const h = road.heading[i];
      const u = side * (road.halfWidth[i] + 4.4);
      const x = road.x[i] + Math.cos(h) * u;
      const z = road.z[i] - Math.sin(h) * u;
      return out.set(x, terrain.height(x, z) + 6.9, z);
    };
    road.ensureLength(((k + 1) * STRETCH + POLE_STEP + 4) * 2);
    const ox = road.x[k * STRETCH];
    const oz = road.z[k * STRETCH];
    for (let i = Math.ceil((k * STRETCH) / POLE_STEP) * POLE_STEP; i < (k + 1) * STRETCH; i += POLE_STEP) {
      const side = polesAt(terrain, i);
      if (side === 0 || polesAt(terrain, i + POLE_STEP) !== side) continue;
      const a = top(i, side, new Vector3());
      const b = top(i + POLE_STEP, side, new Vector3());
      const ha = road.heading[i];
      const hb = road.heading[i + POLE_STEP];
      for (const [w, lift] of [[-0.72, 0], [0.72, 0], [0, 0.6]]) {
        for (let n = 0; n < 8; n++) {
          for (const t of [n / 8, (n + 1) / 8]) {
            const sag = 4 * t * (1 - t) * 1.1;
            pts.push(
              lerp(a.x + Math.cos(ha) * w, b.x + Math.cos(hb) * w, t) - ox,
              lerp(a.y, b.y, t) + lift - sag,
              lerp(a.z - Math.sin(ha) * w, b.z - Math.sin(hb) * w, t) - oz,
            );
          }
        }
      }
    }
    if (!pts.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    const wire = new LineSegments(g, this.wireLook);
    wire.position.set(ox, 0, oz);
    this.wires.set(k, wire);
    this.root.add(wire);
  }

  dropWires(k: number) {
    const wire = this.wires.get(k);
    if (!wire) return;
    wire.geometry.dispose();
    this.root.remove(wire);
    this.wires.delete(k);
  }

  /** Seasonal colour of one prop; returns its size factor (leaves shrink away before winter). */
  private dress(role: Role, far: boolean, p: Prop, out: Color): number {
    const shade = lerp(0.86, 1.12, p.tint);
    if (role === 'bone') {
      out.setScalar(1);
      return 1;
    }
    if (role === 'plain' || role === 'window') {
      out.setScalar(role === 'window' ? (p.tint > 0.25 || p.kind === 'lamp' ? 1 : 0.12) : shade);
      return 1;
    }
    // A different throw for every role, so a red roof does not always sit on a yellow wall.
    const pick = (role.charCodeAt(0) * 0.137 + role.charCodeAt(1) * 0.071 + p.tint * 17.3) % 1;
    const route = this.world.routeAt(p.z);
    const mix = this.world.climate.mix(route, this.mix);
    const touch = this.world.climate.touch(route, this.touch);
    const { red, desert, jungle, canyon, savanna } = this.world.terrain.lands.mix(route, this.lands);
    // Each tree turns at its own moment, so the change creeps through the forest.
    const snow = clamp((mix.winter * 1.35 - p.tint) / 0.35, 0, 1);
    const autumn = clamp(((mix.autumn + mix.winter) * 1.35 - p.tint) / 0.35, 0, 1);
    const spring = clamp((mix.spring * 1.35 - p.tint) / 0.35, 0, 1);
    switch (role) {
      case 'needle':
        out.copy(p.kind === 'pine' ? PINE : p.kind === 'juniper' ? JUNIPER : NEEDLE[0]).lerp(NEEDLE[1], p.tint).lerp(SAGE, red * 0.5).lerp(WHITE, snow * 0.66);
        return 1;
      case 'stone':
        out.copy(STONE).lerp(RED_STONE, red * 0.9).lerp(SAND_STONE, desert * 0.9).lerp(MOSS_STONE, jungle * 0.75).lerp(GRANITE, savanna * 0.85).lerp(CANYON_STONE[this.world.terrain.lands.look(route).canyon], canyon * 0.92).multiplyScalar(p.kind === 'ring' ? p.tint : shade).lerp(WHITE, snow * (p.kind === 'mesa' ? 0.45 : 0.7));
        return 1;
      case 'hay':
        out.copy(HAY).multiplyScalar(shade).lerp(WHITE, snow * 0.7);
        return 1;
      case 'mushroom':
        out.setScalar(shade);
        return Math.max(0.001, mix.autumn + mix.summer * 0.7);
      case 'bush':
        out.copy(BUSH.summer).lerp(BUSH.spring, spring).lerp(BUSH.autumn, autumn).lerp(DROUGHT, touch.heat * 0.5).lerp(DRAB, touch.bare * 0.6).lerp(SAGE, (red + desert) * 0.6).lerp(LUSH, jungle * 0.75).lerp(DROUGHT, savanna * 0.6 * (1 - touch.rains)).multiplyScalar(shade).lerp(WHITE, snow * 0.75);
        return 1;
      case 'ivy': {
        // Wild vine: green, then the colour of wine, and in winter only walls are left.
        out.copy(LEAF.summer).lerp(LEAF.spring, spring).lerp(VINE[p.tint < 0.5 ? 0 : 1], autumn).multiplyScalar(shade);
        return Math.max(0.001, 1 - clamp((Math.max(mix.winter, touch.bare) * 1.8 - p.tint) / 0.5, 0, 1));
      }
      case 'berry':
        // Blossom in spring, berries from summer until the birds finish them in winter.
        out.copy(BERRY).multiplyScalar(shade).lerp(BLOSSOM, spring);
        return Math.max(0.001, 1 - 0.9 * snow);
      case 'wall':
      case 'log':
      case 'trim':
      case 'case':
      case 'plaster':
      case 'faded':
        out.copy(PAINTS[role]![Math.floor(pick * PAINTS[role]!.length)]).multiplyScalar(lerp(0.94, 1.06, p.tint)).lerp(WHITE, snow * 0.12);
        return 1;
      case 'roof':
        out.copy(PAINTS.roof![Math.floor(pick * PAINTS.roof!.length)]).multiplyScalar(shade).lerp(WHITE, snow * 0.55);
        return 1;
      case 'snow':
        out.copy(WHITE);
        return Math.max(0.001, snow);
      case 'garland':
        out.setScalar(1);
        return mix.winter > 0.5 || p.kind === 'festoon' ? 1 : 0.001;
      case 'cloth':
        out.setScalar(1);
        return snow > 0.3 ? 0.001 : 1;
      case 'crop':
        out.copy(BUSH.spring).lerp(LEAF.oak, clamp(mix.summer * 0.8, 0, 1)).lerp(LEAF.autumn[0], autumn * 0.5).multiplyScalar(shade);
        return Math.max(0.001, clamp(mix.summer + mix.autumn * 0.85 + mix.spring * 0.55, 0, 1) * (1 - snow));
      case 'pumpkin':
        out.copy(PUMPKIN).multiplyScalar(shade);
        return Math.max(0.001, mix.autumn);
      case 'bloom':
        out.setScalar(shade).lerp(FADED, autumn);
        return Math.max(0.001, (1 - snow) * (1 - 0.45 * spring));
      case 'leaf': {
        const oak = p.kind === 'oak';
        const own = FOLIAGE[p.kind];
        const turn = Math.floor(p.tint * 7.99) % 2;
        const color = own ? own.autumn[turn] : LEAF.autumn[(oak ? 1 : 0) + turn];
        out.copy(own ? own.summer : oak ? LEAF.oak : LEAF.summer).lerp(LEAF.spring, spring).lerp(color, autumn).multiplyScalar(shade);
        if (p.kind === 'apple') out.lerp(BLOSSOM, spring * 0.8).multiplyScalar(1 + spring * 0.25);
        // Whole trees in flower stand among green ones.
        if (touch.bloom > 0 && p.tint < 0.62 && p.kind !== 'larch' && p.kind !== 'willow') out.lerp(PETALS[Math.floor(p.tint * 30) % 3], touch.bloom * 0.85);
        out.lerp(DROUGHT, touch.heat * 0.5).lerp(SAGE, red * 0.55).lerp(LUSH, touch.rains * 0.35);
        if (EVERGREEN.has(p.kind)) return 1;
        const bare = clamp((Math.max(mix.winter, touch.bare) * 1.8 - p.tint) / 0.5, 0, 1);
        // From afar a bare crown is a grey-brown haze of twigs, not empty air.
        if (far) out.lerp(TWIGS, bare);
        return Math.max(0.001, 1 - bare * (far ? 0.2 : 1));
      }
    }
  }

  private propMatrix(p: Prop, base: Vector3, size = 1): Matrix4 {
    this.q.setFromEuler(this.e.set(0, p.turn, 0));
    if (p.fall) {
      const turn = p.fallTurn ?? 0;
      this.sc.set(Math.cos(turn), 0, -Math.sin(turn));
      this.q.premultiply(this.q2.setFromAxisAngle(this.sc, p.fall * 1.45));
    }
    this.p.set(p.x - base.x, p.y - 0.06, p.z - base.z);
    return this.m.compose(this.p, this.q, this.sc.setScalar(p.scale * size));
  }

  /** Posts and signs that were just hit fall away from the car. */
  private knockOver(x: number, z: number, dt: number) {
    for (const o of this.world.obstacles(x, z) as readonly Prop[]) {
      if (o.broken && o.fall === undefined) {
        o.fall = 0.01;
        o.fallTurn = Math.atan2(o.x - x, o.z - z);
        this.falling.push(o);
      }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const p = this.falling[i];
      p.fall = Math.min(1, (p.fall ?? 0) + dt * (1.5 + 6 * (p.fall ?? 0)));
      for (const part of this.kinds.get(p.kind) ?? []) {
        const slot = part.slots.get(p);
        if (slot === undefined) continue;
        part.mesh.setMatrixAt(slot, this.propMatrix(p, part.base));
        part.mesh.instanceMatrix.addUpdateRange(slot * 16, 16);
        part.mesh.instanceMatrix.needsUpdate = true;
      }
      if (p.fall >= 1) this.falling.splice(i, 1);
    }
  }

  dispose() {
    for (const p of this.parts) {
      p.geometry.dispose();
      p.mesh.dispose();
    }
    for (const w of this.wires.values()) w.geometry.dispose();
    this.wireLook.dispose();
    this.windows.dispose();
    this.lights.dispose();
    this.bone.dispose();
    this.root.removeFromParent();
  }
}
