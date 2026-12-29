import { BufferAttribute, BufferGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshLambertMaterial, type Material } from 'three';
import { clamp, hashInts, lerp, mulberry32, smoothstep, type Rng } from '../core/rng';
import type { RoadState } from '../world/climate';
import { DECK, HEAD, LEDGE_HIGH, RIVER, Crossings, type Bridge, type Ledge, type Veil } from '../world/crossings';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import type { Task } from './builder';
import { still } from './roadDetail';
import { bar, blob, box, cone, cyl, merge, paint } from './shapes';
import { waterMaterial } from './water';

type V3 = [number, number, number];
type Place = Bridge | Ledge | Veil;
/** From metres along the road, metres to its left and a height to a point of the model. */
type Frame = (s: number, u: number, y: number) => V3;

/** How far away they are drawn, metres along the road. */
const SIGHT = 760;
const WOOD = [0x9a7850, 0x8b6b45, 0xa8875c, 0x7d6040, 0xb09468];
const ROPE = 0xb9a27a;
const FLAGS = [0x2f7fe0, 0xf4f0e4, 0xd8402f, 0x4aa04a, 0xf2b52c];
const STEEL = 0xc24a30;
const STEEL_DARK = 0x97402b;
const STONE = [0xa39d90, 0x928c80, 0xb0aa9c, 0x857f74];
const SNOW = 0xf4f9fc;
const ICE = [0xf0f9fc, 0xd9eff6, 0xbde2ee, 0x9fd3e4];
/** Milliseconds of a frame that building them may take. */
const PATIENCE = 1.2;

/** Falling water: strands that run down a sheet. What is not water is not drawn at all, so nothing has to be blended. */
function fallMaterial(): MeshLambertMaterial {
  return weave(new MeshLambertMaterial({ color: 0xffffff, side: DoubleSide }), {
    key: 'fall',
    bright: true,
    upright: true,
    // flow: metres across, metres down, and how near the edge of the sheet (1 = there is none left).
    vertexHead: 'attribute vec3 flow; varying vec3 vFlow;',
    vertexBody: 'vFlow = flow;',
    fragmentHead: 'varying vec3 vFlow;',
    fragmentColor: /* glsl */ `
      float strand = airNoise(vec2(vFlow.x * 2.3, vFlow.y * 0.2 - uTime * 2.3)) * 0.62 + airNoise(vec2(vFlow.x * 5.1 + 7.0, vFlow.y * 0.42 - uTime * 3.7)) * 0.38;
      float body = airNoise(vec2(vFlow.x * 0.8 + 3.0, vFlow.y * 0.06 - uTime * 0.7));
      float water = strand * 0.62 + body * 0.5 - vFlow.z * 0.75;
      // Right in front of the eyes it opens, so that the road can be seen through it.
      if (water < 0.36 + 0.2 * smoothstep(15.0, 4.0, length(vAirView))) discard;
      diffuseColor.rgb = mix(vec3(0.13, 0.36, 0.5), vec3(0.74, 0.88, 1.0), smoothstep(0.36, 0.72, strand + 0.1 * step(0.6, body)));`,
  });
}

/** Foam where water lands: balls that swell and sink, every one in its own time. */
function foamMaterial(): MeshLambertMaterial {
  return weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    key: 'foam',
    bright: true,
    vertexHead: 'attribute vec4 puff;',
    vertexBody: 'float swell = 0.5 + 0.5 * sin(uTime * 5.0 + puff.w); transformed = puff.xyz + (transformed - puff.xyz) * (0.45 + 0.75 * swell) + vec3(0.0, swell * 0.35, 0.0);',
  });
}

