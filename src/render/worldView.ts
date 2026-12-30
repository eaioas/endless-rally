import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshDepthMaterial, MeshLambertMaterial, Vector3 } from 'three';
import { clamp } from '../core/rng';
import type { Quality } from '../core/save';
import { STRETCH, TILE, tileKey } from '../world/props';
import { newSample, type GroundSample } from '../world/terrain';
import type { RoadState } from '../world/climate';
import type { World } from '../world/world';
import { FACET, ICE, TAR, WET, air, weave } from './atmosphere';
import { Builder, type Job, type Task } from './builder';
import { Clutter } from './clutter';
import { Grass } from './grass';
import { EARTH, GroundPaint } from './groundPaint';
import { PropField } from './propField';
import { PIECE, RoadDetail, dentTone, still, upwards } from './roadDetail';

/** How far the land, the things on it and the detailed trees are drawn. */
export const REACHES: Record<Quality, { land: number; props: number; detail: number }> = {
  high: { land: 620, props: 600, detail: 135 },
  medium: { land: 470, props: 440, detail: 105 },
  low: { land: 330, props: 300, detail: 60 },
};

/** From the middle of a tile to its corner. */
const CORNER = TILE * 0.71;

/**
 * Cells per tile side by distance, and how far the ground is pushed below the road mesh.
 * Every level has half the cells of the one before, so that its corners are shared and tiles can flow into it.
 * Between one `within` and the next there have to be two CORNERs and the 16 m of the flow: when a finer tile takes over,
 * not even the furthest corner of the old one may have begun to flow into the next level.
 */
