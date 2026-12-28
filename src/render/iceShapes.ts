import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, DodecahedronGeometry, IcosahedronGeometry } from 'three';
import type { Part } from './propShapes';
import { bar, blob, box, cone, cyl, lying, merge, paint, taper } from './shapes';

type V3 = [number, number, number];

const c = new Color();
const [SNOW, PALE, BLUE, DEEP] = [0xffffff, 0xdcf1f8, 0x8fd6ea, 0x3fb0d0].map((h) => new Color(h));

/** Ice: snow on what faces up, blue on what faces sideways, deeper towards the foot. height = where it is fully pale. */
function frost(geometry: BufferGeometry, height: number, clear = 0): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    // One tone for a whole facet: ice breaks in planes.
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const up = n.getY(i);
    const t = Math.min(1, Math.max(0, y / height));
    c.copy(DEEP).lerp(BLUE, Math.min(1, t * 2.4 + 0.25 * (1 - clear))).lerp(PALE, t * (0.75 - 0.4 * clear) + 0.12 * Math.sin(i * 1.7));
    if (up > 0.45) c.lerp(SNOW, Math.min(1, (up - 0.45) * 3.4) * (1 - 0.55 * clear));
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

const slab = (w: number, h: number, l: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) => new BoxGeometry(w, h, l).rotateZ(rz).rotateX(rx).rotateY(ry).translate(x, y, z);

/** Floes set on edge where two fields of ice met. */
function hummock(): Part[] {
  const near = [
    slab(2.1, 0.42, 1.7, 0.1, 0.72, 0, 0.75, 0.3, 0.25),
    slab(1.7, 0.36, 1.5, -1.05, 0.5, 0.45, -0.5, 1.2, 0.5),
    slab(1.5, 0.4, 1.3, 1.15, 0.42, -0.35, 0.35, 2.2, -0.62),
    slab(1.0, 0.3, 0.9, 0.35, 1.32, 0.3, -0.9, 0.7, 0.15),
    slab(1.2, 0.34, 1.0, -0.4, 0.3, -1.1, 0.5, 0.2, -0.35),
    slab(0.7, 0.3, 0.7, 1.5, 0.15, 0.9, 0.3, 0.9, 0.2),
    slab(0.8, 0.28, 0.6, -1.75, 0.14, -0.5, 0.15, 2.6, 0.3),
  ];
  const far = [slab(2.3, 0.5, 1.9, 0, 0.7, 0, 0.7, 0.3, 0.25), slab(1.9, 0.5, 1.6, -1.1, 0.42, 0.3, -0.5, 1.2, 0.5), slab(1.7, 0.5, 1.5, 1.2, 0.4, -0.3, 0.35, 2.2, -0.6)];
  return [
    { kind: 'toros', role: 'plain', lod: 'near', geometry: merge(near.map((g) => frost(g, 1.7))) },
    { kind: 'toros', role: 'plain', lod: 'far', geometry: merge(far.map((g) => frost(g, 1.7))) },
  ];
}

/** Pushes the corners of a round shape about, the same corner always the same way. */
function hew(g: BufferGeometry, rough: number, seed: number): BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + rough * Math.sin(x * 1.31 + seed) * Math.cos(z * 1.17 + seed * 2) + rough * 0.6 * Math.sin(y * 1.9 + x + seed);
    p.setXYZ(i, x * k, y * (1 + rough * 0.5 * Math.sin(x * 0.9 + z * 1.3 + seed)), z * k);
  }
  return g;
}

