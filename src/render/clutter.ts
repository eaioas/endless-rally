import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshLambertMaterial } from 'three';
import { approach, clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Quality } from '../core/save';
import type { RoadState, SeasonMix } from '../world/climate';
import { landMix, type LandMix } from '../world/lands';
import { ROAD_STEP } from '../world/road';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';
import { air, weave } from './atmosphere';
import type { Job, Task } from './builder';
import { hex } from './color';
import { EARTH, type GroundPaint } from './groundPaint';
import { still } from './roadDetail';

const PATCH = 32;
const CORNER = PATCH * 0.71;
/** How far the small things are shown, and how many of them are tried in one patch. */
const LEVELS: Record<Quality, { reach: number; share: number }> = { high: { reach: 78, share: 1 }, medium: { reach: 58, share: 0.65 }, low: { reach: 0, share: 0 } };

const STONES = [hex(0x9d9484), hex(0x7f7a70), hex(0xb9ab93)];
const SAND_STONES = [hex(0xc79a62), hex(0xa87848), hex(0xdcb884)];
const ICE_STONES = [hex(0xdcecf5), hex(0xb9d9e8), hex(0xf4fafd)];
const LEAVES = [hex(0x5f9a38), hex(0x79ad45), hex(0x4b8436)];
const DRY = hex(0xa88f4e);
const BARK = [hex(0x6d5842), hex(0x826b50)];
const WHITE = hex(0xf0f5f8);

/** One patch while it is made. foot = the point on the ground a thing grows out of. */
class Heap {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly foot: number[] = [];
  private readonly at = [0, 0, 0];

  stand(x: number, y: number, z: number) {
    this.at[0] = x;
    this.at[1] = y;
    this.at[2] = z;
  }

  tri(a: readonly number[], b: readonly number[], c: readonly number[], tone: Color, k = 1) {
    const [x, y, z] = this.at;
    for (const p of [a, b, c]) {
      this.pos.push(x + p[0], y + p[1], z + p[2]);
      this.col.push(tone.r * k, tone.g * k, tone.b * k);
      this.foot.push(x, y, z);
    }
  }

  /** A cut stone: a wide ring, a narrower one, and a tilted top. gentle = a hump of the ground itself, without any edge. */
  lump(rng: () => number, r: number, high: number, sides: number, tone: Color, gentle = false) {
    const turn = rng() * 6.28;
    const lean = (rng() - 0.5) * 0.5;
    const ring = (k: number, y: number, tilt: number) =>
      Array.from({ length: sides }, (_, i) => {
        const a = turn + (i / sides) * 6.283;
        const w = r * k * (0.78 + 0.44 * rng());
        return [Math.sin(a) * w, y + Math.sin(a) * tilt * high, Math.cos(a) * w];
      });
    const low = ring(gentle ? 1.5 : 1, gentle ? -0.06 : -0.12 * high - 0.03, 0);
    const middle = ring(gentle ? 0.8 : 0.86, high * 0.55, lean * 0.5);
    const top = ring(gentle ? 0.34 : 0.46, high, lean);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const k = gentle ? 0.97 + 0.06 * rng() : 0.88 + 0.2 * rng();
      this.tri(low[i], low[j], middle[i], tone, k);
      this.tri(low[j], middle[j], middle[i], tone, k);
      this.tri(middle[i], middle[j], top[i], tone, k * 1.02);
      this.tri(middle[j], top[j], top[i], tone, k * 1.02);
      if (i > 0 && i < sides - 1) this.tri(top[0], top[i], top[j], tone, gentle ? 1.02 : 1.08);
    }
  }

  /** Broad leaves around a middle, each bent once. */
  rosette(rng: () => number, long: number, leaves: number, rise: number, tone: Color) {
    const turn = rng() * 6.28;
    for (let i = 0; i < leaves; i++) {
      const a = turn + (i / leaves) * 6.283 + (rng() - 0.5) * 0.4;
      const l = long * (0.7 + 0.5 * rng());
      const up = rise * (0.6 + 0.8 * rng());
      const w = l * 0.24;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const at = (out: number, side: number, y: number) => [s * out + c * side, y, c * out - s * side];
      const [root, tip, spine] = [at(0.02, 0, 0), at(l, 0, up * 0.75), at(l * 0.52, 0, up - w * 0.25)];
      for (const d of [1, -1]) {
        const edge = at(l * 0.5, w * d, up);
        const k = (d > 0 ? 1.08 : 0.86) * (0.9 + 0.2 * rng());
        this.tri(root, edge, spine, tone, k);
        this.tri(spine, edge, tip, tone, k * 1.06);
      }
    }
  }

  twig(rng: () => number, long: number, tone: Color) {
    const bar = (a: number[], b: number[], r: number) => {
      const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
      const l = Math.hypot(dx, dz) || 1;
      const [nx, nz] = [(dz / l) * r, (-dx / l) * r];
      const [a0, a1, a2] = [[a[0] + nx, a[1], a[2] + nz], [a[0] - nx, a[1], a[2] - nz], [a[0], a[1] + r * 1.7, a[2]]];
      this.tri(a0, b, a2, tone, 1.1);
      this.tri(a2, b, a1, tone, 0.8);
    };
    const a = rng() * 6.28;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    bar([-s * long * 0.5, 0.02, -c * long * 0.5], [s * long * 0.5, 0.06, c * long * 0.5], 0.035);
    const side = a + (rng() < 0.5 ? 0.7 : -0.7);
    bar([0, 0.04, 0], [Math.sin(side) * long * 0.4, 0.16, Math.cos(side) * long * 0.4], 0.022);
  }
}

