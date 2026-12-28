import { BufferAttribute, BufferGeometry } from 'three';
import type { Part } from './propShapes';
import { ball, bar, blob, block, box, cone, crown, cyl, merge, paint, pole, soften, taper } from './shapes';

type V3 = [number, number, number];

/**
 * A long leaf that bends: points go outwards as [distance, height, half width]. It has an upper and a lower side and no
 * edges: a jungle has a hundred thousand leaves, and every triangle counts.
 */
function leaf(points: V3[], turn: number, color: number, from: V3 = [0, 0, 0]): BufferGeometry[] {
  const at: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [[z0, y0, w0], [z1, y1, w1]] = [points[i], points[i + 1]];
    for (const [lift, up] of [[0, true], [-0.03, false]] as const) {
      const [a, b, c, d]: V3[] = [[-w0, y0 + lift, z0], [w0, y0 + lift, z0], [w1, y1 + lift, z1], [-w1, y1 + lift, z1]];
      // The tip is a point: one triangle is enough there.
      const faces = w1 < 0.09 ? [[a, c, b]] : [[a, c, b], [a, d, c]];
      for (const [p, q, r] of faces) at.push(...p, ...(up ? q : r), ...(up ? r : q));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.computeVertexNormals();
  return [paint(g, color).rotateY(turn).translate(...from)];
}

const greys = [0xffffff, 0xdcdcdc, 0xececec, 0xcccccc];

/** Trunk that leans over and straightens up again; returns its top. */
function leaning(height: number, lean: number, r0: number, r1: number, color: number, parts: BufferGeometry[], steps = 5): V3 {
  const at = (t: number): V3 => [lean * t ** 1.7, height * t, 0];
  for (let i = 0; i < steps; i++) parts.push(bar(at(i / steps), at((i + 1.06) / steps), r0 + (r1 - r0) * (i / steps), color));
  return at(1);
}

function palm(): Part[] {
  const BARK = 0xa58a68;
  const trunk: BufferGeometry[] = [];
  const top = leaning(7, 1.5, 0.24, 0.15, BARK, trunk);
  const fronds = (n: number, thin: boolean) =>
    Array.from({ length: n }, (_, i) => {
      const high = i % 3;
      const long = 2.9 - high * 0.25;
      const up = 0.35 + high * 0.55;
      const points: V3[] = thin
        ? [[0, 0, 0.16], [long * 0.55, up, 0.4], [long, up - 1.5, 0.05]]
        : [[0, 0, 0.1], [long * 0.32, up, 0.36], [long * 0.68, up - 0.25, 0.34], [long, up - 1.55, 0.04]];
      return leaf(points, (i / n) * 6.283 + high * 0.2, greys[i % 4], top);
    }).flat();
  return [
    { kind: 'palm', role: 'plain', lod: 'near', geometry: merge([...trunk, ...[0, 2.1, 4.2].map((a) => ball(0.17, top[0] + Math.sin(a) * 0.24, top[1] - 0.16, Math.cos(a) * 0.24, 0x6d4a2a, 1, 1.1, 1, 0))]) },
    { kind: 'palm', role: 'leaf', lod: 'near', geometry: soften(merge(fronds(12, false)), 6.4, 0.45) },
    { kind: 'palm', role: 'plain', lod: 'far', geometry: merge([pole(0.22, 0.16, 7.1, BARK, 3).rotateZ(-0.21)]) },
    { kind: 'palm', role: 'leaf', lod: 'far', geometry: soften(merge(fronds(6, true)), 6.4, 0.45) },
  ];
}

/** A giant with roots like boards, a flat roof of leaves and lianas hanging out of it. */
function kapok(): Part[] {
  const BARK = 0x8b7d68;
  const root = (turn: number) => block([[0.1, -0.4, 2.1], [-0.1, -0.4, 2.1], [-0.16, -0.4, 0.2], [0.16, -0.4, 0.2]], [[0.04, 0.2, 2.0], [-0.04, 0.2, 2.0], [-0.12, 3.4, 0.35], [0.12, 3.4, 0.35]], BARK).rotateY(turn);
  const limb = (turn: number, y: number, long: number, up: number) => bar([0, y, 0], [Math.sin(turn) * long, y + up, Math.cos(turn) * long], 0.16, BARK);
  const lianas = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4;
    const r = 1.9 + ((i * 7) % 5) * 0.6;
    const long = 2.2 + ((i * 13) % 7) * 0.8;
    return box(0.11, long, 0.11, Math.sin(a) * r, 9.7 - long / 2, Math.cos(a) * r, i % 3 ? 0xd8d8d8 : 0xffffff);
  });
  return [
    { kind: 'kapok', role: 'plain', lod: 'near', geometry: merge([pole(0.72, 0.46, 10.8, BARK, 8), ...[0, 1.3, 2.5, 3.8, 5.1].map(root), limb(0.4, 8.6, 2.4, 1.9), limb(2.6, 8.9, 2.3, 1.7), limb(4.6, 8.3, 2.5, 2.1)]) },
    {
      kind: 'kapok',
      role: 'leaf',
      lod: 'near',
      geometry: crown(8.6, [blob(3.0, 0.2, 12.6, 0, 0.72, 0xffffff), blob(2.5, 2.7, 11.0, 0.9, 0.7, 0xdedede), blob(2.4, -2.3, 11.3, 1.8, 0.7, 0xe8e8e8), blob(2.5, -0.7, 10.6, -2.8, 0.68, 0xcacaca), blob(1.9, 2.0, 11.6, -2.3, 0.75, 0xf2f2f2), blob(1.7, -2.9, 9.7, -1.1, 0.7, 0xbcbcbc), blob(1.6, 0.8, 9.6, 3.0, 0.7, 0xc4c4c4), ...lianas]),
    },
    { kind: 'kapok', role: 'plain', lod: 'far', geometry: merge([pole(0.75, 0.5, 11, BARK, 4)]) },
    { kind: 'kapok', role: 'leaf', lod: 'far', geometry: crown(8.6, [blob(4.2, 0, 11.0, 0, 0.6, 0xd8d8d8, 0), blob(2.8, 0.4, 12.7, 0, 0.7, 0xffffff, 0)]) },
  ];
}