/** Mountains of ice that were on their way when the sea froze. */
function bergs(): Part[] {
  const spire = (r: number, h: number, x: number, z: number, sides: number, seed: number, lean = 0) => hew(new ConeGeometry(r, h, sides, 3).translate(0, h / 2 - 1, 0), 0.16, seed).rotateZ(lean).translate(x, 0, z);
  const peak = [spire(5.2, 15, 0, 0, 7, 1, 0.1), spire(4.1, 9.5, 4.2, 1.2, 6, 2.2, -0.16), spire(4.4, 7, -4.4, -0.8, 6, 3.1, 0.14), hew(new DodecahedronGeometry(4.6, 0).scale(1.7, 0.42, 1.2).translate(0.3, 0.5, 0.6), 0.1, 4)];
  // A gate that the waves had washed out.
  const arch = Array.from({ length: 8 }, (_, i) => {
    const a = 0.12 + (i / 7) * (Math.PI - 0.24);
    const thick = 2.5 + 1.1 * Math.abs(Math.cos(a)) + 0.3 * Math.sin(i * 2.6);
    return hew(new IcosahedronGeometry(thick, 0).scale(1, 0.95, 1.05).translate(Math.cos(a) * 6.3, Math.sin(a) * 7.4 - 0.4, 0.4 * Math.sin(i * 1.9)), 0.1, i);
  });
  arch.push(hew(new DodecahedronGeometry(4.2, 0).scale(1, 1.25, 0.9).translate(-8.4, 1.6, 0.3), 0.12, 9), hew(new DodecahedronGeometry(2.4, 0).translate(9.6, 0.4, 1.2), 0.12, 12));
  return [
    { kind: 'berg', role: 'plain', geometry: merge(peak.map((g) => frost(g, 12, 0.35))) },
    { kind: 'bergGate', role: 'plain', geometry: merge(arch.map((g) => frost(g, 9, 0.35))) },
  ];
}

/** One rib of a ship: where along it, half widths at the keel, the waterline and the rail, and the three heights. */
type Rib = [z: number, w0: number, w1: number, w2: number, y0: number, y1: number, y2: number];

/** Planks from rib to rib, a deck and a flat stern. */
function hull(ribs: Rib[], low: number, high: number, deck: number): BufferGeometry[] {
  const faces: Record<number, number[]> = { [low]: [], [high]: [], [deck]: [] };
  const quad = (tone: number, a: V3, b: V3, d: V3, e: V3) => faces[tone].push(...a, ...b, ...d, ...a, ...d, ...e);
  for (let i = 0; i < ribs.length - 1; i++) {
    const [p, q] = [ribs[i], ribs[i + 1]];
    for (const s of [1, -1]) {
      for (const j of [0, 1]) {
        const at = (r: Rib, k: number): V3 => [s * r[1 + k], r[4 + k], r[0]];
        const [a, b, d, e] = [at(p, j), at(q, j), at(q, j + 1), at(p, j + 1)];
        if (s > 0) quad(j ? high : low, a, e, d, b);
        else quad(j ? high : low, a, b, d, e);
      }
    }
    quad(deck, [-p[3], p[6] - 0.55, p[0]], [-q[3], q[6] - 0.55, q[0]], [q[3], q[6] - 0.55, q[0]], [p[3], p[6] - 0.55, p[0]]);
  }
  const s = ribs[0];
  quad(high, [-s[2], s[5], s[0]], [-s[3], s[6], s[0]], [s[3], s[6], s[0]], [s[2], s[5], s[0]]);
  quad(low, [-s[1], s[4], s[0]], [-s[2], s[5], s[0]], [s[2], s[5], s[0]], [s[1], s[4], s[0]]);
  return Object.entries(faces).map(([tone, at]) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.computeVertexNormals();
    return paint(g, Number(tone));
  });
}

/** Cloth seen from both sides. */
function rag(points: V3[], color: number): BufferGeometry {
  const at: number[] = [];
  for (let i = 1; i < points.length - 1; i++) at.push(...points[0], ...points[i], ...points[i + 1], ...points[0], ...points[i + 1], ...points[i]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.computeVertexNormals();
  return paint(g, color);
}

/** Floes heaved up around a hull that is so long and wide. */
const collar = (long: number, wide: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 6.283;
    const big = 1 + 0.5 * Math.abs(Math.sin(i * 2.3));
    return frost(slab(2.6 * big, 0.55, 2.0 * big, Math.sin(a) * wide * (1 + 0.12 * Math.sin(i * 5)), 0.45 + 0.35 * Math.sin(i * 1.7), Math.cos(a) * long, 0.5 * Math.sin(i * 3.1), a, 0.65 + 0.3 * Math.sin(i * 1.3)), 2);
  });

