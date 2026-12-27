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
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { clamp, lerp, smoothstep } from '../core/rng';
import type { Quality } from '../core/save';
import { groundSnow, type RoadState, type SeasonMix } from '../world/climate';
import { PLOT_FROM } from '../world/land';
import { POLE_STEP, STRETCH, TILE, polesAt, tileKey, type Prop, type PropKind } from '../world/props';
import { newSample, type GroundSample } from '../world/terrain';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import { Grass } from './grass';
import { propParts, type Part, type Role } from './propShapes';

/** How far the land, the things on it and the detailed trees are drawn. */
export const REACHES: Record<Quality, { land: number; props: number; detail: number }> = {
  high: { land: 620, props: 600, detail: 165 },
  medium: { land: 470, props: 440, detail: 105 },
  low: { land: 330, props: 300, detail: 60 },
};
const PROP_DISTANCE = 600;

const hex = (h: number) => new Color(h);
const GRASS: Record<'summer' | 'autumn' | 'spring', Color[]> = {
  summer: [hex(0x6f9438), hex(0xa3a545), hex(0x4c7a33)],
  autumn: [hex(0xa9913f), hex(0xc2933a), hex(0x82783a)],
  spring: [hex(0x7cb73e), hex(0xa2c656), hex(0x529a3c)],
};
const EARTH = hex(0x8a6f4c);
const GRAVEL = hex(0xbba484);
const DIRT = hex(0xa9794c);
const MUD = hex(0x67482f);
const PUDDLE = hex(0x7f97a6);
const FALLEN = hex(0xc9762c);
const SNOW = [hex(0xe9f0f3), hex(0xcfdde8)];
const PACKED_SNOW = hex(0xd9e3ea);
const ICE = hex(0x8fbdd6);

const LEAF = { spring: hex(0xa6d257), summer: hex(0x82ab3f), oak: hex(0x5f8f38), autumn: [hex(0xf0b63a), hex(0xe08a2e), hex(0xcf5228)] };
const NEEDLE = [hex(0x336b41), hex(0x4f8245)];
const PINE = hex(0x47793a);
const HAY = hex(0xe3bd5c);
const SOIL = hex(0x8c6239);
const TWIGS = hex(0x877b78);
const BUSH = { spring: hex(0x8bb14a), summer: hex(0x758f3a), autumn: hex(0xb4722f) };
const STONE = hex(0x928e84);
const WHITE = hex(0xf3f7f9);

/** Cells per tile side by distance, and how far the ground is pushed below the road mesh. */
const LODS = [
  { within: 150, cells: 24, inner: 8, outer: 14, drop: 0.25 },
  { within: 285, cells: 12, inner: 11, outer: 17, drop: 0.4 },
  { within: 440, cells: 6, inner: 16, outer: 20, drop: 0.8 },
  { within: Infinity, cells: 4, inner: 24, outer: 28, drop: 1.4 },
];

/** Offsets across the road mesh, in metres; `edge` ones are measured from the road's half-width. */
const COLUMNS: { u: number; edge?: boolean }[] = [];
{
  const half: { u: number; edge?: boolean }[] = [
    { u: 14.8 },
    { u: 14 },
    { u: 11 },
    { u: 8 },
    { u: 2.4, edge: true },
    { u: 1.4, edge: true },
    { u: 0.12, edge: true },
    { u: -0.12, edge: true },
    { u: 1.5 },
    { u: 0.95 },
    { u: 0.4 },
  ];
  COLUMNS.push(...half, { u: 0 }, ...[...half].reverse().map((c) => ({ ...c, side: -1 })));
}
const CENTER = (COLUMNS.length - 1) / 2;

function gridIndex(columns: number, rows: number, flip: boolean): BufferAttribute {
  const out = new Uint16Array((columns - 1) * (rows - 1) * 6);
  let n = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c;
      const b = a + 1;
      const d = a + columns;
      const e = d + 1;
      out.set(flip ? [a, b, d, b, e, d] : [a, d, b, b, d, e], n);
      n += 6;
    }
  }
  return new BufferAttribute(out, 1);
}

