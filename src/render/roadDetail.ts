import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial } from 'three';
import { clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Quality } from '../core/save';
import type { RoadState } from '../world/climate';
import { ROAD_STEP } from '../world/road';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';
import { ICE, TAR, WET, air, weave } from './atmosphere';
import type { Job, Task } from './builder';
import { hex } from './color';
import type { GroundPaint } from './groundPaint';

/** Road points in one piece of detailed road: 16 m. */
export const PIECE = 8;
const LEVELS: Record<Quality, { reach: number; rows: number; columns: number }> = {
  high: { reach: 96, rows: 32, columns: 26 },
  medium: { reach: 72, rows: 26, columns: 20 },
  low: { reach: 50, rows: 16, columns: 14 },
};
const STONES = [hex(0xa79c88), hex(0x8c8578), hex(0xc2b59b)];
const WHITE = hex(0xeef3f6);
const CRACK = hex(0x33363a);

/** Low places are damp and dark, their rims dry and pale: that is what the eye reads at speed. */
export const dentTone = (height: number) => (height < 0 ? Math.max(0.5, 1 + height * 5.5) : Math.min(1.16, 1 + height * 6));

/** For meshes that never move again: their matrix is worked out once instead of in every frame. */
export function still(mesh: Mesh) {
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
}

/** Flat-shaded ground gets its light from the triangles; normals only keep shadows off its own surface. */
export function upwards(count: number): BufferAttribute {
  const n = new Int8Array(count * 4);
  for (let i = 1; i < n.length; i += 4) n[i] = 127;
  return new BufferAttribute(n, 4, true);
}

