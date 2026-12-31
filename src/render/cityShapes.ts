import { BufferAttribute, BufferGeometry, Color, LatheGeometry, Matrix4, Vector2 } from 'three';
import { hashInts, mulberry32 } from '../core/rng';
import type { PropKind } from '../world/props';
import type { Part, Role } from './propShapes';
import { ball, bar, blob, box, cone, crown, cyl, lying, merge, paint, ring, taper } from './shapes';

type V3 = [number, number, number];

/** Flat pieces of wall, window and paint, gathered by colour: a house of three hundred windows has to be cheap. */
class Sheet {
  private readonly at: number[] = [];
  private readonly tone: number[] = [];
  private readonly c = new Color();

  /** Corners against the clock, seen from outside. */
  quad(a: V3, b: V3, d: V3, e: V3, color: number) {
    this.at.push(...a, ...b, ...d, ...a, ...d, ...e);
    this.c.setHex(color);
    for (let i = 0; i < 6; i++) this.tone.push(this.c.r, this.c.g, this.c.b);
  }

  /** Upright rectangle by its middle. face: 0 looks along +Z, 1 along +X, 2 along -Z, 3 along -X; out = distance from the middle of the house. */
  wall(face: number, along: number, y: number, w: number, h: number, out: number, color: number) {
    const p = (l: number, v: number): V3 => {
      const a = along + l;
      return face === 0 ? [a, y + v, out] : face === 1 ? [out, y + v, -a] : face === 2 ? [-a, y + v, -out] : [-out, y + v, a];
    };
    this.quad(p(-w / 2, -h / 2), p(w / 2, -h / 2), p(w / 2, h / 2), p(-w / 2, h / 2), color);
  }

  flat(x0: number, x1: number, z0: number, z1: number, y: number, color: number) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.tone), 3));
    g.computeVertexNormals();
    return g;
  }
}

const part = (kind: PropKind, role: Role, geometry: BufferGeometry, lod?: 'near' | 'far'): Part => (lod ? { kind, role, geometry, lod } : { kind, role, geometry });
const [PANE, HOLE, PALE, BOARD, FRAME, CONCRETE, ROOF, RUST] = [0x2c3d47, 0x12181c, 0x7c969f, 0x8d744f, 0xd9d5c8, 0x9d9a90, 0x6b6a66, 0x8f5233];
/** What can be seen through a wall that has come down. */
const PAPERS = [0xc9a59a, 0xa9b98e, 0x9fb2bf, 0xd2bd8a, 0xbfa3b5];
const FLOOR = 3;
const CELL = 3;

interface Block {
  kind: PropKind;
  cols: number;
  rows: number;
  deep: number;
  /** Columns with balconies. */
  porches: (c: number) => boolean;
  /** Rooms that are no longer there. */
  gone?: (c: number, r: number) => boolean;
}