/** Three masts, torn sails, and nobody on board for a hundred years. */
function schooner(): Part[] {
  const [TAR, WOOD, DECK, SPAR, CLOTH] = [0x4a372c, 0x7d5538, 0xa8906f, 0x6a4f3a, 0xfff6df];
  const ribs: Rib[] = [
    [-12.5, 0.6, 2.0, 2.7, 0.2, 2.6, 6.2],
    [-9, 1.2, 3.0, 3.3, -0.6, 1.8, 5.2],
    [-3, 1.6, 3.6, 3.7, -1, 1.5, 4.2],
    [3.5, 1.5, 3.5, 3.6, -1, 1.5, 4.3],
    [8.5, 0.8, 2.4, 2.9, -0.6, 1.9, 5.0],
    [12, 0.15, 0.7, 1.4, 0.2, 2.6, 5.8],
    [13.8, 0.04, 0.1, 0.3, 1.6, 3.6, 6.4],
  ];
  const parts: BufferGeometry[] = [...hull(ribs, TAR, WOOD, DECK)];
  // A pale line along the rail, broken in places.
  for (let i = 0; i < ribs.length - 1; i++) for (const s of [1, -1]) if ((i + s) % 5) parts.push(bar([s * ribs[i][3], ribs[i][6], ribs[i][0]], [s * ribs[i + 1][3], ribs[i + 1][6], ribs[i + 1][0]], 0.13, 0xb99a6a));
  parts.push(bar([0, 6, 12.5], [0, 8.6, 20], 0.2, SPAR));
  const masts: [z: number, foot: number, high: number][] = [[7, 4.4, 18], [-0.5, 3.6, 20.5], [-7.8, 4.6, 15]];
  masts.forEach(([z, foot, high], m) => {
    parts.push(cyl(0.3, 0.13, high - foot + 1, 0, foot - 1, z, SPAR, 7));
    const yards = m === 2 ? [0.55, 0.85] : [0.42, 0.68, 0.9];
    yards.forEach((k, i) => {
      const y = foot + (high - foot) * k;
      const half = 4.6 - i * 1.05 - (m === 2 ? 0.7 : 0);
      const dip = 0.35 * Math.sin(m * 2.7 + i * 1.9);
      parts.push(bar([-half, y - dip, z + 0.25], [half, y + dip, z + 0.25], 0.12, SPAR));
      if ((m * 3 + i) % 4 === 2) return;
      // What the wind has left of a sail: long in one place, a rag in another.
      const down = (high - foot) * 0.2;
      const edge = [0.95, 0.62, 1.0, 0.4, 0.8].map((d, k2) => d * (0.7 + 0.3 * Math.sin(m * 4 + i * 2.3 + k2 * 1.7)));
      const cloth: V3[] = [[half * 0.9, y + dip * 0.9, z + 0.3]];
      edge.forEach((d, k2) => cloth.push([half * (0.9 - k2 * 0.45), y - down * d, z + 0.75]));
      cloth.push([-half * 0.9, y - dip * 0.9, z + 0.3]);
      parts.push(rag(cloth, i % 2 ? CLOTH : 0xf0e2c0));
    });
    // Ropes to both rails.
    for (const s of [1, -1]) for (const back of [-1.6, 1.4]) parts.push(bar([0, foot + (high - foot) * 0.82, z], [s * 3.3, foot + 0.4, z + back], 0.045, 0x3a3029));
  });
  parts.push(bar([0, 16.5, 7], [0, 8.4, 19.6], 0.045, 0x3a3029), bar([0, 19, -0.5], [0, 16, 7], 0.045, 0x3a3029), bar([0, 14, -7.8], [0, 18, -0.5], 0.045, 0x3a3029));
  // Cabin with a stern gallery, a hatch, a boat turned over, a hole in the side.
  parts.push(box(4.6, 1.7, 3.4, 0, 5.4, -10, 0x7d5638), box(4.9, 0.18, 3.8, 0, 6.3, -10, 0x4d382a), ...[-1.5, 0, 1.5].map((x) => box(0.8, 0.8, 0.1, x, 4.6, -12.75, 0x20303a)), box(2, 0.5, 2.2, 0, 4, 3, 0x7d5638), box(0.12, 1.7, 2.6, 3.62, 2.3, 4.2, 0x17120f));
  const tilt = (g: BufferGeometry) => g.rotateZ(0.2).rotateX(-0.07).translate(0, -0.7, 0);
  const snow = [box(5.2, 0.25, 7, 0, 4.1, -3.2, 0xffffff), box(4.6, 0.3, 3.6, 0, 6.5, -10, 0xffffff), blob(1.8, 0.4, 4.4, 7.6, 0.35, 0xffffff)];
  return [
    { kind: 'schooner', role: 'plain', geometry: merge([tilt(merge(parts)), ...collar(13.6, 5, 17)].map(plainly)) },
    { kind: 'schooner', role: 'snow', geometry: tilt(merge(snow)) },
  ];
}