/** Ferns as tall as a man, and leaves one could hide a car under. */
function giants(): Part[] {
  const fern = (n: number, rough = false) => Array.from({ length: n }, (_, i) => leaf(rough ? [[0, 0, 0.1], [1.1, 0.6, 0.34], [2.15, -0.35, 0.04]] : [[0, 0, 0.08], [0.75, 0.62, 0.3], [1.5, 0.45, 0.26], [2.15, -0.35, 0.04]], (i / n) * 6.283 + (i % 2) * 0.25, greys[i % 4], [0, 2.7 + (i % 2) * 0.12, 0])).flat();
  const banana = (n: number, rough = false) =>
    Array.from({ length: n }, (_, i) => {
      const tall = 1 + ((i * 5) % 4) * 0.16;
      return leaf(rough ? [[0.05, 0, 0.07], [1.15, 2.2 * tall, 0.45], [2.2, 1.45 * tall, 0.08]] : [[0.05, 0, 0.07], [0.45, 1.55 * tall, 0.1], [1.05, 2.25 * tall, 0.42], [1.75, 2.1 * tall, 0.4], [2.3, 1.35 * tall, 0.06]], i * 2.4, greys[i % 4]);
    }).flat();
  return [
    { kind: 'treefern', role: 'plain', lod: 'near', geometry: merge([pole(0.17, 0.13, 2.8, 0x5d4a38, 6)]) },
    { kind: 'treefern', role: 'leaf', lod: 'near', geometry: soften(merge(fern(11)), 1.8, 0.4) },
    { kind: 'treefern', role: 'leaf', lod: 'far', geometry: soften(merge([...fern(5, true), pole(0.16, 0.13, 2.8, 0x6f6f6f, 3)]), 1.8, 0.4) },
    { kind: 'banana', role: 'leaf', lod: 'near', geometry: soften(merge(banana(8)), 0.6, 0.35) },
    { kind: 'banana', role: 'leaf', lod: 'far', geometry: soften(merge(banana(4, true)), 0.6, 0.35) },
    { kind: 'hibiscus', role: 'bush', lod: 'far', geometry: crown(0.4, [blob(1.05, 0.15, 0.5, 0.05, 0.8, 0xe4e4e4, 0)]) },
    { kind: 'hibiscus', role: 'bush', lod: 'near', geometry: crown(0.4, [blob(0.85, 0, 0.55, 0, 0.85, 0xdadada), blob(0.6, 0.6, 0.4, 0.25, 0.85, 0xf2f2f2)]) },
    {
      kind: 'hibiscus',
      role: 'bloom',
      lod: 'near',
      geometry: merge([[0.1, 1.2, 0.25], [0.62, 0.95, 0.5], [-0.55, 0.85, 0.5], [0.95, 0.65, 0.05], [-0.2, 0.75, 0.86], [-0.75, 0.7, -0.35], [0.35, 1.0, -0.6], [0.0, 1.1, -0.35]].map(([x, y, z], i) => ball(0.15, x, y, z, i % 3 === 2 ? 0xffb02e : 0xf0355f, 1, 0.75, 1, 0))),
    },
  ];
}

