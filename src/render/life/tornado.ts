import { BufferAttribute, BufferGeometry, Color, DoubleSide, IcosahedronGeometry, InstancedMesh, Mesh, MeshLambertMaterial, TetrahedronGeometry, type Vector3 } from 'three';
import { clamp, lerp, mulberry32, smoothstep } from '../../core/rng';
import { TWISTER_FIELD, type Twister } from '../../world/twisters';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import type { Cry } from './calls';
import { Troupe } from './troupe';

/** From the ground to the cloud, metres. */
const TALL = 165;
/** It comes down out of its cloud when the car is this near, and draws back up beyond the second. */
const WAKE = 880;
const SLEEP = 1000;
const CLOUDS = 34;
const DUST = 26;
const BITS = 14;

/**
 * The funnel is shaped in the vertex shader: position = (angle round the axis, height 0..1, share of the radius). It is slender at the foot and opens
 * into the cloud, bends like a rope, and turns faster below. grow = 0..1 how far it has come down.
 */
const FUNNEL = /* glsl */ `
  float h = position.y;
  // While it grows, the foot hangs in the air and reaches down.
  float t = mix(1.0 - uGrow, 1.0, h);
  float turn = position.x + uTime * mix(3.2, 1.2, t) + t * 7.0;
  float wide = (3.6 + 11.0 * t + 32.0 * pow(t, 6.0)) * position.z * (0.25 + 0.75 * max(smoothstep(0.0, 0.3, h), smoothstep(0.85, 1.0, uGrow))) * min(1.0, uGrow * 4.0);
  wide *= 1.0 + 0.05 * sin(t * 38.0 - uTime * 6.0 + position.x * 2.0);
  vec2 bend = vec2(sin(t * 3.4 + uTime * 0.37) * 19.0 + sin(t * 8.0 - uTime * 0.9) * 3.4, cos(t * 2.7 + uTime * 0.29) * 13.0) * sin(t * 3.14159 * 0.92);
  transformed = vec3(cos(turn) * wide + bend.x, t * ${TALL.toFixed(1)}, sin(turn) * wide + bend.y);
`;