/** Small things on the ground around the car: stones, clods beside the ruts, humps, broad leaves, twigs. Nothing of it can be felt or hit. */
export class Clutter {
  readonly root = new Group();
  quality: Quality = 'high';
  private readonly patches = new Map<string, Mesh>();
  /** How far they are shown now; -1 before the first frame. Follows the level of detail smoothly. */
  private shown = -1;
  private readonly g = newSample();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };
  private readonly lands: LandMix = landMix({ forest: 1 });
  private readonly tone = new Color();
  private readonly material = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }), {
    key: 'clutter',
    vertexHead: 'attribute vec3 foot; uniform float uClutter;',
    vertexBody: `float grown = 1.0 - smoothstep(0.72, 1.0, distance((modelMatrix * vec4(foot, 1.0)).xz, uCar.xz) / max(uClutter, 1.0));
      transformed = mix(foot, transformed, grown);`,
  });

  constructor(
    private readonly world: World,
    private readonly paint: GroundPaint,
  ) {}

  update(dt: number) {
    const { reach } = LEVELS[this.quality];
    this.shown = this.shown < 0 ? reach : approach(this.shown, reach, dt * 26);
    air.uClutter.value = this.shown;
    this.root.visible = this.shown > 1;
  }

  dropFar(x: number, z: number) {
    const reach = Math.max(this.shown, LEVELS[this.quality].reach);
    for (const [key, mesh] of this.patches) {
      if (Math.hypot(mesh.position.x + PATCH / 2 - x, mesh.position.z + PATCH / 2 - z) < reach + CORNER + 26) continue;
      this.drop(key, mesh);
    }
  }

  plan(x: number, z: number, jobs: Job[]) {
    const { reach } = LEVELS[this.quality];
    if (!reach) return;
    const edge = reach + CORNER + 12;
    const R = Math.ceil(edge / PATCH);
    const [cx, cz] = [Math.floor(x / PATCH), Math.floor(z / PATCH)];
    for (let iz = cz - R; iz <= cz + R; iz++) {
      for (let ix = cx - R; ix <= cx + R; ix++) {
        const d = Math.hypot((ix + 0.5) * PATCH - x, (iz + 0.5) * PATCH - z);
        if (d < edge && !this.patches.has(`${ix},${iz}`)) jobs.push({ rank: (d - CORNER) / reach + 0.02, start: () => this.strew(ix, iz) });
      }
    }
  }

  private *strew(ix: number, iz: number): Task {
    const { world, g, tone, paint } = this;
    const t = world.terrain;
    const rng = mulberry32(hashInts(world.seed, 733, ix, iz));
    const [ox, oz] = [ix * PATCH, iz * PATCH];
    const route = world.routeAt(oz + PATCH / 2);
    const mix = world.climate.mix(route, this.mix);
    const { desert, jungle, sea, canyon, red, steppe, city, savanna } = t.lands.mix(route, this.lands);
    const { share } = LEVELS[this.quality];
    const stony = desert > 0.5 ? SAND_STONES : sea > 0.5 ? ICE_STONES : STONES;
    const heap = new Heap();
    const green = (1 - mix.winter) * (1 - desert) * (1 - sea) * (1 - 0.7 * red) * (1 - 0.92 * savanna);

    // Open land.
    const count = Math.round(105 * share);
    for (let i = 0; i < count; i++) {
      if (i % 6 === 5) yield;
      const x = ox + rng() * PATCH;
      const z = oz + rng() * PATCH;
      const [kind, size] = [rng(), rng()];
      t.sample(x, z, g);
      const gap = g.d - g.halfWidth;
      if (t.crossings?.taken(x, z, g, route)) continue;
      if (gap < 0.5 || g.water > g.y - 0.05 || t.canyon.inside(route) > 0) continue;
      const plot = t.land.plotAt(g);
      if (plot === 'wheat' || plot === 'sunflower') continue;
      if (t.deeds && (t.deeds.trodden(x, z, g.s) > 0.2 || t.deeds.mown(x, z, g.s))) continue;
      heap.stand(x - ox, g.y, z - oz);
      const forest = t.noise(x / 230 + 90, z / 230) > 0 && plot === 'wild';
      if (kind < 0.3) {
        // Clear ice is drawn by its shader: a hump of another make would lie on it like a mat.
        // Nor does turf lie on what was a pavement.
        if (sea > 0.2 || (city > 0.2 && gap < 6) || (savanna > 0.5 && plot === 'village')) continue;
        paint.wild(x, z, 0, tone);
        heap.lump(rng, lerp(0.35, 0.95, size), lerp(0.06, 0.14, size), 7, tone, true);
      } else if (kind < 0.5 + 0.2 * (canyon + desert)) {
        const r = lerp(0.07, 0.3, size ** 2.5) * (1 + 0.5 * canyon);
        tone.copy(stony[Math.floor(rng() * 3)]).lerp(WHITE, mix.winter * 0.5);
        heap.lump(rng, r, r * lerp(0.6, 1.1, rng()), 6, tone);
        // Stones keep company.
        for (let k = Math.floor(rng() * 3); k > 0; k--) {
          const [dx, dz] = [(rng() - 0.5) * 1.2, (rng() - 0.5) * 1.2];
          heap.stand(x + dx - ox, t.height(x + dx, z + dz), z + dz - oz);
          heap.lump(rng, r * 0.45, r * 0.4, 5, tone);
        }
      } else if (kind > 0.9 && forest) {
        tone.copy(BARK[Math.floor(rng() * 2)]).lerp(WHITE, mix.winter * 0.4);
        heap.twig(rng, lerp(0.6, 1.5, size), tone);
      } else if (rng() < green * (1 - 0.5 * steppe)) {
        tone.copy(LEAVES[Math.floor(rng() * 3)]).lerp(DRY, mix.autumn * (0.4 + 0.5 * rng()));
        heap.rosette(rng, lerp(0.22, 0.5, size) * (1 + 0.7 * jungle), 6 + Math.floor(rng() * 3), lerp(0.1, 0.26, rng()), tone);
      }
    }

    // Along the road: clods the wheels have thrown out of the ruts, and a crumbling edge.
    const { road } = t;
    const from = road.indexAtZ(oz) * ROAD_STEP;
    const to = road.indexAtZ(oz + PATCH) * ROAD_STEP;
    road.ensureLength(to + 8);
    for (let k = Math.round((to - from) * 3.4 * share); k > 0; k--) {
      if (k % 6 === 5) yield;
      const s = from + rng() * (to - from);
      const [a, b, size] = [rng(), rng(), rng()];
      const hw = road.at(road.halfWidth, s);
      const h = road.at(road.heading, s);
      const side = a < 0.5 ? 1 : -1;
      const edge = b < 0.6;
      const u = edge ? side * (hw + 0.1 + rng() * 0.55) : side * (0.95 + (rng() < 0.5 ? -0.46 : 0.5) + (rng() - 0.5) * 0.16);
      const x = road.at(road.x, s) + Math.cos(h) * u;
      const z = road.at(road.z, s) - Math.sin(h) * u;
      if (Math.floor(x / PATCH) !== ix || Math.floor(z / PATCH) !== iz) continue;
      const st = world.roadState(s, this.state);
      if (t.crossings?.bridgeAt(s) || t.land.dry(s) < 0.9 || st.ice > 0.4 || sea > 0.3 || t.deeds?.onRamp(s)) continue;
      // Loose sand does not crumble into clods, and nowhere do they lie in an even row.
      if (edge && size < 0.6 * desert + 0.35 * (0.5 - 0.5 * t.noise(s / 9, side * 5))) continue;
      paint.road(s, u, tone);
      if (edge) tone.lerp(EARTH, 0.35 * (1 - st.snow) * (1 - desert));
      tone.multiplyScalar(lerp(0.88, 1.12, rng()));
      heap.stand(x - ox, t.height(x, z), z - oz);
      if (edge) heap.lump(rng, lerp(0.09, 0.33, size * size), lerp(0.05, 0.14, size), 6, tone);
      else heap.lump(rng, lerp(0.04, 0.12, size * size), lerp(0.025, 0.06, size), 5, tone);
    }

    yield;
    const geometry = new BufferGeometry();
    const normal = new Int8Array((heap.pos.length / 3) * 4);
    for (let i = 1; i < normal.length; i += 4) normal[i] = 127;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(heap.pos), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(heap.col.map((c) => clamp(c, 0, 1))), 3));
    geometry.setAttribute('foot', new BufferAttribute(new Float32Array(heap.foot), 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
    const mesh = new Mesh(geometry, this.material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    mesh.visible = heap.pos.length > 0;
    still(mesh);
    this.patches.set(`${ix},${iz}`, mesh);
    this.root.add(mesh);
  }

  private drop(key: string, mesh: Mesh) {
    mesh.geometry.dispose();
    this.root.remove(mesh);
    this.patches.delete(key);
  }

  dispose() {
    for (const [key, mesh] of this.patches) this.drop(key, mesh);
    this.material.dispose();
    this.root.removeFromParent();
  }
}