/** A house of concrete panels: every panel a shade of its own, dark windows, some boarded, balconies, a flat roof. */
function block({ kind, cols, rows, deep, porches, gone = () => false }: Block, seed: number): Part[] {
  const rng = mulberry32(hashInts(seed, 77));
  const walls = new Sheet();
  const rest = new Sheet();
  const solid: BufferGeometry[] = [];
  const porchBoxes: BufferGeometry[] = [];
  const foot = 0.7;
  const x0 = (-cols * CELL) / 2;
  const top = (c: number) => {
    let r = 0;
    while (r < rows && !gone(c, r)) r++;
    return r;
  };
  for (const face of [0, 2]) {
    for (let c = 0; c < cols; c++) {
      const col = face === 0 ? c : cols - 1 - c;
      const x = x0 + (c + 0.5) * CELL;
      const stairs = c % 4 === 2;
      for (let r = 0; r < top(col); r++) {
        const y = foot + (r + 0.5) * FLOOR;
        const shade = [0xffffff, 0xf4f4f4, 0xe9e9e9, 0xfafafa][Math.floor(rng() * 4)];
        walls.wall(face, x, y, CELL - 0.05, FLOOR - 0.05, deep, shade);
        const roll = rng();
        const tone = roll < 0.56 ? PANE : roll < 0.72 ? HOLE : roll < 0.84 ? PALE : roll < 0.93 ? BOARD : 0x3b5560;
        if (stairs && face === 0 && r === 0) {
          rest.wall(face, x, foot + 1.05, 1.3, 2.1, deep + 0.04, 0x4a3a30);
          solid.push(box(2.3, 0.16, 1.5, x, foot + 2.45, deep + 0.75, CONCRETE), box(2.3, 0.3, 1.3, x, 0.35, deep + 0.65, CONCRETE));
          continue;
        }
        const porch = face === 0 && r > 0 && porches(c);
        const [w, h] = porch ? [2.3, 1.9] : stairs ? [1.1, 1.3] : [1.75, 1.5];
        rest.wall(face, x, y + (porch ? -0.1 : 0.12), w + 0.18, h + 0.18, deep + 0.03, FRAME);
        rest.wall(face, x, y + (porch ? -0.1 : 0.12), w, h, deep + 0.05, tone);
        if (tone === PANE || tone === PALE) rest.wall(face, x + 0.12, y + (porch ? -0.1 : 0.12), 0.07, h, deep + 0.065, FRAME);
        if (porch && rng() < 0.93) porchBoxes.push(box(2.7, 0.14, 1.05, x, y - 1.35, deep + 0.52, 0xcfcfcf), box(2.7, 0.92, 0.07, x, y - 0.85, deep + 1.02, [0xffffff, 0xc4d2cf, 0xd8c3a4, 0xb4c0b0][Math.floor(rng() * 4)]));
      }
    }
  }
  // Seams between the panels and what lies behind them: a dark box a hand smaller than the house.
  for (let c = 0; c < cols; c++) {
    const [left, right, high] = [x0 + c * CELL, x0 + (c + 1) * CELL, foot + top(c) * FLOOR];
    for (const face of [0, 2]) rest.wall(face, (face === 0 ? 1 : -1) * (left + CELL / 2), high / 2 - 0.6, CELL, high + 1.2, deep - 0.04, 0x8f8b80);
    rest.flat(left, right, -deep, deep, high + 0.02, ROOF);
    const next = c + 1 < cols ? foot + top(c + 1) * FLOOR : -1.2;
    const last = c > 0 ? foot + top(c - 1) * FLOOR : -1.2;
    for (const [neighbour, x, face] of [[next, right, 1], [last, left, 3]] as const) {
      if (neighbour >= high) continue;
      const outer = c + 1 >= cols || c === 0;
      if (outer && neighbour < 0) {
        walls.wall(face, 0, high / 2 - 0.6, deep * 2, high + 1.2, Math.abs(x), 0xf0f0f0);
        for (let r = 1; r < top(c); r += 1) rest.wall(face, 0, foot + r * FLOOR, deep * 2, 0.06, Math.abs(x) + 0.01, 0xa09c91);
      } else {
        // Two rooms on every floor, each with the wallpaper of those who lived there.
        for (let r = Math.max(0, Math.round((neighbour - foot) / FLOOR)); r < top(c); r++) {
          for (const half of [-0.5, 0.5]) {
            const [z, y] = [half * deep, foot + (r + 0.5) * FLOOR];
            const n: V3[] = face === 1 ? [[x, y - 1.42, z + deep / 2 - 0.1], [x, y - 1.42, z - deep / 2 + 0.1], [x, y + 1.42, z - deep / 2 + 0.1], [x, y + 1.42, z + deep / 2 - 0.1]] : [[x, y - 1.42, z - deep / 2 + 0.1], [x, y - 1.42, z + deep / 2 - 0.1], [x, y + 1.42, z + deep / 2 - 0.1], [x, y + 1.42, z - deep / 2 + 0.1]];
            rest.quad(n[0], n[1], n[2], n[3], PAPERS[Math.floor(rng() * PAPERS.length)]);
          }
          if (rng() < 0.7) solid.push(box(1.6, 0.2, deep * 1.9, x + (face === 1 ? 0.7 : -0.7), foot + r * FLOOR, 0, CONCRETE));
        }
      }
    }
  }
  const height = foot + rows * FLOOR;
  const whole = (c: number) => top(c) === rows;
  for (let c = 1; c < cols; c += 3) if (whole(c)) solid.push(box(0.9, 1.2, 0.9, x0 + (c + 0.5) * CELL, height + 0.6, rng() * 3 - 1.5, CONCRETE));
  for (const side of [1, -1]) for (let c = 0; c < cols; c++) if (whole(c)) solid.push(box(CELL, 0.42, 0.24, x0 + (c + 0.5) * CELL, height + 0.2, side * (deep - 0.12), 0xb5b1a5));
  if (whole(0)) for (const [dx, h] of [[0.8, 3.4], [3.6, 2.6]]) solid.push(bar([x0 + dx, height, 1], [x0 + dx + 0.3, height + h, 1.1], 0.05, 0x3a3f42), bar([x0 + dx - 0.5, height + h * 0.86, 1.1], [x0 + dx + 1, height + h * 0.9, 1.1], 0.035, 0x3a3f42));
  if (gone(cols - 1, rows - 1)) {
    // What has come down lies in front of the hole.
    const r = mulberry32(5);
    for (let i = 0; i < 16; i++) {
      const [x, z, k] = [x0 + (cols - 3.2 + r() * 4) * CELL, (r() * 2 - 1) * (deep + 2.2), 0.6 + r() * 1.5];
      solid.push(box(k * 1.6, 0.26, k * 1.3, 0, 0, 0, [CONCRETE, 0x8a867b, 0xb0aca0, 0xa8755c][i % 4]).rotateX(r() - 0.5).rotateZ((r() - 0.5) * 1.3).rotateY(r() * 6).translate(x, 0.3 + r() * 1.3, z));
    }
  }

  const far = new Sheet();
  const strips = new Sheet();
  const snow: BufferGeometry[] = [];
  for (let c = 0; c < cols; ) {
    let e = c;
    while (e < cols && top(e) === top(c)) e++;
    const [left, right, high] = [x0 + c * CELL, x0 + e * CELL, foot + top(c) * FLOOR];
    const [mid, w] = [(left + right) / 2, right - left];
    for (const face of [0, 2]) {
      far.wall(face, face === 0 ? mid : -mid, high / 2 - 0.6, w, high + 1.2, deep, 0xe6e6e6);
      for (let r = 0; r < top(c); r++) for (let k = 0; k < Math.round(w / 6); k++) strips.wall(face, (face === 0 ? 1 : -1) * (left + 6 * k + 3), foot + (r + 0.54) * FLOOR, 4.2, 1.4, deep + 0.3, (r + k) % 3 ? 0x4a5a61 : 0x34424a);
    }
    for (const face of [1, 3]) far.wall(face, 0, high / 2 - 0.6, deep * 2, high + 1.2, face === 1 ? right : -left, 0xdadada);
    strips.flat(left, right, -deep, deep, high, ROOF);
    snow.push(box(w - 0.7, 0.3, deep * 2 - 0.7, mid, high + 0.14, 0, 0xffffff), ...[1, -1].map((side) => box(w + 0.1, 0.16, 0.42, mid, high + 0.49, side * (deep - 0.12), 0xffffff)));
    c = e;
  }
  return [part(kind, 'plaster', merge([walls.build(), ...porchBoxes]), 'near'), part(kind, 'plain', merge([rest.build(), ...solid]), 'near'), part(kind, 'plaster', far.build(), 'far'), part(kind, 'plain', strips.build(), 'far'), part(kind, 'snow', merge(snow))];
}