/** merge() wants every part to have the same attributes. */
const plainly = (g: BufferGeometry) => {
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
};

/** A rusty icebreaker: this time the ice was stronger. */
function icebreaker(): Part[] {
  const [BLACK, RED, DECK, WHITE, RUST, GLASS] = [0x23282c, 0xb23a28, 0x6b4a3c, 0xe7e2d4, 0x9a5230, 0x24404c];
  const ribs: Rib[] = [
    [-17, 1.6, 3.4, 4.2, 0, 1.7, 5.2],
    [-13, 2.6, 4.7, 5.0, -1, 1.4, 4.9],
    [-3, 3.0, 5.2, 5.3, -1.2, 1.3, 4.9],
    [7, 2.8, 5.0, 5.2, -1.2, 1.4, 5.5],
    [13, 1.4, 3.4, 4.1, -0.6, 2.0, 6.6],
    [17.5, 0.2, 1.0, 1.9, 1.2, 3.4, 7.6],
    [19.4, 0.04, 0.1, 0.35, 3.2, 5.2, 8.1],
  ];
  const parts: BufferGeometry[] = [...hull(ribs, RED, BLACK, DECK)];
  for (let i = 0; i < ribs.length - 1; i++) for (const s of [1, -1]) parts.push(bar([s * (ribs[i][3] + 0.02), ribs[i][6] + 0.05, ribs[i][0]], [s * (ribs[i + 1][3] + 0.02), ribs[i + 1][6] + 0.05, ribs[i + 1][0]], 0.11, WHITE));
  // The bridge in steps, windows all round, rust running down from every corner.
  const floor = (w: number, h: number, l: number, y: number, z: number) => [box(w, h, l, 0, y + h / 2, z, WHITE), box(w + 0.5, 0.16, l + 0.6, 0, y + h, z, 0xc9c2b0), box(w + 0.06, h * 0.32, l - 0.8, 0, y + h * 0.62, z, GLASS), box(w - 0.8, h * 0.32, l + 0.06, 0, y + h * 0.62, z, GLASS)];
  parts.push(...floor(8, 2.5, 11, 4.4, -4.5), ...floor(6.8, 2.4, 8.5, 6.95, -3.8), ...floor(8.6, 2.3, 4.2, 9.4, -1.6));
  for (const [x, y, z, h] of [[4.03, 5.2, -8.6, 1.9], [-4.03, 5.0, -2.2, 1.5], [3.43, 7.6, -6.4, 1.6], [-3.43, 7.5, -1.2, 1.5], [4.33, 9.9, -2.8, 0.9]]) parts.push(box(0.08, h, 0.8, x, y + 0.2, z, RUST));
  for (const [x, y, z, l] of [[5.18, 3.2, 2, 5], [-5.22, 2.9, -6, 6], [4.7, 3.5, 10.4, 2.4], [-4.9, 3.6, 9.4, 2.6]]) parts.push(box(0.16, 1.5, l, x, y, z, RUST));
  parts.push(taper(8.8, 13.6, [1.35, 1.7, -1.7], [1.1, 1.3, -1.6], 0xd89a2c).translate(0, 0, -7.6), taper(12.2, 13.0, [1.2, 1.44, -1.66], [1.16, 1.38, -1.64], BLACK).translate(0, 0, -7.6), box(2.1, 0.12, 2.8, 0, 13.6, -7.7, 0x14181a));
  parts.push(cyl(0.16, 0.1, 6.4, 0, 11.6, -1.4, WHITE, 6), bar([-1.6, 15.6, -1.4], [1.6, 15.6, -1.4], 0.07, WHITE), bar([-1.1, 16.8, -1.4], [1.1, 16.8, -1.4], 0.06, WHITE), box(1.7, 0.3, 0.3, 0, 14.4, -1.1, BLACK));
  // A crane on the foredeck, boats on both sides, the anchor still up.
  parts.push(cyl(0.34, 0.28, 4.4, 0, 5, 6.4, 0xd89a2c, 7), bar([0, 9, 6.4], [1.4, 11.6, 13], 0.19, 0xd89a2c), bar([1.4, 11.6, 13], [1.4, 8, 13], 0.04, BLACK), box(3, 0.7, 2.6, 0, 5.3, 9.8, RUST));
  for (const s of [1, -1]) parts.push(lying(0.72, 4, s * 4.25, 8.2, -6.6, 'z', 0xe87a2c, 7), bar([s * 1.75, 6.2, 16.4], [s * 1.6, 4.2, 16.9], 0.16, 0x3a2a24), bar([s * 1.1, 4.2, 17], [s * 2.1, 4.2, 16.6], 0.14, 0x3a2a24));
  const tilt = (g: BufferGeometry) => g.rotateZ(-0.12).rotateX(-0.09).translate(0, -0.4, 0);
  const snow = [box(8.7, 0.3, 4.2, 0, 11.85, -1.6, 0xffffff), box(6.4, 0.25, 3, 0, 9.5, -6.2, 0xffffff), box(7.6, 0.3, 5, 0, 4.9, 3.6, 0xffffff), box(6, 0.3, 3, 0, 4.7, -13.4, 0xffffff)];
  return [
    { kind: 'icebreaker', role: 'plain', geometry: merge([tilt(merge(parts)), ...collar(18, 6.4, 21)].map(plainly)) },
    { kind: 'icebreaker', role: 'snow', geometry: tilt(merge(snow)) },
  ];
}