/** The tube, and three twisted strips that stand off from it and turn with it. */
function funnelShape(): BufferGeometry {
  const at: number[] = [];
  const colors: number[] = [];
  const rng = mulberry32(1505);
  const low = new Color(0x35415a);
  const high = new Color(0x49516a);
  const c = new Color();
  const quad = (corners: [number, number, number][], shade: number) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [a, h, r] = corners[i];
      at.push(a, h, r);
      c.copy(low).lerp(high, h).multiplyScalar(shade);
      colors.push(c.r, c.g, c.b);
    }
  };
  const [SIDES, RINGS] = [10, 22];
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < SIDES; i++) {
      const [a, b] = [(i / SIDES) * Math.PI * 2, ((i + 1) / SIDES) * Math.PI * 2];
      // Each ring is turned against the one below: the facets wind upwards.
      const [y, z] = [j / RINGS, (j + 1) / RINGS];
      quad([[a + j * 0.22, y, 1], [b + j * 0.22, y, 1], [b + (j + 1) * 0.22, z, 1], [a + (j + 1) * 0.22, z, 1]], 0.91 + 0.18 * rng());
    }
  }
  for (let k = 0; k < 3; k++) {
    const shade = [1.9, 0.55, 1.55][k];
    const [from, to] = [[0.02, 0.75], [0.12, 0.9], [0.3, 0.98]][k];
    for (let j = 0; j < 16; j++) {
      const [y, z] = [lerp(from, to, j / 16), lerp(from, to, (j + 1) / 16)];
      const [a, b] = [k * 2.1 + j * 0.42, k * 2.1 + (j + 1) * 0.42];
      // Thin at both ends, standing further out in the middle.
      const [p, q] = [Math.sin((j / 16) * Math.PI), Math.sin(((j + 1) / 16) * Math.PI)];
      quad([[a, y, 1.02], [b, z, 1.02], [b + 0.5 * q, z + 0.022, 1.03 + 0.14 * q], [a + 0.5 * p, y + 0.022, 1.03 + 0.14 * p]], shade);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(at.length), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return g;
}

/** A lump of cloud or dust, a little uneven. */
function lump(detail: number, seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // The same corner is met by several faces: its place decides how far it stands out.
    const out = 0.82 + 0.36 * mulberry32(seed + Math.round(x * 53) * 7919 + Math.round(y * 53) * 101 + Math.round(z * 53))();
    p.setXYZ(i, x * out, y * out, z * out);
    colors.fill(0.88 + 0.18 * (y * 0.5 + 0.5), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

/** A tornado over the steppe: a dark rope from the cloud to a skirt of dust. It only ever stands far from the road. */
export class Tornado extends Troupe {
  /** Half way up the one that stands, once it has come down: for the album. */
  nearest: { x: number; y: number; z: number } | null = null;
  /** A rumble to be heard now, if any. */
  rumble: Cry | null = null;
  private readonly grow = { value: 0 };
  private readonly funnel: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly cloud: InstancedMesh;
  private readonly dust: InstancedMesh;
  private readonly bits: InstancedMesh;
  private readonly skin: MeshLambertMaterial;
  private readonly airy: MeshLambertMaterial;
  private current = -1;
  private quiet = 1;
  private readonly seen = { x: 0, y: 0, z: 0 };
  private readonly cry: Cry = { voice: 'twister', x: 0, z: 0, level: 3.2 };
  /** Fixed shares for every lump and bit: angle, radius, height, size. */
  private readonly dice: Float32Array;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const rng = mulberry32(1506);
    this.dice = Float32Array.from({ length: (CLOUDS + DUST + BITS) * 4 }, () => rng());
    this.skin = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }), { far: true, bright: true, key: 'twister', uniforms: { uGrow: this.grow }, vertexHead: 'uniform float uGrow;', vertexBody: FUNNEL });
    this.funnel = new Mesh(funnelShape(), this.skin);
    this.funnel.frustumCulled = false;
    this.funnel.visible = false;
    this.root.add(this.funnel);
    this.airy = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), { far: true, bright: true });
    this.cloud = this.make(lump(1, 1507), CLOUDS, this.airy, false);
    this.dust = this.make(lump(1, 1508), DUST, this.airy, false);
    const shard = new TetrahedronGeometry(1);
    shard.setAttribute('color', new BufferAttribute(new Float32Array(shard.getAttribute('position').count * 3).fill(1), 3));
    this.bits = this.make(shard, BITS, this.airy, false);
  }

  update(dt: number, x: number, z: number, s: number, time: number) {
    this.nearest = null;
    this.rumble = null;
    const { twisters } = this.world;
    let one: Twister | null = null;
    let far = SLEEP;
    for (let k = Math.floor(s / TWISTER_FIELD) - 1, end = k + 2; k <= end; k++) {
      const next = twisters.field(k);
      const d = next ? Math.hypot(next.x - x, next.z - z) : Infinity;
      if (d < far) [one, far] = [next, d];
    }
    if ((one?.k ?? -1) !== this.current) {
      this.current = one?.k ?? -1;
      this.grow.value = 0;
    }
    const grow = (this.grow.value = clamp(this.grow.value + (far < WAKE ? dt / 6 : -dt / 6), 0, 1));
    // The cloud gathers first, the funnel follows.
    const gathered = one ? smoothstep(SLEEP, WAKE - 40, far) : 0;
    this.funnel.visible = one !== null && grow > 0.01;
    if (!one || gathered <= 0) {
      this.flush(this.cloud, 0);
      this.flush(this.dust, 0);
      this.flush(this.bits, 0);
      return;
    }
    const at = twisters.where(one, time);
    const ground = this.world.height(at.x, at.z);
    const [px, pz] = [at.x - this.base.x, at.z - this.base.z];
    this.funnel.position.set(at.x, ground - 1, at.z);
    const d = this.dice;
    let n = 0;
    // The dark cloud where it hangs: a low heavy lid over the funnel, a wall of it lower down, and a paler ragged rim that slowly turns.
    for (let i = 0; i < CLOUDS; i++, n += 4) {
      const core = i < 7;
      const rim = i >= 19;
      const a = core || !rim ? d[n] * 6.28 + time * (core ? 0.1 : 0.06) : ((i - 19) / (CLOUDS - 19)) * 6.28 + d[n] * 0.5 + time * 0.03;
      const r = core ? d[n + 1] * 26 : rim ? 85 + d[n + 1] * 75 : 28 + d[n + 1] * 48;
      const size = (core ? 30 + d[n + 3] * 12 : rim ? 22 + d[n + 3] * 24 : 30 + d[n + 3] * 22) * gathered;
      const up = core ? -3 + d[n + 2] * 9 : rim ? 12 + d[n + 2] * 16 : 10 + d[n + 2] * 12;
      const shade = core ? 0x434b64 : rim ? (d[n + 2] < 0.5 ? 0x7b8298 : 0x8d93a6) : d[n + 2] < 0.5 ? 0x525a73 : 0x616982;
      this.put(this.cloud, i, px + Math.cos(a) * r, ground + TALL + up, pz + Math.sin(a) * r, size, size * (core ? 0.36 : 0.3), 0, a, shade);
    }
    // The skirt of dust: puffs that circle, swell and lift.
    const down = smoothstep(0.75, 1, grow);
    for (let i = 0; i < DUST; i++, n += 4) {
      const life = (d[n + 2] + time * (0.11 + d[n + 3] * 0.08)) % 1;
      const a = d[n] * 6.28 + time * (1.5 - life * 0.8);
      const r = 6 + d[n + 1] * 18 + life * 30;
      const size = (7 + d[n + 3] * 9) * Math.sin(Math.PI * Math.min(0.95, life * 0.9 + 0.05)) * down;
      this.put(this.dust, i, px + Math.cos(a) * r, ground + size * 0.4 + life * life * 36, pz + Math.sin(a) * r, size, size * 0.75, 0, a, i % 3 === 0 ? 0xb08660 : i % 3 === 1 ? 0xc79f73 : 0x96735a);
    }
    // Planks, bushes and stones that went along.
    for (let i = 0; i < BITS; i++, n += 4) {
      const h = (d[n + 2] + time * (0.03 + d[n + 3] * 0.03)) % 1;
      const a = d[n] * 6.28 + time * (2.4 - h * 1.4);
      const r = 8 + d[n + 1] * 10 + h * 12;
      const size = (1.2 + d[n + 3] * 1.8) * down * Math.sin(Math.PI * h);
      this.put(this.bits, i, px + Math.cos(a) * r, ground + 3 + h * 70, pz + Math.sin(a) * r, size, size * 0.45, a * 2 + i, a, 0x3f332c);
    }
    this.flush(this.cloud, CLOUDS);
    this.flush(this.dust, DUST);
    this.flush(this.bits, BITS);
    if (grow > 0.7) {
      this.nearest = Object.assign(this.seen, { x: at.x, y: ground + TALL * 0.5, z: at.z });
      this.quiet -= dt;
      if (this.quiet < 0) {
        this.quiet = 3.6;
        this.rumble = Object.assign(this.cry, { x: at.x, z: at.z });
      }
    }
  }

  private put(mesh: InstancedMesh, i: number, x: number, y: number, z: number, wide: number, high: number, tumble: number, turn: number, color: number) {
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(tumble, turn, tumble * 1.7)), this.s.set(wide, high, wide));
    mesh.setMatrixAt(i, this.m);
    mesh.setColorAt(i, this.c.setHex(color));
  }

  dispose() {
    this.funnel.geometry.dispose();
    this.funnel.removeFromParent();
    this.skin.dispose();
    this.airy.dispose();
    super.dispose();
  }
}