/** The road close to the car, fine enough to show ruts, holes and stones. Further away the plain road mesh takes over. */
export class RoadDetail {
  readonly root = new Group();
  quality: Quality = 'high';
  private readonly pieces = new Map<number, Mesh>();
  private readonly g = newSample();
  private readonly color = new Color();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };

  /** From afar the detailed road is exactly the plain one; holes and stones come up as they get closer. dent: x = tone, y = plain height. */
  private readonly material = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    fragmentHead: WET.fragmentHead + ICE.fragmentHead + TAR.fragmentHead,
    fragmentColor: TAR.fragmentColor + WET.fragmentColor + ICE.fragmentColor,
    fragmentBody: WET.fragmentBody,
    key: 'track',
    vertexHead: `attribute vec2 dent; uniform float uTrack; ${WET.vertexHead}${ICE.vertexHead}${TAR.vertexHead}`,
    vertexBody: `${WET.vertexBody}${ICE.vertexBody}${TAR.vertexBody} float settle = smoothstep(uTrack * 0.5, uTrack * 0.9, distance((modelMatrix * vec4(position, 1.0)).xz, uCar.xz));
      transformed.y = mix(transformed.y, dent.y, settle);
      // Stones and cracks, the only ones without a place in wetness, come up out of the road: a handful of them would appear at once.
      if (wetness.x == 0.0 && wetness.y == 0.0) transformed.y -= 0.3 * settle;
      vColor.rgb *= mix(dent.x, 1.0, settle);`,
  });

  constructor(
    private readonly world: World,
    private readonly paint: GroundPaint,
    /** Told about every piece that came or went, because the plain mesh has to make room for it. */
    private readonly changed: (piece: number) => void,
    /** Height of the plain mesh at a distance and an offset. */
    private readonly plain: (piece: number, s: number, u: number) => number,
  ) {}

  has(piece: number): boolean {
    return this.pieces.has(piece);
  }

  private distance(p: number, x: number, z: number): number {
    const { road } = this.world.terrain;
    const i = Math.min(p * PIECE + PIECE / 2, road.x.length - 1);
    return Math.hypot(road.x[i] - x, road.z[i] - z);
  }

  dropFar(x: number, z: number) {
    air.uTrack.value = LEVELS[this.quality].reach;
    for (const p of this.pieces.keys()) {
      if (this.distance(p, x, z) < LEVELS[this.quality].reach + 26) continue;
      this.drop(p);
      this.changed(p);
    }
  }

  /** ready = the plain mesh around this piece exists already. */
  plan(x: number, z: number, ready: (piece: number) => boolean, jobs: Job[]) {
    const { road } = this.world.terrain;
    const { reach } = LEVELS[this.quality];
    const here = Math.floor(road.indexAtZ(z) / PIECE);
    const span = Math.ceil((reach * 1.6) / (PIECE * ROAD_STEP));
    for (let p = Math.max(0, here - span); p <= here + span; p++) {
      const d = this.distance(p, x, z);
      if (d < reach + 10 && !this.pieces.has(p) && ready(p)) jobs.push({ rank: d / reach - 0.1, start: () => this.build(p) });
    }
  }

  dispose() {
    for (const p of [...this.pieces.keys()]) this.drop(p);
    this.material.dispose();
    this.root.removeFromParent();
  }

  private drop(p: number) {
    const mesh = this.pieces.get(p)!;
    mesh.geometry.dispose();
    this.root.remove(mesh);
    this.pieces.delete(p);
  }

  private *build(p: number): Task {
    if (this.pieces.has(p)) return;
    const { terrain } = this.world;
    const { road, relief } = terrain;
    const { rows, columns } = LEVELS[this.quality];
    const from = p * PIECE * ROAD_STEP;
    const length = PIECE * ROAD_STEP;
    road.ensureLength(from + length + 8);
    const [ox, oz] = [road.x[p * PIECE], road.z[p * PIECE]];
    const pos: number[] = [];
    const col: number[] = [];
    const dents: number[] = [];
    const wet: number[] = [];
    const ice: number[] = [];
    const tar: number[] = [];
    const town = terrain.city.share(from) > 0 || terrain.city.share(from + length) > 0;
    const icy = terrain.sea.share(from) > 0 || terrain.sea.share(from + length) > 0;
    const index: number[] = [];
    const { color, g } = this;
    const put = (s: number, u: number, lift: number) => {
      const h = road.at(road.heading, s);
      const x = road.at(road.x, s) + Math.cos(h) * u;
      const z = road.at(road.z, s) - Math.sin(h) * u;
      pos.push(x - ox, terrain.sample(x, z, g).y + lift, z - oz);
    };
    const side = columns + 3;
    for (let r = 0; r <= rows; r++) {
      const s = from + (r / rows) * length;
      const hw = road.at(road.halfWidth, s);
      if (r % 2) yield;
      const smooth = (1 - 0.85 * terrain.sea.share(s)) * (terrain.crossings?.steady(s) ?? 1);
      const damp = this.world.roadState(s, this.state).wet;
      const left = hw + 0.12 + 0.22 * terrain.noise2(s / 7, 3);
      const right = -(hw + 0.12 + 0.22 * terrain.noise2(s / 7, -3));
      for (let c = 0; c < side; c++) {
        // The outer columns hang under the verge, so no gap shows between the two meshes.
        const skirt = c === 0 || c === side - 1;
        const t = clamp((c - 1) / columns, 0, 1);
        const u = lerp(left, right, t) + (c === 0 ? 0.35 : skirt ? -0.35 : 0);
        put(s, u, skirt ? -0.08 : 0);
        if (icy) {
          this.paint.ice(oz + pos[pos.length - 1], ice, (pos.length / 3 - 1) * 3);
          ice[pos.length - 3] = ice[pos.length - 2] = 0;
        }
        if (town) {
          tar.push(0, 0);
          this.paint.tar(s, tar, tar.length - 2);
        }
        this.paint.road(s, u, color);
        wet.push(u, s - Math.floor(from / 320) * 320, damp);
        const track = dentTone(relief.ruts(s, u) * smooth);
        color.multiplyScalar(track).toArray(col, col.length);
        dents.push(dentTone(relief.small(s, u, hw) * terrain.uneven(s)) / track, this.plain(p, s, u) + (skirt ? -0.08 : 0));
      }
    }
    for (let r = 0; r < rows; r++) {
      // A bridge has a deck of its own.
      if (terrain.crossings?.bridgeAt(from + ((r + 0.5) / rows) * length)) continue;
      for (let c = 0; c < side - 1; c++) {
        const a = r * side + c;
        index.push(a, a + 1, a + side, a + 1, a + side + 1, a + side);
      }
    }
    yield* this.scatter(p, from, length, put, pos, col, index);
    for (let i = dents.length / 2; i < pos.length / 3; i++) {
      dents.push(1, pos[i * 3 + 1]);
      wet.push(0, 0, 0);
    }
    if (icy) while (ice.length < pos.length) ice.push(0);
    if (town) while (tar.length < (pos.length / 3) * 2) tar.push(0);
    yield;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    geometry.setAttribute('dent', new BufferAttribute(new Float32Array(dents), 2));
    geometry.setAttribute('wetness', new BufferAttribute(new Float32Array(wet), 3));
    if (town) geometry.setAttribute('tar', new BufferAttribute(new Float32Array(tar), 2));
    if (icy) geometry.setAttribute('ice', new BufferAttribute(new Float32Array(ice), 3));
    geometry.setAttribute('normal', upwards(pos.length / 3));
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, this.material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    still(mesh);
    this.pieces.set(p, mesh);
    this.root.add(mesh);
    this.changed(p);
  }

  /** Stones: many small ones to look at and a few that the wheels feel. */
  private *scatter(p: number, from: number, length: number, put: (s: number, u: number, lift: number) => void, pos: number[], col: number[], index: number[]): Task {
    const { terrain } = this.world;
    const { road, relief } = terrain;
    const st = this.world.roadState(from, this.state);
    const rng = mulberry32(hashInts(terrain.seed, 981, p));
    const stone = (s: number, u: number, r: number, height: number, sides: number, turn: number, tone: Color) => {
      const first = pos.length / 3;
      for (const [k, y] of [[1, -0.03], [0.66, height]]) {
        for (let i = 0; i < sides; i++) {
          const a = turn + (i / sides) * Math.PI * 2;
          const w = r * k * (0.8 + 0.35 * Math.sin(i * 2.7 + turn * 5));
          put(s + Math.cos(a) * w, u + Math.sin(a) * w, y);
          tone.toArray(col, col.length);
        }
      }
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        index.push(first + i, first + j, first + i + sides, first + j, first + j + sides, first + i + sides);
        if (i > 0 && i < sides - 1) index.push(first + sides, first + sides + i, first + sides + j);
      }
    };
    const tone = new Color();
    const town = terrain.city.paved(from);
    if (town > 0.4 && st.snow < 0.6) {
      // Cracks: thin dark ribbons that wander over the road, from edge to edge or along it.
      const dice = mulberry32(hashInts(terrain.seed, 985, p));
      tone.copy(CRACK);
      for (let n = Math.round(4 * town); n > 0; n--) {
        yield;
        let [s, u, way] = [from + dice() * length, (dice() * 2 - 1) * 3.6, dice() < 0.6 ? Math.PI / 2 : 0];
        const wide = 0.012 + dice() * 0.022;
        way += (dice() - 0.5) * 0.9 + (u > 0 ? Math.PI : 0) * (Math.abs(way) > 1 ? 1 : 0);
        const steps = 6 + Math.floor(dice() * 9);
        for (let k = 0; k <= steps; k++) {
          const w = wide * (k === 0 || k === steps ? 0.15 : 0.6 + dice() * 0.8);
          const base = pos.length / 3;
          for (const side of [1, -1]) {
            put(s - Math.sin(way) * w * side, u + Math.cos(way) * w * side, 0.014);
            tone.toArray(col, col.length);
          }
          if (k > 0) index.push(base - 1, base + 1, base, base - 1, base, base - 2);
          way += (dice() - 0.5) * 1.3;
          s += Math.cos(way) * 0.42;
          u += Math.sin(way) * 0.42;
          if (Math.abs(u) > road.at(road.halfWidth, s) - 0.1 || s < from || s > from + length) break;
        }
      }
    }
    if (terrain.crossings?.busy(from, from + length)) return;
    const count = Math.round(relief.kind.stones * length * (1 - 0.85 * st.snow) * (1 - terrain.sea.share(from)) * (1 - 0.6 * town));
    for (let i = 0; i < count; i++) {
      if (i % 6 === 5) yield;
      const s = from + rng() * length;
      const hw = road.at(road.halfWidth, s);
      const edge = rng();
      // Most lie along the verge, some in the middle, few in the tracks.
      const u = edge < 0.62 ? (rng() < 0.5 ? 1 : -1) * (hw - rng() ** 1.6 * 1.6) : edge < 0.88 ? (rng() - 0.5) * 0.9 : (rng() * 2 - 1) * hw;
      const r = lerp(0.03, 0.1, rng() ** 2);
      tone.copy(STONES[Math.floor(rng() * 3)]).multiplyScalar(0.85 + 0.3 * rng()).lerp(WHITE, st.snow * 0.6);
      stone(s, u, r, r * 0.7, 4, rng() * 6, tone);
    }
    for (let cell = Math.floor(from / 6); cell <= Math.floor((from + length) / 6); cell++) {
      for (const d of relief.dents(cell)) {
        if (d.height < 0 || d.s < from || d.s >= from + length || terrain.sea.share(d.s) > 0.3) continue;
        tone.copy(STONES[1]).multiplyScalar(0.9 + (d.r * 13) % 0.25).lerp(WHITE, st.snow * 0.5);
        stone(d.s, d.u, d.r * 0.8, d.height * 0.55, 6, d.s % 6, tone);
      }
    }
  }
}
