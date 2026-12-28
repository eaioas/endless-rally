import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial } from 'three';
import { clamp } from '../core/rng';
import type { Quality } from '../core/save';
import { STRETCH, TILE, tileKey } from '../world/props';
import { newSample, type GroundSample } from '../world/terrain';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import { Grass } from './grass';
import { EARTH, GroundPaint } from './groundPaint';
import { PropField } from './propField';

/** How far the land, the things on it and the detailed trees are drawn. */
export const REACHES: Record<Quality, { land: number; props: number; detail: number }> = {
  high: { land: 620, props: 600, detail: 165 },
  medium: { land: 470, props: 440, detail: 105 },
  low: { land: 330, props: 300, detail: 60 },
};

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

/** Draws the part of the endless world around the car and forgets the rest. */
export class WorldView {
  readonly root = new Group();
  readonly paint: GroundPaint;
  readonly grass: Grass;
  readonly props: PropField;
  private readonly ground = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  private readonly tiles = new Map<string, { mesh: Mesh; ix: number; iz: number; lod: number }>();
  private readonly stretches = new Map<number, Mesh>();
  private readonly tileIndex = LODS.map((l) => gridIndex(l.cells + 3, l.cells + 3, false));
  private readonly roadIndex = gridIndex(COLUMNS.length, STRETCH + 1, true);
  private reach = REACHES.high;
  private readonly g: GroundSample = newSample();
  private readonly color = new Color();

  constructor(private readonly world: World) {
    this.paint = new GroundPaint(world);
    this.props = new PropField(world);
    this.grass = new Grass(world, (x, z, out) => this.paint.wild(x, z, 0, out));
    this.root.add(this.props.root, this.grass.root);
  }

  setQuality(quality: Quality) {
    if (this.reach === REACHES[quality] && this.grass.quality === quality) return;
    this.reach = REACHES[quality];
    this.grass.quality = quality;
    this.grass.clear();
    this.props.reach = this.reach;
    this.props.dirty = true;
  }

  get stats() {
    return { tiles: this.tiles.size, stretches: this.stretches.size, props: this.props.count };
  }

  dispose() {
    for (const t of this.tiles.values()) t.mesh.geometry.dispose();
    for (const m of this.stretches.values()) m.geometry.dispose();
    this.props.dispose();
    this.grass.dispose();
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
    this.props.update(x, z, dt, this.tiles.values(), this.stretches.keys(), budget === Infinity);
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
        this.props.dropWires(k);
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
        this.props.hangWires(k);
        this.props.dirty = true;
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
      } else this.props.dirty = true;
      this.tiles.set(key, { mesh, ix: job.ix, iz: job.iz, lod: job.lod });
      this.root.add(mesh);
    }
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
        if (onRoad) this.paint.road(s, u, this.color);
        else {
          this.paint.field(ground, this.paint.wild(x, z, 0, this.color));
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
        this.paint.wild(ox + pos[i * 3], oz + pos[i * 3 + 2], edge ? 0 : Math.hypot(dx, dz) / cell, this.color);
        if (level < 3) this.paint.field(terrain.sample(ox + pos[i * 3], oz + pos[i * 3 + 2], g), this.color);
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
}