/** Ivy that climbs a front from the ground, and bushes that have found a roof. */
function overgrown(kind: PropKind, half: number, deep: number, high: number, seed: number): Part[] {
  const rng = mulberry32(hashInts(seed, 78));
  const near: BufferGeometry[] = [];
  const far: BufferGeometry[] = [];
  const greys = [0xffffff, 0xe2e2e2, 0xcfcfcf, 0xededed];
  // Every plant is one stem of leaves that gets narrower and wanders to one side.
  for (let n = 0; n < 5; n++) {
    const face = n % 5 === 3 ? 0 : 1;
    const x = (rng() * 2 - 1) * (half - 1.5);
    const tall = high * (0.25 + rng() * 0.6);
    const drift = (rng() - 0.5) * 0.5;
    const z = (rng() - 0.5) * deep;
    for (let y = 0.3; y < tall; ) {
      const wide = 1.9 * (1 - (0.75 * y) / tall);
      for (let k = Math.ceil(wide * 1.3); k > 0; k--) {
        const [aside, r] = [drift * y + (rng() * 2 - 1) * wide, 0.42 + rng() * 0.42];
        near.push(blob(r, face ? x + aside : half, y + rng() * 0.8, face ? deep : z + aside, 0.8, greys[Math.floor(rng() * 4)], 0).applyMatrix4(squash(face, half, deep)));
      }
      y += 0.85;
    }
    far.push(blob(1.5, face ? x + drift * tall * 0.4 : half, tall * 0.42, face ? deep : z, tall * 0.27, greys[n % 4], 0).applyMatrix4(squash(face, half, deep)));
  }
  for (let n = 0; n < 5; n++) {
    const [x, z, r] = [(rng() * 2 - 1) * (half - 1), (rng() * 2 - 1) * (deep - 1.2), 0.6 + rng() * 0.9];
    near.push(blob(r, x, high + r * 0.5, z, 0.8, greys[(n + 1) % 4], 0));
    if (n < 3) far.push(blob(r * 1.2, x, high + r * 0.5, z, 0.8, 0xe4e4e4, 0));
  }
  return [part(kind, 'ivy', crown(high / 2, near), 'near'), part(kind, 'ivy', crown(high / 2, far), 'far')];
}

/** Presses leaves against a wall: everything keeps its place along it and gets a third of its depth. */
function squash(face: number, half: number, deep: number): Matrix4 {
  const m = new Matrix4();
  return face ? m.makeScale(1, 1, 0.34).setPosition(0, 0, deep * 0.66) : m.makeScale(0.34, 1, 1).setPosition(half * 0.66, 0, 0);
}

/** Letters of iron, made of bars, one metre wide and 1.6 high. */
const LETTERS: Record<string, [number, number, number, number][]> = {
  К: [[-0.4, 0, -0.4, 1.6], [-0.4, 0.75, 0.4, 1.6], [-0.4, 0.85, 0.4, 0]],
  И: [[-0.4, 0, -0.4, 1.6], [0.4, 0, 0.4, 1.6], [-0.4, 0.1, 0.4, 1.5]],
  Н: [[-0.4, 0, -0.4, 1.6], [0.4, 0, 0.4, 1.6], [-0.4, 0.8, 0.4, 0.8]],
  О: [[-0.4, 0, -0.4, 1.6], [0.4, 0, 0.4, 1.6], [-0.4, 0, 0.4, 0], [-0.4, 1.6, 0.4, 1.6]],
};

/** The cinema, with a letter that has let go, and a grocery with nothing behind the glass. */
function shops(): Part[] {
  const cinema = new Sheet();
  const [w, d, h] = [11, 8, 8.4];
  for (const face of [0, 1, 2, 3]) cinema.wall(face, 0, h / 2 - 0.6, (face % 2 ? d : w) * 2, h + 1.2, face % 2 ? w : d, 0xd8d2c2);
  cinema.flat(-w, w, -d, d, h, ROOF);
  for (let i = 0; i < 6; i++) {
    cinema.wall(0, -8.4 + i * 3.35, 1.9, 2.7, 3.2, d + 0.16, i % 3 === 1 ? HOLE : PANE);
    cinema.wall(0, -8.4 + i * 3.35, 1.9, 0.08, 3.2, d + 0.3, FRAME);
  }
  // A mosaic over the entrance: the sun, and somebody who flies towards it.
  const tiles = [0x3f7fa6, 0x4c8fb5, 0x35708f, 0x5b9cbd];
  const r = mulberry32(9);
  for (let x = 0; x < 22; x++) {
    for (let y = 0; y < 4; y++) {
      const [px, py] = [-9.4 + x * 0.9, 4.5 + y * 0.9];
      const sun = Math.hypot(px - 5.6, py - 5.9);
      const ray = Math.abs(Math.sin(Math.atan2(py - 5.9, px - 5.6) * 6)) > 0.72 && sun < 5.2;
      const man = Math.abs(py - 5.4 - (px + 4) * 0.16) < 0.5 && px > -6.4 && px < -1.8;
      if (r() < 0.07) continue;
      cinema.wall(0, px, py, 0.84, 0.84, d + 0.18, man ? 0xf0ede2 : sun < 1.3 ? 0xe8b13a : ray ? 0xd9713a : tiles[Math.floor(r() * 4)]);
    }
  }
  const sign = [...'КИНО'].flatMap((c, i) => {
    const loose = i === 1;
    return LETTERS[c].map(([x0, y0, x1, y1]) => {
      const g = bar([x0 * 1.5, y0 * 1.5, 0], [x1 * 1.5, y1 * 1.5, 0], 0.16, 0xc8402b);
      return (loose ? g.rotateZ(-0.34).translate(0.2, -0.35, 0) : g).translate(-3.3 + i * 2.2, h + 0.5, d - 0.7);
    });
  });
  const store = new Sheet();
  const [sw, sd, sh] = [9, 5, 4.2];
  for (const face of [0, 1, 2, 3]) store.wall(face, 0, sh / 2 - 0.6, (face % 2 ? sd : sw) * 2, sh + 1.2, face % 2 ? sw : sd, 0xc9c2b0);
  store.flat(-sw, sw, -sd, sd, sh, ROOF);
  for (let i = 0; i < 6; i++) store.wall(0, -7.1 + i * 2.85, 1.6, 2.5, 2.5, sd + 0.14, [PANE, HOLE, BOARD, PALE, PANE, HOLE][i]);
  store.wall(0, 0, 3.55, 17, 0.9, sd + 0.16, 0x3f7f86);
  for (const x of [-6.6, -4.9, -2.2, -0.6, 2.4, 5.8]) store.wall(0, x, 3.55, 0.9, 0.5, sd + 0.32, 0xe9e2cd);
  return [
    part('cinema', 'plain', merge([cinema.build(), box(20, 0.35, 3.2, 0, 3.75, d + 1.5, CONCRETE), ...[-9, -3, 3, 9].map((x) => cyl(0.24, 0.24, 4.4, x, -0.6, d + 2.7, 0xc9c4b5, 7)), box(21, 0.4, 4, 0, 0.1, d + 1.8, CONCRETE), box(9.6, 0.14, 0.14, 0, h + 0.4, d - 0.7, RUST), ...sign])),
    part('cinema', 'snow', merge([box(w * 2 - 0.5, 0.3, d * 2 - 2, 0, h + 0.14, -0.7, 0xffffff), box(20.2, 0.2, 3.2, 0, 4.0, d + 1.5, 0xffffff)])),
    ...overgrown('cinema', w, d, h, 3),
    part('store', 'plain', merge([store.build(), box(18.6, 0.24, 2, 0, 3.05, sd + 1, CONCRETE), box(18.4, 0.4, 0.3, 0, sh + 0.2, sd - 0.1, CONCRETE), box(1.5, 0.9, 0.9, 5.6, 0.45, sd + 1.6, 0x5f7f8c), ball(0.5, -6, 0.4, sd + 1.9, RUST, 1, 0.8, 1, 0)])),
    part('store', 'snow', merge([box(sw * 2 - 0.5, 0.3, sd * 2 - 0.8, 0, sh + 0.14, -0.2, 0xffffff), box(18.4, 0.16, 2, 0, 3.22, sd + 1, 0xffffff)])),
    ...overgrown('store', sw, sd, sh, 6),
  ];
}