/** Bridges with their rivers, cliffs that lean over the road, and everything that falls from them. */
export class CrossingView {
  readonly root = new Group();
  private readonly shown = new Map<Place, Group>();
  private readonly hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), { key: 'crossing' });
  private readonly fall = fallMaterial();
  private readonly foam = foamMaterial();
  private readonly water = waterMaterial();
  private readonly ice = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x4a7f94, emissiveIntensity: 0.22 }), { key: 'icefall', bright: true });
  /** Lanterns on the ropes, and the red lights that tell aeroplanes about the pylons. */
  private readonly lantern = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x8a7a58, emissive: 0xffb04a, emissiveIntensity: 0 }), { key: 'lantern', bright: true });
  private readonly beacon = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x7a2a22, emissive: 0xff2a18, emissiveIntensity: 0 }), { key: 'lantern', bright: true });
  private askedAt = Infinity;
  /** Those that are still to be built, the nearest last, and the one in hand. */
  private readonly missing: Place[] = [];
  private active: { place: Place; task: Task; group: Group } | null = null;
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };

  constructor(private readonly world: World) {}

  /** budget = milliseconds of building allowed in this frame; dark = 0 by day, 1 at night. */
  update(z: number, budget: number, dark: number) {
    const { crossings } = this.world.terrain;
    if (!crossings) return;
    this.lantern.emissiveIntensity = clamp(dark * 2.6 - 0.5, 0, 2);
    this.beacon.emissiveIntensity = clamp(dark * 3 - 0.6, 0, 2.2);
    if (Math.abs(z - this.askedAt) >= 24) {
      this.askedAt = z;
      this.plan(this.world.routeAt(z), crossings);
    }
    const start = performance.now();
    while (this.active || this.missing.length) {
      if (!this.active) {
        const place = this.missing.pop()!;
        const group = new Group();
        this.active = { place, group, task: this.build(place, group) };
      }
      if (this.active.task.next().done) {
        this.root.add(this.active.group);
        this.shown.set(this.active.place, this.active.group);
        this.active = null;
      }
      if (performance.now() - start >= Math.min(budget, PATIENCE) && budget !== Infinity) return;
    }
  }

  private plan(s: number, crossings: Crossings) {
    const [a, b] = [Math.max(0, s - SIGHT * 0.6), s + SIGHT];
    const wanted = new Map<string, Place>();
    for (const it of crossings.bridgesBetween(a, b)) wanted.set(nameOf(it), it);
    for (const it of crossings.ledgesBetween(a, b)) wanted.set(nameOf(it), it);
    for (const it of crossings.veilsBetween(a, b)) wanted.set(nameOf(it), it);
    for (const [place, group] of this.shown) if (!wanted.has(nameOf(place))) this.drop(place, group);
    for (const place of this.shown.keys()) wanted.delete(nameOf(place));
    if (this.active) wanted.delete(nameOf(this.active.place));
    const far = (p: Place) => Math.abs((p.kind === 'veil' ? p.s : p.from) - s);
    this.missing.length = 0;
    this.missing.push(...[...wanted.values()].sort((p, q) => far(q) - far(p)));
  }

  private drop(place: Place, group: Group) {
    for (const o of group.children as Mesh[]) o.geometry.dispose();
    this.root.remove(group);
    this.shown.delete(place);
  }

  /** Joins the parts of something large, a handful at a time. */
  private *join(parts: Generator<BufferGeometry[]>): Generator<void, BufferGeometry> {
    const done: BufferGeometry[] = [];
    for (const some of parts) {
      if (some.length) done.push(merge(some));
      yield;
    }
    return merge(done);
  }

  private *build(place: Place, group: Group): Task {
    const { road } = this.world.terrain;
    const at = place.kind === 'veil' ? place.s : (place.from + place.to) / 2;
    const [ox, oy, oz] = [road.at(road.x, at), road.at(road.y, at), road.at(road.z, at)];
    const frame: Frame = (s, u, y) => {
      const h = road.at(road.heading, s);
      return [road.at(road.x, s) + Math.cos(h) * u - ox, y - oy, road.at(road.z, s) - Math.sin(h) * u - oz];
    };
    group.position.set(ox, oy, oz);
    const add = (geometry: BufferGeometry, material: Material, shadow = false) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = shadow;
      // Thin ice would only throw stripes on itself.
      mesh.receiveShadow = shadow && material !== this.ice;
      still(mesh);
      group.add(mesh);
    };
    const rng = mulberry32(hashInts(this.world.seed, 661, Math.round(at)));
    const frost = this.world.frozen(oz);
    if (place.kind === 'bridge') {
      const { snow } = this.world.roadState(at, this.state);
      const rope = place.look === 'rope';
      add(yield* this.join(rope ? this.ropeBridge(place, frame, rng, snow) : this.steelBridge(place, frame, rng, snow)), this.hard, true);
      yield;
      add(this.lamps(place, frame), rope ? this.lantern : this.beacon);
      add(this.river(place, ox, oy, oz), this.water);
      yield;
      add(this.boulders(place, ox, oy, oz, rng), this.hard);
      yield;
      this.source(place, ox, oy, oz, rng, frost, add);
    } else if (place.kind === 'ledge') {
      add(this.rock(place, frame, rng, frost), this.hard, true);
      yield;
      add(this.pool(place, frame), this.water);
      yield;
      if (frost) add(yield* this.join(this.icefall(place, frame, rng)), this.ice, true);
      else {
        add(this.curtain(place, frame), this.fall);
        const u = -place.side * (road.at(road.halfWidth, at) + 3.9);
        add(foamAlong(rng, 44, () => frame(lerp(place.from + 3, place.to - 3, rng()), u + (rng() - 0.5) * 2.4, place.level + 0.1)), this.foam);
      }
    } else {
      const foot = road.at(road.y, place.s - 8);
      const stones: BufferGeometry[] = [];
      const red = this.world.terrain.lands.look(place.s).canyon === 'red';
      const tones = red ? [0xa9583a, 0xb8674a, 0x984e35] : [0x6f6c66, 0x7f7c75, 0x625f5a];
      for (const side of [1, -1]) {
        for (const [ds, u, r] of [[8.4, 6.6, 1.15], [7.2, 7.5, 0.8], [9.7, 7.3, 0.7], [9.4, 6.1, 0.4]]) {
          const [x, y, z] = frame(place.s - ds, side * u, foot + 0.1);
          stones.push(blob(r, x, y, z, 0.8, tones[Math.floor(rng() * 3)], 0));
          if (frost) stones.push(blob(r * 0.95, x, y + r * 0.5, z, 0.55, SNOW, 0));
        }
      }
      add(merge(stones), this.hard, true);
      yield;
      if (frost) add(yield* this.join(this.iceveil(place, frame, rng)), this.ice, true);
      else {
        add(this.veil(place, frame), this.fall);
        add(foamAlong(rng, 26, () => frame(place.s - 8.6 - rng() * 1.6, (rng() < 0.5 ? 1 : -1) * lerp(4.6, 6.6, rng()), foot + 0.05)), this.foam);
      }
    }
  }

  /** Stations every so many metres from one place to another, both included. */
  private static along(from: number, to: number, step: number): number[] {
    const n = Math.max(1, Math.round((to - from) / step));
    return Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n));
  }

  private *ropeBridge(b: Bridge, at: Frame, rng: Rng, snow: number): Generator<BufferGeometry[]> {
    const { road, crossings } = this.world.terrain;
    let out: BufferGeometry[] = [];
    const hw = road.at(road.halfWidth, (b.from + b.to) / 2);
    const deck = (s: number) => crossings!.deck(b, clamp(s, b.from, b.to));
    const wide = hw + DECK - 0.1;
    // Every plank by itself, none of them quite like the next.
    for (let s = b.from - 1.1; s < b.to + 1.1; s += 0.37) {
      if (out.length >= 24) {
        yield out;
        out = [];
      }
      const [x, y, z] = at(s, (rng() - 0.5) * 0.16, deck(s) - 0.045);
      out.push(box(2 * wide - rng() * 0.35, 0.08, 0.32, 0, 0, 0, WOOD[Math.floor(rng() * WOOD.length)]).rotateY(road.at(road.heading, s) + (rng() - 0.5) * 0.02).translate(x, y, z));
    }
    const stations = CrossingView.along(b.from - 1, b.to + 1, 4);
    const q = (s: number) => ((s - b.from) / (b.to - b.from)) * 2 - 1;
    const rope = (s: number) => deck(s) + 1.55 + 5.5 * q(s) ** 2;
    if (snow > 0.3) out.push(...this.trodden(b, at, rng, wide - 0.12));
    yield out;
    out = [];
    // Dark under the gaps: without it the shadow of the bridge is hatched.
    for (let i = 0; i < stations.length - 1; i++) {
      const [s0, s1] = [stations[i], stations[i + 1]];
      const w = wide - 0.2;
      out.push(sheet([at(s0, w, deck(s0) - 0.11), at(s0, -w, deck(s0) - 0.11), at(s1, -w, deck(s1) - 0.11), at(s1, w, deck(s1) - 0.11)], 0x3a2a1c));
    }
    for (const side of [1, -1]) {
      const u = side * (hw + DECK + 0.12);
      for (let i = 0; i < stations.length - 1; i++) {
        const [s0, s1] = [stations[i], stations[i + 1]];
        out.push(bar(at(s0, side * hw * 0.62, deck(s0) - 0.2), at(s1, side * hw * 0.62, deck(s1) - 0.2), 0.13, 0x6a4f33));
        for (const y of [0.5, 1.02]) out.push(bar(at(s0, u, deck(s0) + y), at(s1, u, deck(s1) + y), 0.035, ROPE));
        out.push(bar(at(s0, u, deck(s0) - 0.15), at(s0, u, deck(s0) + 1.12), 0.06, 0x7d6040));
        if (snow > 0.3) out.push(blob(0.1, ...at(s0, u, deck(s0) + 1.15), 0.7, SNOW, 0));
      }
      yield out;
      out = [];
      const cable = CrossingView.along(b.from - 0.6, b.to + 0.6, 2.1);
      for (let i = 0; i < cable.length; i++) {
        const s = cable[i];
        if (out.length >= 30) {
          yield out;
          out = [];
        }
        if (i + 1 < cable.length) out.push(bar(at(s, u, rope(s)), at(cable[i + 1], u, rope(cable[i + 1])), 0.075, ROPE));
        out.push(bar(at(s, u, deck(s)), at(s, u, rope(s)), 0.022, 0xa08a64));
        // Little flags that somebody hangs up again every spring.
        for (const k of [0.25, 0.75]) {
          const f = s + k * 2.1;
          if (f > b.to || rng() < 0.12) continue;
          const y = rope(f) - 0.06;
          out.push(sheet([at(f - 0.2, u, y), at(f + 0.2, u, y), at(f + 0.16, u + (rng() - 0.5) * 0.3, y - 0.44), at(f - 0.18, u + (rng() - 0.5) * 0.3, y - 0.44)], FLAGS[(i * 2 + (k > 0.5 ? 1 : 0)) % 5]));
        }
      }
      for (const [end, way] of [[b.from - 0.8, -1], [b.to + 0.8, 1]] as const) {
        const [foot, top] = [deck(end), rope(end)];
        out.push(bar(at(end, u + side * 0.55, foot - 3), at(end, u, top + 0.5), 0.23, 0x74583a));
        out.push(bar(at(end + way * 1.5, u + side * 0.5, foot - 1), at(end, u, top - 0.6), 0.14, 0x6a4f33));
        // The rope goes on into the ground behind a heap of stones.
        out.push(bar(at(end, u, top), at(end + way * 9, u + side * 1.5, road.at(road.y, end + way * 9) - 0.3), 0.075, ROPE));
        const [x, y, z] = at(end + way * 9, u + side * 1.6, road.at(road.y, end + way * 9));
        for (const [dx, dz, r] of [[0, 0, 0.9], [0.9, 0.5, 0.6], [-0.7, 0.6, 0.55]]) out.push(blob(r, x + dx, y + 0.15, z + dz, 0.75, STONE[Math.floor(rng() * 4)], 0));
      }
    }
    for (const end of [b.from - 0.8, b.to + 0.8]) {
      yield out;
      out = [];
      const w = hw + DECK + 0.9;
      if (snow > 0.3) out.push(bar(at(end, w - 0.1, rope(end) + 0.27), at(end, 0.1 - w, rope(end) + 0.27), 0.13, SNOW));
      for (const [y, r] of [[rope(end) + 0.1, 0.19], [rope(end) - 1.5, 0.13]]) out.push(bar(at(end, w, y), at(end, -w, y), r, 0x74583a));
      // A board of three planks.
      for (const k of [0, 1, 2]) out.push(box(2.1 - (k % 2) * 0.12, 0.27, 0.07, 0, 0, 0, [0x6e4f30, 0x7a5937, 0x64472b][k]).rotateY(road.at(road.heading, end)).translate(...at(end, 0, rope(end) - 0.5 - k * 0.29)));
      out.push(...this.abutment(b, end, at, rng, 0));
    }
    yield out;
  }

  private *steelBridge(b: Bridge, at: Frame, rng: Rng, snow: number): Generator<BufferGeometry[]> {
    const { road, crossings } = this.world.terrain;
    let out: BufferGeometry[] = [];
    const hw = road.at(road.halfWidth, (b.from + b.to) / 2);
    const deck = (s: number) => crossings!.deck(b, clamp(s, b.from, b.to));
    const wide = hw + DECK;
    const slabs = CrossingView.along(b.from - 1, b.to + 1, 4);
    for (let i = 0; i < slabs.length - 1; i++) {
      yield out;
      out = [];
      const [s0, s1] = [slabs[i], slabs[i + 1]];
      const [a, c] = [deck(s0), deck(s1)];
      const tone = [0x8d9092, 0x85888a, 0x94979a][Math.floor(rng() * 3)];
      out.push(sheet([at(s0, wide, a), at(s0, -wide, a), at(s1, -wide, c), at(s1, wide, c)], tone));
      // Expansion joints, a hand wide. Their places are known to Crossings.joints(), so that one hears them too.
      if (i % 4 === 2) out.push(sheet([at(s0, wide, a + 0.015), at(s0, -wide, a + 0.015), at(s0 + 0.16, -wide, a + 0.015), at(s0 + 0.16, wide, a + 0.015)], 0x4c4a48));
      for (const side of [1, -1]) {
        const u = side * wide;
        out.push(sheet([at(s0, u, a + 0.02), at(s1, u, c + 0.02), at(s1, u, c - 0.5), at(s0, u, a - 0.5)], STEEL));
        // A truss carries the deck: a chord below, and diagonals.
        out.push(bar(at(s0, u * 0.96, a - 2.3), at(s1, u * 0.96, c - 2.3), 0.13, STEEL_DARK), bar(at(s0, u * 0.96, i % 2 ? a - 2.3 : a - 0.4), at(s1, u * 0.96, i % 2 ? c - 0.4 : c - 2.3), 0.09, STEEL));
        for (const y of [0.48, 0.98]) out.push(bar(at(s0, u + side * 0.08, a + y), at(s1, u + side * 0.08, c + y), 0.05, y > 0.6 ? 0xd9d3c4 : STEEL));
        for (const s of [s0, (s0 + s1) / 2]) out.push(bar(at(s, u + side * 0.08, deck(s) - 0.1), at(s, u + side * 0.08, deck(s) + 1.02), 0.06, STEEL));
      }
      out.push(bar(at(s0, wide, a - 2.3), at(s0, -wide, a - 2.3), 0.09, STEEL_DARK));
      // The middle line, worn like everywhere.
      if (rng() < 0.8) out.push(sheet([at(s0 + 0.3, 0.075, a + 0.012), at(s0 + 0.3, -0.075, a + 0.012), at(s0 + 2.3, -0.075, deck(s0 + 2.3) + 0.012), at(s0 + 2.3, 0.075, deck(s0 + 2.3) + 0.012)], 0xcfcabb));
    }
    if (snow > 0.3) out.push(...this.trodden(b, at, rng, wide - 0.05));
    yield out;
    out = [];
    const long = b.to - b.from;
    const [p0, p1] = [b.from + long * 0.13, b.to - long * 0.13];
    const high = 9 + long * 0.075;
    const u = wide + 0.75;
    const cable = (s: number) => {
      const q = ((s - p0) / (p1 - p0)) * 2 - 1;
      return deck(s) + 1.5 + (high - 1.5) * q * q;
    };
    for (const p of [p0, p1]) {
      for (const side of [1, -1]) {
        // Pylons stand on the rock below the deck.
        const foot = deck(p) - 13;
        out.push(bar(at(p, side * (u + 1.1), foot), at(p, side * u, deck(p) + high + 0.8), 0.42, STEEL));
        out.push(box(1.1, 0.5, 1.1, 0, 0, 0, STEEL_DARK).translate(...at(p, side * u, deck(p) + high + 0.9)));
        if (snow > 0.3) out.push(blob(0.62, ...at(p, side * u, deck(p) + high + 1.18), 0.3, SNOW, 0));
      }
      for (const [y, r] of [[high + 0.2, 0.3], [high - 2.6, 0.2], [-1.2, 0.3]]) out.push(bar(at(p, u, deck(p) + y), at(p, -u, deck(p) + y), r, STEEL));
      for (const side of [1, -1]) out.push(bar(at(p, side * u, deck(p) + high), at(p, 0, deck(p) + high - 2.6), 0.12, STEEL_DARK));
    }
    for (const side of [1, -1]) {
      const span = CrossingView.along(p0, p1, 4);
      yield out;
      out = [];
      for (let i = 0; i < span.length; i++) {
        if (i + 1 < span.length) out.push(bar(at(span[i], side * u, cable(span[i])), at(span[i + 1], side * u, cable(span[i + 1])), 0.13, STEEL_DARK));
        if (i && i + 1 < span.length) out.push(bar(at(span[i], side * u, deck(span[i]) - 0.2), at(span[i], side * u, cable(span[i])), 0.035, 0x5b3a30));
      }
      for (const [p, end, way] of [[p0, b.from - 15, -1], [p1, b.to + 15, 1]] as const) {
        const ground = road.at(road.y, end) + 0.2;
        const [top, low] = [deck(p) + high, ground];
        out.push(bar(at(p, side * u, top), at(end, side * (u + 0.6), low), 0.13, STEEL_DARK));
        for (let s = p + way * 4; Math.abs(s - p) < Math.abs(end - p) - 16 + 0.1; s += way * 4) out.push(bar(at(s, side * u, deck(s) - 0.2), at(s, side * u, lerp(top, low, (s - p) / (end - p))), 0.035, 0x5b3a30));
        const [x, y, z] = at(end, side * (u + 0.7), ground);
        out.push(box(1.7, 2, 2.6, 0, 0.2, 0, 0x9d9a90).rotateY(road.at(road.heading, end)).translate(x, y, z));
      }
    }
    for (const end of [b.from - 0.6, b.to + 0.6]) {
      yield out;
      out = this.abutment(b, end, at, rng, 1);
    }
    yield out;
  }

  /** Snow on a deck: the wheels have kept two tracks free. */
  private trodden(b: Bridge, at: Frame, rng: Rng, wide: number): BufferGeometry[] {
    const { crossings } = this.world.terrain;
    const stations = CrossingView.along(b.from - 1, b.to + 1, 2.4);
    const out: BufferGeometry[] = [];
    for (const [from, to] of [[wide, 1.35], [0.5, -0.5], [-1.35, -wide]]) {
      const rims = stations.map((s) => {
        const y = crossings!.deck(b, clamp(s, b.from, b.to)) + 0.035;
        // Only the edges beside the tracks are ragged.
        const rag = (v: number) => v + (Math.abs(v) < wide ? (rng() - 0.5) * 0.22 : 0);
        return [at(s, rag(from), y), at(s, rag(to), y)] as const;
      });
      for (let i = 1; i < rims.length; i++) out.push(sheet([rims[i - 1][0], rims[i - 1][1], rims[i][1], rims[i][0]], i % 3 ? SNOW : 0xe6eff5));
    }
    return out;
  }

  /** What shines at night. */
  private lamps(b: Bridge, at: Frame): BufferGeometry {
    const { road, crossings } = this.world.terrain;
    const hw = road.at(road.halfWidth, (b.from + b.to) / 2);
    const deck = (s: number) => crossings!.deck(b, clamp(s, b.from, b.to));
    const out: BufferGeometry[] = [];
    if (b.look === 'rope') {
      for (const end of [b.from - 0.8, b.to + 0.8]) for (const side of [1, -1]) out.push(box(0.3, 0.42, 0.3, 0, 0, 0, 0xffffff).translate(...at(end, side * (hw + DECK - 0.35), deck(end) + 4.9)));
      return merge(out);
    }
    const long = b.to - b.from;
    for (const p of [b.from + long * 0.13, b.to - long * 0.13]) for (const side of [1, -1]) out.push(paint(new IcosahedronGeometry(0.34, 1).translate(...at(p, side * (hw + DECK + 0.75), deck(p) + 9 + long * 0.075 + 1.5)), 0xffffff));
    return merge(out);
  }

  /** The end of a bridge rests on a wall of stone or concrete that hides where the road is cut off. */
  private abutment(b: Bridge, end: number, at: Frame, rng: Rng, smooth: number): BufferGeometry[] {
    const { road, crossings } = this.world.terrain;
    const out: BufferGeometry[] = [];
    const h = road.at(road.heading, end);
    const hw = road.at(road.halfWidth, end);
    const top = crossings!.deck(b, clamp(end, b.from, b.to));
    for (let row = 0; row < 5; row++) {
      for (let u = -(hw + 2.4) + (row % 2) * 0.9; u < hw + 2.5; u += 1.8) {
        const [x, y, z] = at(end, u, top - 0.62 - row * 1.05);
        out.push(box(1.72, 1.0, 2.1 + rng() * 0.3, 0, 0, 0, smooth ? [0xaaa08e, 0xa09684][row % 2] : STONE[Math.floor(rng() * 4)]).rotateY(h).translate(x, y, z));
      }
    }
    return out;
  }

  /** The river falls into the gorge over the wall at its end. */
  private source(b: Bridge, ox: number, oy: number, oz: number, rng: Rng, frost: boolean, add: (g: BufferGeometry, m: Material, shadow?: boolean) => void) {
    const side = b.source ? 1 : -1;
    const reach = b.reach[b.source];
    const rows = 9;
    const spot = (t: number, across: number, out: V3): V3 => {
      const along = Crossings.across(b, 0, t * side) * -1 + across;
      out[0] = b.x + b.ax * along + b.az * t * side;
      out[2] = b.z + b.az * along - b.ax * t * side;
      return out;
    };
    // It keeps in front of the rock: every row takes its height from the ground a little further back.
    const row = (i: number, k: number, loose = 0): V3 => {
      const t = reach + 3 - (k / (rows - 1)) * (HEAD + 4.5);
      const wide = lerp(3, 4.6, k / (rows - 1)) * (i * 2 - 1);
      const back = spot(t + 2.4, wide, [0, 0, 0]);
      const y = Math.max(b.level, this.world.height(back[0], back[2]) + 0.45);
      const p = spot(t + loose, wide, [0, 0, 0]);
      return [p[0] - ox, y + loose * 0.4 - oy, p[2] - oz];
    };
    if (frost) return add(merge(this.crust(7, rows, rng, (i, k, loose) => row(i + (i % 1 ? 0 : loose * 0.35), k, loose * 1.6), 0.9)), this.ice);
    add(flow(8, rows, (i, k) => ({ at: row(i / 8, k), across: i * 1.1 + 80, edge: smoothstep(0.7, 1, Math.abs(i / 4 - 1)) })), this.fall);
    add(foamAlong(rng, 16, () => {
      const p = spot(reach - HEAD - 2 - rng() * 2, (rng() - 0.5) * 9, [0, 0, 0]);
      return [p[0] - ox, b.level - oy, p[2] - oz];
    }), this.foam);
  }

  /** Stones in the river and at the foot of the cliffs. */
  private boulders(b: Bridge, ox: number, oy: number, oz: number, rng: Rng): BufferGeometry {
    const red = this.world.terrain.lands.at(b.from) === 'red';
    const tones = red ? [0xb5694a, 0xa35a3e, 0xc27a58] : STONE;
    const half = (b.to - b.from) / 2;
    const out: BufferGeometry[] = [];
    for (let n = 0; n < 90; n++) {
      const t = lerp(-Math.min(130, b.reach[0] - 40), Math.min(130, b.reach[1] - 40), rng());
      const wet = rng() < 0.4;
      const a = (rng() < 0.5 ? 1 : -1) * (wet ? RIVER * (0.35 + rng() * 0.8) : half - 5 - rng() * 7);
      const along = a + 11 * Math.sin(t / 47 + b.phase) * smoothstep(16, 75, Math.abs(t));
      const r = wet ? 0.5 + rng() * 0.9 : 0.8 + rng() ** 2 * 2.4;
      out.push(blob(r, b.x + b.ax * along + b.az * t - ox, b.level + (wet ? 0 : 2.2) - oy, b.z + b.az * along - b.ax * t - oz, 0.75, tones[Math.floor(rng() * tones.length)], 0));
    }
    return merge(out);
  }

  private river(b: Bridge, ox: number, oy: number, oz: number): BufferGeometry {
    const pos: number[] = [];
    const shore: number[] = [];
    const index: number[] = [];
    const frost = this.world.frozen(b.z) ? 1 : 0;
    const columns = [-1.16, -0.7, 0, 0.7, 1.16];
    // Up to the foot of the fall, and at the other end as far as there is a bed.
    const [t0, t1] = [-b.reach[0] + (b.source ? 34 : HEAD - 1), b.reach[1] - (b.source ? HEAD - 1 : 34)];
    const steps = Math.round((t1 - t0) / 6);
    for (let i = 0; i <= steps; i++) {
      const t = lerp(t0, t1, i / steps);
      const bend = 11 * Math.sin(t / 47 + b.phase) * smoothstep(16, 75, Math.abs(t));
      columns.forEach((c, k) => {
        const along = bend + c * RIVER;
        pos.push(b.x + b.ax * along + b.az * t - ox, b.level - oy, b.z + b.az * along - b.ax * t - oz);
        shore.push(Math.abs(c) * 0.86, frost);
        if (i > 0 && k > 0) {
          const n = i * columns.length + k;
          const p = n - columns.length;
          index.push(p - 1, n - 1, p, p, n - 1, n);
        }
      });
    }
    return surface(pos, shore, index);
  }

  /** The cliff over the road: a shell of rough stone, open towards the pool. */
  private rock(l: Ledge, at: Frame, rng: Rng, frost: boolean): BufferGeometry {
    const { road } = this.world.terrain;
    const red = this.world.terrain.lands.at(l.from) === 'red';
    const tones = red ? [0xc06c46, 0xa9583a, 0xcd8057, 0x984e35] : [0x8f8c84, 0x7f7c75, 0x9e9b92, 0x74716b];
    const colors = [...tones, SNOW];
    const hw = road.at(road.halfWidth, (l.from + l.to) / 2);
    const inner: [number, number][] = [[hw + 2.0, -0.8], [hw + 2.2, 3.4], [hw + 0.9, 6.1], [1.4, 7.7], [-hw * 0.6, 8.1], [-(hw + 2.5), 7.5]];
    const outer: [number, number][] = [[hw + 10, LEDGE_HIGH + 0.3], [hw + 5, LEDGE_HIGH + 1], [2.6, 17.8], [-1.6, 14.2], [-(hw + 1.2), 11], [-(hw + 3), 8.7]];
    const stations = CrossingView.along(l.from - 5, l.to + 5, 3.4);
    const point = (i: number, k: number): V3 => {
      const s = stations[i];
      const ring = k < 6 ? inner[k] : outer[11 - k];
      const r = mulberry32(hashInts(Math.round(l.from), i, k));
      const loose = k === 0 ? 0 : k < 6 ? 0.45 : 0.95;
      // Towards both ends the roof gets lower and shorter.
      const end = smoothstep(0, 1, Math.min(i, stations.length - 1 - i) / 1.6);
      const [v, y] = [ring[0] + (r() - 0.5) * loose + (k > 3 && k < 9 ? (1 - end) * 2.6 : 0), ring[1] + (k < 6 ? (r() - 0.2) : r() - 0.5) * loose - (k > 5 ? (1 - end) * 2.2 : 0)];
      return at(s + (r() - 0.5) * loose, v * l.side, road.at(road.y, s) + y);
    };
    const faces: number[][] = colors.map(() => []);
    const quad = (a: V3, b: V3, c: V3, d: V3) => {
      const tone = Math.floor(rng() * tones.length);
      // Snow lies on whatever looks up.
      const list = faces[frost && l.side * upward(a, b, c) > 0.45 ? 4 : tone];
      if (l.side > 0) list.push(...a, ...b, ...c, ...a, ...c, ...d);
      else list.push(...a, ...c, ...b, ...a, ...d, ...c);
    };
    for (let i = 0; i < stations.length - 1; i++) for (let k = 0; k < 11; k++) quad(point(i, k), point(i + 1, k), point(i + 1, k + 1), point(i, k + 1));
    for (const [i, turned] of [[0, false], [stations.length - 1, true]] as const) {
      for (let k = 0; k < 5; k++) {
        const p: [V3, V3, V3, V3] = [point(i, k), point(i, k + 1), point(i, 10 - k), point(i, 11 - k)];
        if (turned) quad(p[3], p[2], p[1], p[0]);
        else quad(...p);
      }
    }
    const parts = faces.filter((list) => list.length).map((list) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(list), 3));
      g.computeVertexNormals();
      return paint(g, colors[faces.indexOf(list)]);
    });
    // A low wall of stones keeps cars out of the pool.
    for (let s = l.from - 3; s < l.to + 3; s += 1.15) {
      const [x, y, z] = at(s, -l.side * (hw + 1.35), road.at(road.y, s) + 0.18);
      parts.push(blob(0.5 + rng() * 0.18, x, y, z, 0.85, tones[Math.floor(rng() * 4)], 0));
      if (frost) parts.push(blob(0.42, x, y + 0.27, z, 0.5, SNOW, 0));
    }
    // Blocks that lie in the pool.
    for (let n = 0; n < 7; n++) {
      const [x, y, z] = at(lerp(l.from, l.to, rng()), -l.side * (hw + 6 + rng() * 12), l.level - 0.1);
      parts.push(blob(0.7 + rng() * 1.1, x, y, z, 0.8, tones[Math.floor(rng() * 4)], 0));
    }
    return merge(parts);
  }

  private pool(l: Ledge, at: Frame): BufferGeometry {
    const { road } = this.world.terrain;
    const mid = (l.from + l.to) / 2;
    const hw = road.at(road.halfWidth, mid);
    const pos: number[] = [];
    const shore: number[] = [];
    const index: number[] = [];
    const frost = this.world.frozen(road.at(road.z, mid)) ? 1 : 0;
    const around = 40;
    [0, 0.45, 0.75, 0.92, 1.0, 1.08].forEach((q, r) => {
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        pos.push(...at(mid + Math.cos(a) * q * ((l.to - l.from) / 2 + 7), -l.side * (hw + 13 + Math.sin(a) * q * 11.6), l.level));
        shore.push(q, frost);
        if (r === 0) continue;
        const [n, m] = [(r - 1) * around + i, (r - 1) * around + ((i + 1) % around)];
        index.push(n, n + around, m, m, n + around, m + around);
      }
    });
    return surface(pos, shore, index);
  }

  /** Runs down the face of the cliff and falls free from its lip. */
  private curtain(l: Ledge, at: Frame): BufferGeometry {
    const { road } = this.world.terrain;
    const hw = road.at(road.halfWidth, (l.from + l.to) / 2);
    const path: [number, number][] = [[hw + 8, LEDGE_HIGH + 1.1], [hw + 4.6, LEDGE_HIGH + 1.4], [2, 18.6], [-2.4, 14.9], [-(hw + 2), 11.6], [-(hw + 3.7), 8.9], [-(hw + 4), 4.5], [-(hw + 4.2), 0]];
    const low = l.level - road.at(road.y, (l.from + l.to) / 2);
    const [a, b] = [l.from + 2, l.to - 2];
    const wide = Math.round((b - a) / 1.6);
    return flow(wide, path.length, (i, k) => {
      const s = lerp(a, b, i / wide);
      // Above it is a stream, it spreads on its way down.
      const narrow = lerp(0.5, 1, smoothstep(0, 5, k));
      const [v, y] = path[k];
      const place = (a + b) / 2 + (s - (a + b) / 2) * narrow;
      return { at: at(place, v * l.side, road.at(road.y, place) + (k === path.length - 1 ? low : y)), across: s, edge: smoothstep(0.78, 1, Math.abs((i / wide) * 2 - 1)) };
    });
  }

  /** The same water in the frost: it has stopped on its way down, in columns and icicles. */
  private *icefall(l: Ledge, at: Frame, rng: Rng): Generator<BufferGeometry[]> {
    const { road } = this.world.terrain;
    const hw = road.at(road.halfWidth, (l.from + l.to) / 2);
    const path: [number, number][] = [[hw + 7, LEDGE_HIGH + 1.0], [hw + 4.4, LEDGE_HIGH + 1.1], [2, 18.1], [-2.2, 14.5], [-(hw + 1.8), 11.2], [-(hw + 3.3), 9]];
    const middle = (l.from + l.to) / 2;
    yield this.crust(Math.round((l.to - l.from) / 1.9), path.length, rng, (i, k, loose) => {
      const s = lerp(l.from + 1.6, l.to - 1.6, i);
      const y = road.at(road.y, s);
      return at(middle + (s - middle) * lerp(0.55, 1, smoothstep(0, 4, k)) + loose * 0.8, (path[k][0] + loose * 0.5) * l.side, y + path[k][1] + 0.25 + (k < path.length - 1 ? loose * 0.7 : -0.3));
    });
    for (let s = l.from + 2.2; s < l.to - 2; s += 0.95 + rng() * 0.55) {
      const y = road.at(road.y, s);
      const out = this.hanging(at(s, -(hw + 3.2 + rng() * 0.6) * l.side, y + 9.3), 9.3 + y - l.level, rng() < 0.6 ? 1 : 0.22 + rng() * 0.45, 0.62, rng);
      if (rng() < 0.6) out.push(...this.hanging(at(s + 0.5, -(hw + 2.3 + rng() * 0.5) * l.side, y + 8.1), 8, 0.1 + rng() * 0.16, 0.3, rng));
      yield out;
    }
  }

  /** The frozen veil leaves a gate between its two outer columns. */
  private *iceveil(v: Veil, at: Frame, rng: Rng): Generator<BufferGeometry[]> {
    const { road } = this.world.terrain;
    const y = road.at(road.y, v.s - 8);
    const path: [number, number][] = [[-4, 26.3], [1.5, 25.9], [4.4, 22.5], [5.2, 17], [5.8, 11.8], [6.2, 9]];
    yield this.crust(8, path.length, rng, (i, k, loose) => at(v.s - path[k][0] - Math.abs(loose) * 0.9, (i * 2 - 1) * lerp(3.8, 7, smoothstep(0, 4, k)) + loose * 0.7, y + path[k][1] + (k < path.length - 1 ? loose : -0.2)));
    for (let u = -6.7; u <= 6.7; u += 0.8 + rng() * 0.35) {
      const outer = Math.abs(u) > 5.7;
      // Over the road the icicles end well above the roof of a car.
      yield this.hanging(at(v.s - 6.2 - rng() * 0.5, u, y + 9.4), 9.4, outer ? 1 : 0.08 + 0.24 * rng() ** 1.5, outer ? 0.85 : 0.5, rng);
    }
  }

  /** Ice that has crept over rock: a sheet of uneven planes, i = 0..1 across, k = row from the top. flat = how level a plane is that snow lies on. */
  private crust(wide: number, rows: number, rng: Rng, point: (i: number, k: number, loose: number) => V3, flat = 0.6): BufferGeometry[] {
    const grid = Array.from({ length: rows }, (_, k) => Array.from({ length: wide + 1 }, (_, i) => point(i / wide, k, rng() - 0.5)));
    const out: BufferGeometry[] = [];
    for (let k = 1; k < rows; k++) {
      for (let i = 1; i <= wide; i++) {
        const [a, b, c, d] = [grid[k - 1][i - 1], grid[k - 1][i], grid[k][i], grid[k][i - 1]];
        // Snow stays on it where it is not too steep.
        const tone = Math.abs(upward(a, b, c)) > flat || rng() < 0.12 ? 0xf6fbfd : ICE[Math.floor(rng() * ICE.length)];
        out.push(sheet([a, b, c, d], tone));
      }
    }
    return out;
  }

  /** One icicle from `top` down, or with share = 1 a whole column that has grown together with the ground. */
  private hanging([x, y, z]: V3, height: number, share: number, r: number, rng: Rng): BufferGeometry[] {
    const tone = () => ICE[Math.floor(rng() ** 1.4 * ICE.length)];
    const thick = r * (0.75 + 0.5 * rng());
    if (share < 1) return [cone(thick, height * share, 0, 0, 0, tone(), 5).rotateX(Math.PI).translate(x, y, z)];
    const waist = thick * (0.35 + 0.3 * rng());
    const at = height * (0.35 + 0.25 * rng());
    return [cyl(thick * 1.25, waist, at, x, y - height, z, tone(), 6), cyl(waist, thick, height - at, x, y - height + at, z, tone(), 6), blob(thick * 1.5, x, y - height + 0.05, z, 0.45, 0xeef9fd, 0)];
  }

  private veil(v: Veil, at: Frame): BufferGeometry {
    const { road } = this.world.terrain;
    const y0 = road.at(road.y, v.s - 8);
    const path: [number, number][] = [[-11, 26.6], [-1, 25.9], [3.6, 25.1], [5.5, 21], [7, 13.5], [8.1, 6.5], [8.5, 0]];
    return flow(12, path.length, (i, k) => {
      const c = (i / 12) * 2 - 1;
      const half = lerp(3.4, 6.4, smoothstep(1, 5, k));
      const [z, y] = path[k];
      return { at: at(v.s - z, c * half, y0 + y), across: c * 6 + 40, edge: smoothstep(0.7, 1, Math.abs(c)) };
    });
  }

  dispose() {
    for (const [place, group] of this.shown) this.drop(place, group);
    // Whatever is half finished has nothing on the graphics card yet.
    this.active = null;
    this.missing.length = 0;
    for (const m of [this.hard, this.fall, this.foam, this.water, this.ice, this.lantern, this.beacon]) m.dispose();
    this.root.removeFromParent();
  }
}

