import { BufferAttribute, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, DoubleSide, Mesh, MeshLambertMaterial, Sphere, Vector3 } from 'three';
import { clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Quality } from '../core/save';
import type { SeasonMix } from '../world/climate';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';
import { weave } from './atmosphere';

const PATCH = 24;
const LEVELS: Record<Quality, { reach: number; count: number }> = {
  high: { reach: 92, count: 700 },
  medium: { reach: 64, count: 360 },
  low: { reach: 38, count: 150 },
};

const hex = (h: number) => new Color(h);
const FLOWERS = [hex(0xffffff), hex(0xffd23e), hex(0xe86fa8), hex(0x7f78e8), hex(0xf0553d)];
const WHEAT = hex(0xe8c052);
const YOUNG = hex(0x86b548);
const STUBBLE = hex(0xc9a55e);
const SUNFLOWER = hex(0xffc21f);
const WITHERED = hex(0x6b4a2c);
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
  vec3 p = position;
  if (info.w > 0.5) p = p * bloom + vec3(0.0, 0.52, 0.0);
  p.xz += info.yz * t * fern * 0.5 * (1.0 - info.w);
  p.y *= 1.0 - fern * 0.25;
  float turnC = cos(aTint.w);
  float turnS = sin(aTint.w);
  p = vec3(p.x * turnC + p.z * turnS, p.y, p.z * turnC - p.x * turnS) * aPlace.w;
  vec3 spot = (modelMatrix * vec4(aPlace.xyz, 1.0)).xyz;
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

/** Dense grass, flowers and crops around the car, in patches that are planted ahead and removed behind. */
export class Grass {
  readonly root = new Group();
  private readonly shape = tuftGeometry();
  private readonly material = weave(new MeshLambertMaterial({ side: DoubleSide }), {
    key: 'grass',
    leaf: true,
    upright: true,
    vertexHead: VERTEX_HEAD,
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
  private readonly patches = new Map<string, { mesh: Mesh; x: number; z: number }>();
  private readonly g = newSample();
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

  clear() {
    for (const p of this.patches.values()) p.mesh.geometry.dispose();
    this.root.clear();
    this.patches.clear();
  }

  update(x: number, z: number, spent: () => boolean) {
    const { reach } = LEVELS[this.quality];
    for (const [key, p] of this.patches) {
      if (Math.hypot(p.x - x, p.z - z) > reach + PATCH * 1.2) {
        p.mesh.geometry.dispose();
        this.root.remove(p.mesh);
        this.patches.delete(key);
      }
    }
    const R = Math.ceil(reach / PATCH);
    const cx = Math.floor(x / PATCH);
    const cz = Math.floor(z / PATCH);
    const jobs: { ix: number; iz: number; d: number }[] = [];
    for (let iz = cz - R; iz <= cz + R; iz++) {
      for (let ix = cx - R; ix <= cx + R; ix++) {
        const d = Math.hypot((ix + 0.5) * PATCH - x, (iz + 0.5) * PATCH - z);
        if (d < reach && !this.patches.has(`${ix},${iz}`)) jobs.push({ ix, iz, d });
      }
    }
    jobs.sort((a, b) => a.d - b.d);
    for (const { ix, iz } of jobs) {
      if (spent()) return;
      const mesh = this.plant(ix, iz);
      this.patches.set(`${ix},${iz}`, { mesh, x: (ix + 0.5) * PATCH, z: (iz + 0.5) * PATCH });
      this.root.add(mesh);
    }
  }

  private plant(ix: number, iz: number): Mesh {
    const { world, g, tint, bloom } = this;
    const rng = mulberry32(hashInts(world.seed, 701, ix, iz));
    const max = LEVELS[this.quality].count;
    const place = new Float32Array(max * 4);
    const look = new Float32Array(max * 4);
    const head = new Float32Array(max * 4);
    const ox = ix * PATCH;
    const oz = iz * PATCH;
    const t = world.terrain;
    const mix = world.climate.mix(world.routeAt(oz + PATCH / 2), this.mix);
    let n = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < max; i++) {
      const x = ox + rng() * PATCH;
      const z = oz + rng() * PATCH;
      const [a, b, c] = [rng(), rng(), rng()];
      t.sample(x, z, g);
      const gap = g.d - g.halfWidth;
      if (gap < 0.25 || g.water > g.y + 0.35) continue;
      const plot = t.land.plotAt(g);
      const shore = g.water > g.y - 0.02;
      const wild = plot === 'wild' || plot === 'meadow' || plot === 'village' || plot === 'pasture' || plot === 'hay';
      // Bald spots give the ground some rhythm; crops grow evenly.
      const lush = t.noise(x / 14, z / 14 + 80) * 0.5 + 0.5;
      if (wild && !shore && a > 0.42 + lush * 0.62 - (gap < 1.2 ? 0.3 : 0)) continue;
      let scale = lerp(0.65, 1.35, b) * (0.7 + lush * 0.5);
      let flower = 0;
      this.groundColor(x, z, tint);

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
        const blooming = mix.spring + mix.summer * 0.7;
        if (plot === 'pasture') scale *= 0.7;
        if (plot === 'wild' && forest > 0.15 && c < 0.13 && gap > 3) {
          // Ferns in the shade of the forest.
          tint.lerp(mix.autumn > 0.5 ? LEAVES[0] : FERN, 0.7);
          scale = lerp(1.2, 1.9, b);
          flower = -1;
        } else if (c < (plot === 'meadow' ? 0.42 : 0.1) * blooming) {
          // Flowers of one kind keep together.
          const kind = Math.floor((t.noise2(x / 26, z / 26) * 0.5 + 0.5) * 3.2 + c * 6) % FLOWERS.length;
          bloom.copy(FLOWERS[kind]);
          flower = lerp(0.45, 0.85, b);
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
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.shape.pos, 3));
    const up = new Float32Array(this.shape.pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geo.setAttribute('normal', new BufferAttribute(up, 3));
    geo.setAttribute('info', new BufferAttribute(this.shape.info, 4));
    geo.setAttribute('aPlace', new InstancedBufferAttribute(place.subarray(0, n * 4), 4));
    geo.setAttribute('aTint', new InstancedBufferAttribute(look.subarray(0, n * 4), 4));
    geo.setAttribute('aBloom', new InstancedBufferAttribute(head.subarray(0, n * 4), 4));
    geo.instanceCount = n;
    const mid = n ? (low + high) / 2 : 0;
    geo.boundingSphere = new Sphere(new Vector3(PATCH / 2, mid, PATCH / 2), PATCH * 0.75 + (n ? (high - low) / 2 : 0) + 2);
    const mesh = new Mesh(geo, this.material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose() {
    this.clear();
    this.material.dispose();
    this.root.removeFromParent();
  }
}