/** What marks a road over the ice: a pole with a red rag, or the top of a fir stuck into the snow. */
function marks(): Part[] {
  return [
    { kind: 'wand', role: 'plain', geometry: merge([cyl(0.05, 0.035, 2.3, 0, -0.1, 0, 0x4a3a2c, 5), box(0.03, 0.34, 0.62, 0, 1.95, 0.32, 0xe03a26), blob(0.42, 0, 0, 0, 0.45, 0xf2f7fa, 0)]) },
    { kind: 'sprig', role: 'plain', geometry: merge([cyl(0.05, 0.03, 1.8, 0, -0.1, 0, 0x5b4330, 5), cone(0.52, 0.8, 0, 0.35, 0, 0x2f5f42, 6), cone(0.38, 0.7, 0, 0.85, 0, 0x37704c, 6), cone(0.22, 0.6, 0, 1.35, 0, 0x427f57, 6), blob(0.5, 0, 0, 0, 0.42, 0xf2f7fa, 0)]) },
  ];
}

/** Open water, black among all the white, with a rim that the seals have worn smooth. */
function hole(): Part[] {
  return [
    {
      kind: 'hole',
      role: 'plain',
      geometry: merge([cyl(1.5, 1.35, 0.14, 0, 0.02, 0, 0xe6f1f6, 11), cyl(1.12, 1.12, 0.05, 0, 0.13, 0, 0x7fc4d6, 11), cyl(0.95, 0.95, 0.05, 0.03, 0.15, 0, 0x0c3a4c, 11), ...[0.6, 2.3, 4.1, 5.4].map((a, i) => box(0.5 - i * 0.05, 0.16, 0.34, Math.sin(a) * 1.5, 0.1, Math.cos(a) * 1.5, 0xf7fbfd))]),
    },
  ];
}