const LODS = [
  { within: 150, cells: 24, inner: 8, outer: 14, drop: 0.25 },
  { within: 308, cells: 12, inner: 11, outer: 17, drop: 0.4 },
  { within: 466, cells: 6, inner: 16, outer: 20, drop: 0.8 },
  { within: Infinity, cells: 3, inner: 32, outer: 38, drop: 1.4 },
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
const AHEAD = new Vector3(0, 0, 1);
/**
 * How land flows into its coarser version. Far levels flow late and quickly: the finer tile that comes next knows only the level itself, not one that
 * is half way to the next. Six metres early at the end, because the plan of work is made only every six metres.
 */
const FLOW = `float settle = smoothstep(plain.y - (plain.y < 100.0 ? 26.0 : 18.0), plain.y - 6.0, distance((modelMatrix * vec4(position, 1.0)).xz, uCar.xz));
      transformed.y = mix(transformed.y, plain.x, settle);`;
const CENTER = (COLUMNS.length - 1) / 2;
/** The first column of the road itself, counted from either side. */
const EDGE = 6;

function gridIndex(columns: number, rows: number, flip: boolean, skip?: (row: number, column: number) => boolean): BufferAttribute {
  const out = new Uint16Array((columns - 1) * (rows - 1) * 6);
  let n = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      // A skipped square stays in the list as a point, which draws nothing.
      if (skip?.(r, c)) {
        n += 6;
        continue;
      }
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
  readonly clutter: Clutter;
  private readonly detail: RoadDetail;
  private readonly ground = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    key: 'road',
    vertexHead: WET.vertexHead + ICE.vertexHead + TAR.vertexHead,
    vertexBody: WET.vertexBody + ICE.vertexBody + TAR.vertexBody,
    fragmentHead: WET.fragmentHead + ICE.fragmentHead + TAR.fragmentHead,
    fragmentColor: TAR.fragmentColor + WET.fragmentColor + ICE.fragmentColor,
    fragmentBody: WET.fragmentBody + ICE.fragmentBody,
  });
  /**
   * Land knows the shape and colour of its next coarser version and flows into it with distance,
   * so exchanging one tile for the other changes nothing on the screen. plain: x = height, y = where it is fully plain.
   */
  private readonly land = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    key: 'land',
    vertexHead: 'attribute vec2 plain; attribute vec3 plainColor; attribute vec2 rock; varying vec3 vRock;' + ICE.vertexHead + FACET.vertexHead,
    fragmentHead: 'varying vec3 vRock; uniform vec3 uSkyLow; uniform vec3 uSkyHigh;' + ICE.fragmentHead + FACET.fragmentHead,
    fragmentBody: ICE.fragmentBody,
    // Layers of old seabeds in the walls of a canyon: every one has its own thickness and tone.
    fragmentColor: `if (vRock.x > 0.02) {
        float level = vRock.y * 0.42 + 0.5 * sin(vRock.z * 0.0981748) + 0.3 * sin(vRock.z * 0.2945243 + 1.0);
        float layer = floor(level);
        float tone = airHash(vec2(layer, 3.0));
        float seam = smoothstep(0.0, 0.14, fract(level)) * smoothstep(1.0, 0.9, fract(level));
        diffuseColor.rgb *= mix(1.0, (0.74 + 0.52 * tone) * mix(0.72, 1.0, seam), vRock.x);
      }${FACET.fragmentColor(0.13)}${ICE.fragmentColor}`,
    vertexBody: `${FLOW}
      vColor.rgb = mix(vColor.rgb, plainColor, settle);
      vec3 stone = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vRock = vec3(mix(rock.x, rock.y, settle), stone.y, stone.x + stone.z);${ICE.vertexBody}${FACET.vertexBody}`,
  });
  /** The shadow of land flows together with it, otherwise a wall would change its shadow at once with every finer tile. */
  private readonly landShadow = new MeshDepthMaterial();
  private readonly builder = new Builder();
  /** Where the plan of work was made last, and whether anything of it is left. */
  private planX = Infinity;
  private planZ = Infinity;
  private busy = true;
  /** How far the haze lets one see at the moment; land is kept at least that far. */
  sight = 0;
  private readonly tiles = new Map<string, { mesh: Mesh; ix: number; iz: number; lod: number }>();
  private readonly stretches = new Map<number, Mesh>();
  /** Offsets across the road of every vertex of a stretch, for plainRoad(). */
  private readonly offsets = new Map<number, Float32Array>();
  private readonly tileIndex = LODS.map((l) => gridIndex(l.cells + 3, l.cells + 3, false));
  private readonly roadIndex = gridIndex(COLUMNS.length, STRETCH + 1, true);
  private reach = REACHES.high;
  private readonly g: GroundSample = newSample();
  private readonly color = new Color();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };

  constructor(private readonly world: World) {
    this.landShadow.onBeforeCompile = (shader) => {
      shader.uniforms.uCar = air.uCar;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 plain;\nuniform vec3 uCar;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLOW}`);
    };
    this.paint = new GroundPaint(world);
    this.props = new PropField(world);
    this.grass = new Grass(world, (x, z, out) => this.paint.wild(x, z, 0, out));
    this.detail = new RoadDetail(world, this.paint, (p) => this.makeRoom(Math.floor((p * PIECE) / STRETCH)), (p, s, u) => this.plainRoad(Math.floor((p * PIECE) / STRETCH), s, u));
    this.clutter = new Clutter(world, this.paint);
    this.root.add(this.props.root, this.grass.root, this.detail.root, this.clutter.root);
  }

  setQuality(quality: Quality) {
    if (this.reach === REACHES[quality] && this.grass.quality === quality) return;
    this.reach = REACHES[quality];
    this.grass.quality = quality;
    this.props.reach = this.reach;
    this.detail.quality = quality;
    this.clutter.quality = quality;
    this.planX = Infinity;
  }

  get stats() {
    return { tiles: this.tiles.size, stretches: this.stretches.size, props: this.props.count };
  }

  dispose() {
    for (const t of this.tiles.values()) t.mesh.geometry.dispose();
    for (const m of this.stretches.values()) m.geometry.dispose();
    this.props.dispose();
    this.grass.dispose();
    this.detail.dispose();
    this.clutter.dispose();
    this.ground.dispose();
    this.land.dispose();
    this.landShadow.dispose();
    this.root.removeFromParent();
  }

  /** budget = milliseconds of building allowed this frame; Infinity builds everything at once. look = where the camera points. */
  update(x: number, z: number, dt: number, budget: number, look = AHEAD) {
    if (Math.hypot(x - this.planX, z - this.planZ) > 6) {
      this.planX = x;
      this.planZ = z;
      this.busy = true;
      this.dropFar(x, z);
      this.builder.replan();
    }
    if (this.busy) {
      this.builder.run(budget, () => {
        const jobs = this.plan(x, z);
        this.busy = jobs.length > 0;
        return jobs;
      });
    }
    this.grass.update(x, z, dt);
    this.clutter.update(dt);
    this.props.update(x, z, dt, budget, look);
  }

  /** Everything that is missing around this point. Pieces are wanted a little before they can be seen. */
  private plan(x: number, z: number): Job[] {
    const jobs: Job[] = [];
    this.planRoad(x, z, jobs);
    this.planTiles(x, z, jobs);
    this.detail.plan(x, z, (p) => this.stretches.has(Math.floor((p * PIECE) / STRETCH)), jobs);
    this.grass.plan(x, z, jobs);
    this.clutter.plan(x, z, jobs);
    return jobs;
  }

  private dropFar(x: number, z: number) {
    const land = Math.max(this.reach.land, this.sight + 12);
    for (const [key, t] of this.tiles) {
      const d = Math.hypot((t.ix + 0.5) * TILE - x, (t.iz + 0.5) * TILE - z);
      if (d > this.props.far + CORNER * 2) this.props.drop(key);
      if (d < land + TILE * 1.5) continue;
      t.mesh.geometry.dispose();
      this.root.remove(t.mesh);
      this.tiles.delete(key);
      this.props.drop(key);
    }
    const [from, to] = this.stretchRange(z, land + 140);
    for (const [k, mesh] of this.stretches) {
      if (k < from || k > to) {
        this.disposeStretch(mesh);
        this.stretches.delete(k);
        this.offsets.delete(k);
        this.props.drop(`s${k}`);
        this.props.dropWires(k);
      }
    }
    this.detail.dropFar(x, z);
    this.grass.dropFar(x, z);
    this.clutter.dropFar(x, z);
  }

  private disposeStretch(mesh: Mesh) {
    mesh.geometry.dispose();
    this.root.remove(mesh);
  }

  private stretchRange(z: number, reach: number): [number, number] {
    const road = this.world.terrain.road;
    road.ensureZ(z + reach + 200);
    return [Math.floor(road.indexAtZ(z - reach) / STRETCH), Math.floor(road.indexAtZ(z + reach) / STRETCH)];
  }

  private planRoad(x: number, z: number, jobs: Job[]) {
    const road = this.world.terrain.road;
    const [from, to] = this.stretchRange(z, this.reach.land);
    const here = Math.floor(road.indexAtZ(z) / STRETCH);
    for (let k = Math.max(0, from); k <= to; k++) {
      const i = k * STRETCH + STRETCH / 2;
      if (this.stretches.has(k) || Math.abs(road.x[Math.min(i, road.x.length - 1)] - x) > this.reach.land + 130) continue;
      jobs.push({ rank: ((Math.abs(k - here) - 0.5) * STRETCH * 2) / (this.reach.land + 130), start: () => this.roadMesh(k) });
    }
  }

  /** Rows of a stretch that lie on a bridge: that has a deck of its own, and under it there is only air. */
  private decks(k: number): ((row: number) => boolean) | null {
    const { crossings } = this.world.terrain;
    if (!crossings?.busy(k * STRETCH * 2, (k + 1) * STRETCH * 2)) return null;
    return (row) => crossings.bridgeAt((k * STRETCH + row) * 2 + 1) !== null;
  }

  /** Hides the squares of the plain road that the detailed one covers. */
  private makeRoom(k: number) {
    const last = COLUMNS.length - 1;
    const per = STRETCH / PIECE;
    const decks = this.decks(k);
    const hidden = (row: number, c: number) => decks?.(row) || (c >= EDGE && c < last - EDGE && this.detail.has(k * per + Math.floor(row / PIECE)));
    this.stretches.get(k)?.geometry.setIndex(gridIndex(COLUMNS.length, STRETCH + 1, true, hidden));
  }

  /** Height of the plain road mesh, on the very triangles that are drawn. */
  private plainRoad(k: number, s: number, u: number): number {
    const at = this.offsets.get(k)!;
    const y = this.stretches.get(k)!.geometry.attributes.position.array;
    const f = clamp(s / 2 - k * STRETCH, 0, STRETCH);
    const r = Math.min(Math.floor(f), STRETCH - 1);
    const v = f - r;
    const n = COLUMNS.length;
    const across = (c: number) => at[r * n + c] + (at[(r + 1) * n + c] - at[r * n + c]) * v;
    let c = EDGE;
    while (c < n - EDGE - 2 && across(c + 1) > u) c++;
    const w = clamp((across(c) - u) / (across(c) - across(c + 1)), 0, 1);
    const a = r * n + c;
    const [ya, yb, yd, ye] = [y[a * 3 + 1], y[a * 3 + 4], y[(a + n) * 3 + 1], y[(a + n) * 3 + 4]];
    return w + v <= 1 ? ya + (yb - ya) * w + (yd - ya) * v : ye + (yd - ye) * (1 - w) + (yb - ye) * (1 - v);
  }

  private planTiles(x: number, z: number, jobs: Job[]) {
    const R = Math.ceil(this.reach.land / TILE);
    const cx = Math.floor(x / TILE);
    const cz = Math.floor(z / TILE);
    for (let iz = cz - R; iz <= cz + R; iz++) {
      for (let ix = cx - R; ix <= cx + R; ix++) {
        const d = Math.hypot((ix + 0.5) * TILE - x, (iz + 0.5) * TILE - z);
        if (d > this.reach.land + TILE * 0.5) continue;
        const key = tileKey(ix, iz);
        const lod = LODS.findIndex((l) => d < l.within);
        const old = this.tiles.get(key);
        // Only refine, or coarsen once clearly further away, so tiles do not flicker at a boundary.
        const right = old && (old.lod === lod || (old.lod < lod && d < LODS[old.lod].within + 40));
        if (!right) jobs.push({ rank: old ? (old.lod < lod ? 1.5 : (d - CORNER) / (LODS[lod].within - CORNER)) : d / (this.reach.land + CORNER) - 0.05, start: () => this.tileMesh(ix, iz, lod) });
        if (d < this.reach.props + CORNER + 30 && !this.props.has(key)) jobs.push({ rank: d / (this.reach.props + CORNER), start: () => this.furnish(key, ix, iz) });
      }
    }
  }

  private *furnish(key: string, ix: number, iz: number): Task {
    yield* this.world.settleTile(ix, iz);
    yield* this.props.bake(key, this.world.tileProps(ix, iz), (ix + 0.5) * TILE, (iz + 0.5) * TILE, CORNER);
  }

  private *roadMesh(k: number): Task {
    if (this.stretches.has(k)) return;
    const { terrain } = this.world;
    const { road } = terrain;
    const first = k * STRETCH;
    road.ensureLength((first + STRETCH + 2) * 2);
    const ox = road.x[first];
    const oz = road.z[first];
    const count = COLUMNS.length * (STRETCH + 1);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const across = new Float32Array(count);
    const wet = new Float32Array(count * 3);
    const ice = new Float32Array(count * 3);
    const tar = new Float32Array(count * 2);
    const base = Math.floor((first * 2) / 320) * 320;
    const last = COLUMNS.length - 1;
    let n = 0;
    for (let r = 0; r <= STRETCH; r++) {
      const i = first + r;
      const s = i * 2;
      const cos = Math.cos(road.heading[i]);
      const sin = Math.sin(road.heading[i]);
      const hw = road.halfWidth[i];
      const damp = this.world.roadState(s, this.state).wet;
      // The hem goes under the land beside it. On bare snow no grass hides it, so there it is hardly bent.
      const hem = 0.6 - 0.42 * terrain.sea.share(s);
      yield;
      for (let c = 0; c <= last; c++) {
        const side = c <= CENTER ? 1 : -1;
        const spec = COLUMNS[c];
        // The visible edge of the road wanders a little so it does not look cut with a knife.
        const ragged = spec.edge ? 0.22 * terrain.noise2(s / 7, side * 3) : 0;
        const u = side * (spec.edge ? hw + spec.u + ragged : spec.u);
        const x = road.x[i] + cos * u;
        const z = road.z[i] - sin * u;
        const ground = terrain.sample(x, z, this.g);
        const y = ground.y - (c === 0 || c === last ? hem : 0);
        across[n / 3] = u;
        pos[n] = x - ox;
        pos[n + 1] = y;
        pos[n + 2] = z - oz;
        const onRoad = c >= 7 && c <= last - 7;
        wet.set([u, s - base, onRoad ? damp : 0], n);
        this.paint.ice(z, ice, n);
        // The road is swept: only the snow runs across it.
        if (onRoad) {
          ice[n] = ice[n + 1] = 0;
          this.paint.tar(s, tar, (n / 3) * 2);
        }
        if (onRoad) this.paint.road(s, u, this.color).multiplyScalar(dentTone(terrain.relief.ruts(s, u)));
        else {
          this.paint.field(ground, x, z, this.paint.wild(x, z, 0, this.color));
          if (spec.edge) this.color.lerp(EARTH, (spec.u < 1 ? 0.6 : 0.25) * (1 - this.world.snowAt(x, z) * 0.8) * (1 - 0.85 * terrain.city.share(s)));
        }
        this.color.toArray(col, n);
        n += 3;
      }
    }
    const decks = this.decks(k);
    const mesh = this.groundMesh(this.ground, pos, col, decks ? gridIndex(COLUMNS.length, STRETCH + 1, true, decks) : this.roadIndex, ox, oz);
    mesh.geometry.setAttribute('wetness', new BufferAttribute(wet, 3));
    if (tar.some((k) => k > 0)) mesh.geometry.setAttribute('tar', new BufferAttribute(tar, 2));
    if (ice.some((k) => k > 0)) mesh.geometry.setAttribute('ice', new BufferAttribute(ice, 3));
    this.stretches.set(k, mesh);
    this.offsets.set(k, across);
    this.root.add(mesh);
    yield;
    const middle = Math.min(first + STRETCH / 2, road.x.length - 1);
    yield* this.props.bake(`s${k}`, this.world.stretchProps(k), road.x[middle], road.z[middle], STRETCH + 40);
    this.props.hangWires(k);
  }

  private *tileMesh(ix: number, iz: number, level: number): Task {
    const lod = LODS[level];
    const side = lod.cells + 3;
    const [ox, oz] = [ix * TILE, iz * TILE];
    const fine = yield* this.landGrid(ox, oz, level);
    const next = Math.min(level + 1, LODS.length - 1);
    const coarse = next === level ? fine : yield* this.landGrid(ox, oz, next);
    const n = LODS[next].cells;
    const count = side * side;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const plain = new Float32Array(count * 2);
    const plainCol = new Float32Array(count * 3);
    // As here, and as in the coarser version.
    const rock = new Float32Array(count * 2);
    const ice = new Float32Array(count * 3);
    const far = next === level ? 1e6 : lod.within - CORNER;
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        // The outer ring repeats the border lower down: a skirt that hides cracks between levels.
        const skirt = r === 0 || c === 0 || r === side - 1 || c === side - 1 ? 3 : 0;
        const [gc, gr] = [clamp(c - 1, 0, lod.cells), clamp(r - 1, 0, lod.cells)];
        const i = r * side + c;
        const from = gr * (lod.cells + 1) + gc;
        pos[i * 3] = (gc / lod.cells) * TILE;
        pos[i * 3 + 1] = fine.y[from] - skirt;
        pos[i * 3 + 2] = (gr / lod.cells) * TILE;
        // The same point on the triangles of the coarser version.
        const [cu, cv] = [(gc / lod.cells) * n, (gr / lod.cells) * n];
        const [a0, b0] = [Math.min(Math.floor(cu), n - 1), Math.min(Math.floor(cv), n - 1)];
        const [u, v] = [cu - a0, cv - b0];
        const a = b0 * (n + 1) + a0;
        const [b, d, e] = [a + 1, a + n + 1, a + n + 2];
        const mix = (values: Float32Array, k: number, o: number) =>
          u + v <= 1
            ? values[a * k + o] + (values[b * k + o] - values[a * k + o]) * u + (values[d * k + o] - values[a * k + o]) * v
            : values[e * k + o] + (values[d * k + o] - values[e * k + o]) * (1 - u) + (values[b * k + o] - values[e * k + o]) * (1 - v);
        rock[i * 2] = fine.rock[from];
        this.paint.ice(oz + pos[i * 3 + 2], ice, i * 3);
        rock[i * 2 + 1] = mix(coarse.rock, 1, 0);
        plain[i * 2] = mix(coarse.y, 1, 0) - skirt;
        plain[i * 2 + 1] = far;
        for (let o = 0; o < 3; o++) {
          col[i * 3 + o] = fine.color[from * 3 + o];
          plainCol[i * 3 + o] = mix(coarse.color, 3, o);
        }
      }
      if (r % 4 === 3) yield;
    }
    const mesh = this.groundMesh(this.land, pos, col, this.tileIndex[level], ox, oz);
    mesh.geometry.setAttribute('plain', new BufferAttribute(plain, 2));
    mesh.geometry.setAttribute('plainColor', new BufferAttribute(plainCol, 3));
    // Without rock there is no such attribute, and the shader reads 0.
    if (rock.some((r) => r > 0)) mesh.geometry.setAttribute('rock', new BufferAttribute(rock, 2));
    if (ice.some((k) => k > 0)) mesh.geometry.setAttribute('ice', new BufferAttribute(ice, 3));
    // Only walls like these are high enough to throw a shadow on the road. The next level throws one as well, so that no shadow appears at once.
    mesh.castShadow = level <= 1 && rock.some((r) => r > (level === 0 ? 0.5 : 0.25));
    mesh.customDepthMaterial = this.landShadow;
    const key = tileKey(ix, iz);
    const old = this.tiles.get(key);
    if (old) {
      old.mesh.geometry.dispose();
      this.root.remove(old.mesh);
    }
    this.tiles.set(key, { mesh, ix, iz, lod: level });
    this.root.add(mesh);
  }

  /** Heights and colours of one tile at one level of detail, without the skirt. */
  private *landGrid(ox: number, oz: number, level: number): Generator<void, { y: Float32Array; color: Float32Array; rock: Float32Array }> {
    const lod = LODS[level];
    const { terrain } = this.world;
    const cell = TILE / lod.cells;
    const side = lod.cells + 1;
    const y = new Float32Array(side * side);
    const color = new Float32Array(side * side * 3);
    const rock = new Float32Array(side * side);
    const route = this.world.routeAt(oz + TILE / 2);
    const gorge = terrain.canyon.share(route);
    // What the colours need to know about the road, so that nothing is looked up twice.
    const near = new Float64Array(side * side * 4);
    const g = this.g;
    for (let i = 0; i < y.length; i++) {
      if (i % 14 === 13) yield;
      terrain.sample(ox + (i % side) * cell, oz + Math.floor(i / side) * cell, g);
      y[i] = (g.floor ?? g.y) - (g.d < lod.inner ? 1.4 : g.d < lod.outer ? lod.drop : 0);
      near.set([g.d, g.u, g.s, g.halfWidth], i * 4);
    }
    for (let i = 0; i < y.length; i++) {
      if (i % 20 === 19) yield;
      const [c, r] = [i % side, Math.floor(i / side)];
      const dx = y[c < side - 1 ? i + 1 : i] - y[c < side - 1 ? i : i - 1];
      const dz = y[r < side - 1 ? i + side : i] - y[r < side - 1 ? i : i - side];
      // Differences reach over two cells, except at the edge of the tile.
      const slope = Math.hypot(dx, dz) / cell;
      const cut = gorge > 0 ? gorge : (terrain.crossings?.rock(ox + c * cell, oz + r * cell, route) ?? 0);
      if (cut > 0) rock[i] = cut * clamp((slope - 0.8) / 0.8, 0, 1);
      this.paint.wild(ox + c * cell, oz + r * cell, slope, this.color);
      if (near[i * 4] < Infinity) {
        [g.d, g.u, g.s, g.halfWidth] = near.subarray(i * 4, i * 4 + 4);
        this.paint.field(g, ox + c * cell, oz + r * cell, this.color);
      }
      this.color.toArray(color, i * 3);
    }
    return { y, color, rock };
  }

  private groundMesh(material: MeshLambertMaterial, pos: Float32Array, col: Float32Array, index: BufferAttribute, x: number, z: number): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    geometry.setAttribute('color', new BufferAttribute(col, 3));
    geometry.setAttribute('normal', upwards(pos.length / 3));
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    still(mesh);
    return mesh;
  }
}