const nameOf = (p: Place) => (p.kind === 'bridge' ? `b${p.from}` : p.kind === 'ledge' ? `l${p.from}` : `v${p.s}`);

/** How much the plane through three corners looks up, -1..1. */
function upward(a: V3, b: V3, c: V3): number {
  const [ax, ay, az, bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  return n[1] / (Math.hypot(...n) || 1);
}

/** A flat piece seen from both sides. */
function sheet([a, b, c, d]: V3[], color: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c]), 3));
  g.computeVertexNormals();
  return paint(g, color);
}

/** A sheet of falling water, wide × long. */
function flow(wide: number, long: number, point: (i: number, k: number) => { at: V3; across: number; edge: number }): BufferGeometry {
  const pos: number[] = [];
  const run: number[] = [];
  const index: number[] = [];
  const down = new Array<number>(wide + 1).fill(0);
  for (let k = 0; k < long; k++) {
    for (let i = 0; i <= wide; i++) {
      const p = point(i, k);
      const n = pos.length;
      if (k > 0) down[i] += Math.hypot(...p.at.map((v, o) => v - pos[n - (wide + 1) * 3 + o]));
      pos.push(...p.at);
      run.push(p.across, down[i], p.edge);
      if (k > 0 && i > 0) {
        const a = k * (wide + 1) + i;
        index.push(a - wide - 2, a - 1, a - wide - 1, a - wide - 1, a - 1, a);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('flow', new BufferAttribute(new Float32Array(run), 3));
  // Water glows with the light of the sky from every side.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

function foamAlong(rng: Rng, count: number, place: () => V3): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let n = 0; n < count; n++) {
    const [x, y, z] = place();
    const g = paint(new IcosahedronGeometry(0.35 + rng() * 0.5, 0).scale(1, 0.7, 1).translate(x, y, z), rng() < 0.7 ? 0xf6fbfd : 0xcfe6ee);
    const puff = new Float32Array(g.attributes.position.count * 4);
    const phase = rng() * 6.28;
    for (let i = 0; i < puff.length; i += 4) puff.set([x, y, z, phase], i);
    g.setAttribute('puff', new BufferAttribute(puff, 4));
    parts.push(g);
  }
  return merge(parts);
}

/** Water that lies still or runs level: seen from above only. */
function surface(pos: number[], shore: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('shore', new BufferAttribute(new Float32Array(shore), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(Math.floor(g.attributes.normal.count / 2)) < 0) {
    g.setIndex([...index].reverse());
    g.computeVertexNormals();
  }
  return g;
}