/** A station for people who measure the wind and wait for the ship. */
function station(): Part[] {
  const [STEEL, DARK, WHITE, RED, GLASS] = [0x8b969d, 0x2b3338, 0xf0f2f0, 0xd23f35, 0x24404c];
  const legs = [-2.9, 0, 2.9].flatMap((x) => [1.1, -1.1].map((z) => box(0.2, 1.5, 0.2, x, 0.4, z, STEEL)));
  const lattice = Array.from({ length: 9 }, (_, i) => {
    const [y, r] = [i * 1.6, 0.62 - i * 0.05];
    const corner = (n: number, at: number): V3 => [Math.sin(n * 2.094) * (r - at * 0.05), y + at * 1.6, Math.cos(n * 2.094) * (r - at * 0.05)];
    const tone = i % 2 ? WHITE : RED;
    return [0, 1, 2].flatMap((n) => [bar(corner(n, 0), corner(n, 1), 0.055, tone), bar(corner(n, 0), corner(n + 1, 1), 0.035, tone)]);
  }).flat();
  // The axis of the Earth comes out of the ice here, tilted as in every atlas, and somebody has to oil it.
  const rod = merge([cyl(0.62, 0.62, 12.5, 0, -1, 0, 0xa9b4ba, 12), ...[7.2, 8.8, 10.4].map((y) => cyl(0.68, 0.68, 0.8, 0, y, 0, RED, 12)), ...[1.7, 2.1, 2.5, 2.9, 3.3].map((y) => cyl(0.74, 0.74, 0.14, 0, y, 0, 0x7d878d, 12)), cyl(1.25, 1.25, 0.75, 0, 0.75, 0, 0xd9a93c, 6), cyl(0.36, 0.2, 0.7, 0, 11.5, 0, 0xd9a93c, 8)]).rotateZ(-0.409);
  return [
    { kind: 'module', role: 'case', geometry: merge([taper(1.1, 3.8, [3.6, 1.5, -1.5], [3.45, 1.35, -1.35], 0xffffff)]) },
    {
      kind: 'module',
      role: 'plain',
      geometry: merge([
        ...legs, box(7.3, 0.18, 3.1, 0, 1.08, 0, DARK), box(7.24, 0.3, 3.04, 0, 1.75, 0, WHITE), box(0.95, 1.9, 0.12, -1.9, 2.2, 1.46, WHITE), box(0.4, 0.4, 0.06, -1.9, 2.75, 1.54, GLASS),
        ...[0, 1, 2, 3].map((i) => box(1.1, 0.08, 0.3, -1.9, 1.05 - i * 0.28, 1.75 + i * 0.3, STEEL)), ...[-0.55, 0.55].map((x) => bar([-1.9 + x, 2.0, 1.75], [-1.9 + x, 1.1, 2.7], 0.03, STEEL)),
        cyl(0.17, 0.17, 1.4, 2.5, 3.7, -0.6, STEEL, 7), cyl(0.27, 0.22, 0.2, 2.5, 5, -0.6, DARK, 7), box(1.2, 0.5, 0.9, 0.4, 4.05, -0.4, STEEL),
      ]),
    },
    { kind: 'module', role: 'window', geometry: merge([-0.4, 0.9, 2.2].map((x) => box(0.8, 0.7, 0.1, x, 2.75, 1.46, 0xffffff)).concat([2.6, -2.6].map((x) => box(0.7, 0.6, 0.1, x, 2.75, -1.46, 0xffffff)))) },
    { kind: 'module', role: 'snow', geometry: merge([box(6.4, 0.2, 2.4, 0, 3.88, 0, 0xffffff)]) },
    { kind: 'radome', role: 'plain', geometry: merge([cyl(1.7, 1.5, 3, 0, -0.4, 0, WHITE, 10), cyl(2.1, 2.1, 0.2, 0, 2.6, 0, STEEL, 12), paint(new IcosahedronGeometry(2.7, 2).translate(0, 4.7, 0), 0xfbfcfc), ...Array.from({ length: 5 }, (_, i) => cyl(2.72, 2.72, 0.05, 0, 0, 0, 0xc3ccd0, 14).rotateX(Math.PI / 2).rotateY(i * 0.628).translate(0, 4.7, 0)), box(0.9, 1.8, 0.1, 0, 1, 1.66, 0xe8702a)]) },
    {
      kind: 'aerial',
      role: 'plain',
      geometry: merge([...lattice, box(1.4, 0.3, 1.4, 0, 0, 0, STEEL), ...[0.4, 2.5, 4.6].map((a) => bar([Math.sin(a) * 0.3, 11, Math.cos(a) * 0.3], [Math.sin(a) * 6, 0, Math.cos(a) * 6], 0.025, DARK)), ...[6.2, 9.3].map((y, i) => cone(0.75, 0.4, 0, 0, 0, WHITE, 10).rotateX(-1.4).rotateY(i * 2.1).translate(i ? -0.5 : 0.5, y, 0.3)), cyl(0.03, 0.02, 2.4, 0, 14.4, 0, DARK, 4)]),
    },
    { kind: 'aerial', role: 'garland', geometry: merge([paint(new IcosahedronGeometry(0.16, 0).translate(0, 14.6, 0), 0xff4030)]) },
    {
      kind: 'crawler',
      role: 'plain',
      geometry: merge([
        taper(0.75, 1.5, [1.25, 2.5, -2.5], [1.2, 2.35, -2.45], 0xe8702a), taper(1.5, 2.6, [1.15, 1.3, -2.3], [1.0, 0.95, -2.2], 0xe8702a), taper(1.62, 2.4, [1.17, 1.36, -0.2], [1.05, 1.05, -0.2], GLASS), box(2.36, 0.5, 1.5, 0, 2.02, -1.3, GLASS), box(2.0, 0.1, 2.9, 0, 2.66, -0.7, WHITE),
        ...[1, -1].flatMap((s) => [box(0.6, 0.75, 4.9, s * 1.35, 0.42, 0, 0x22272a), ...[-1.8, -0.9, 0, 0.9, 1.8].map((z) => lying(0.3, 0.1, s * 1.68, 0.4, z, 'x', STEEL, 8)), box(0.3, 0.2, 0.08, s * 0.8, 1.2, 2.5, 0xfff2c0)]), box(1.2, 0.3, 0.7, 0, 2.85, -1.5, DARK),
      ]),
    },
    { kind: 'axis', role: 'plain', geometry: merge([rod, ...collar(2.7, 2.4, 9), cyl(1.6, 1.45, 0.3, 0.1, -0.05, 0, 0x3a4248, 12), box(0.5, 0.75, 0.32, 2.6, 0.45, 2.2, 0xd23f35), bar([2.6, 0.8, 2.2], [3.1, 1.15, 2.4], 0.05, 0xd23f35), box(1.7, 1.0, 0.08, -2.7, 1.5, 2.3, WHITE), box(1.4, 0.12, 0.1, -2.7, 1.7, 2.34, DARK), box(1.0, 0.12, 0.1, -2.7, 1.4, 2.34, RED), cyl(0.06, 0.06, 1.8, -2.7, -0.2, 2.24, DARK, 5)].map(plainly)) },
  ];
}

/** Everything that stands on the frozen sea. */
export const iceParts = (): Part[] => [...hummock(), ...bergs(), ...schooner(), ...icebreaker(), ...marks(), ...hole(), ...station()];