function dry(): Part[] {
  const GREEN = 0x5f8f55;
  const PALE = 0x7aa566;
  const arm = (side: number, y: number, up: number) => [bar([0, y, 0], [side * 0.85, y + 0.12, 0], 0.17, GREEN), cyl(0.18, 0.16, up, side * 0.85, y, 0, PALE, 7), ball(0.16, side * 0.85, y + up, 0, PALE, 1, 0.8, 1, 0)];
  const agave = Array.from({ length: 13 }, (_, i) => leaf([[0.04, 0, 0.1], [0.34, 0.42 + (i % 3) * 0.16, 0.11], [0.62 + (i % 2) * 0.14, 0.62 + (i % 3) * 0.3, 0.01]], i * 2.4, i % 2 ? 0x7f9f86 : 0x98b596)).flat();
  const rib = (z: number, r: number) => {
    const at = (a: number): V3 => [Math.cos(a) * r, Math.sin(a) * r * 1.15 - 0.1, z + Math.sin(a) * 0.15];
    return [0.15, 0.7, 1.25, 1.9, 2.45].map((a, i, all) => (i < all.length - 1 ? bar(at(a), at(all[i + 1]), 0.055, 0xefe6d0) : null)).filter((g) => g !== null);
  };
  return [
    {
      kind: 'cactus',
      role: 'plain',
      lod: 'near',
      geometry: merge([cyl(0.3, 0.27, 3.9, 0, -0.2, 0, GREEN, 9), ball(0.27, 0, 3.7, 0, PALE, 1, 0.8, 1, 1), ...arm(1, 1.5, 1.5), ...arm(-1, 2.1, 1.05), ...[0, 1.26, 2.5, 3.77, 5.0].map((a) => box(0.05, 3.7, 0.05, Math.sin(a) * 0.29, 1.8, Math.cos(a) * 0.29, 0x86ae70))]),
    },
    { kind: 'cactus', role: 'plain', lod: 'far', geometry: merge([cyl(0.32, 0.27, 4, 0, -0.2, 0, GREEN, 4), box(1.9, 0.3, 0.3, 0, 1.75, 0, GREEN), box(0.32, 1.4, 0.32, 0.85, 2.3, 0, PALE), box(0.32, 1.1, 0.32, -0.85, 2.2, 0, PALE)]) },
    {
      kind: 'pear',
      role: 'plain',
      geometry: merge([
        ...[[0, 0.42, 0, 1], [0.42, 0.72, 0.1, 0.8], [-0.36, 0.86, -0.06, 0.85], [0.1, 1.18, 0.02, 0.75], [-0.7, 0.45, 0.15, 0.7]].map(([x, y, z, k], i) => ball(0.42 * k, x, y, z, i % 2 ? 0x74a35f : 0x63935a, 0.9, 1.15, 0.3)),
        ...[[0.1, 1.6, 0], [0.55, 1.12, 0.1], [-0.45, 1.3, -0.05], [-0.8, 0.85, 0.15]].map(([x, y, z]) => ball(0.09, x, y, z, 0xe8447a, 1, 1.2, 1, 0)),
      ]),
    },
    { kind: 'agave', role: 'plain', geometry: merge(agave) },
    {
      kind: 'bones',
      role: 'plain',
      geometry: merge([...[-0.9, -0.45, 0, 0.45].flatMap((z, i) => rib(z, 0.85 - Math.abs(i - 1.5) * 0.12)), bar([0, 0.92, -1.3], [0, 0.95, 0.9], 0.07, 0xe6dcc4), ball(0.34, 0, 0.3, 1.75, 0xf3ecd9, 0.8, 0.75, 1.35, 1), ...[1, -1].map((s) => bar([s * 0.18, 0.5, 1.5], [s * 0.72, 0.78, 1.35], 0.05, 0xd8c9a6))]),
    },
  ];
}