/** Halls of brick with roofs like saws, and everything that stands around them. */
function works(): Part[] {
  const [BRICK, DARK, SEAM, GLASS] = [0xc27a5c, 0xa8644a, 0x8f5640, 0x44636c];
  const hall = (kind: PropKind, half: number, deep: number, high: number, teeth: number, seed: number): Part[] => {
    const r = mulberry32(seed);
    const s = new Sheet();
    const extra: BufferGeometry[] = [];
    for (const face of [0, 1, 2, 3]) {
      const [wide, out] = face % 2 ? [deep * 2, half] : [half * 2, deep];
      s.wall(face, 0, high / 2 - 0.6, wide, high + 1.2, out, BRICK);
      const n = Math.round(wide / 5);
      for (let i = 0; i < n; i++) {
        const x = -wide / 2 + ((i + 0.5) * wide) / n;
        if (face === 0 && i === 1) {
          // The gate, half open.
          s.wall(face, x, 2.3, 4.2, 4.8, out + 0.16, HOLE);
          s.wall(face, x - 1.1, 2.3, 2.1, 4.8, out + 0.34, 0x7a5a45);
          continue;
        }
        const tall = high * 0.56;
        s.wall(face, x, high * 0.52, 2.9, tall + 0.4, out + 0.16, SEAM);
        for (let p = 0; p < 3; p++) for (let q = 0; q < 4; q++) s.wall(face, x - 0.88 + p * 0.88, high * 0.52 - tall / 2 + ((q + 0.5) * tall) / 4, 0.76, tall / 4 - 0.12, out + 0.32, r() < 0.3 ? HOLE : r() < 0.2 ? 0x8fa6a5 : GLASS);
      }
      for (let i = 0; i <= n; i++) s.wall(face, -wide / 2 + (i * wide) / n, high / 2, 0.7, high, out + 0.24, DARK);
      s.wall(face, 0, high - 0.5, wide, 0.5, out + 0.42, 0xd0906f);
    }
    s.flat(-half, half, -deep, deep, high, 0x5b514b);
    const step = (half * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
      const [x0, x1, y1] = [-half + i * step, -half + (i + 1) * step, high + 3.1];
      s.quad([x0, high, deep], [x0, high, -deep], [x0, y1, -deep], [x0, y1, deep], GLASS);
      s.quad([x0, y1, deep], [x0, y1, -deep], [x1, high, -deep], [x1, high, deep], i % 2 ? 0x74564a : 0x6a5a52);
      s.quad([x0, high, deep], [x1, high, deep], [x1, high, deep], [x0, y1, deep], BRICK);
      s.quad([x1, high, -deep], [x0, high, -deep], [x0, y1, -deep], [x0, y1, -deep], BRICK);
      s.quad([x0, high, -deep], [x0, high, deep], [x0, y1, deep], [x0, y1, -deep], 0x4a3a34);
      for (let k = 0; k < 4; k++) extra.push(box(0.1, 3, 0.12, x0 - 0.03, high + 1.55, -deep + ((k + 0.5) * deep) / 2, RUST));
    }
    const drifts = new Sheet();
    for (let i = 0; i < teeth; i++) {
      const [x0, x1, y1] = [-half + i * step, -half + (i + 1) * step, high + 3.25];
      drifts.quad([x0 + 0.1, y1, deep - 0.1], [x0 + 0.1, y1, -deep + 0.1], [x1, high + 0.2, -deep + 0.1], [x1, high + 0.2, deep - 0.1], 0xffffff);
      drifts.quad([x0 + 0.1, y1 - 0.3, deep], [x1, high - 0.1, deep], [x1, high + 0.2, deep - 0.1], [x0 + 0.1, y1, deep - 0.1], 0xe4edf3);
    }
    return [part(kind, 'plain', merge([s.build(), ...extra])), part(kind, 'snow', drifts.build())];
  };
  const bands = Array.from({ length: 9 }, (_, i) => {
    const at = (k: number) => 2.4 - (k / 9) * 0.95;
    return cyl(at(i), at(i + 1), 4.6, 0, -0.8 + i * 4.6, 0, i > 6 ? (i % 2 ? 0xe6e0d2 : 0xb5382a) : i % 2 ? BRICK : 0xcf8666, 12);
  });
  const curve = Array.from({ length: 10 }, (_, i) => {
    const t = i / 9;
    return new Vector2(11.2 + 7.6 * (1 - t / 0.72) ** 2 * (t < 0.72 ? 1 : 0.5), -1 + t * 45);
  });
  const shell = new LatheGeometry(curve, 20);
  const inner = new LatheGeometry(curve.map((p) => new Vector2(p.x - 0.4, p.y)).reverse(), 20);
  const pole = (x: number, z: number, h: number) => [box(0.3, h, 0.3, x, h / 2 - 0.6, z, RUST), box(0.5, 0.3, 0.5, x, -0.1, z, CONCRETE)];
  const crate = (x: number, y: number, z: number, turn: number) => box(6, 2.5, 2.4, 0, 0, 0, 0xffffff).rotateY(turn).translate(x, y + 1.25, z);
  return [
    ...hall('factory', 20, 9, 9.6, 6, 21),
    ...hall('depot', 11, 7, 6.6, 3, 22),
    part('stack', 'plain', merge([...bands, ring(1.62, 0.1, 0, 0, 0, RUST).rotateX(Math.PI / 2).translate(0, 38, 0), ...[8, 16, 24, 32].map((y) => box(0.12, 7, 0.5, 0, y, 2.55 - y * 0.024, 0x3a3f42))])),
    part('cooler', 'plain', merge([paint(shell, 0xb9b5a8), paint(inner, 0x4b4a47), ...Array.from({ length: 20 }, (_, i) => cyl(0.35, 0.35, 3, Math.sin(i * 0.314) * 18.6, -2.4, Math.cos(i * 0.314) * 18.6, 0x8f8b80, 5)), ring(11.4, 0.3, 0, 0, 0, 0x9a5a3a).rotateX(Math.PI / 2).translate(0, 43.6, 0)])),
    part('tank', 'plain', merge([cyl(7, 7, 10.6, 0, -0.6, 0, 0xa8a294, 18), cone(7.2, 1.7, 0, 10, 0, 0x8d8779, 18), ...[2.4, 5, 7.6].map((y) => cyl(7.06, 7.06, 0.16, 0, y, 0, RUST, 18)), ...[0.3, 1.4, 2.9, 4.4, 5.6].map((a, i) => box(1 + (i % 3) * 0.5, 3 + i * 0.8, 0.06, 0, 0, 0, RUST).translate(0, 8.4 - i * 0.7, 7.0).rotateY(a)), box(0.9, 10, 0.1, 0, 4.6, 7.12, 0x4a4f52)])),
    part('tank', 'snow', merge([cone(7.1, 1.65, 0, 10.2, 0, 0xffffff, 18)])),
    part('pipes', 'snow', merge([box(16.6, 0.14, 0.6, 0, 5.68, 0.45, 0xffffff), box(16.6, 0.1, 0.36, 0, 5.26, -0.6, 0xffffff)])),
    part('pipeGate', 'snow', merge([box(17.4, 0.14, 0.6, 0, 8.18, 0.45, 0xffffff), box(17.4, 0.1, 0.36, 0, 7.76, -0.6, 0xffffff)])),
    part('crates', 'snow', merge([box(5.9, 0.24, 2.3, 0.5, 5.12, 0.1, 0xffffff), box(5.9, 0.24, 2.3, -0.8, 2.62, 2.9, 0xffffff)])),
    part('scrap', 'snow', merge([blob(1.9, 0, 0.8, 0, 0.42, 0xffffff), blob(1.1, 2, 0.6, 0.8, 0.42, 0xffffff)])),
    // A line of pipes on trestles beside the road, and the place where it climbs over it.
    part('pipes', 'plain', merge([lying(0.55, 16.6, 0, 5.1, 0.45, 'x', 0x9c958a, 9), lying(0.34, 16.6, 0, 4.9, -0.6, 'x', RUST, 8), ...[-5, 1.6].map((x) => box(1.6, 0.75, 1.5, x, 5.1, 0.45, 0xc9c2b0)), ...[-7, 0].flatMap((x) => [...pole(x, 1, 5.1), ...pole(x, -1.1, 5.1), box(0.3, 0.3, 2.7, x, 4.4, 0, RUST), bar([x, 0.4, 1], [x, 4.3, -1.1], 0.06, RUST)])])),
    part('pipeGate', 'plain', merge([lying(0.55, 17.5, 0, 7.6, 0.45, 'x', 0x9c958a, 9), lying(0.34, 17.5, 0, 7.4, -0.6, 'x', RUST, 8), ...[1, -1].flatMap((s) => [cyl(0.55, 0.55, 8.4, s * 8.7, -0.6, 0.45, 0x9c958a, 9), cyl(0.34, 0.34, 8.2, s * 8.5, -0.6, -0.6, RUST, 8), ball(0.6, s * 8.7, 7.6, 0.45, 0x9c958a), ...pole(s * 7.2, 1.1, 7.6), ...pole(s * 7.2, -1.2, 7.6), box(0.3, 0.3, 2.9, s * 7.2, 6.9, 0, RUST)]), ...[-5, -1.4, 2.6].map((x) => box(2.2, 0.8, 1.6, x, 7.6, 0.45, 0xc9c2b0)), box(3.2, 0.9, 0.1, 0, 6.35, 1.1, 0xe0b23c), ...[-1.1, -0.35, 0.4, 1.15].map((x) => box(0.34, 0.94, 0.12, x, 6.35, 1.1, 0x24282a))])),
    part('crates', 'case', merge([crate(0, 0, 0, 0), crate(0.5, 2.5, 0.1, 0.08), crate(-0.8, 0, 2.9, -0.1)])),
    part('crates', 'plain', merge([...[-2.4, -1.2, 0, 1.2, 2.4].flatMap((x) => [box(0.12, 2.3, 0.06, x, 1.25, 1.22, 0x3a2f28), box(0.12, 2.3, 0.06, x + 0.5, 3.75, 1.32, 0x3a2f28)]), box(1.6, 1.1, 0.05, 1.9, 3.4, 1.33, RUST), box(2.2, 0.8, 0.05, -1.2, 0.6, 1.23, RUST)])),
    part('gantry', 'plain', merge([...[8, -8].flatMap((x) => [2.4, -2.4].flatMap((z) => [bar([x, 0, z * 1.3], [x * 0.94, 10.6, z * 0.5], 0.24, 0xc99a34)]).concat([box(0.5, 0.5, 7, x, 0.3, 0, RUST)])), box(24, 1.1, 0.5, 0, 11, 1.1, 0xc99a34), box(24, 1.1, 0.5, 0, 11, -1.1, 0xc99a34), box(2.4, 1.7, 2.6, -3, 12, 0, 0x8a6a35), bar([-3, 11, 0], [-3, 4.2, 0], 0.05, 0x24282a), box(0.7, 0.9, 0.4, -3, 4, 0, 0x24282a), box(1.9, 2, 1.9, 7.4, 9.4, 1.9, 0xb5b1a5)])),
    part('scrap', 'plain', merge([blob(2.4, 0, 0.2, 0, 0.6, 0x5c4a3e), blob(1.6, 2, 0.1, 0.8, 0.6, 0x6b4a38), ...Array.from({ length: 9 }, (_, i) => bar([Math.sin(i * 2.4) * 1.6, 0.6, Math.cos(i * 2.4) * 1.3], [Math.sin(i * 2.4 + 0.7) * 2.6, 1.3 + (i % 4) * 0.35, Math.cos(i * 2.4 + 0.9) * 2.1], 0.07 + (i % 3) * 0.04, [RUST, 0x7d7f80, 0xa8623f][i % 3])), lying(0.5, 0.35, -1.4, 1.2, 1.1, 'x', 0x24282a, 10)])),
  ];
}