/** How far each kind of thing is drawn; anything not listed is small and disappears early. */
const REACH: Partial<Record<PropKind, number>> = {
  spruce: PROP_DISTANCE, pine: PROP_DISTANCE, birch: PROP_DISTANCE, oak: PROP_DISTANCE, dead: 420,
  house: 610, barn: 610, mill: 610, pole: 480, haystack: 420, tent: 420, banner: 320,
};
const SMALL = 230;

/** Draws the part of the endless world around the car and forgets the rest. */
export class WorldView {
  readonly root = new Group();
  private readonly ground = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  private readonly tiles = new Map<string, { mesh: Mesh; ix: number; iz: number; lod: number }>();
  private readonly stretches = new Map<number, Mesh>();
  private readonly tileIndex = LODS.map((l) => gridIndex(l.cells + 3, l.cells + 3, false));
  private readonly roadIndex = gridIndex(COLUMNS.length, STRETCH + 1, true);
  private readonly parts: (Part & { mesh: InstancedMesh })[] = [];
  readonly grass: Grass;
  private readonly wires = new Map<number, LineSegments>();
  private readonly wireLook = new LineBasicMaterial({ color: 0x2a2f33 });
  private readonly windows = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x2d4450, emissive: 0xffc56b, emissiveIntensity: 0 }), { bright: true, key: 'window' });
  private readonly slots = new Map<Prop, { mesh: InstancedMesh; index: number }>();
  private readonly mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly c2 = new Color();
  private readonly falling: Prop[] = [];
  private reach = REACHES.high;
  private propsDirty = true;
  private propsAge = 0;
  private readonly base = new Vector3();
  private readonly g: GroundSample = newSample();
  private readonly color = new Color();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly e = new Euler();
  private readonly sc = new Vector3();

  constructor(private readonly world: World) {
    const hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    const foliage = weave(new MeshLambertMaterial({ vertexColors: true }), { sway: 'tree', leaf: true });
    for (const part of propParts()) {
      const green = part.role === 'leaf' || part.role === 'needle' || part.role === 'bush';
      const material = part.role === 'window' ? this.windows : green || part.role === 'hay' ? foliage : hard;
      const mesh = this.makeInstances(part.geometry, material, green ? 1024 : 256);
      // Far trees are outside the shadow area anyway.
      mesh.castShadow = part.lod !== 'far' && part.role !== 'window' && part.kind !== 'mushroom';
      mesh.receiveShadow = part.lod !== 'far';
      this.parts.push({ ...part, mesh });
      this.root.add(mesh);
    }
    this.grass = new Grass(world, (x, z, out) => this.wildColor(x, z, 0, out));
    this.root.add(this.grass.root);
  }

  setQuality(quality: Quality) {
    if (this.reach === REACHES[quality] && this.grass.quality === quality) return;
    this.reach = REACHES[quality];
    this.grass.quality = quality;
    this.grass.clear();
    this.propsDirty = true;
  }

  /** 0 = day, 1 = night: lights up the windows. */
  setNight(dark: number) {
    this.windows.emissiveIntensity = clamp(dark * 1.6 - 0.4, 0, 1.2);
  }

  get stats() {
    let props = 0;
    for (const p of this.parts) props += p.mesh.count;
    return { tiles: this.tiles.size, stretches: this.stretches.size, props };
  }

  dispose() {
    for (const t of this.tiles.values()) t.mesh.geometry.dispose();
    for (const m of this.stretches.values()) m.geometry.dispose();
    for (const p of this.parts) {
      p.geometry.dispose();
      p.mesh.dispose();
    }
    for (const w of this.wires.values()) w.geometry.dispose();
    this.grass.dispose();
    this.wireLook.dispose();
    this.windows.dispose();
    this.ground.dispose();
    this.root.removeFromParent();
  }

  /** budget = milliseconds of building allowed this frame; Infinity builds everything at once. */
  update(x: number, z: number, dt: number, budget: number) {
    const start = performance.now();
    const spent = () => performance.now() - start > budget;
    this.dropFar(x, z);
    this.buildRoad(x, z, spent);
    this.grass.update(x, z, spent);
    this.buildTiles(x, z, spent);
    this.propsAge += dt;
    const drifted = Math.abs(x - this.base.x) + Math.abs(z - this.base.z) > 32;
    if ((this.propsDirty || drifted) && (this.propsAge > 0.4 || budget === Infinity)) this.placeProps(x, z);
    this.knockOver(x, z, dt);
  }

  private makeInstances(geometry: BufferGeometry, material: MeshLambertMaterial, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.setColorAt(0, new Color(1, 1, 1));
    return mesh;
  }

  private dropFar(x: number, z: number) {
    const limit = this.reach.land + TILE * 1.5;
    for (const [key, t] of this.tiles) {
      if (Math.hypot((t.ix + 0.5) * TILE - x, (t.iz + 0.5) * TILE - z) > limit) {
        t.mesh.geometry.dispose();
        this.root.remove(t.mesh);
        this.tiles.delete(key);
      }
    }
    const [from, to] = this.stretchRange(z, this.reach.land + 140);
    for (const [k, mesh] of this.stretches) {
      if (k < from || k > to) {
        mesh.geometry.dispose();
        this.root.remove(mesh);
        this.stretches.delete(k);
        const wire = this.wires.get(k);
        if (wire) {
          wire.geometry.dispose();
          this.root.remove(wire);
          this.wires.delete(k);
        }
      }
    }
  }

  private stretchRange(z: number, reach: number): [number, number] {
    const road = this.world.terrain.road;
    road.ensureZ(z + reach + 200);
    return [Math.floor(road.indexAtZ(z - reach) / STRETCH), Math.floor(road.indexAtZ(z + reach) / STRETCH)];
  }

  private buildRoad(x: number, z: number, spent: () => boolean) {
    const road = this.world.terrain.road;
    const [from, to] = this.stretchRange(z, this.reach.land);
    const here = Math.floor(road.indexAtZ(z) / STRETCH);
    // Nearest first, looking forward before back.
    for (let step = 0; step <= Math.max(to - here, here - from); step++) {
      for (const k of step === 0 ? [here] : [here + step, here - step]) {
        if (k < from || k > to || this.stretches.has(k)) continue;
        const i = k * STRETCH + STRETCH / 2;
        if (Math.abs(road.x[Math.min(i, road.x.length - 1)] - x) > this.reach.land + 130) continue;
        const mesh = this.roadMesh(k);
        this.stretches.set(k, mesh);
        this.root.add(mesh);
        this.hangWires(k);
        this.propsDirty = true;
        if (spent()) return;
      }
    }
  }

  private buildTiles(x: number, z: number, spent: () => boolean) {
    const jobs: { ix: number; iz: number; lod: number; d: number }[] = [];
    const R = Math.ceil(this.reach.land / TILE);
    const cx = Math.floor(x / TILE);
    const cz = Math.floor(z / TILE);
    for (let iz = cz - R; iz <= cz + R; iz++) {
      for (let ix = cx - R; ix <= cx + R; ix++) {
        const d = Math.hypot((ix + 0.5) * TILE - x, (iz + 0.5) * TILE - z);
        if (d > this.reach.land + TILE * 0.5) continue;
        const lod = LODS.findIndex((l) => d < l.within);
        const old = this.tiles.get(tileKey(ix, iz));
        // Only refine, or coarsen once clearly further away, so tiles do not flicker at a boundary.
        if (old && (old.lod === lod || (old.lod < lod && d < LODS[old.lod].within + 40))) continue;
        jobs.push({ ix, iz, lod, d: old ? d + 60 : d });
      }
    }
    jobs.sort((a, b) => a.d - b.d);
    for (const job of jobs) {
      if (spent()) return;
      const key = tileKey(job.ix, job.iz);
      const old = this.tiles.get(key);
      const mesh = this.tileMesh(job.ix, job.iz, job.lod);
      if (old) {
        old.mesh.geometry.dispose();
        this.root.remove(old.mesh);
      } else this.propsDirty = true;
      this.tiles.set(key, { mesh, ix: job.ix, iz: job.iz, lod: job.lod });
      this.root.add(mesh);
    }
  }

  private wildColor(x: number, z: number, slope: number, out: Color): Color {
    const t = this.world.terrain;
    const a = clamp(0.35 + t.noise(x / 95, z / 95 + 20) * 0.6, 0, 1);
    const b = clamp(t.noise2(x / 23, z / 23) * 0.5, 0, 1);
    const mix = this.world.climate.mix(this.world.routeAt(z), this.mix);
    // Under the snow lies the autumn ground.
    const autumn = mix.autumn + mix.winter;
    out.setRGB(0, 0, 0);
    for (const [k, w] of [['summer', mix.summer], ['autumn', autumn], ['spring', mix.spring]] as const) {
      if (w <= 0) continue;
      const [g0, g1, g2] = GRASS[k];
      this.c2.copy(g0).lerp(g1, a).lerp(g2, b).multiplyScalar(w);
      out.add(this.c2);
    }
    out.lerp(EARTH, smoothstep(0.42, 0.85, slope));
    const snow = groundSnow(mix.winter, t.noise2, x, z);
    if (snow > 0) out.lerp(this.c2.copy(SNOW[0]).lerp(SNOW[1], clamp(0.3 + b + slope * 0.8, 0, 1)), snow * (1 - 0.5 * smoothstep(0.7, 1.2, slope)));
    return out;
  }

  private roadColor(s: number, u: number, out: Color): Color {
    const t = this.world.terrain;
    const st = this.world.roadState(s, this.state);
    out.copy(GRAVEL).lerp(DIRT, st.dirt).multiplyScalar(1 - 0.22 * st.wet).lerp(MUD, st.mud * 0.9);
    const rut = clamp(1 - Math.abs(Math.abs(u) - 0.95) / 0.5, 0, 1);
    out.multiplyScalar(1 + 0.07 * t.noise2(s / 9, u / 2.5) - 0.17 * rut);
    const pool = t.noise2(s / 7, u * 0.9 + 9) + st.wet * 0.5 - 0.75;
    if (pool > 0 && st.wet > 0.3) out.lerp(PUDDLE, Math.min(0.8, pool * 5));
    if (st.leaves > 0) {
      const litter = t.noise(s / 2.3, u * 1.7) + Math.abs(u) * 0.12 - 0.35;
      out.lerp(FALLEN, clamp(litter * 2, 0, 0.6) * st.leaves);
    }
    if (st.snow > 0) out.lerp(this.c2.copy(PACKED_SNOW).multiplyScalar(1 - 0.13 * rut + 0.04 * t.noise2(s / 6, u)), st.snow);
    if (st.ice > 0) out.lerp(ICE, st.ice * 0.85);
    return out;
  }

  /** Ploughed and sown land has its own colour, strongest in its own season. */
  private fieldColor(g: GroundSample, out: Color): Color {
    const plot = this.world.terrain.land.plotAt(g);
    if (plot !== 'wheat' && plot !== 'sunflower' && plot !== 'hay') return out;
    const { mix } = this;
    const edge = smoothstep(PLOT_FROM, PLOT_FROM + 2, g.d - g.halfWidth);
    const field = this.c2.copy(plot === 'sunflower' ? SOIL : HAY).lerp(SOIL, clamp(mix.spring * 0.6 + mix.autumn * 0.35, 0, 1));
    return out.lerp(field, edge * 0.7 * (1 - mix.winter * 0.95));
  }

  /** Colour of the ground under a point, for dust and spray. */
  colorAt(g: GroundSample, x: number, z: number, out: Color): Color {
    return g.d < g.halfWidth ? this.roadColor(g.s, 0, out) : this.wildColor(x, z, 0, out);
  }

  private roadMesh(k: number): Mesh {
    const { terrain } = this.world;
    const { road } = terrain;
    const first = k * STRETCH;
    road.ensureLength((first + STRETCH + 2) * 2);
    const ox = road.x[first];
    const oz = road.z[first];
    const count = COLUMNS.length * (STRETCH + 1);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const last = COLUMNS.length - 1;
    let n = 0;
    for (let r = 0; r <= STRETCH; r++) {
      const i = first + r;
      const s = i * 2;
      const cos = Math.cos(road.heading[i]);
      const sin = Math.sin(road.heading[i]);
      const hw = road.halfWidth[i];
      for (let c = 0; c <= last; c++) {
        const side = c <= CENTER ? 1 : -1;
        const spec = COLUMNS[c];
        // The visible edge of the road wanders a little so it does not look cut with a knife.
        const ragged = spec.edge ? 0.22 * terrain.noise2(s / 7, side * 3) : 0;
        const u = side * (spec.edge ? hw + spec.u + ragged : spec.u);
        const x = road.x[i] + cos * u;
        const z = road.z[i] - sin * u;
        const ground = terrain.sample(x, z, this.g);
        const y = ground.y - (c === 0 || c === last ? 0.6 : 0);
        pos[n] = x - ox;
        pos[n + 1] = y;
        pos[n + 2] = z - oz;
        const onRoad = c >= 7 && c <= last - 7;
        if (onRoad) this.roadColor(s, u, this.color);
        else {
          this.fieldColor(ground, this.wildColor(x, z, 0, this.color));
          if (spec.edge) this.color.lerp(EARTH, (spec.u < 1 ? 0.6 : 0.25) * (1 - this.world.snowAt(x, z) * 0.8));
        }
        this.color.toArray(col, n);
        n += 3;
      }
    }
    return this.groundMesh(pos, col, this.roadIndex, ox, oz);
  }

  private tileMesh(ix: number, iz: number, level: number): Mesh {
    const lod = LODS[level];
    const { terrain } = this.world;
    const cell = TILE / lod.cells;
    const side = lod.cells + 3;
    const ox = ix * TILE;
    const oz = iz * TILE;
    const pos = new Float32Array(side * side * 3);
    const col = new Float32Array(side * side * 3);
    const g = this.g;
    let n = 0;
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        // The outer ring repeats the border lower down: a skirt that hides cracks between levels.
        const skirt = r === 0 || c === 0 || r === side - 1 || c === side - 1;
        const x = clamp(c - 1, 0, lod.cells) * cell;
        const z = clamp(r - 1, 0, lod.cells) * cell;
        terrain.sample(ox + x, oz + z, g);
        const under = g.d < lod.inner ? 1.4 : g.d < lod.outer ? lod.drop : 0;
        pos[n] = x;
        pos[n + 1] = g.y - under - (skirt ? 3 : 0);
        pos[n + 2] = z;
        n += 3;
      }
    }
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        const i = r * side + c;
        const right = r * side + Math.min(c + 1, side - 2);
        const down = Math.min(r + 1, side - 2) * side + c;
        const dx = pos[right * 3 + 1] - pos[i * 3 + 1];
        const dz = pos[down * 3 + 1] - pos[i * 3 + 1];
        const edge = r === 0 || c === 0 || r === side - 1 || c === side - 1;
        this.wildColor(ox + pos[i * 3], oz + pos[i * 3 + 2], edge ? 0 : Math.hypot(dx, dz) / cell, this.color);
        if (level < 3) this.fieldColor(terrain.sample(ox + pos[i * 3], oz + pos[i * 3 + 2], g), this.color);
        this.color.toArray(col, i * 3);
      }
    }
    return this.groundMesh(pos, col, this.tileIndex[level], ox, oz);
  }

  private groundMesh(pos: Float32Array, col: Float32Array, index: BufferAttribute, x: number, z: number): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    geometry.setAttribute('color', new BufferAttribute(col, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, this.ground);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Refills the instance buffers. Positions are stored relative to a base near the car to stay precise. */
  private placeProps(x: number, z: number) {
    this.propsDirty = false;
    this.propsAge = 0;
    this.base.set(x, 0, z);
    this.slots.clear();
    const near = new Map<PropKind, Prop[]>();
    const far = new Map<PropKind, Prop[]>();
    for (const part of this.parts) {
      near.set(part.kind, []);
      far.set(part.kind, []);
    }
    const take = (p: Prop) => {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < Math.min(this.reach.props, REACH[p.kind] ?? SMALL)) (d < this.reach.detail ? near : far).get(p.kind)!.push(p);
    };
    for (const t of this.tiles.values()) this.world.tileProps(t.ix, t.iz).forEach(take);
    for (const k of this.stretches.keys()) this.world.stretchProps(k).forEach(take);

    for (const part of this.parts) {
      const list = part.lod === 'near' ? near.get(part.kind)! : part.lod === 'far' ? far.get(part.kind)! : [...near.get(part.kind)!, ...far.get(part.kind)!];
      if (list.length > part.mesh.instanceMatrix.count) {
        const old = part.mesh;
        part.mesh = this.makeInstances(part.geometry, old.material as MeshLambertMaterial, Math.ceil(list.length * 1.5));
        part.mesh.castShadow = old.castShadow;
        part.mesh.receiveShadow = old.receiveShadow;
        this.root.remove(old);
        old.dispose();
        this.root.add(part.mesh);
      }
      const { mesh } = part;
      mesh.position.copy(this.base);
      list.forEach((p, i) => {
        const size = this.dress(part.role, part.lod === 'far', p, this.color);
        mesh.setMatrixAt(i, this.propMatrix(p, size));
        mesh.setColorAt(i, this.color);
        if (p.type === 'breakable') this.slots.set(p, { mesh, index: i });
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Sagging cables between the poles of one stretch. */
  private hangWires(k: number) {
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

  /** Seasonal colour of one prop; returns its size factor (leaves shrink away before winter). */
  private dress(role: Role, far: boolean, p: Prop, out: Color): number {
    const shade = lerp(0.86, 1.12, p.tint);
    if (role === 'plain' || role === 'window') {
      out.setScalar(role === 'window' ? (p.tint > 0.25 ? 1 : 0.12) : shade);
      return 1;
    }
    const mix = this.world.climate.mix(this.world.routeAt(p.z), this.mix);
    // Each tree turns at its own moment, so the change creeps through the forest.
    const snow = clamp((mix.winter * 1.35 - p.tint) / 0.35, 0, 1);
    const autumn = clamp(((mix.autumn + mix.winter) * 1.35 - p.tint) / 0.35, 0, 1);
    const spring = clamp((mix.spring * 1.35 - p.tint) / 0.35, 0, 1);
    switch (role) {
      case 'needle':
        out.copy(p.kind === 'pine' ? PINE : NEEDLE[0]).lerp(NEEDLE[1], p.tint).lerp(WHITE, snow * 0.66);
        return 1;
      case 'stone':
        out.copy(STONE).multiplyScalar(shade).lerp(WHITE, snow * 0.7);
        return 1;
      case 'hay':
        out.copy(HAY).multiplyScalar(shade).lerp(WHITE, snow * 0.7);
        return 1;
      case 'mushroom':
        out.setScalar(shade);
        return Math.max(0.001, mix.autumn + mix.summer * 0.7);
      case 'bush':
        out.copy(BUSH.summer).lerp(BUSH.spring, spring).lerp(BUSH.autumn, autumn).multiplyScalar(shade).lerp(WHITE, snow * 0.75);
        return 1;
      case 'leaf': {
        const oak = p.kind === 'oak';
        const color = LEAF.autumn[(oak ? 1 : 0) + (Math.floor(p.tint * 7.99) % 2)];
        out.copy(oak ? LEAF.oak : LEAF.summer).lerp(LEAF.spring, spring).lerp(color, autumn).multiplyScalar(shade);
        const bare = clamp((mix.winter * 1.8 - p.tint) / 0.5, 0, 1);
        // From afar a bare crown is a grey-brown haze of twigs, not empty air.
        if (far) out.lerp(TWIGS, bare);
        return Math.max(0.001, 1 - bare * (far ? 0.2 : 1));
      }
    }
  }

  private propMatrix(p: Prop, size = 1): Matrix4 {
    this.q.setFromEuler(this.e.set(0, p.turn, 0));
    if (p.fall) {
      const turn = p.fallTurn ?? 0;
      this.sc.set(Math.cos(turn), 0, -Math.sin(turn));
      this.q.premultiply(this.q2.setFromAxisAngle(this.sc, p.fall * 1.45));
    }
    this.p.set(p.x - this.base.x, p.y - 0.06, p.z - this.base.z);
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
      const slot = this.slots.get(p);
      if (slot) {
        slot.mesh.setMatrixAt(slot.index, this.propMatrix(p));
        slot.mesh.instanceMatrix.needsUpdate = true;
      }
      if (p.fall >= 1) this.falling.splice(i, 1);
    }
  }
}
