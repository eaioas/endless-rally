import { BufferAttribute, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, DoubleSide, Mesh, MeshLambertMaterial, Sphere, Vector3 } from 'three';
import { approach, clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Quality } from '../core/save';
import type { SeasonMix } from '../world/climate';
import { FIELD, flattened } from '../world/finds';
import { ROAD_STEP } from '../world/road';
import { newSample } from '../world/terrain';
import { landMix, type LandMix } from '../world/lands';
import type { World } from '../world/world';
import type { Touch } from '../world/year';
import { air, weave } from './atmosphere';
import type { Job, Task } from './builder';
import { still } from './roadDetail';
import { hex } from './color';

const PATCH = 32;
/** How far grass grows and how many tufts are tried in one patch. Further away only some of them stand. */
const LEVELS: Record<Quality, { reach: number; count: number }> = {
  high: { reach: 112, count: 1700 },
  medium: { reach: 86, count: 600 },
  low: { reach: 54, count: 230 },
};
/** The last tufts of a patch are seen only up to this share of the reach less. */
const THIN = 0.58;
/** From the middle of a patch to its corner. */
const CORNER = PATCH * 0.71;

/** From this tuft on they are only planted close to the road, where one looks most. */
const OPEN = 1200;

const FLOWERS = [hex(0xffffff), hex(0xffd23e), hex(0xe86fa8), hex(0x7f78e8), hex(0xf0553d)];
const WHEAT = hex(0xe8c052);
const YOUNG = hex(0x86b548);
const STUBBLE = hex(0xc9a55e);
const SUNFLOWER = hex(0xffc21f);
const WITHERED = hex(0x6b4a2c);
const RAINED = [hex(0xa9c65c), hex(0x74a240)];
/** Grass as high as the bonnet, dry or with some green left in it. */
const PLAINS = { acacia: [hex(0xe3ca86), hex(0xc7a45c)], baobab: [hex(0xcfb872), hex(0xa0a25a)] };
const FERN = hex(0x3f7a35);
const REED = hex(0x93a04c);
const DRY = hex(0xbfae83);
const LEAVES = [hex(0xe39a2f), hex(0xcf5a2a), hex(0xe6c447)];

/** One tuft: seven blades and a flower head that stays folded unless the instance asks for it. */
function tuftGeometry() {
  const pos: number[] = [];
  const info: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = 0.05 + (i % 3) * 0.06;
    const h = 0.34 + ((i * 37) % 10) * 0.028;
    const [ox, oz] = [Math.sin(a) * r, Math.cos(a) * r];
    const [wx, wz] = [Math.cos(a * 1.7) * 0.045, Math.sin(a * 1.7) * 0.045];
    pos.push(ox - wx, 0, oz - wz, ox + wx, 0, oz + wz, ox * 2.1, h, oz * 2.1);
    // height share, leaning direction x and z, 0 = blade
    info.push(0, Math.sin(a), Math.cos(a), 0, 0, Math.sin(a), Math.cos(a), 0, 1, Math.sin(a), Math.cos(a), 0);
  }
  for (const turn of [0, Math.PI / 2]) {
    const [cx, cz] = [Math.cos(turn) * 0.12, Math.sin(turn) * 0.12];
    const quad = [[-cx, -0.09, -cz], [cx, -0.09, cz], [cx, 0.09, cz], [-cx, -0.09, -cz], [cx, 0.09, cz], [-cx, 0.09, -cz]];
    for (const [x, y, z] of quad) {
      pos.push(x, y, z);
      // For a head the middle two numbers are its own flat coordinates, -1..1.
      info.push(1, Math.sign(turn === 0 ? x : z), Math.sign(y), 1);
    }
  }
  return { pos: new Float32Array(pos), info: new Float32Array(info) };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 info; attribute vec4 aPlace; attribute vec4 aTint; attribute vec4 aBloom;