/** What stands along the street. */
/** A galvanised rubbish bin: 68 cm high, so that a raccoon on its hind legs looks over it. */
function bin(): BufferGeometry {
  const [tin, rim, dark] = [0x9aa4a6, 0xb9c2c2, 0x2a2e2e];
  return merge([
    cyl(0.25, 0.3, 0.64, 0, 0.02, 0, tin, 10),
    ...[0.14, 0.38].map((y) => cyl(0.27 + y * 0.075, 0.273 + y * 0.075, 0.035, 0, y, 0, rim, 10)),
    cyl(0.325, 0.325, 0.045, 0, 0.64, 0, rim, 10),
    cyl(0.285, 0.285, 0.012, 0, 0.682, 0, dark, 10),
    // Rags and paper that reach over the edge.
    blob(0.11, 0.12, 0.68, 0.08, 0.5, 0xd8d2bf, 0),
    blob(0.09, -0.14, 0.68, -0.05, 0.55, 0x7a8f6a, 0),
    box(0.14, 0.012, 0.11, -0.05, 0.695, 0.14, 0xb5623f),
    // Handles.
    ...[1, -1].map((s) => box(0.05, 0.03, 0.14, s * 0.32, 0.55, 0, dark)),
    // The lid, leaning against it.
    ...[cyl(0.31, 0.31, 0.028, 0, 0, 0, 0x848f91, 10), cyl(0.22, 0.17, 0.035, 0, 0.028, 0, tin, 10), ring(0.07, 0.014, 0, 0, 0, dark).rotateX(Math.PI / 2).translate(0, 0.078, 0)].map((g) => g.rotateZ(1.3).translate(-0.45, 0.29, 0.08)),
    // A tin, a fish bone, peel.
    cyl(0.055, 0.055, 0.14, 0, 0, 0, 0xc25b45, 8).rotateX(1.57).translate(0.46, 0.055, 0.28),
    bar([0.36, 0.015, -0.3], [0.6, 0.015, -0.16], 0.009, 0xeae5d5),
    ...[0.42, 0.47, 0.52].map((x, i) => bar([x - 0.04, 0.015, -0.21 + i * 0.03], [x + 0.03, 0.015, -0.32 + i * 0.03], 0.006, 0xeae5d5)),
    box(0.13, 0.015, 0.07, 0.14, 0.008, 0.47, 0xe2b13c, 0.1),
    box(0.1, 0.015, 0.12, -0.28, 0.008, 0.44, 0xddd8c8),
  ]);
}