/** Houses of clay with flat roofs, and houses of leaves on legs. */
function homes(): Part[] {
  const CLAY = 0xd9b07c;
  const EDGE = 0xc79a66;
  const BEAM = 0x6d4f35;
  const DOOR = 0x2f7f8f;
  const slit = (x: number, y: number, z: number, side = false) => (side ? box(0.08, 0.8, 0.5, x, y, z, 0xffffff) : box(0.5, 0.8, 0.08, x, y, z, 0xffffff));
  /** A cube of clay with a parapet and the ends of its beams. */
  const cube = (w: number, h: number, l: number, x: number, z: number): BufferGeometry[] => [
    taper(-0.5, h, [w + 0.16, l + 0.16, -l - 0.16], [w, l, -l], CLAY).translate(x, 0, z),
    ...[1, -1].flatMap((s) => [box(w * 2 + 0.1, 0.4, 0.2, x, h + 0.15, z + s * (l - 0.08), EDGE), box(0.2, 0.4, l * 2 + 0.1, x + s * (w - 0.08), h + 0.15, z, EDGE)]),
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((k) => box(0.14, 0.14, 0.5, x + w * k, h - 0.45, z + l + 0.16, BEAM)),
  ];
  const STRAW = 0xb79a52;
  const stilts = (r: number, h: number) => [[r, r], [-r, r], [r, -r], [-r, -r]].map(([x, z]) => cyl(0.12, 0.1, h + 1, x, -1, z, BEAM, 5));
  /** A shaggy roof: two cones of leaves, the lower one wider. */
  const thatch = (r: number, y: number, h: number, sides = 9) => [cone(r, h * 0.62, 0, y, 0, STRAW, sides), cone(r * 0.72, h * 0.62, 0, y + h * 0.4, 0, 0xc9ac62, sides), cone(0.2, 0.5, 0, y + h * 0.96, 0, BEAM, 5)];
  return [
    { kind: 'adobe', role: 'plain', geometry: merge([...cube(3, 3.1, 2.7, 0, 0), ...cube(1.7, 2.3, 1.9, -1.1, -0.5).map((g) => g.translate(0, 3.1, 0)), box(1.05, 1.95, 0.12, 0.7, 0.98, 2.76, DOOR), ...[0, 1, 2, 3, 4].map((i) => box(0.8, 0.22, 0.5, 3.35, 0.35 + i * 0.6, 1.8 - i * 0.75, EDGE)), taper(2.42, 2.52, [1.5, 4.3, 2.7], [1.5, 4.2, 2.7], 0xc9573f).translate(0.7, 0, 0), ...[1.4, -1.4].map((x) => box(0.07, 2.4, 0.07, 0.7 + x, 1.2, 4.2, BEAM)), ball(0.36, -2.2, 0.3, 3.3, 0xb5653c, 1, 1.2, 1, 1), ball(0.26, -1.5, 0.2, 3.5, 0xc77a4a, 1, 1.2, 1, 1)]) },
    { kind: 'adobe', role: 'window', geometry: merge([slit(-1.7, 1.8, 2.8), slit(2.3, 1.8, 2.8), slit(-1.1, 4.4, 1.46), slit(3.06, 1.8, -0.8, true), slit(-3.06, 1.8, 0.4, true)]) },
    { kind: 'domed', role: 'plain', geometry: merge([...cube(2.5, 2.7, 2.5, 0, 0), ball(1.9, 0, 2.9, 0, 0xe8cfa2, 1, 0.92, 1, 2), cyl(0.06, 0.03, 0.8, 0, 4.6, 0, BEAM, 5), box(1.3, 2.1, 0.14, 0, 1.05, 2.56, EDGE), box(1, 1.85, 0.2, 0, 0.92, 2.58, DOOR)]) },
    { kind: 'domed', role: 'window', geometry: merge([slit(-1.6, 1.7, 2.6), slit(1.6, 1.7, 2.6), slit(2.56, 1.7, 0, true), slit(-2.56, 1.7, 0, true)]) },
    { kind: 'windTower', role: 'plain', geometry: merge([taper(-0.5, 8.6, [1.4, 1.4, -1.4], [1.05, 1.05, -1.05], CLAY), box(2.5, 0.3, 2.5, 0, 6.2, 0, EDGE), box(2.5, 0.35, 2.5, 0, 8.7, 0, EDGE), ...[-0.55, 0, 0.55].flatMap((d) => [box(0.24, 1.7, 0.1, d, 7.45, 1.1, 0x5b4330), box(0.24, 1.7, 0.1, d, 7.45, -1.1, 0x5b4330), box(0.1, 1.7, 0.24, 1.1, 7.45, d, 0x5b4330), box(0.1, 1.7, 0.24, -1.1, 7.45, d, 0x5b4330)]), ...[2, 3.6, 5.2].flatMap((y) => [box(3, 0.13, 0.13, 0, y, 0.4, BEAM), box(0.13, 0.13, 3, 0.4, y + 0.3, 0, BEAM)]), box(0.9, 1.8, 0.12, 0, 0.9, 1.38, DOOR)]) },
    { kind: 'hut', role: 'plain', geometry: merge([...stilts(1.5, 1.6), cyl(2.5, 2.5, 0.18, 0, 1.55, 0, 0x8a6a45, 9), cyl(1.85, 1.75, 1.9, 0, 1.7, 0, 0xa98450, 9), ...[0.7, 2.1, 3.5, 4.9].map((a) => cyl(0.07, 0.07, 1.9, Math.sin(a) * 2.35, 1.7, Math.cos(a) * 2.35, BEAM, 4)), ...thatch(3.2, 3.4, 2.9), box(0.95, 1.55, 0.12, 0, 2.5, 1.82, 0x4a3524), ...[0, 1, 2, 3].map((i) => box(1, 0.1, 0.34, 0, 1.35 - i * 0.4, 2.65 + i * 0.32, 0x8a6a45))]) },
    { kind: 'hut', role: 'window', geometry: merge([slit(1.76, 2.7, 0.3, true), slit(-1.76, 2.7, 0.3, true)]) },
    { kind: 'longhouse', role: 'plain', geometry: merge([...[-3.4, 0, 3.4].flatMap((x) => [1.7, -1.7].map((z) => cyl(0.14, 0.12, 3.9, x, -1, z, BEAM, 5))), box(8.4, 0.2, 4.6, 0, 1.2, 0, 0x8a6a45), box(7.2, 1.9, 3, 0, 2.2, -0.3, 0xa98450), block([[4.7, 3, 3], [-4.7, 3, 3], [-4.7, 3, -3], [4.7, 3, -3]], [[4.2, 6.3, 0.15], [-4.2, 6.3, 0.15], [-4.2, 6.3, -0.15], [4.2, 6.3, -0.15]], STRAW), box(9, 0.3, 0.5, 0, 6.3, 0, BEAM), box(1.1, 1.6, 0.12, 0, 2.1, 1.24, 0x4a3524), ...[0, 1, 2].map((i) => box(1.2, 0.1, 0.36, 0, 1 - i * 0.4, 2.5 + i * 0.34, 0x8a6a45)), ...[-1, 1].map((s) => bar([s * 4.2, 6.2, 0.1], [s * 4.75, 7, 0.1], 0.09, 0xd8402f))]) },
    { kind: 'longhouse', role: 'window', geometry: merge([slit(-2.2, 2.35, 1.24), slit(2.2, 2.35, 1.24), slit(3.64, 2.35, -0.3, true)]) },
    {
      kind: 'totem',
      role: 'plain',
      geometry: merge([
        cyl(0.42, 0.4, 5.2, 0, -0.5, 0, 0x8a5c38, 8),
        // Three faces, one above the other, each with a mood of its own.
        ...[[0.9, 0xd8402f], [2.3, 0x2f7f8f], [3.7, 0xf2b52c]].flatMap(([y, c], i) => [box(0.98, 1.1, 0.8, 0, y, 0.12, c), ...[1, -1].flatMap((s) => [box(0.24, 0.24, 0.1, s * 0.25, y + 0.18, 0.54, 0xf6f1e4), box(0.1, 0.12, 0.12, s * 0.25, y + 0.16, 0.56, 0x1b1b1b)]), box(i === 1 ? 0.3 : 0.6, i === 1 ? 0.3 : 0.14, 0.1, 0, y - 0.3, 0.54, 0xf6f1e4)]),
        ...[1, -1].map((s) => taper(3.9, 4.3, [0.95, 0.1, -0.1], [1.05, 0.08, -0.08], 0xd8402f).translate(s * 1.1, 0, 0)),
        cone(0.5, 0.7, 0, 4.6, 0, 0x4d8f5f, 6),
      ]),
    },
  ];
}

/** Everything that stands only where it never snows. */
export const hotParts = (): Part[] => [...palm(), ...kapok(), ...giants(), ...dry(), ...homes()];