varying vec3 vGrass; varying vec3 vHead;`;

const VERTEX_BODY = /* glsl */ `
  float t = info.x;
  float bloom = max(aBloom.w, 0.0);
  float fern = step(aBloom.w, -0.5);
  float stalk = step(aBloom.w, -0.1) * (1.0 - fern);
  vec3 p = position;
  if (info.w > 0.5) p = p * bloom + vec3(0.0, 0.52, 0.0);
  p.xz += info.yz * t * fern * 0.5 * (1.0 - info.w);
  p.xz *= 1.0 - 0.36 * stalk;
  p.y *= 1.0 - fern * 0.25;
  float turnC = cos(aTint.w);
  float turnS = sin(aTint.w);
  p = vec3(p.x * turnC + p.z * turnS, p.y, p.z * turnC - p.x * turnS) * aPlace.w;
  vec3 spot = (modelMatrix * vec4(aPlace.xyz, 1.0)).xyz;
  // Grass grows out of the ground at the edge of its reach; the more tufts a patch has, the sooner the last ones end.
  float rank = float(gl_InstanceID) / uMeadow.y;
  p *= 1.0 - smoothstep(0.7, 1.0, distance(spot.xz, uCar.xz) / (uMeadow.x * max(0.05, 1.0 - THIN * rank)));
  // Slow waves roll over the meadow, quick shivers ride on top of them.
  float wave = sin(spot.x * 0.07 + spot.z * 0.045 - uTime * (1.1 + uWind));
  float shiver = sin(uTime * 3.4 + spot.x * 0.9 + spot.z * 0.7);
  float lean = t * aPlace.w * ((0.05 + 0.2 * uWind) * (wave + 0.6) + 0.035 * shiver);
  p.x += lean;
  p.z += lean * 0.45;
  // The car parts the grass and presses it down.
  vec2 away = spot.xz - uCar.xz;
  float press = smoothstep(2.6, 0.7, length(away)) * step(abs(spot.y - uCar.y), 2.0);
  p.xz += away / max(length(away), 0.2) * press * t * 0.45;
  p.y *= 1.0 - press * 0.7;
  transformed = aPlace.xyz + p;
  vHead = vec3(info.yz, info.w);
  vGrass = mix(aTint.rgb * mix(0.72, 1.32, t), aBloom.rgb, info.w);`;

/** Grass of which the last tufts of a patch end sooner, by the share `thin` of the reach. */
function tuftMaterial(thin: number) {
  return weave(new MeshLambertMaterial({ side: DoubleSide }), {
  key: thin ? 'grass' : 'field',
  leaf: true,
  upright: true,
  vertexHead: `uniform vec2 uMeadow;\n#define THIN ${thin.toFixed(3)}\n${VERTEX_HEAD}`,
  vertexBody: VERTEX_BODY,
  fragmentHead: 'varying vec3 vGrass; varying vec3 vHead;',
  // Round heads with a darker heart.
  fragmentColor: `diffuseColor.rgb = vGrass;
    if (vHead.z > 0.5) {
      float r = length(vHead.xy);
      if (r > 1.0) discard;
      if (r < 0.42) diffuseColor.rgb *= vec3(0.42, 0.24, 0.16);
    }`,
});
}

/** Around the circles the meadow stands tall in a belt so wide, thinning out; metres between its tufts. */
const BELT = 3.4;
const CROP = 0.43;