function street(): Part[] {
  const lantern = (lean: number, broken: boolean) => merge([cyl(0.13, 0.09, 7.6, 0, -0.4, 0, 0x7d817e, 7), cyl(0.2, 0.18, 0.8, 0, -0.4, 0, 0x676b69, 7), ...(broken ? [bar([0, 7.1, 0], [0, 5.9, 0.9], 0.05, 0x7d817e), box(0.26, 0.14, 0.7, 0, 5.6, 1.05, 0x4d5250)] : [bar([0, 7.1, 0], [0, 7.7, 1.5], 0.06, 0x7d817e), box(0.3, 0.15, 0.85, 0, 7.72, 1.85, 0x4d5250), box(0.22, 0.05, 0.6, 0, 7.62, 1.85, 0xa9b3b0)])]).rotateX(lean);
  /** A car that has been waiting for thirty years: no glass, flat tyres. */
  const old = (long: boolean): [BufferGeometry, BufferGeometry] => [
    merge([taper(0.3, 0.82, [0.82, 2.05, -2.05], [0.78, 1.98, -2.0], 0xffffff), taper(0.82, 1.34, [0.74, long ? 0.75 : 0.62, long ? -1.95 : -1.35], [0.6, 0.3, long ? -1.7 : -0.95], 0xf0f0f0)]),
    merge([
      taper(0.88, 1.26, [0.76, 0.66, long ? -1.86 : -1.24], [0.64, 0.36, long ? -1.66 : -0.98], HOLE), box(1.6, 0.1, 0.06, 0, 0.42, 2.07, 0x8c9294), box(1.6, 0.1, 0.06, 0, 0.42, -2.07, 0x8c9294), box(1.1, 0.16, 0.05, 0, 0.64, 2.02, 0x2a2f31), ...[0.58, -0.58].map((x) => box(0.24, 0.2, 0.06, x, 0.66, 2.03, 0xb9bdb6)),
      ...[[0.79, 1.3], [-0.79, 1.3], [0.79, -1.3], [-0.79, -1.3]].map(([x, z], i) => lying(i === 2 ? 0.2 : 0.27, 0.18, x, 0.2, z, 'x', 0x1d2021, 9)),
      box(0.7, 0.04, 0.9, 0.2, 0.84, 1.4, RUST), box(0.04, 0.3, 1.1, 0.8, 0.52, -0.6, RUST), box(0.04, 0.24, 0.8, -0.81, 0.45, 0.9, RUST),
    ]),
  ];
  const [sedan, sedanRest] = old(false);
  const [estate, estateRest] = old(true);
  const plates = mulberry32(31);
  const pavement = Array.from({ length: 10 }, (_, i) => {
    const [x, z] = [((i % 2) - 0.5) * 1.12, (Math.floor(i / 2) - 2) * 1.05];
    return plates() < 0.12 ? null : box(1.02, 0.12, 0.96, 0, 0, 0, [0xffffff, 0xf0ede4, 0xe4e1d8, 0xfaf7ee][Math.floor(plates() * 4)]).rotateX((plates() - 0.5) * 0.14).rotateZ((plates() - 0.5) * 0.16).rotateY((plates() - 0.5) * 0.1).translate(x, 0.03 + plates() * 0.05, z);
  }).filter((g) => g !== null);
  const cabins = [0xd9a93c, 0xc8402b, 0x3f7fa6, 0x4d8f5f];
  const spoke = (a: number, r: number): [number, number] => [Math.sin(a) * r, 15.2 + Math.cos(a) * r];
  const wheel = Array.from({ length: 12 }, (_, i) => {
    const [x, y] = spoke(i * 0.5236, 13);
    const roll = i === 4;
    return [bar([0, 15.2, 0.7], [x, y, 0.7], 0.09, 0x9aa09e), bar([0, 15.2, -0.7], [x, y, -0.7], 0.09, 0x9aa09e), box(0.12, 0.12, 1.5, x, y, 0, RUST), ...(roll ? [] : [box(1.7, 1.15, 1.5, x, y - 1.5, 0, cabins[i % 4]), box(1.8, 0.1, 1.6, x, y - 0.2, 0, 0xe6e0d2), ...[0.75, -0.75].map((d) => bar([x + d, y - 0.95, 0], [x + d * 0.9, y - 0.2, 0], 0.04, 0xe6e0d2))])];
  }).flat();
  return [
    part('lantern', 'plain', lantern(0.02, false)),
    part('lanternBent', 'plain', lantern(0.13, true)),
    part('curb', 'stone', merge([-1.5, -0.5, 0.5, 1.5].map((z, i) => box(0.2, 0.34, 0.94, (i % 3) * 0.015, 0.0 + (i === 2 ? -0.03 : 0), z, i % 2 ? 0xffffff : 0xf0eee6)))),
    part('pavement', 'stone', merge(pavement)),
    // A dented bin with its lid pushed off, and what somebody has pulled out of it.
    part('bin', 'plain', bin()),
    part('bin', 'snow', ball(0.2, -0.52, 0.34, 0.06, 0xffffff, 0.5, 1.1, 1, 0)),
    part('sedan', 'snow', merge([box(1.24, 0.2, 1.3, 0, 1.4, -0.35, 0xffffff), box(1.45, 0.16, 1.2, 0, 0.88, 1.35, 0xffffff), box(1.45, 0.16, 0.6, 0, 0.88, -1.65, 0xffffff)])),
    part('estate', 'snow', merge([box(1.24, 0.2, 2, 0, 1.4, -0.7, 0xffffff), box(1.45, 0.16, 1.2, 0, 0.88, 1.35, 0xffffff)])),
    part('tram', 'snow', merge([box(2.3, 0.24, 9.5, 0, 3.44, 0, 0xffffff)])),
    part('sedan', 'faded', sedan), part('sedan', 'plain', sedanRest),
    part('estate', 'faded', estate), part('estate', 'plain', estateRest),
    part('tram', 'plain', merge([
      box(2.4, 1.3, 9.6, 0, 1.35, 0, 0xb5382a), box(2.36, 1.05, 9.5, 0, 2.45, 0, HOLE), box(2.42, 0.4, 9.7, 0, 3.15, 0, 0xe2d8bd), box(2.44, 0.2, 9.64, 0, 1.75, 0, 0xe2d8bd), ...Array.from({ length: 8 }, (_, i) => box(2.42, 1.05, 0.16, 0, 2.45, -4.7 + i * 1.343, 0xe2d8bd)),
      ...[-2.8, 2.8].flatMap((z) => [box(1.8, 0.5, 2, 0, 0.45, z, 0x2f3436), ...[1, -1].map((s) => lying(0.36, 0.14, s * 0.8, 0.36, z, 'x', 0x24282a, 9))]), bar([0, 3.35, -0.5], [0, 4.9, 1.2], 0.05, 0x3a3f42), bar([0, 4.9, 1.2], [0, 5.5, 0.1], 0.05, 0x3a3f42), box(0.06, 0.9, 2, 1.22, 1.2, 1.4, RUST), box(0.06, 0.7, 1.5, -1.22, 1.1, -2.2, RUST),
    ])),
    part('ferris', 'plain', merge([...[0.7, -0.7].map((z) => ring(13, 0.13, 0, 15.2, z, 0xb9bdb6)), ...[0.7, -0.7].map((z) => ring(8.4, 0.08, 0, 15.2, z, RUST)), ...wheel, cyl(0.6, 0.6, 3.2, 0, 0, 0, 0x5f676a, 10).rotateX(Math.PI / 2).translate(0, 15.2, -1.6), ...[2, -2].flatMap((z) => [bar([-6.6, 0, z * 1.5], [0, 15.2, z * 0.85], 0.24, 0x7fa3ad), bar([6.6, 0, z * 1.5], [0, 15.2, z * 0.85], 0.24, 0x7fa3ad)]), box(15, 0.5, 8, 0, 0.1, 0, CONCRETE)])),
    // A fence of concrete panels with a pattern everybody knows who grew up behind one.
    part('slabFence', 'snow', merge([box(3.9, 0.16, 0.26, 0, 2.36, 0, 0xffffff)])),
    part('slabFence', 'plain', merge([box(3.9, 2.3, 0.14, 0, 1.15, 0, 0xb0ac9f), box(0.24, 2.5, 0.3, -1.95, 1.15, 0, 0x9d9a90), ...[-1.3, 0, 1.3].flatMap((x) => [0.65, 1.7].flatMap((y) => [1, -1].map((s) => cone(0.52, 0.16, 0, 0, 0, 0xc4c0b2, 4).rotateY(Math.PI / 4).rotateX((s * Math.PI) / 2).translate(x, y, s * 0.07))))])),
    part('slabFallen', 'plain', merge([box(3.9, 0.14, 2.3, 0.2, 0.25, 0.9, 0xb0ac9f).rotateX(0.12), box(0.24, 1.6, 0.3, -1.95, 0.7, 0, 0x9d9a90)])),
    part('swing', 'plain', merge([...[1.6, -1.6].flatMap((x) => [bar([x, 0, 1], [x, 2.6, 0], 0.06, 0x3f7fa6), bar([x, 0, -1], [x, 2.6, 0], 0.06, 0x3f7fa6)]), bar([-1.6, 2.6, 0], [1.6, 2.6, 0], 0.06, 0x3f7fa6), ...[-0.7, 0.7].flatMap((x) => [bar([x - 0.25, 2.6, 0], [x - 0.25, 0.6, 0.2], 0.02, 0x24282a), bar([x + 0.25, 2.6, 0], [x + 0.25, x > 0 ? 1.1 : 0.6, 0.2], 0.02, 0x24282a)]), box(0.6, 0.06, 0.3, -0.7, 0.6, 0.2, 0xc8402b), box(0.6, 0.06, 0.3, 0.7, 0.75, 0.25, 0xd9a93c)])),
    part('rocketSlide', 'plain', merge([...[0, 1.05, 2.1, 3.15, 4.2].map((a) => bar([Math.sin(a * 1.2) * 1.1, 0, Math.cos(a * 1.2) * 1.1], [Math.sin(a * 1.2) * 0.9, 3.4, Math.cos(a * 1.2) * 0.9], 0.05, 0xc8402b)), ...[0.9, 1.9, 2.9].map((y) => ring(1.0, 0.05, 0, 0, 0, 0xe6e0d2).rotateX(Math.PI / 2).translate(0, y, 0)), cone(1, 1.7, 0, 3.4, 0, 0x3f7fa6, 8), box(0.8, 0.08, 3.6, 0, 0, 0, 0xb9bdb6).rotateX(0.62).translate(0, 1.15, 2.3)])),
  ];
}

/** One window in the whole town is lit. Somebody has put a flower on the sill, and a cat has found it. */
function light(): Part[] {
  return [
    part('lastLight', 'window', merge([box(1.72, 1.46, 0.05, 0, 0, 0.02, 0xffffff)])),
    part('lastLight', 'plain', merge([box(0.07, 1.46, 0.06, 0.12, 0, 0.04, FRAME), box(1.8, 0.07, 0.16, 0, -0.76, 0.08, FRAME), taper(-0.72, -0.52, [0.09, 0.05, -0.02], [0.12, 0.06, -0.02], 0x7a3f2a).translate(-0.5, 0, 0.05), ...[-0.12, 0, 0.12].map((x) => bar([-0.5, -0.52, 0.06], [-0.5 + x, -0.24 + Math.abs(x) * -0.4, 0.06], 0.025, 0x1f2c1c)), box(0.26, 0.3, 0.04, 0.52, -0.57, 0.06, 0x15171a), box(0.2, 0.17, 0.04, 0.6, -0.36, 0.06, 0x15171a), ...[0.53, 0.67].map((x) => box(0.05, 0.08, 0.04, x, -0.25, 0.06, 0x15171a)), bar([0.4, -0.7, 0.06], [0.2, -0.5, 0.06], 0.025, 0x15171a)])),
  ];
}

export function cityParts(): Part[] {
  return [
    ...block({ kind: 'panel5', cols: 12, rows: 5, deep: 5.6, porches: (c) => c % 4 === 0 || c % 4 === 3 }, 1),
    ...overgrown('panel5', 18, 5.6, 15.7, 1),
    ...block({ kind: 'ruin5', cols: 12, rows: 5, deep: 5.6, porches: (c) => c % 4 === 0, gone: (c, r) => r >= [5, 5, 5, 5, 5, 5, 5, 4, 4, 2, 1, 1][c] }, 2),
    ...overgrown('ruin5', 12, 5.6, 12, 2),
    ...block({ kind: 'panel9', cols: 6, rows: 9, deep: 6.6, porches: (c) => c === 1 || c === 4 }, 4),
    ...overgrown('panel9', 9, 6.6, 27.7, 4),
    ...shops(),
    ...works(),
    ...street(),
    ...light(),
  ];
}