/** Dense grass, flowers and crops around the car, in patches that are planted ahead and removed behind. */
export class Grass {
  readonly root = new Group();
  private readonly shape = tuftGeometry();
  private readonly material = tuftMaterial(THIN);
  /** For what stands around the circles: all of it is shown as far as grass grows at all. */
  private readonly cropLook = tuftMaterial(0);
  /** `tried` = how many tufts were tried when the patch was planted. */
  private readonly patches = new Map<string, { mesh: Mesh; crop?: Mesh; x: number; z: number; grown: number; tried: number }>();
  /** What the shader shows now; follows the level of detail smoothly. */
  private reach = 0;
  private dense = 0;
  private readonly g = newSample();
  private readonly touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  private readonly lands: LandMix = landMix({ forest: 1 });
  private readonly mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };
  private readonly tint = new Color();
  private readonly bloom = new Color();
  quality: Quality = 'high';

  constructor(
    private readonly world: World,
    /** Colour of the bare ground at a point: the grass grows out of it. */
    private readonly groundColor: (x: number, z: number, out: Color) => Color,
  ) {}

  get count(): number {
    let n = 0;
    for (const p of this.patches.values()) n += (p.mesh.geometry as InstancedBufferGeometry).instanceCount;
    return n;
  }

  /** Shows as much of every patch as can be seen from here. A change of detail spreads over a second or two. */
  update(x: number, z: number, dt: number) {
    const { reach, count } = LEVELS[this.quality];
    const first = this.reach === 0;
    this.reach = first ? reach : approach(this.reach, reach, dt * 26);
    this.dense = first ? count : approach(this.dense, count, dt * 460);
    air.uMeadow.value.set(this.reach, this.dense);
    for (const p of this.patches.values()) {
      const near = Math.max(0, Math.hypot(p.x - x, p.z - z) - CORNER);
      const share = clamp((1 - near / this.reach) / THIN, 0, 1);
      const shown = Math.min(p.grown, Math.ceil(share * this.dense));
      (p.mesh.geometry as InstancedBufferGeometry).instanceCount = shown;
      p.mesh.visible = shown > 0;
      if (p.crop) p.crop.visible = near < this.reach;
    }
  }

  dropFar(x: number, z: number) {
    for (const [key, p] of this.patches) {
      if (Math.hypot(p.x - x, p.z - z) < Math.max(this.reach, LEVELS[this.quality].reach) + CORNER + 26) continue;
      this.clear(p);
      this.patches.delete(key);
    }
  }

  /** Patches to plant: missing ones, and those that are too thin for the present level. */
  plan(x: number, z: number, jobs: Job[]) {
    const { reach, count } = LEVELS[this.quality];
    const edge = reach + CORNER + 12;
    const R = Math.ceil(edge / PATCH);
    const cx = Math.floor(x / PATCH);
    const cz = Math.floor(z / PATCH);
    for (let iz = cz - R; iz <= cz + R; iz++) {
      for (let ix = cx - R; ix <= cx + R; ix++) {
        const d = Math.hypot((ix + 0.5) * PATCH - x, (iz + 0.5) * PATCH - z);
        const old = this.patches.get(`${ix},${iz}`);
        if (d < edge && (!old || old.tried < count)) jobs.push({ rank: (d - CORNER) / reach + (old ? 1 : 0), start: () => this.plant(ix, iz) });
      }
    }
  }

  private *plant(ix: number, iz: number): Task {
    const { world, g, tint, bloom } = this;
    const key = `${ix},${iz}`;
    const rng = mulberry32(hashInts(world.seed, 701, ix, iz));
    const max = LEVELS[this.quality].count;
    const place = new Float32Array(max * 4);
    const look = new Float32Array(max * 4);
    const head = new Float32Array(max * 4);
    const ox = ix * PATCH;
    const oz = iz * PATCH;
    const t = world.terrain;
    const route = world.routeAt(oz + PATCH / 2);
    const mix = world.climate.mix(route, this.mix);
    const touch = world.climate.touch(route, this.touch);
    const { red, steppe, desert, jungle, canyon, sea, city, savanna } = t.lands.mix(route, this.lands);
    const plains = PLAINS[t.lands.look(route).savanna];
    const golden = t.lands.look(route).savanna === 'acacia';
    const sandstone = canyon > 0 && t.lands.look(route).canyon === 'red' ? canyon : 0;
    let n = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < max; i++) {
      if (i % 16 === 15) yield;
      let x = ox + rng() * PATCH;
      let z = oz + rng() * PATCH;
      if (i >= OPEN) {
        const s = t.road.indexAtZ(z) * ROAD_STEP;
        const h = t.road.at(t.road.heading, s);
        const u = (rng() < 0.5 ? 1 : -1) * (t.road.at(t.road.halfWidth, s) + 0.2 + 4.8 * rng() ** 1.5);
        x = t.road.at(t.road.x, s) + Math.cos(h) * u;
        z = t.road.at(t.road.z, s) - Math.sin(h) * u;
        if (x < ox || x >= ox + PATCH || z < oz || z >= oz + PATCH) continue;
      }
      const [a, b, c] = [rng(), rng(), rng()];
      t.sample(x, z, g);
      const gap = g.d - g.halfWidth;
      // In an empty town it comes up through the edges of the asphalt, and along the middle where no wheel went.
      const creeps = city > 0.5 && gap < 0.25 && (gap > -1.1 ? a < 0.4 * (1 + gap / 1.1) : g.d < 0.32 && a < 0.5 && t.noise(g.s / 11, 90) > 0.05);
      if ((gap < 0.25 && !creeps) || g.water > g.y + 0.35) continue;
      if (t.crossings && (t.crossings.taken(x, z, g, route) || (gap < 1.2 && t.crossings.bridgeAt(g.s)))) continue;
      if (city > 0 && gap > 4 && t.city.taken(x, z, g.d < 60 ? g.s : route)) continue;
      if (t.deeds && gap > 0.5 && (t.deeds.trodden(x, z, g.s) > 0.25 || t.deeds.mown(x, z, g.s))) continue;
      if (canyon > 0.4 && t.canyon.barren(x, z, g.d < 60 ? g.s : route, g.d)) continue;
      const plot = t.land.plotAt(g);
      const shore = g.water > g.y - 0.02;
      const wild = plot === 'wild' || plot === 'meadow' || plot === 'village' || plot === 'pasture' || plot === 'hay';
      // Bald spots give the ground some rhythm; crops grow evenly.
      const lush = t.noise(x / 14, z / 14 + 80) * 0.5 + 0.5;
      if (wild && !shore && a > (0.42 + lush * 0.62 - (gap < 1.2 ? 0.3 : 0)) * (1 - 0.7 * red - 0.85 * sandstone - 0.3 * touch.bare)) continue;
      // Sand is bare, except around water.
      const green = desert > 0 ? Math.max(1 - desert, t.land.oasis(x, z, route)) : 1;
      if (green < 1 && c * 0.96 + 0.02 > green) continue;
      if (sea > 0 && (c * 7.3) % 1 < sea * 1.8) continue;
      let scale = lerp(0.65, 1.35, b) * (0.7 + lush * 0.5) * (1 + 0.4 * steppe + 0.45 * jungle + (golden ? 1.25 : 0.75) * savanna);
      // Red earth looks out between the tufts under the baobabs.
      if (savanna > 0 && !golden && wild && !shore && a > 1 - 0.45 * savanna) continue;
      if (creeps) scale *= 0.62;
      let flower = 0;
      this.groundColor(x, z, tint);
      if (savanna > 0) {
        tint.lerp(bloom.copy(plains[0]).lerp(plains[1], clamp(0.2 + 0.8 * c * (1.3 - lush), 0, 1)), savanna * 0.92);
        if (touch.rains > 0) tint.lerp(bloom.copy(RAINED[0]).lerp(RAINED[1], c), touch.rains * 0.85);
        // Nobody lets it grow between the houses.
        if (plot === 'village' && savanna > 0.5) {
          if (a > 0.3) continue;
          scale *= 0.4;
        }
        // Beside the road it is trodden and grazed.
        if (gap < 2.2) scale *= lerp(1, lerp(0.5, 1, clamp(gap / 2.2, 0, 1)), savanna);
      }

      if (shore) {
        tint.lerp(REED, 0.75);
        scale = lerp(1.7, 2.8, b);
      } else if (plot === 'wheat') {
        tint.lerp(WHEAT, mix.summer * 0.95).lerp(YOUNG, mix.spring * 0.9).lerp(STUBBLE, mix.autumn * 0.9);
        scale = lerp(1.7, 2.1, b) * (1 - mix.autumn * 0.62 - mix.spring * 0.45);
      } else if (plot === 'sunflower') {
        if (a > 0.42) continue;
        tint.lerp(YOUNG, 0.65 * (1 - mix.autumn));
        scale = lerp(2.5, 3.2, b) * (1 - mix.spring * 0.55);
        flower = (mix.summer + mix.autumn) * lerp(0.6, 0.8, b);
        bloom.copy(SUNFLOWER).lerp(WITHERED, mix.autumn);
      } else {
        const forest = t.noise(x / 230 + 90, z / 230);
        const blooming = (mix.spring + mix.summer * 0.7) * (1 + touch.bloom * 0.9) * (1 - touch.heat * 0.7) * (1 - red * 0.8) * (1 - savanna * (1 - 0.6 * touch.rains));
        if (plot === 'pasture') scale *= 0.7;
        // Long thin stalks instead of large tufts.
        if (savanna > 0.5) flower = -0.25;
        if (plot === 'wild' && ((forest > 0.15 && c < 0.13 && gap > 3 && savanna < 0.5) || c < jungle * 0.5)) {
          // Ferns in the shade of the forest.
          tint.lerp(mix.autumn > 0.5 ? LEAVES[0] : FERN, 0.7);
          scale = lerp(1.2, 1.9, b);
          flower = -1;
        } else if (c < (plot === 'meadow' ? 0.42 : 0.1) * blooming) {
          // Flowers of one kind keep together.
          const kind = Math.floor((t.noise2(x / 26, z / 26) * 0.5 + 0.5) * 3.2 + c * 6) % FLOWERS.length;
          bloom.copy(FLOWERS[kind]);
          flower = lerp(0.45, 0.85, b) * (savanna > 0.5 ? 0.45 : 1);
        } else if (mix.autumn > 0.3 && c > 0.8) {
          bloom.copy(LEAVES[Math.floor(a * 97) % 3]);
          tint.lerp(bloom, 0.65);
          scale *= 0.5;
        }
      }
      const snow = clamp((mix.winter * 1.35 - c) / 0.35, 0, 1);
      if (snow > 0) {
        // Only the tallest dry stalks still look out of the snow.
        if (b < 0.72 && snow > 0.5 && !shore) continue;
        tint.lerp(DRY, snow * 0.85);
        scale *= 1 - snow * 0.3;
        if (flower > 0) flower *= 1 - snow;
      }
      place.set([x - ox, g.y - 0.03, z - oz, scale], n * 4);
      look.set([tint.r, tint.g, tint.b, a * 6.28], n * 4);
      head.set([bloom.r, bloom.g, bloom.b, flower], n * 4);
      low = Math.min(low, g.y);
      high = Math.max(high, g.y);
      n++;
    }
    const mid = n ? (low + high) / 2 : 0;
    const mesh = this.mesh(this.material, place, look, head, n, ox, oz, mid, n ? (high - low) / 2 : 0);
    mesh.visible = false;
    const crop = yield* this.crop(ix, iz, route);
    const old = this.patches.get(key);
    if (old) this.clear(old);
    this.patches.set(key, { mesh, crop, x: ox + PATCH / 2, z: oz + PATCH / 2, grown: n, tried: max });
    this.root.add(mesh);
    if (crop) this.root.add(crop);
  }

  /** What still stands between the flattened rings of a field with circles: tall grass of the meadow, in its colours. */
  private *crop(ix: number, iz: number, route: number): Generator<void, Mesh | undefined> {
    const { world, g, tint } = this;
    const t = world.terrain;
    const found = t.deeds?.findsBetween(route - 90, route + 90).find((f) => f.kind === 'circles');
    if (!found) return;
    const { pad } = found;
    const [ox, oz] = [ix * PATCH, iz * PATCH];
    const far = FIELD + BELT;
    if (Math.hypot(ox + PATCH / 2 - pad.x, oz + PATCH / 2 - pad.z) > far + CORNER) return;
    // Towards the road, the way the pattern is turned.
    const way = Math.hypot(pad.gateX - pad.x, pad.gateZ - pad.z);
    const [ax, az] = [(pad.gateX - pad.x) / way, (pad.gateZ - pad.z) / way];
    const snow = clamp(world.climate.mix(route, this.mix).winter * 1.35, 0, 1);
    const rng = mulberry32(hashInts(world.seed, 702, found.id));
    const place: number[] = [];
    const look: number[] = [];
    let [low, high] = [Infinity, -Infinity];
    for (let v = -far; v <= far; v += CROP) {
      for (let u = -far; u <= far; u += CROP) {
        const [a, b, c, d] = [rng(), rng(), rng(), rng()];
        const lx = u + (a - 0.5) * CROP * 0.9;
        const lz = v + (b - 0.5) * CROP * 0.9;
        const r = Math.hypot(lx, lz);
        if (r > far || flattened(lx, lz) < 0.12 || (r > FIELD && d > (far - r) / BELT)) continue;
        const x = pad.x + az * lx + ax * lz;
        const z = pad.z - ax * lx + az * lz;
        if (x < ox || x >= ox + PATCH || z < oz || z >= oz + PATCH) continue;
        if (place.length % 128 === 0) yield;
        t.sample(x, z, g);
        this.groundColor(x, z, tint).lerp(DRY, snow * 0.85);
        const out = clamp((r - FIELD) / BELT, 0, 1);
        const tall = lerp(1.6, 1.05, out);
        // Deep in the standing grass it is darker than the straw that was laid down.
        tint.multiplyScalar(lerp(0.66, 1, out * out));
        place.push(x - ox, g.y - 0.03, z - oz, tall * (0.88 + 0.26 * c));
        look.push(tint.r, tint.g, tint.b, a * 6.28);
        low = Math.min(low, g.y);
        high = Math.max(high, g.y);
      }
    }
    const n = place.length / 4;
    if (!n) return;
    const crop = this.mesh(this.cropLook, new Float32Array(place), new Float32Array(look), new Float32Array(n * 4), n, ox, oz, (low + high) / 2, (high - low) / 2);
    (crop.geometry as InstancedBufferGeometry).instanceCount = n;
    return crop;
  }

  private mesh(material: MeshLambertMaterial, place: Float32Array, look: Float32Array, head: Float32Array, n: number, ox: number, oz: number, mid: number, half: number): Mesh {
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.shape.pos, 3));
    const up = new Float32Array(this.shape.pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geo.setAttribute('normal', new BufferAttribute(up, 3));
    geo.setAttribute('info', new BufferAttribute(this.shape.info, 4));
    geo.setAttribute('aPlace', new InstancedBufferAttribute(place.slice(0, n * 4), 4));
    geo.setAttribute('aTint', new InstancedBufferAttribute(look.slice(0, n * 4), 4));
    geo.setAttribute('aBloom', new InstancedBufferAttribute(head.slice(0, n * 4), 4));
    geo.instanceCount = 0;
    geo.boundingSphere = new Sphere(new Vector3(PATCH / 2, mid, PATCH / 2), PATCH * 0.75 + half + 2);
    const mesh = new Mesh(geo, material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    still(mesh);
    return mesh;
  }

  private clear(p: { mesh: Mesh; crop?: Mesh }) {
    for (const mesh of [p.mesh, p.crop]) {
      if (!mesh) continue;
      mesh.geometry.dispose();
      this.root.remove(mesh);
    }
  }

  dispose() {
    for (const p of this.patches.values()) this.clear(p);
    this.material.dispose();
    this.cropLook.dispose();
    this.root.removeFromParent();
  }
}
