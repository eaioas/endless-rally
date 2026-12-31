import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, Euler, IcosahedronGeometry, LatheGeometry, Matrix4, OctahedronGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/rng';
import type { PropKind } from '../../world/props';
import type { LiveDesign, LiveNow, LivePart, Puppet } from '../life/living';
import type { Part } from '../propShapes';
import { ball, bar, blob, box, cone, cyl, lying, merge, paint, pole, ring, taper } from '../shapes';
import { part } from './common';

/** Things out of fairy tales and odd ones: a conducting scarecrow, a dragon's egg, a sword, a ship in a bottle, a bath and a television in a meadow. */

type V3 = [number, number, number];
const TAU = Math.PI * 2;

/** Triangles one by one, every corner with its own colour. */
class Mesher {
  private readonly at: number[] = [];
  private readonly hue: number[] = [];
  private readonly c = new Color();
  tri(a: V3, b: V3, c: V3, ka: number, kb = ka, kc = ka, light = 1) {
    this.at.push(...a, ...b, ...c);
    for (const k of [ka, kb, kc]) this.hue.push(...this.c.setHex(k).multiplyScalar(light).toArray());
    return this;
  }
  /** Corners go round, counter-clockwise as seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, hex: number, light = 1) {
    return this.tri(a, b, c, hex, hex, hex, light).tri(a, c, d, hex, hex, hex, light);
  }
  done(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.hue), 3));
    g.computeVertexNormals();
    return g;
  }
}

/** A flat shape in the plane z, listed around its middle. */
function fan(m: Mesher, points: [number, number][], z: number, hex: number) {
  const n = points.length;
  const cx = points.reduce((s, p) => s + p[0], 0) / n;
  const cy = points.reduce((s, p) => s + p[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const [a, b] = [points[i], points[(i + 1) % n]];
    m.tri([cx, cy, z], [a[0], a[1], z], [b[0], b[1], z], hex);
  }
  return m;
}
const disc = (m: Mesher, x: number, y: number, z: number, rx: number, ry: number, hex: number, n = 10) =>
  fan(m, Array.from({ length: n }, (_, i): [number, number] => [x + Math.cos((i / n) * TAU) * rx, y + Math.sin((i / n) * TAU) * ry]), z, hex);
const rect = (m: Mesher, x0: number, y0: number, x1: number, y1: number, z: number, hex: number) => m.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], hex);

const flat = (build: (m: Mesher) => void) => {
  const m = new Mesher();
  build(m);
  return m.done();
};

const tube = (points: V3[], r: number, hex: number, pieces = 12, sides = 5) =>
  paint(new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), pieces, r, sides), hex);
const oct = (r: number, hex: number) => paint(new IcosahedronGeometry(r, 0), hex);
/** Turned and moved: a whole group of shapes built facing +Z at the origin. */
const stand = (list: BufferGeometry[], turn: number, x: number, y: number, z: number) => list.map((g) => g.rotateY(turn).translate(x, y, z));

/**
 * What a warm lamp at `at` throws on these shapes: their faces turned to it, coloured as they are and as much as the lamp reaches them.
 * Drawn as light in the air just above them, so that the night gets one lit side and one dark. `reach` = metres at which it is half.
 */
function lit(shapes: BufferGeometry[], at: V3, strength: number, reach: number, wrap = 0): BufferGeometry {
  const place: number[] = [];
  const colour: number[] = [];
  const [a, b, c, n, to] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (const g of shapes) {
    const p = g.attributes.position;
    const hue = g.attributes.color;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      n.copy(c).sub(b).cross(to.copy(a).sub(b)).normalize();
      to.set(...at).addScaledVector(a, -1 / 3).addScaledVector(b, -1 / 3).addScaledVector(c, -1 / 3);
      const d = to.length() || 1;
      const k = (strength * Math.max(0, (n.dot(to) / d + wrap) / (1 + wrap))) / (1 + (d / reach) ** 2);
      if (k < 0.015) continue;
      for (const [j, q] of [a, b, c].entries()) {
        place.push(q.x + n.x * 0.002, q.y + n.y * 0.002, q.z + n.z * 0.002);
        colour.push(hue.getX(i + j) * k, hue.getY(i + j) * k * 0.66, hue.getZ(i + j) * k * 0.32);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.computeVertexNormals();
  return g;
}

/** Moved and turned as `put` does it. */
const posed = (g: BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number) => g.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));

/** How he sleeps: how far he leans, how his head hangs, and where his arms are. */
const DOZE = { lean: 0.14, nod: 0.5, roll: 0.22, arm: -1.3 };

/** A point of the head turned as the head is; kept here so that a frame makes nothing new. */
const nodding = new Euler(0, 0, 0, 'YXZ');
const spot = new Vector3();
/** His eyes are not part of the head: by day they are two drops of the light part, at night only the lashes are left. */
const EYE = { x: 0.108, y: 0.33, z: 0.275 };
const EYE_SIZE: [number, number, number] = [0.062, 0.069, 0.042];
const LASH: [number, number, number] = [1.05, 0.4, 0.14];

/** The warm light of the lantern at night: on the ground, on the podium and on one side of the sleeper. */
function lanternLight(): BufferGeometry {
  const { x, z, turn, face, hip } = MAESTRO;
  const { lean, nod, roll, arm } = DOZE;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  // A point of the sleeping body, as `at` of the one that moves.
  const at = (side: number, up: number, ahead: number): V3 => {
    const lz = up * Math.sin(lean) + ahead * Math.cos(lean);
    return [x + cos * side + sin * lz, hip + up * Math.cos(lean) - ahead * Math.sin(lean), z - sin * side + cos * lz];
  };
  const hat = at(0.02, 1.36, 0);
  const sleeper = [
    posed(coat(), x, hip, z, lean, turn, 0),
    posed(sackHead(), ...at(0, 0.82, 0.02), lean + nod, face, roll),
    posed(topHat(), hat[0] + Math.sin(face) * Math.sin(nod) * 0.5, hat[1] - (1 - Math.cos(nod)) * 0.45, hat[2] + Math.cos(face) * Math.sin(nod) * 0.5, lean + nod, face, roll - 0.14),
    posed(sleeve(1), ...at(0.33, 0.68, 0), lean, turn, arm),
    posed(sleeve(-1), ...at(-0.33, 0.68, 0), lean, turn, -arm),
  ];
  // The pool on the ground, and a little shine around the glass.
  const pool = halo([0.17, 0.09, 0.03], 2.5).rotateX(-Math.PI / 2).translate(LANTERN[0] - 0.3, 0.13, LANTERN[2]);
  const around = halo([0.3, 0.17, 0.05], 0.6).translate(LANTERN[0], LANTERN[1], LANTERN[2] + 0.13);
  return merge([lit([...sleeper, ...podium()], LANTERN, 2.6, 1.3, 0.25), pool, around]);
}

/* ---------------------------------------------------------------- the scarecrow ---- */

const STRAW = 0xe8c158;
const COAT = 0x2e3a62;
const SACK = 0xbc9c68;
const HAT = 0x23262f;
const DARKWOOD = 0x5c4030;

/** Where the conductor stands, the way his body and his face look, and the height of his hips. */
const MAESTRO = { x: -2.05, z: 0.1, turn: 0.72, face: 0.25, hip: 1.5 };
/** The wire of the choir. */
const WIRE = { from: -0.45, to: 3.85, z: -0.5, top: 2.2, sag: 0.34 };
const wireAt = (x: number) => {
  const k = ((x - WIRE.from) / (WIRE.to - WIRE.from)) * 2 - 1;
  return WIRE.top - WIRE.sag * (1 - k * k);
};
const STAND = { x: -0.98, z: 0.6, turn: -0.55 };
/** The one light of the night, at the middle of its glass. */
const LANTERN: V3 = [-0.93, 0.99, 0.98];

/** A stalk of three faces that runs to a point. */
function reed(a: V3, b: V3, r: number, hex: number): BufferGeometry {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(dx, dy, dz);
  return paint(new ConeGeometry(r, l, 3, 1, true).translate(0, l / 2, 0).rotateX(Math.acos(dy / l)).rotateY(Math.atan2(dx, dz)).translate(...a), hex);
}

/** A round thing of few faces. */
const round3 = (r: number, x: number, y: number, z: number, hex: number, sx = 1, sy = 1, sz = 1, around = 8, up = 5) => paint(new SphereGeometry(r, around, up).scale(sx, sy, sz).translate(x, y, z), hex);

/** Tufts of straw that stick out from a point towards a direction. */
function straw(x: number, y: number, z: number, dx: number, dy: number, dz: number, n = 6, long = 0.2): BufferGeometry[] {
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.4;
    const spread = 0.55;
    const ex = dx + Math.sin(a) * spread * (1 - Math.abs(dx) * 0.5);
    const ey = dy + Math.cos(a * 1.7) * spread;
    const ez = dz + Math.cos(a) * spread * (1 - Math.abs(dz) * 0.5);
    const l = (long * (0.75 + ((i * 7) % 5) * 0.12)) / Math.hypot(ex, ey, ez);
    return reed([x, y, z], [x + ex * l, y + ey * l, z + ez * l], 0.015, i % 3 ? STRAW : 0xf5da7e);
  });
}

function podium(): BufferGeometry[] {
  const crate: BufferGeometry[] = [
    box(0.86, 0.4, 0.86, 0, 0.22, 0, 0x7d5533),
    ...[0.08, 0.22, 0.36].flatMap((y) => [box(0.92, 0.1, 0.05, 0, y, 0.44, 0xb8874f), box(0.05, 0.1, 0.92, 0.44, y, 0, 0xae7f4a), box(0.05, 0.1, 0.92, -0.44, y, 0, 0xae7f4a)]),
    ...[0.42, -0.42].flatMap((x) => [0.45, -0.45].map((z) => box(0.1, 0.46, 0.1, x, 0.23, z, DARKWOOD))),
    ...[-0.3, 0, 0.3].map((z) => box(0.94, 0.05, 0.26, 0, 0.455, z, 0xc2915a)),
  ];
  // Trousers that hang from the hips, stuffed, with a patch, and old boots on the crate.
  const legs: BufferGeometry[] = [
    pole(0.07, 0.07, 1.2, DARKWOOD, 6).translate(0, 0.45, -0.08),
    ...[0.15, -0.15].flatMap((x) => [
      bar([x * 0.8, 1.55, 0], [x * 1.25, 1.12, 0.05], 0.12, 0x8a5a44),
      bar([x * 1.25, 1.12, 0.05], [x * 1.45, 0.72, 0.02], 0.105, 0x8a5a44),
      ...straw(x * 1.45, 0.74, 0.02, 0, -1, 0.2, 6, 0.17),
      box(0.17, 0.14, 0.3, x * 1.6, 0.55, 0.09, 0x4a3526),
      ball(0.1, x * 1.6, 0.55, 0.25, 0x5a4130, 0.9, 0.7, 1, 0),
    ]),
    box(0.11, 0.12, 0.03, 0.2, 1.1, 0.17, 0xd9713c, 0.35),
    box(0.1, 0.1, 0.03, -0.2, 0.9, 0.13, 0x6f9bb0, -0.2),
  ];
  return [...stand(crate, MAESTRO.turn, MAESTRO.x, 0, MAESTRO.z), ...stand(legs, MAESTRO.turn, MAESTRO.x, 0, MAESTRO.z)];
}

// Flowers are of the role 'cloth', gone at once under snow: shrinking ones would heap up in the middle of the find.
function scarecrowStill(): Part[] {
  const sheet: BufferGeometry[] = [
    box(0.56, 0.44, 0.02, 0, 0, 0, 0xb4ae9a),
    // Five thin lines and a handful of notes.
    ...[-0.12, 0.05].flatMap((y) => [0, 1, 2].map((i) => box(0.46, 0.007, 0.005, 0, y + i * 0.035, 0.014, 0x6b6f78))),
    ...[[-0.18, -0.1], [-0.08, -0.06], [0.03, -0.11], [0.14, -0.07], [-0.14, 0.1], [0, 0.06], [0.1, 0.12], [0.19, 0.08]].flatMap(([x, y]) => [ball(0.022, x, y, 0.018, HAT, 1.2, 0.85, 0.5, 0), box(0.008, 0.09, 0.006, x + 0.022, y + 0.045, 0.016, HAT)]),
  ].map((g) => g.rotateX(-0.28).translate(0, 1.34, 0.02));
  const music: BufferGeometry[] = [
    pole(0.028, 0.028, 1.1, 0x33363c, 5).translate(0, 0.1, 0),
    ...[0, 2.09, 4.18].map((a) => bar([0, 0.3, 0], [Math.sin(a) * 0.34, 0.02, Math.cos(a) * 0.34], 0.022, 0x33363c)),
    box(0.62, 0.035, 0.08, 0, 1.12, 0.09, 0x33363c),
    box(0.62, 0.46, 0.015, 0, 1.33, -0.015, 0x3a3d45).rotateX(0),
    ...sheet,
  ];
  const wire: BufferGeometry[] = [];
  for (let i = 0; i < 14; i++) {
    const a = WIRE.from + ((WIRE.to - WIRE.from) * i) / 14;
    const b = WIRE.from + ((WIRE.to - WIRE.from) * (i + 1)) / 14;
    wire.push(bar([a, wireAt(a), WIRE.z], [b, wireAt(b), WIRE.z], 0.017, 0x2b3034));
  }
  const poles = [WIRE.from, WIRE.to].flatMap((x, i) => [
    bar([x, -0.1, WIRE.z], [x + (i ? 0.08 : -0.06), 2.5, WIRE.z], 0.075, i ? 0x8a6444 : 0x96704c),
    box(0.5, 0.08, 0.08, x + (i ? 0.07 : -0.05), 2.36, WIRE.z, DARKWOOD),
    ...[-0.19, 0.19].map((d) => cyl(0.04, 0.03, 0.09, x + d + (i ? 0.07 : -0.05), 2.4, WIRE.z, 0x9fd3c6, 6)),
    cone(0.1, 0.09, x + (i ? 0.08 : -0.06), 2.5, WIRE.z, DARKWOOD, 6),
  ]);
  const lantern: BufferGeometry[] = [
    // On a hook of the music stand.
    bar([STAND.x, 1.12, STAND.z], [LANTERN[0], 1.3, LANTERN[2]], 0.016, HAT),
    bar([LANTERN[0], 1.3, LANTERN[2]], [LANTERN[0], 1.2, LANTERN[2]], 0.008, HAT),
    cone(0.14, 0.1, LANTERN[0], 1.11, LANTERN[2], HAT, 6),
    cyl(0.105, 0.105, 0.035, LANTERN[0], 0.84, LANTERN[2], HAT, 6),
    ...[0, 1.57, 3.14, 4.71].map((a) => box(0.016, 0.24, 0.016, LANTERN[0] + Math.sin(a) * 0.095, 0.99, LANTERN[2] + Math.cos(a) * 0.095, HAT)),
  ];
  // Sheets of music the wind took, a pumpkin and a few feathers of the singers.
  const litter: BufferGeometry[] = [
    box(0.3, 0.012, 0.22, -1.1, 0.1, 1.35, 0xf4efdc, 0.12).rotateY(0.1),
    box(0.3, 0.012, 0.22, 0, 0, 0, 0xfbf6e6, -0.2).rotateY(0.9).translate(0.2, 0.13, 1.1),
    ball(0.25, -3.0, 0.2, 0.65, 0xe57f2c, 1.15, 0.8, 1.15, 1),
    cyl(0.04, 0.025, 0.12, -3.0, 0.38, 0.65, 0x5d7a38, 5),
    ball(0.15, -2.65, 0.12, 1.0, 0xf09a3a, 1.15, 0.8, 1.15, 1),
    ...[[0.7, 0.5, 0x6f9bd0], [1.9, 0.15, 0xc8553a], [2.9, 0.6, 0x8a8f96]].map(([x, z, k]) => box(0.05, 0.012, 0.2, 0, 0, 0, k).rotateY(x * 2).translate(x, 0.1, z)),
  ];
  const grass: BufferGeometry[] = [[-3.3, 0.2], [-1.55, -0.55], [WIRE.from, WIRE.z + 0.15], [WIRE.to, WIRE.z + 0.15], [1.5, -0.7], [-2.5, -0.6]].map(([x, z], i) => blob(0.28 + (i % 3) * 0.06, x, 0.05, z, 0.65, 0xe8e8e8, 0));
  const blooms: BufferGeometry[] = [[-3.2, 0.55], [-1.6, 0.7], [0.5, -0.1], [1.3, 0.1], [2.4, -0.15], [3.4, 0.2], [3.75, 0.05]].flatMap(([x, z], i) => [
    bar([x, -0.05, z], [x + 0.03, 0.22, z], 0.012, 0x6f8a45),
    ball(0.065, x + 0.03, 0.24, z, [0xf6f0dc, 0xf7c92b, 0xe07ab0][i % 3], 1, 0.55, 1, 0),
    ball(0.028, x + 0.03, 0.275, z, 0xf0a020, 1, 0.8, 1, 0),
  ]);
  return [
    part('scarecrow', 'plain', [...podium(), ...stand(music, STAND.turn, STAND.x, 0, STAND.z), ...wire, ...poles, ...lantern, ...litter]),
    part('scarecrow', 'bush', grass),
    part('scarecrow', 'cloth', blooms),
  ];
}

/** From the hips up, facing +Z. */
function coat(): BufferGeometry {
  return merge([
    taper(-0.05, 0.72, [0.23, 0.17, -0.17], [0.36, 0.18, -0.19], COAT),
    taper(0.72, 0.8, [0.36, 0.18, -0.19], [0.2, 0.12, -0.14], COAT),
    // Shirt front, lapels and a red bow.
    flat((m) => {
      m.tri([0, 0.22, 0.188], [0.13, 0.72, 0.192], [-0.13, 0.72, 0.192], 0xf6f1e2);
      for (const s of [1, -1]) {
        m.tri([s * 0.01, 0.2, 0.196], [s * 0.23, 0.74, 0.2], [s * 0.12, 0.73, 0.2], 0x46558c);
      }
      // The shirt again with the other winding, whichever way the triangle above turned out.
      m.tri([0, 0.22, 0.188], [-0.13, 0.72, 0.192], [0.13, 0.72, 0.192], 0xf6f1e2);
      for (const s of [1, -1]) m.tri([s * 0.01, 0.2, 0.196], [s * 0.12, 0.73, 0.2], [s * 0.23, 0.74, 0.2], 0x46558c);
    }),
    ...[1, -1].map((s) => cone(0.075, 0.14, 0, 0, 0, 0xd8382b, 4).rotateZ((s * Math.PI) / 2).translate(s * 0.14, 0.72, 0.215)),
    ball(0.04, 0, 0.72, 0.22, 0xa8281f, 1, 1, 1, 0),
    ...[0.52, 0.38].map((y) => ball(0.024, 0, y, 0.2, 0xf0c34a, 1, 1, 0.6, 0)),
    // A rope for a belt.
    box(0.5, 0.07, 0.38, 0, 0.05, 0, 0xb99a62),
    bar([0.1, 0.05, 0.2], [0.16, -0.2, 0.22], 0.018, 0xb99a62),
    bar([0.06, 0.05, 0.2], [0.05, -0.14, 0.23], 0.018, 0xb99a62),
    // Two long tails.
    ...[1, -1].flatMap((s) => [
      flat((m) => {
        const a: V3 = [s * 0.02, 0.05, -0.2];
        const b: V3 = [s * 0.26, 0.05, -0.2];
        const c: V3 = [s * 0.3, -0.72, -0.34];
        const d: V3 = [s * 0.12, -0.6, -0.33];
        m.quad(a, b, c, d, COAT).quad(d, c, b, a, 0x222c4d);
      }),
    ]),
    box(0.12, 0.13, 0.02, -0.19, 0.3, 0.185, 0x8a6fb0, 0.3),
    ...straw(0, -0.02, 0.12, 0, -1, 0.5, 7, 0.16),
    ...[1, -1].flatMap((s) => straw(s * 0.22, 0.73, 0.05, s, 0.5, 0.3, 4, 0.16)),
  ]);
}

/** Its neck is at the origin. */
function sackHead(): BufferGeometry {
  const R = 0.3;
  const brow = (s: number) => [bar([s * 0.05, 0.43, R - 0.035], [s * 0.17, 0.445, R - 0.07], 0.011, 0x7a5432)];
  const smile: V3[] = [[-0.15, 0.185, R - 0.045], [-0.08, 0.13, R - 0.005], [0, 0.115, R + 0.005], [0.08, 0.13, R - 0.005], [0.15, 0.185, R - 0.045]];
  return merge([
    round3(R, 0, 0.29, 0, SACK, 1, 1.05, 0.95, 14, 9),
    taper(-0.06, 0.06, [0.19, 0.17, -0.17], [0.11, 0.11, -0.11], SACK),
    ring(0.13, 0.025, 0, 0, 0, 0x9a7a48).rotateX(Math.PI / 2).translate(0, 0.045, 0),
    ...brow(1),
    ...brow(-1),
    ...[1, -1].map((s) => round3(0.055, s * 0.19, 0.22, R - 0.07, 0xe0786a, 1, 0.8, 0.35, 8, 4)),
    cone(0.05, 0.14, 0, 0, 0, 0xe57f2c, 6).rotateX(Math.PI / 2).translate(0, 0.25, R - 0.02),
    ...smile.slice(1).map((p, i) => bar(smile[i], p, 0.014, 0x5a2a20)),
    ...[1, 2, 3].map((i) => box(0.012, 0.05, 0.012, smile[i][0], smile[i][1], smile[i][2] + 0.012, 0x5a2a20)),
    ...[1, -1].flatMap((s) => [...straw(s * 0.27, 0.38, -0.02, s, -0.45, 0.1, 9, 0.24), ...straw(s * 0.2, 0.47, 0.08, s, 0, 0.4, 4, 0.16)]),
    ...straw(0, 0.4, -0.25, 0, -0.6, -1, 8, 0.22),
  ]);
}

/** A battered top hat, its brim at the origin. */
function topHat(): BufferGeometry {
  return merge([
    cyl(0.33, 0.33, 0.035, 0, -0.015, 0, HAT, 12),
    paint(new CylinderGeometry(0.235, 0.2, 0.36, 12).rotateZ(-0.07).translate(0.012, 0.2, 0), HAT),
    paint(new CylinderGeometry(0.215, 0.21, 0.09, 12).rotateZ(-0.07).translate(0, 0.075, 0), 0xd8382b),
    cyl(0.225, 0.2, 0.03, 0.03, 0.375, 0, 0x343946, 12),
    box(0.11, 0.1, 0.02, -0.08, 0.26, 0.215, 0x8a7f6a, 0.25),
    // A daisy and the feather of a jay.
    ...[0, 1, 2, 3, 4].map((i) => ball(0.04, 0.14 + Math.cos(i * 1.256) * 0.045, 0.09 + Math.sin(i * 1.256) * 0.045, 0.19, 0xfbf8ee, 1, 1, 0.4, 0)),
    ball(0.026, 0.14, 0.09, 0.21, 0xf7c92b, 1, 1, 0.6, 0),
    bar([0.17, 0.09, 0.17], [0.34, 0.34, 0.12], 0.012, 0x4f86c6),
    ball(0.07, 0.29, 0.27, 0.135, 0x4f86c6, 0.5, 1.5, 0.3, 0),
  ]);
}

/** Sleeve from the shoulder sideways, s = 1 for the left arm; the right one holds the baton. */
function sleeve(s: number): BufferGeometry {
  const hand: V3 = [s * 0.82, 0.17, 0.12];
  return merge([
    ball(0.12, 0, 0, 0, COAT, 1, 1, 1, 0),
    bar([0, 0, 0], [s * 0.45, -0.06, 0.04], 0.092, COAT),
    bar([s * 0.45, -0.06, 0.04], [s * 0.74, 0.12, 0.1], 0.076, COAT),
    ball(0.092, s * 0.45, -0.06, 0.04, COAT, 1, 1, 1, 0),
    bar([s * 0.7, 0.095, 0.092], [s * 0.77, 0.138, 0.106], 0.088, 0xf6f1e2),
    ...straw(hand[0] - s * 0.04, hand[1] - 0.02, hand[2], s, 0.5, 0.15, 9, 0.21),
    ball(0.055, hand[0], hand[1], hand[2], STRAW, 1, 1, 1, 0),
    ...(s < 0
      ? [bar([hand[0], hand[1], hand[2]], [hand[0] - 0.2, hand[1] + 0.56, hand[2] + 0.12], 0.017, 0xfffdf4), ball(0.035, hand[0], hand[1], hand[2] + 0.03, 0xa8713c, 1, 1.4, 1, 0)]
      : []),
  ]);
}

/** A singer, its feet at the origin, looking along +Z. White takes the colour of the copy, grey is its wing. */
function songbird(): BufferGeometry {
  return merge([
    round3(0.14, 0, 0.17, -0.01, 0xffffff, 0.95, 0.92, 1.18),
    round3(0.105, 0, 0.31, 0.08, 0xffffff, 1, 1, 1, 8, 4),
    ...[1, -1].flatMap((s) => [
      ball(0.1, s * 0.115, 0.175, -0.05, 0x8c8c8c, 0.35, 0.75, 1.35, 0),
      paint(new OctahedronGeometry(0.035).scale(0.9, 1, 0.8).translate(s * 0.07, 0.34, 0.15), 0xffffff),
      paint(new OctahedronGeometry(0.023).translate(s * 0.082, 0.34, 0.172), 0x0a0a0a),
      reed([s * 0.05, 0.1, 0], [s * 0.05, -0.03, 0.02], 0.02, 0x303030),
      reed([s * 0.05, -0.012, -0.04], [s * 0.05, -0.012, 0.1], 0.018, 0x303030),
    ]),
    taper(-0.025, 0.02, [0.055, 0.05, -0.19], [0.04, 0.05, -0.18], 0x8c8c8c).rotateX(0.35).translate(0, 0.17, -0.14),
    cone(0.03, 0.09, 0, 0, 0, 0xbbbbbb, 4).rotateX(-0.5).translate(0, 0.4, 0.06),
  ]);
}

/** Half a beak, its base at the origin. */
const beakHalf = () => merge([paint(new ConeGeometry(0.038, 0.11, 4, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.055).scale(1, 0.65, 1), 0xffffff)]);

/** An eighth note that floats up from a singer. */
const note = () =>
  merge([
    ball(0.06, 0, 0, 0, 0xffffff, 1.2, 0.85, 0.6, 0),
    box(0.022, 0.22, 0.02, 0.06, 0.11, 0, 0xffffff),
    box(0.1, 0.035, 0.02, 0.105, 0.2, 0, 0xffffff, -0.5),
  ]);

/** For the night: two of them take the places of the choir. */
function owl(): BufferGeometry {
  return merge([
    round3(0.2, 0, 0.24, -0.02, 0x8a6a4c, 1, 1.25, 0.9),
    round3(0.15, 0, 0.21, 0.07, 0xd9c29a, 0.9, 1.15, 0.7, 8, 4),
    round3(0.17, 0, 0.5, 0.01, 0x8a6a4c, 1.1, 0.95, 0.95),
    ...[1, -1].flatMap((s) => [
      round3(0.085, s * 0.075, 0.51, 0.12, 0xe9d8b4, 1, 1, 0.45, 8, 4),
      cone(0.05, 0.13, s * 0.12, 0.6, 0, 0x6a5038, 4),
      ball(0.13, s * 0.17, 0.24, -0.04, 0x6a5038, 0.4, 1.15, 0.9, 0),
      reed([s * 0.07, 0.04, 0.02], [s * 0.07, -0.03, 0.12], 0.03, 0xd9a23c),
    ]),
    cone(0.028, 0.08, 0, 0, 0, 0xd9a23c, 4).rotateX(2.6).translate(0, 0.49, 0.16),
  ]);
}

/** Size, colour and beak of the nine. */
const CHOIR: [size: number, colour: number, beak: number][] = [
  [1.15, 0x3a3440, 0xf7a51e], [0.92, 0xf7d02c, 0x4a4238], [1.28, 0x9db0c8, 0xf0c040], [0.98, 0xd07a3c, 0x7a5a3a], [1.1, 0xe0503c, 0x3a2f28],
  [0.85, 0x4f9ad8, 0x3a2f28], [1.2, 0xc9a56a, 0x8a6a40], [0.8, 0xf08aa8, 0x3a2f28], [1.6, 0x2a2e38, 0x555a62],
];
/** And their colours: tits, bullfinches, waxwings, sparrows and a jay, nobody who should be in the south. */
const WINTER_CHOIR = [0xd8483c, 0xf7d02c, 0x6f9fd0, 0xb08a68, 0xe0503c, 0x4f9ad8, 0xd9a878, 0x8a6a50, 0x2a2e38];
const birdX = (i: number) => 0.05 + i * 0.39 + (i === 8 ? 0.12 : 0);
/** When every singer of the programme begins, who of the nine it is, and how long he sings. */
const SONGS: [at: number, bird: number, voice: 'blackbird' | 'tit' | 'cuckoo' | 'nightingale' | 'lark' | 'crow' | 'chickadee', long: number][] = [
  [2.4, 0, 'blackbird', 2], [4.6, 1, 'tit', 1.8], [6.6, 2, 'cuckoo', 3.4], [9.8, 4, 'nightingale', 3], [12.8, 6, 'lark', 5], [18.2, 8, 'crow', 1.6],
];
/** In winter only those who stay. */
const WINTER_SONGS: typeof SONGS = [[2.4, 1, 'tit', 1.8], [4.4, 4, 'chickadee', 1.4], [6.2, 5, 'tit', 1.8], [8.2, 7, 'chickadee', 1.4], [10, 8, 'crow', 1.6]];

const tint = new Color();
const glowing = new Color();
const bright = (hex: number, k: number) => glowing.setHex(hex).multiplyScalar(k);

const scarecrowLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: coat(), look: 'plain' },
    { geometry: sackHead(), look: 'plain' },
    { geometry: topHat(), look: 'plain' },
    { geometry: sleeve(1), look: 'plain' },
    { geometry: sleeve(-1), look: 'plain' },
    { geometry: songbird(), look: 'plain', count: 9 },
    { geometry: beakHalf(), look: 'plain', count: 18, shadow: false },
    { geometry: note(), look: 'glow', count: 7 },
    { geometry: owl(), look: 'plain', count: 2 },
    { geometry: oct(1, 0xffffff), look: 'glow', count: 6 },
    { geometry: lanternLight(), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    const night = now.dark > 0.6;
    const winter = now.winter > 0.5;
    const songs = winter ? WINTER_SONGS : SONGS;
    const last = songs[songs.length - 1];
    const bowAt = last[0] + last[3] + 0.2;
    mind.wait = Math.max(0, (mind.wait ?? 0) - now.dt);
    // The programme begins when somebody has come to listen.
    if (mind.show === undefined) mind.show = -1;
    if (mind.show < 0 && !night && now.near < 32 && mind.wait === 0) {
      mind.show = 0;
      mind.said = 0;
      puppet.say('baton', 1, MAESTRO.x, 1.4, MAESTRO.z);
    }
    let t = -1;
    if (mind.show >= 0) {
      t = mind.show += now.dt;
      if (t > bowAt + 4.5 || night) {
        mind.show = -1;
        mind.wait = 9 + now.rng() * 6;
        t = -1;
      }
    }
    const conducting = t >= 1.3 && t < bowAt ? smoothstep(1.3, 2.3, t) * (1 - smoothstep(bowAt - 0.4, bowAt, t)) : 0;
    const bow = t < 0 ? 0 : smoothstep(bowAt + 0.2, bowAt + 1.2, t) * (1 - smoothstep(bowAt + 3, bowAt + 4, t));
    const rap = t >= 0 && t < 1.3 ? Math.abs(Math.sin(t * 9)) * (1 - smoothstep(0.9, 1.3, t)) : 0;
    const sleep = night ? 1 : 0;
    const beat = now.time * 3.4;
    const sway = Math.sin(now.time * 0.9) * 0.02 * (1 - sleep);

    // Body, head and hat.
    const { turn, hip } = MAESTRO;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const lean = bow * 0.75 + sleep * DOZE.lean + conducting * Math.sin(beat * 0.5) * 0.05;
    const roll = sway + conducting * Math.sin(beat * 0.5) * 0.07;
    puppet.put(0, 0, MAESTRO.x, hip, MAESTRO.z, lean, turn, roll);
    // A point of the body, up from the hips and to the side, leaning with it.
    const at = (side: number, up: number, ahead: number, axis: 0 | 1 | 2) => {
      const lx = side * Math.cos(roll) - up * Math.sin(roll);
      const uy = side * Math.sin(roll) + up * Math.cos(roll);
      const ly = uy * Math.cos(lean) - ahead * Math.sin(lean);
      const lz = uy * Math.sin(lean) + ahead * Math.cos(lean);
      return axis === 0 ? MAESTRO.x + cos * lx + sin * lz : axis === 1 ? hip + ly : MAESTRO.z - sin * lx + cos * lz;
    };
    const nod = sleep * DOZE.nod + bow * 0.2 + rap * 0.1 + conducting * Math.abs(Math.sin(beat)) * 0.1;
    // He looks at the road now and then: there is somebody to be pleased with him.
    const face = MAESTRO.face + conducting * 0.35 + Math.sin(now.time * 0.37) * 0.12 * (1 - sleep);
    const headRoll = roll * 1.5 + sleep * DOZE.roll + conducting * Math.sin(beat * 0.5 + 1) * 0.1;
    puppet.put(1, 0, at(0, 0.82, 0.02, 0), at(0, 0.82, 0.02, 1), at(0, 0.82, 0.02, 2), lean + nod, face, headRoll);
    const off = bow;
    // The hat leaves the head for the bow and swings out in the right hand.
    const onX = at(0.02, 1.36, 0, 0) + Math.sin(face) * Math.sin(nod) * 0.5;
    const onY = at(0, 1.36, 0, 1) - (1 - Math.cos(nod)) * 0.45;
    const onZ = at(0, 1.36, 0, 2) + Math.cos(face) * Math.sin(nod) * 0.5;
    const handX = at(-1.05, 0.45, 0.25, 0);
    const handY = at(-1.05, 0.45, 0.25, 1);
    const handZ = at(-1.05, 0.45, 0.25, 2);
    puppet.put(2, 0, onX + (handX - onX) * off, onY + (handY - onY) * off + Math.sin(off * Math.PI) * 0.35, onZ + (handZ - onZ) * off, (lean + nod) * (1 - off), face, headRoll * (1 - off) - 0.14 * (1 - off) - off * 1.3);

    // Arms: the left one keeps time, the right one has the baton.
    const idle = sleep ? DOZE.arm : -1.0;
    const up = Math.sin(beat);
    const out = Math.sin(beat * 0.5 + 0.6);
    const ready = t >= 1 && t < 2.3 ? smoothstep(1, 1.6, t) : conducting;
    const leftRaise = idle + (0.4 + up * 0.4 - idle) * ready + bow * 0.5;
    const rightRaise = rap > 0 || (t >= 0 && t < 1) ? -0.55 + rap * 0.5 : idle + (0.5 + Math.sin(beat + 0.9) * 0.45 - idle) * ready + bow * 0.65;
    const leftSwing = ready * (0.5 + out * 0.45) + bow * 0.4;
    const rightSwing = t >= 0 && t < 1 ? 0.9 : ready * (0.45 - out * 0.4);
    puppet.put(3, 0, at(0.33, 0.68, 0, 0), at(0.33, 0.68, 0, 1), at(0.33, 0.68, 0, 2), lean, turn - leftSwing, leftRaise);
    puppet.put(4, 0, at(-0.33, 0.68, 0, 0), at(-0.33, 0.68, 0, 1), at(-0.33, 0.68, 0, 2), lean, turn + rightSwing, -rightRaise);

    // The choir.
    let singer = -1;
    if (t >= 0) {
      for (let k = 0; k < songs.length; k++) {
        const [when, bird, voice, long] = songs[k];
        if (t >= when && (mind.said ?? 0) <= k) {
          mind.said = k + 1;
          puppet.say(voice, voice === 'crow' ? 0.8 : 1, birdX(bird), 2.2, WIRE.z);
        }
        if (t >= when && t < when + long) singer = bird;
      }
    }
    // At the very end all of them at once, without a sound: they are pleased with themselves.
    const all = bow > 0.5;
    let notes = 0;
    for (let i = 0; i < 9; i++) {
      if (night) break;
      const [size, colour, beak] = CHOIR[i];
      const sings = i === singer;
      const x = birdX(i);
      const pulse = sings ? Math.abs(Math.sin(now.time * 9 + i)) : 0;
      const hop = sings ? pulse * 0.07 : conducting * Math.max(0, Math.sin(beat + i * 0.7)) * 0.025;
      const y = wireAt(x) + 0.015 + hop + (all ? Math.abs(Math.sin(now.time * 6 + i * 2)) * 0.08 : 0);
      const look = -0.45 + Math.sin(now.time * 0.7 + i * 2.1) * 0.22 * (sings ? 0.3 : 1) - now.rain * 0.1;
      // Fluffed up in rain and frost.
      const fat = 1 + 0.12 * Math.max(now.rain, now.winter);
      const chin = sings ? -0.35 - pulse * 0.1 : Math.sin(now.time * 1.9 + i * 4) * 0.05;
      puppet.put(5, 0, x, y, WIRE.z, chin, look, Math.sin(now.time * 1.1 + i) * 0.04, [size * fat, size, size], winter ? WINTER_CHOIR[i] : colour);
      const open = sings ? 0.1 + pulse * 0.45 : all ? 0.3 : 0.02;
      // The beak follows the head as it tips back.
      for (let half = 0; half < 2; half++) {
        const by = (half ? 0.302 : 0.332) * size;
        const bz = 0.175 * size;
        const y2 = by * Math.cos(chin) - bz * Math.sin(chin);
        const z2 = by * Math.sin(chin) + bz * Math.cos(chin);
        puppet.put(6, 0, x + Math.sin(look) * z2, y + y2, WIRE.z + Math.cos(look) * z2, chin + (half ? open : -open), look, 0, size * (half ? 0.85 : 1), beak);
      }
      if (sings) {
        for (let n = 0; n < 4; n++, notes++) {
          const f = (now.time * 0.55 + n / 4) % 1;
          puppet.put(7, 0, x + Math.sin(n * 2.6 + now.time * 0.7) * 0.28 * f, y + 0.55 + f * 0.95, WIRE.z + 0.15, 0, Math.sin(now.time * 2 + n) * 0.5, Math.sin(now.time * 2.4 + n * 2) * 0.3, Math.sin(Math.min(1, f * 1.15) * Math.PI) * 1.1, tint.setHex([0xffd34a, 0xff8ab0, 0x7fd0ff, 0xfff4d0][(n + i) % 4]));
        }
      }
    }

    // Night: owls on the wire, their eyes, and one small lantern.
    const flame = night ? 2.6 + Math.sin(now.time * 5.3) * 0.08 + Math.sin(now.time * 8.7) * 0.05 : smoothstep(0.35, 0.6, now.dark);
    puppet.put(9, 0, ...LANTERN, 0, 0, 0, [0.075, 0.11, 0.075], flame > 0 ? bright(0xffb95a, flame) : bright(0x8fb0b8, 0.45));
    // His eyes: open and bright by day, at night two gentle curves of lashes.
    nodding.set(lean + nod, face, headRoll);
    const [hx, hy, hz] = [at(0, 0.82, 0.02, 0), at(0, 0.82, 0.02, 1), at(0, 0.82, 0.02, 2)];
    for (const s of [1, -1]) {
      if (night) {
        for (const half of [1, -1]) {
          spot.set(s * EYE.x + half * 0.03, EYE.y - 0.012, EYE.z + 0.012).applyEuler(nodding);
          puppet.put(6, 0, hx + spot.x, hy + spot.y, hz + spot.z, lean + nod, face, headRoll + half * 0.35, LASH, 0x2a1810);
        }
      } else {
        spot.set(s * EYE.x, EYE.y, EYE.z).applyEuler(nodding);
        puppet.put(9, 0, hx + spot.x, hy + spot.y, hz + spot.z, lean + nod, face, headRoll, EYE_SIZE, bright(0x2a211c, 1));
        spot.set(s * EYE.x + 0.02, EYE.y + 0.022, EYE.z + 0.043).applyEuler(nodding);
        puppet.put(9, 0, hx + spot.x, hy + spot.y, hz + spot.z, lean + nod, face, headRoll, 0.017, bright(0xffffff, 1 - now.dark * 0.6));
      }
    }
    if (night) {
      puppet.put(10, 0, 0, 0, 0, 0, 0, 0, 1, bright(0xffffff, smoothstep(0.6, 0.85, now.dark) * (1 - now.lit * 0.85) * (1 + Math.sin(now.time * 5.3) * 0.04 + Math.sin(now.time * 8.7) * 0.03)));
      // He dreams of the concert: now and then a pale note leaves the hat.
      for (let i = 0; i < 2; i++) {
        const f = (now.time * 0.16 + i * 0.5) % 1;
        puppet.put(7, 0, MAESTRO.x + 0.45 + f * 0.6 + Math.sin(now.time + i * 2) * 0.12, 3.0 + f * 0.9, MAESTRO.z, 0, 0, Math.sin(now.time * 1.3 + i) * 0.3, Math.sin(f * Math.PI) * 0.9, bright(0x9fc4ff, 0.9));
      }
      for (let i = 0; i < 2; i++) {
        const x = i ? 2.75 : 0.9;
        const y = wireAt(x) + 0.03;
        const turnHead = -0.2 + smoothstep(-0.3, 0.3, Math.sin(now.time * 0.23 + i * 2.6)) * 0.5 - 0.25;
        const size = i ? 0.85 : 1.05;
        puppet.put(8, 0, x, y, WIRE.z, 0, turnHead, 0, size, tint.setRGB(2.6 - 2.2 * now.lit, 2.4 - 2.05 * now.lit, 2.1 - 1.8 * now.lit));
        const blink = Math.sin(now.time * 0.8 + i * 1.7) > 0.96 ? 0.15 : 1;
        for (const s of [1, -1]) {
          const ex = s * 0.075 * size;
          const ez = 0.17 * size;
          puppet.put(9, 0, x + Math.cos(turnHead) * ex + Math.sin(turnHead) * ez, y + 0.51 * size, WIRE.z - Math.sin(turnHead) * ex + Math.cos(turnHead) * ez, 0, turnHead, 0, [0.032 * size, 0.032 * size * blink, 0.012], bright(0xffd23a, 1.5));
        }
      }
      mind.hoot = (mind.hoot ?? 4) - now.dt;
      if (mind.hoot < 0 && now.near < 40) {
        mind.hoot = 9 + now.rng() * 8;
        puppet.say('owl', 0.55, 0.9, 2.4, WIRE.z);
      }
    }
  },
};

/* ---------------------------------------------------------------- the dragon's egg ---- */

const EGG = { high: 3, wide: 1.22, foot: 0.32 };
/** Radius of the shell at a height above its foot. */
const shell = (y: number) => {
  const k = clamp((y / EGG.high) * 2 - 1, -1, 1);
  return EGG.wide * Math.sqrt(1 - k * k) * (1 - 0.17 * k);
};
/** A point on the shell: a = way round from the front, y = height above the foot, lift = off the surface. */
const onShell = (a: number, y: number, lift: number): V3 => {
  const r = shell(y) + lift;
  return [Math.sin(a) * r, y, Math.cos(a) * r];
};

const GREEN = 0x2c6a50;
const COPPER = 0xc87d3e;
const GOLD = 0xf4c24a;

/** Scaled like a cone of a fir: every scale a little shield whose tip stands off. */
function eggShell(): BufferGeometry {
  const m = new Mesher();
  const rows = 14;
  const step = EGG.high / rows;
  const core = new LatheGeometry(Array.from({ length: 11 }, (_, i) => new Vector2(Math.max(0.01, shell((i / 10) * EGG.high) - 0.02), (i / 10) * EGG.high)), 18);
  for (let k = 0; k <= rows; k++) {
    const y = k * step;
    const n = Math.max(5, Math.round((TAU * shell(y)) / 0.38));
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * TAU;
      const da = Math.PI / n;
      const top = Math.min(EGG.high, y + step * 0.75);
      const low = Math.max(0, y - step * 0.95);
      const l = onShell(a - da * 1.08, top, 0.005);
      const r = onShell(a + da * 1.08, top, 0.005);
      const ml = onShell(a - da * 0.8, y - step * 0.2, 0.045);
      const mr = onShell(a + da * 0.8, y - step * 0.2, 0.045);
      const tip = onShell(a, low, 0.085);
      const ridge = onShell(a, y + step * 0.05, 0.085);
      const light = 0.86 + ((i * 7 + k * 3) % 5) * 0.07;
      const green = (i * 5 + k) % 7 === 0 ? 0x3c8a62 : GREEN;
      const dark = 0x163a2e;
      m.tri(l, ridge, r, dark, green, dark, light);
      m.tri(l, ml, ridge, dark, green, green, light);
      m.tri(r, ridge, mr, dark, green, green, light);
      m.tri(ml, tip, ridge, green, COPPER, green, light);
      m.tri(ridge, tip, mr, green, COPPER, green, light * 0.82);
    }
  }
  return merge([paint(core, 0x123027), m.done(), ...VEINS.map((v) => tube(v.map(([a, y]) => onShell(a, y, 0.092)), 0.022, GOLD, 18, 4))]);
}

/** Golden veins: way round and height along each. */
const VEINS: [number, number][][] = [
  [[-0.9, 0.25], [-0.7, 0.75], [-0.95, 1.2], [-0.72, 1.65], [-0.8, 2.15], [-0.45, 2.55]],
  [[-0.72, 1.65], [-0.35, 1.85], [-0.3, 2.2]],
  [[1.0, 0.45], [0.82, 0.85], [1.05, 1.1], [0.9, 1.45]],
  [[2.4, 0.5], [2.15, 1.3], [2.5, 1.9], [2.25, 2.5]],
  [[-2.4, 0.7], [-2.1, 1.4], [-2.45, 2.1]],
];

/** Warm light that comes through the shell: brightest low in the middle of the front, and along the veins. */
function eggGlow(): BufferGeometry {
  const m = new Mesher();
  const col = new Color();
  const at = (i: number, j: number): [V3, number] => {
    const a = (i / 22) * TAU - Math.PI;
    const y = 0.2 + (j / 10) * 2.5;
    const front = Math.max(0, Math.cos(a * 0.9)) ** 1.5 * 0.75 + 0.25;
    const k = front * Math.max(0, 1 - ((y - 1.15) / 1.45) ** 2);
    return [onShell(a, y, 0.1), col.setRGB(1 * k, 0.42 * k, 0.07 * k, 'srgb-linear').getHex('srgb')];
  };
  for (let i = 0; i < 22; i++) {
    for (let j = 0; j < 10; j++) {
      const [a, ka] = at(i, j);
      const [b, kb] = at(i + 1, j);
      const [c, kc] = at(i + 1, j + 1);
      const [d, kd] = at(i, j + 1);
      m.tri(a, b, c, ka, kb, kc).tri(a, c, d, ka, kc, kd);
    }
  }
  const veins = VEINS.map((v) => tube(v.map(([a, y]) => onShell(a, y, 0.11)), 0.03, 0xffdc80, 12, 4));
  return merge([m.done(), ...veins]);
}

/** Middle of the curled little one, as a height above the foot. */
const CURL = 0.94;
/** The shadow of somebody curled up inside, laid onto the shell. Drawn in metres along the shell and up. */
function curled(): BufferGeometry {
  const m = new Mesher();
  const dark = 0x2a0c04;
  const map = (u: number, v: number): V3 => onShell(u / shell(CURL + v), CURL + v, 0.118);
  // Whichever way round the corners are given, it is seen from outside.
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    m.tri(map(...a), map(...(ccw ? b : c)), map(...(ccw ? c : b)), dark);
  };
  // A strip along a line, so wide at every point of it: cut fine, it follows the round shell.
  const band = (list: [number, number, number][]) => {
    const side = (i: number, s: number): V3 => {
      const [u, v, w] = list[i];
      const [u0, v0] = list[Math.max(0, i - 1)];
      const [u1, v1] = list[Math.min(list.length - 1, i + 1)];
      const l = Math.hypot(u1 - u0, v1 - v0) || 1;
      return map(u - ((v1 - v0) / l) * w * s, v + ((u1 - u0) / l) * w * s);
    };
    for (let i = 0; i + 1 < list.length; i++) m.quad(side(i, -1), side(i + 1, -1), side(i + 1, 1), side(i, 1), dark);
  };
  const oval = (u: number, v: number, ru: number, rv: number) => {
    for (let i = 0; i < 16; i++) tri([u, v], [u + Math.cos((i / 16) * TAU) * ru, v + Math.sin((i / 16) * TAU) * rv], [u + Math.cos(((i + 1) / 16) * TAU) * ru, v + Math.sin(((i + 1) / 16) * TAU) * rv]);
  };
  // Lying like a cat: the body, the neck arched down to the head on its paws.
  oval(0.13, -0.17, 0.3, 0.23);
  band([[0.04, -0.02, 0.11], [-0.09, 0.07, 0.085], [-0.23, 0.05, 0.07], [-0.33, -0.08, 0.065], [-0.35, -0.2, 0.08]]);
  // Spikes down the neck.
  for (const [u, v, du, dv] of [[-0.06, 0.16, -0.02, 0.11], [-0.2, 0.13, -0.07, 0.09], [-0.35, 0.02, -0.11, 0.04]]) tri([u - 0.05, v - 0.03], [u + du, v + dv], [u + 0.05, v - 0.01]);
  // Head with a long snout and two horns swept back.
  oval(-0.34, -0.25, 0.14, 0.115);
  band([[-0.38, -0.27, 0.09], [-0.5, -0.33, 0.062], [-0.6, -0.35, 0.052], [-0.64, -0.35, 0.02]]);
  oval(-0.6, -0.3, 0.035, 0.035);
  tri([-0.31, -0.16], [-0.04, -0.06], [-0.24, -0.23]);
  tri([-0.37, -0.15], [-0.17, 0.0], [-0.33, -0.18]);
  // The wing, folded up over the back, with its scalloped skin.
  const root: [number, number] = [0.04, -0.04];
  const tips: [number, number][] = [[0.2, 0.34], [0.5, 0.33], [0.56, 0.14], [0.53, -0.04], [0.38, -0.08]];
  band([[root[0], root[1], 0.05], [0.1, 0.17, 0.035], [0.2, 0.34, 0.015]]);
  band([[0.2, 0.34, 0.022], [0.36, 0.37, 0.018], [0.5, 0.33, 0.006]]);
  for (let i = 0; i + 1 < tips.length; i++) {
    const [a, b] = [tips[i], tips[i + 1]];
    const mid: [number, number] = [((a[0] + b[0]) / 2) * 0.8 + root[0] * 0.2, ((a[1] + b[1]) / 2) * 0.8 + root[1] * 0.2];
    tri(root, a, mid);
    tri(root, mid, b);
  }
  // The tail goes round underneath and ends in an arrow.
  band([[0.36, -0.24, 0.09], [0.4, -0.4, 0.07], [0.22, -0.5, 0.055], [-0.05, -0.52, 0.042], [-0.3, -0.5, 0.03], [-0.44, -0.47, 0.018]]);
  tri([-0.42, -0.41], [-0.62, -0.45], [-0.43, -0.54]);
  // A paw.
  band([[0.0, -0.33, 0.065], [-0.17, -0.37, 0.045], [-0.3, -0.38, 0.04]]);
  for (const dv of [-0.025, 0.025]) tri([-0.3, -0.38 + dv + 0.02], [-0.39, -0.38 + dv], [-0.3, -0.38 + dv - 0.02]);
  return m.done();
}

/** Where the shell breaks. */
const CRACK = { a: 0.2, y: 1.72 };
const CRACK_AT = onShell(CRACK.a, CRACK.y, 0.1);

/** The hole, the bits bent outwards and the cracks running away; around its own middle. */
function crackHole(): BufferGeometry {
  const m = new Mesher();
  const at = (u: number, v: number, lift: number): V3 => {
    const p = onShell(CRACK.a + u / shell(CRACK.y + v), CRACK.y + v, lift);
    return [p[0] - CRACK_AT[0], p[1] - CRACK_AT[1], p[2] - CRACK_AT[2]];
  };
  const edge: [number, number][] = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * TAU;
    const r = i % 2 ? 0.27 : 0.39 + 0.07 * Math.sin(i * 2.6);
    return [Math.cos(a) * r * 1.12, Math.sin(a) * r * 0.82];
  });
  for (let i = 0; i < 16; i++) {
    const [u0, v0] = edge[i];
    const [u1, v1] = edge[(i + 1) % 16];
    m.tri(at(0, 0, 0.11), at(u0 * 0.55, v0 * 0.55, 0.11), at(u1 * 0.55, v1 * 0.55, 0.11), 0x0a0503);
    m.quad(at(u0 * 0.55, v0 * 0.55, 0.11), at(u0, v0, 0.11), at(u1, v1, 0.11), at(u1 * 0.55, v1 * 0.55, 0.11), 0x1c0a04);
    // The thickness of the shell shines where it is broken.
    m.quad(at(u0, v0, 0.112), at(u0 * 1.13, v0 * 1.13, 0.113), at(u1 * 1.13, v1 * 1.13, 0.113), at(u1, v1, 0.112), 0xffa238);
    if (i % 2 === 0) m.tri(at(u0 * 1.1, v0 * 1.1, 0.12), at(u0 * 1.5, v0 * 1.5, 0.24), at(edge[(i + 2) % 16][0] * 1.0, edge[(i + 2) % 16][1], 0.12), 0x35785a, COPPER, 0x1e4c3a);
  }
  for (const [u, v, l] of [[1, 0.3, 0.55], [-0.6, 0.8, 0.6], [-1, -0.25, 0.45], [0.25, -1, 0.5], [0.7, 0.75, 0.35]]) {
    const d = Math.hypot(u, v);
    const [du, dv] = [u / d, v / d];
    let [pu, pv] = [du * 0.38, dv * 0.3];
    for (let k = 0; k < 3; k++) {
      const [qu, qv] = [pu + (du * l) / 3 + (k % 2 ? -dv : dv) * 0.09, pv + (dv * l) / 3 + (k % 2 ? du : -du) * 0.09];
      const w = 0.03 * (1 - k / 3.4);
      m.quad(at(pu - dv * w, pv + du * w, 0.114), at(pu + dv * w, pv - du * w, 0.114), at(qu + dv * w * 0.6, qv - du * w * 0.6, 0.114), at(qu - dv * w * 0.6, qv + du * w * 0.6, 0.114), 0xf09030);
      [pu, pv] = [qu, qv];
    }
  }
  return m.done();
}

/** A golden eye with a slit, facing +Z. */
function dragonEye(): BufferGeometry {
  return flat((m) => {
    disc(m, 0, 0, 0, 0.235, 0.16, 0xc86a10, 16);
    disc(m, 0, 0, 0.004, 0.195, 0.14, 0xffc22a, 16);
    disc(m, -0.01, 0.01, 0.007, 0.11, 0.11, 0xffe270, 12);
    disc(m, 0, 0, 0.011, 0.03, 0.135, 0x150802, 10);
    disc(m, 0.065, 0.055, 0.015, 0.028, 0.028, 0xffffff, 7);
  });
}

/** A scale of the size of a dinner plate, lying flat. */
function lostScale(x: number, z: number): BufferGeometry {
  const m = new Mesher();
  const rim: V3[] = [[-0.24, 0.05, -0.2], [0, 0.07, -0.27], [0.24, 0.05, -0.2], [0.19, 0.06, 0.1], [0, 0.09, 0.36], [-0.19, 0.06, 0.1]];
  rim.forEach((p, i) => m.tri([0, 0.15, -0.02], p, rim[(i + rim.length - 1) % rim.length], i % 2 ? COPPER : 0xe09a52, 0x8a5228, 0x8a5228));
  return m.done().scale(1.25, 1.25, 1.25).rotateY(0.6).translate(x, 0.03, z);
}

/** A whole trunk with pale cut ends, scorched towards the middle of the nest. */
function trunk(a: V3, b: V3, r: number, colour: number): BufferGeometry[] {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(dx, dy, dz);
  const lay = (g: BufferGeometry) => g.rotateX(Math.acos(dy / l)).rotateY(Math.atan2(dx, dz)).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return [
    lay(paint(new CylinderGeometry(r * 0.85, r, l, 8, 1, true), colour)),
    ...[1, -1].flatMap((s) => [
      lay(paint(new CylinderGeometry(r * (s > 0 ? 0.85 : 1), r * (s > 0 ? 0.85 : 1), 0.02, 8).translate(0, (s * l) / 2, 0), 0xc9a06a)),
      lay(paint(new CylinderGeometry(r * 0.42, r * 0.42, 0.03, 7).translate(0, (s * l) / 2 + s * 0.004, 0), 0x8a5f3c)),
    ]),
  ];
}

function nestStill(): Part[] {
  const logs: BufferGeometry[] = [];
  const bark = [0x6b4a33, 0x7a563a, 0x5a3e2e, 0x80603f];
  // Two rings, woven; low in front so that nothing hides the egg.
  for (let ringNo = 0; ringNo < 3; ringNo++) {
    const n = [9, 8, 6][ringNo];
    for (let i = 0; i < n; i++) {
      const a = ((i + ringNo * 0.45) / n) * TAU;
      const front = Math.cos(a) > 0.55;
      if (ringNo === 2 && Math.cos(a) > -0.1) continue;
      if (ringNo === 1 && front) continue;
      const R = [2.25, 1.95, 1.75][ringNo] + Math.sin(i * 5.3) * 0.12;
      const h = [0.22, 0.54, 0.84][ringNo];
      const half = [1.0, 0.95, 0.85][ringNo] + Math.sin(i * 3.1) * 0.2;
      const tip = Math.sin(i * 2.2 + ringNo) * 0.16;
      const [sn, cs] = [Math.sin(a), Math.cos(a)];
      const from: V3 = [sn * R - cs * half, h - tip, cs * R + sn * half];
      const to: V3 = [sn * R * 1.03 + cs * half, h + tip, cs * R * 1.03 - sn * half];
      logs.push(...trunk(from, to, [0.24, 0.2, 0.16][ringNo], bark[(i + ringNo) % 4]));
      // A charred belly on the inner side, and a stump of a branch.
      logs.push(bar([from[0] * 0.91, from[1] + 0.05, from[2] * 0.91], [to[0] * 0.9, to[1] + 0.05, to[2] * 0.9], [0.15, 0.13, 0.1][ringNo], 0x1e1612));
      if (i % 3 === 0) logs.push(bar([sn * R, h, cs * R], [sn * (R + 0.55), h + 0.5, cs * (R + 0.55)], 0.06, bark[i % 4]));
    }
  }
  const bed: BufferGeometry[] = [
    cyl(2.0, 1.75, 0.16, 0, 0, 0, 0x2a2320, 18),
    cyl(1.3, 0.95, 0.24, 0, 0.14, 0, 0x6a5a44, 12),
    ...Array.from({ length: 26 }, (_, i) => {
      const a = i * 2.4;
      const r = 1.05 + (i % 5) * 0.17;
      return bar([Math.sin(a) * r, 0.2 + (i % 3) * 0.05, Math.cos(a) * r], [Math.sin(a + 0.6) * (r + 0.1), 0.34 + (i % 4) * 0.04, Math.cos(a + 0.6) * (r + 0.1)], 0.022, i % 4 ? 0xc9a45a : 0x6b4a33);
    }),
  ];
  // Somebody's bell, hung on a stump.
  const bell: BufferGeometry[] = [
    cyl(0.17, 0.1, 0.24, 0, 0, 0, 0xd9a53c, 8),
    cyl(0.1, 0.03, 0.05, 0, 0.24, 0, 0xc08c2c, 8),
    cyl(0.185, 0.185, 0.03, 0, -0.01, 0, 0xf0c04c, 8),
    ball(0.05, 0.02, -0.04, 0, 0x6a4a1c, 1, 1, 1, 0),
    ring(0.055, 0.016, 0, 0.33, 0, 0xc08c2c),
    bar([0, 0.36, 0], [-0.14, 0.58, -0.04], 0.022, 0xc8402b),
    bar([0, 0.36, 0], [0.12, 0.6, -0.04], 0.022, 0xc8402b),
  ].map((g) => g.rotateZ(0.16).translate(-1.55, 0.5, 2.18));
  // A big stone with three long marks of claws.
  const marked = taper(-0.1, 1.05, [0.62, 0.34, -0.42], [0.42, 0.24, -0.3], 0xf2f2f2);
  const claws: BufferGeometry[] = [-0.2, 0.0, 0.2].map((x) =>
    flat((m) => {
      const z = (y: number) => 0.34 - ((y + 0.1) / 1.15) * 0.1 + 0.012;
      const pts: [number, number, number][] = [[x + 0.17, 0.92, 0.004], [x + 0.08, 0.72, 0.04], [x - 0.03, 0.5, 0.045], [x - 0.11, 0.24, 0.004]];
      for (let i = 0; i < 3; i++) {
        const [a, ay, aw] = pts[i];
        const [b, by, bw] = pts[i + 1];
        m.quad([a - aw, ay, z(ay)], [b - bw, by, z(by)], [b + bw, by, z(by)], [a + aw, ay, z(ay)], 0x3a2c24);
      }
    }),
  );
  const rock = (g: BufferGeometry) => g.rotateY(0.35).translate(1.85, 0, 2.05);
  const stones: BufferGeometry[] = [
    rock(marked),
    ...[0.55, 1.35, 2.0, 2.75, 3.5, 4.25, 4.85, 5.65].map((a, i) => blob(0.42 + (i % 3) * 0.14, Math.sin(a) * 2.75, 0.14, Math.cos(a) * 2.75, 0.8, i % 2 ? 0xffffff : 0xdedede)),
    blob(0.2, -0.6, 0.08, 2.75, 0.7, 0xeeeeee, 0),
    blob(0.16, 0.7, 0.08, 2.85, 0.7, 0xdddddd, 0),
  ];
  return [
    part('dragonEgg', 'plain', [...logs, ...bed, ...bell, ...claws.map(rock), lostScale(0.25, 2.65), lostScale(-2.35, 1.75)]),
    part('dragonEgg', 'stone', stones),
    part('dragonEgg', 'bush', [[2.6, 1.3], [-2.7, 1.2], [-2.55, -1.4], [2.5, -1.6], [0.2, -2.9]].map(([x, z], i) => blob(0.32 + (i % 2) * 0.1, x, 0.06, z, 0.65, 0xe4e4e4, 0))),
  ];
}

const eggLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: eggShell(), look: 'plain' },
    { geometry: eggGlow(), look: 'beam' },
    { geometry: curled(), look: 'glow' },
    { geometry: crackHole(), look: 'glow' },
    { geometry: dragonEye(), look: 'glow' },
    { geometry: oct(0.035, 0xffffff), look: 'glow', count: 10 },
  ],
  move: (now, puppet, mind) => {
    // The car has to come close; it closes again when the car has gone.
    mind.close ??= 0;
    if (now.near < 17) mind.close = 1;
    else if (now.near > 34) mind.close = 0;
    const before = mind.crack ?? 0;
    mind.crack = clamp(before + (mind.close ? now.dt * 1.8 : -now.dt * 0.5), 0, 1);
    if (mind.close && before === 0) {
      puppet.say('eggCrack', 1, 0, 2, 1.2);
      mind.since = 0;
    }
    mind.since = (mind.since ?? 0) + now.dt;
    // Rocking: a little all the time, a jolt when it breaks.
    const stir = smoothstep(0.75, 0.95, Math.sin(now.time * 0.31)) * 0.5 + (mind.crack > 0 ? Math.exp(-mind.since * 1.6) * 2 : 0);
    const rz = Math.sin(now.time * 1.7) * 0.012 + Math.sin(now.time * 7.5) * 0.02 * stir;
    const rx = Math.sin(now.time * 1.23 + 1) * 0.008 + Math.cos(now.time * 6.1) * 0.012 * stir;
    const foot = EGG.foot;
    puppet.put(0, 0, 0, foot, 0, rx, 0, rz);
    const breath = 0.5 + 0.5 * Math.sin(now.time * 1.5);
    const k = (0.05 + 0.04 * breath) * (1 - now.dark) + (0.34 + 0.34 * breath) * now.dark + mind.crack * 0.04;
    puppet.put(1, 0, 0, foot, 0, rx, 0, rz, 1, bright(0xffffff, k * (1 - now.lit * 0.6)));
    if (now.dark > 0.45) {
      // It turns over in its sleep.
      const a = Math.sin(now.time * 0.27) * 0.2 - 0.12;
      puppet.put(2, 0, 0, foot + Math.sin(now.time * 1.5) * 0.02, 0, rx, a, rz);
    }
    // A point of the shell goes with the rocking.
    const px = (p: V3) => p[0] - rz * p[1];
    const py = (p: V3) => foot + p[1] + rz * p[0] - rx * p[2];
    const pz = (p: V3) => p[2] + rx * p[1];
    if (mind.crack > 0) {
      const open = smoothstep(0, 1, mind.crack);
      puppet.put(3, 0, px(CRACK_AT), py(CRACK_AT), pz(CRACK_AT), rx, 0, rz, 0.15 + 0.85 * open);
      // Peeps out after a moment, looks, blinks, and hides for a while.
      const t = mind.since % 9;
      const peep = smoothstep(0.9, 1.4, t) * (1 - smoothstep(5.4, 5.7, t));
      const blink = 1 - 0.95 * Math.max(Math.exp(-(((t - 2.6) / 0.09) ** 2)), Math.exp(-(((t - 4.2) / 0.09) ** 2)), Math.exp(-(((t - 4.55) / 0.09) ** 2)));
      if (peep > 0.01 && open > 0.9) {
        const eye = onShell(CRACK.a, CRACK.y + 0.01, 0.235);
        // It looks after the car.
        const toCar = clamp(Math.atan2(now.carX, now.carZ) - CRACK.a, -0.5, 0.5);
        puppet.put(4, 0, px(eye) + toCar * 0.05, py(eye), pz(eye), -0.08, CRACK.a + toCar * 0.3, rz, [1, peep * blink, 1], bright(0xffffff, 1.05 + now.dark * 0.45));
      }
    }
    // Sparks of warmth rising from the nest.
    const many = now.dark > 0.4 || mind.crack > 0.5 ? 10 : 4;
    for (let i = 0; i < many; i++) {
      const f = (now.time * (0.11 + (i % 3) * 0.02) + i * 0.137) % 1;
      const a = i * 2.4 + Math.sin(now.time * 0.5 + i) * 0.3;
      const r = 1.45 - f * 0.25;
      puppet.put(5, 0, Math.sin(a) * r, 0.5 + f * 3, Math.cos(a) * r, now.time + i, now.time * 1.3, 0, Math.sin(f * Math.PI), bright(0xffa040, 0.9 + now.dark));
    }
    mind.purr = (mind.purr ?? 3) - now.dt;
    if (mind.purr < 0 && now.near < 40) {
      mind.purr = 6 + now.rng() * 5;
      puppet.say('purr', 1, 0, 1, 0.5);
    }
  },
};

/* ---------------------------------------------------------------- the sword in the stone ---- */

/** Where the sword leaves the rock, and its lean. */
const SWORD = { y: 1.2, lean: 0.07 };
/** As seen by day. In full headlights the stone and the sword are dimmed to less than half, so that the signs and the blue stone are the brightest. */
const STEEL = 0xb4c4d4;
const OLD_GOLD = 0xc0942e;
const ROCK = 0x7c8474;

/** The front of the rock, a flat face for the runes: z at a height. */
const face = (y: number) => 0.66 - clamp((y - 0.1) / 1.0, 0, 1) * 0.2;
const RUNE_AT: [number, number][] = [[-0.48, 0.34], [-0.34, 0.66], [-0.14, 0.86], [0.07, 0.93], [0.27, 0.84], [0.42, 0.62], [0.5, 0.33]];
/** Signs of no alphabet, drawn as lines from point to point in a square of 2: sun, moon, wave, mountain, eye, spiral, drop. */
const round = (cx: number, cy: number, r: number, from = 0, to = TAU, n = 10): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(from + ((to - from) * i) / n) * r, cy + Math.sin(from + ((to - from) * i) / n) * r]);
const RUNES: [number, number][][][] = [
  [round(0, 0, 0.5), round(0, 0, 0.1, 0, TAU, 4), ...[0, 1, 2, 3, 4, 5].map((i): [number, number][] => [[Math.cos(i * 1.047) * 0.72, Math.sin(i * 1.047) * 0.72], [Math.cos(i * 1.047) * 1.05, Math.sin(i * 1.047) * 1.05]])],
  [round(0, 0, 0.95, 1.2, 5.1), round(0.45, 0, 0.8, 1.75, 4.55)],
  [0.55, 0, -0.55].map((y) => Array.from({ length: 9 }, (_, i): [number, number] => [-1 + i * 0.25, y + Math.sin(i * 1.571) * 0.22])),
  [[[-1.1, -0.8], [-0.35, 0.5], [0, -0.05], [0.4, 0.8], [1.1, -0.8], [-1.1, -0.8]], round(-0.6, 0.85, 0.16, 0, TAU, 5)],
  [round(0, -0.55, 1.2, 0.5, 2.64, 8), round(0, 0.55, 1.2, 3.64, 5.78, 8), round(0, 0, 0.26, 0, TAU, 6)],
  [Array.from({ length: 22 }, (_, i): [number, number] => [Math.cos(i * 0.55) * (0.1 + i * 0.045), Math.sin(i * 0.55) * (0.1 + i * 0.045)])],
  [[[0, 1], [0.6, -0.1], ...round(0, -0.35, 0.65, 0.4, -3.54, 8), [-0.6, -0.1], [0, 1]]],
];
function rune(i: number, size: number, wide: number, hex: number, z = 0): BufferGeometry {
  return flat((m) => {
    for (const line of RUNES[i]) {
      for (let k = 0; k + 1 < line.length; k++) {
        const [x0, y0] = line[k];
        const [x1, y1] = line[k + 1];
        const l = Math.hypot(x1 - x0, y1 - y0) || 1;
        const [nx, ny] = [(-(y1 - y0) / l) * wide, ((x1 - x0) / l) * wide];
        // A little longer than the line, so that the joints are closed.
        const [ex, ey] = [((x1 - x0) / l) * wide * 0.6, ((y1 - y0) / l) * wide * 0.6];
        m.quad([x0 * size - ex - nx, y0 * size - ey - ny, z], [x1 * size + ex - nx, y1 * size + ey - ny, z], [x1 * size + ex + nx, y1 * size + ey + ny, z], [x0 * size - ex + nx, y0 * size - ey + ny, z], hex);
      }
    }
  });
}

/** The stone itself: it and the sword are drawn live, to be dimmed in full headlights. */
function boulder(): BufferGeometry[] {
  return [
    taper(-0.2, 0.62, [0.92, 0.66, -0.7], [0.8, 0.56, -0.6], ROCK),
    taper(0.62, 1.1, [0.8, 0.56, -0.6], [0.45, 0.46, -0.34], 0x868e7e),
    taper(1.1, 1.28, [0.45, 0.46, -0.34], [0.2, 0.16, -0.18], 0x8c9484),
    blob(0.56, -0.66, 0.3, -0.12, 0.95, 0x70786a),
    blob(0.5, 0.72, 0.24, -0.16, 0.9, 0x7e8676),
    blob(0.55, 0.05, 0.45, -0.5, 1.0, 0x6a7264),
  ];
}
/** The stone with the sword in it, around the foot of the find. */
const swordInStone = () => merge([...boulder(), ...blade().map((g) => g.scale(1.45, 1.25, 1.4).rotateZ(SWORD.lean).translate(0, SWORD.y, 0))]);

/** The blade and hilt, its point of leaving the stone at the origin. */
function blade(): BufferGeometry[] {
  const L = 1.2;
  const steel = flat((m) => {
    const w = (y: number) => 0.075 + 0.045 * (y / L);
    for (const [y0, y1] of [[-0.2, L * 0.5], [L * 0.5, L]]) {
      for (const s of [1, -1]) {
        const a: V3 = [-w(y0), y0, 0];
        const b: V3 = [w(y0), y0, 0];
        const c: V3 = [w(y1), y1, 0];
        const d: V3 = [-w(y1), y1, 0];
        const e: V3 = [0, y0, s * 0.035];
        const f: V3 = [0, y1, s * 0.035];
        if (s > 0) m.quad(a, e, f, d, STEEL).quad(e, b, c, f, 0x7e8c9c);
        else m.quad(e, a, d, f, 0x7e8c9c).quad(b, e, f, c, STEEL);
      }
    }
    // The groove.
    rect(m, -0.012, 0, 0.012, L - 0.12, 0.038, 0x546070);
  });
  return [
    steel,
    // Guard: gold, its ends turned up, a small shield in the middle.
    bar([-0.17, L + 0.03, 0], [0.17, L + 0.03, 0], 0.045, OLD_GOLD),
    ...[1, -1].flatMap((s) => [bar([s * 0.16, L + 0.03, 0], [s * 0.34, L - 0.03, 0], 0.035, OLD_GOLD), bar([s * 0.34, L - 0.03, 0], [s * 0.4, L + 0.07, 0], 0.027, OLD_GOLD), ball(0.04, s * 0.405, L + 0.085, 0, 0x9c7a30, 1, 1, 1, 0)]),
    ball(0.085, 0, L + 0.03, 0.02, 0x74561a, 1, 1, 0.6, 0),
    cyl(0.047, 0.042, 0.36, 0, L + 0.07, 0, 0x2c2430, 8),
    ...[0.1, 0.19, 0.28, 0.37].map((y) => cyl(0.052, 0.052, 0.022, 0, L + y, 0, y === 0.1 || y === 0.37 ? OLD_GOLD : 0x4a3a4c, 8)),
    lying(0.11, 0.07, 0, L + 0.53, 0, 'z', OLD_GOLD, 12),
    ring(0.1, 0.022, 0, L + 0.53, 0.02, 0x9c7a30),
    ball(0.03, 0, L + 0.66, 0, OLD_GOLD, 1, 1, 1, 0),
  ];
}
const POMMEL = 2.16;

function glove(colour: number, x: number, y: number, z: number, turn: number, tilt: number): BufferGeometry[] {
  return [
    box(0.17, 0.06, 0.17, 0, 0, 0, colour),
    ...[-0.062, -0.021, 0.021, 0.062].map((dx, i) => box(0.035, 0.05, 0.11 + (i === 1 || i === 2 ? 0.025 : 0), dx, 0, 0.13, colour)),
    box(0.1, 0.05, 0.045, 0.12, 0, 0.02, colour),
    box(0.19, 0.075, 0.08, 0, 0, -0.12, 0x4a3a30),
  ].map((g) => g.scale(1.3, 1.3, 1.3).rotateX(tilt).rotateY(turn).translate(x, y, z));
}

/** What others left: hilts broken off, gloves, a car jack. */
function left(): BufferGeometry[] {
  const hilt = (x: number, z: number, turn: number, lean: number, colour: number, snap: number) =>
    stand(
      [
        box(0.09, snap, 0.025, 0, snap / 2, 0, 0x56606a),
        flat((m) => m.tri([-0.045, snap, 0.013], [0.045, snap, 0.013], [0.04, snap + 0.11, 0.013], 0x56606a).tri([-0.045, snap, -0.013], [0.04, snap + 0.11, -0.013], [0.045, snap, -0.013], 0x56606a)),
        box(0.4, 0.06, 0.06, 0, snap + 0.02, 0, colour),
        cyl(0.035, 0.035, 0.24, 0, snap + 0.04, 0, 0x4a2c24, 6),
        ball(0.065, 0, snap + 0.33, 0, colour, 1, 1, 0.7, 0),
      ].map((g) => g.rotateZ(lean)),
      turn,
      x,
      -0.05,
      z,
    );
  // A jack, wound half up.
  const jack = stand(
    [
      box(0.34, 0.05, 0.22, 0, 0.03, 0, 0x2f3338),
      box(0.18, 0.05, 0.14, 0, 0.44, 0, 0x2f3338),
      ...[1, -1].flatMap((s) => [bar([s * 0.07, 0.05, 0], [s * 0.28, 0.23, 0], 0.035, 0xd8382b), bar([s * 0.28, 0.23, 0], [s * 0.07, 0.43, 0], 0.035, 0xd8382b), ball(0.05, s * 0.28, 0.23, 0, 0x2f3338, 1, 1, 1, 0)]),
      bar([-0.34, 0.23, 0], [0.55, 0.23, 0], 0.022, 0x767e86),
      bar([0.55, 0.23, 0], [0.55, 0.23, 0.2], 0.022, 0x767e86),
      bar([0.55, 0.23, 0.2], [0.72, 0.23, 0.2], 0.026, 0x2f3338),
    ],
    -0.35,
    1.3,
    0.02,
    1.25,
  );
  return [
    ...hilt(-1.55, 0.25, 0.3, 0.22, 0x80602a, 0.5),
    ...hilt(-1.15, -0.95, -0.4, -0.15, 0x565c64, 0.75),
    ...hilt(1.45, -0.55, 0.2, -0.3, 0xa86a3a, 0.42),
    ...hilt(0.5, -1.3, 1.2, 0.12, 0x80602a, 0.62),
    // Broken blades lie in the grass.
    box(0.075, 0.02, 0.55, -1.0, 0.08, 0.95, 0x5c6670).rotateY(0.05),
    box(0.07, 0.02, 0.4, 0, 0, 0, 0x545e68).rotateY(1.1).translate(1.7, 0.06, 0.45),
    ...glove(0xd8382b, -1.55, 0.26, 1.05, 0.4, 0.1),
    ...glove(0xf0b83a, -1.2, 0.1, 1.45, 2.2, 0),
    ...glove(0x3f7fa6, -0.75, 0.1, 1.55, -0.7, 0),
    ...glove(0x7a5a40, -1.9, 0.26, 0.45, 1.2, -0.1),
    ...glove(0x4d8f5f, 0.35, 0.09, 1.55, 0.9, 0),
    ...glove(0xe07ab0, 0.8, 0.28, 1.72, -2.3, 0.12),
    ...glove(0x9c9684, -0.3, 0.09, 1.2, 2.9, 0),
    ...glove(0x8a6fb0, 1.82, 0.27, 0.7, -0.4, 0.2),
    ...glove(0x7a5a40, 0.95, 0.5, 0.6, 0.5, 0.35),
    ...jack,
  ];
}

function swordStill(): Part[] {
  const rock: BufferGeometry[] = [
    // The ring of low stones.
    ...Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * TAU + 0.1;
      return blob(0.19 + (i % 3) * 0.035, Math.sin(a) * 1.92, 0.06, Math.cos(a) * 1.92, 0.75, i % 2 ? 0xb4b4b4 : 0x9c9c9c, 0);
    }),
  ];
  const moss: BufferGeometry[] = [
    blob(0.34, -0.45, 1.0, -0.05, 0.4, 0x6c8066, 1),
    blob(0.3, 0.42, 1.02, -0.2, 0.42, 0x788470, 1),
    blob(0.36, -0.84, 0.6, -0.1, 0.45, 0x707868, 1),
    blob(0.2, 0.66, 0.6, 0.36, 0.5, 0x6c7868, 0),
    blob(0.3, 0.1, 0.88, -0.66, 0.6, 0x687462, 0),
    ...[[-0.9, 0.5], [0.95, 0.25], [-0.65, -0.7], [0.7, -0.75]].map(([x, z]) => blob(0.26, x, 0.02, z, 0.6, 0x909090, 0)),
  ];
  const flowers: BufferGeometry[] = [];
  const stems: BufferGeometry[] = [];
  for (let i = 0; i < 40; i++) {
    const a = i * 2.39;
    const r = 1.1 + ((i * 17) % 11) * 0.075 + (i % 2) * 0.85;
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const y = 0.11 + ((i * 7) % 5) * 0.022;
    stems.push(bar([x, -0.05, z], [x, y, z], 0.01, 0xd0d0d0));
    for (let k = 0; k < 5; k++) flowers.push(ball(0.052, x + Math.sin(k * 1.256 + i) * 0.055, y, z + Math.cos(k * 1.256 + i) * 0.055, 0xb4b4ac, 1, 0.35, 1, 0));
    flowers.push(ball(0.032, x, y + 0.016, z, 0xf2c030, 1, 0.8, 1, 0));
  }
  const grooves = RUNE_AT.map(([x, y], i) => rune(i, 0.095, 0.014, 0x343c34).rotateX(-0.197).translate(x, y, face(y) + 0.008));
  return [
    part('sword', 'stone', rock),
    part('sword', 'bush', [...moss, ...stems]),
    part('sword', 'cloth', flowers),
    part('sword', 'plain', [...grooves, ...left()]),
    // The stone is grey in every country, so it needs its own snow.
    { kind: 'sword', role: 'snow', geometry: merge([ball(0.3, -0.5, 1.1, -0.1, 0xb8c0c8, 1.1, 0.35, 1.2, 1), ball(0.3, 0.46, 1.13, -0.2, 0xb8c0c8, 1.1, 0.32, 1.1, 1), ball(0.2, 0.05, 0.99, -0.55, 0xb8c0c8, 1.5, 0.4, 1, 1)]) },
  ];
}

/** A soft ray that falls from above: sheets through one line, nothing at their edges. */
function ray(): BufferGeometry {
  const m = new Mesher();
  const col = new Color();
  const along = [0, 0.15, 0.4, 0.7, 1];
  const across = [-1, -0.45, 0, 0.45, 1];
  const at = (turn: number, i: number, j: number): [V3, number] => {
    const h = along[i];
    const wide = (0.55 + h * 0.85) * across[j];
    const k = (1 - h) ** 0.9 * (0.25 + 0.75 * smoothstep(0, 0.2, h)) * (1 - across[j] ** 2) * 0.16;
    return [[Math.cos(turn) * wide + h * 1.3, 0.7 + h * 5.6, Math.sin(turn) * wide - h * 0.5], col.setRGB(k, k * 0.86, k * 0.55, 'srgb-linear').getHex('srgb')];
  };
  for (const turn of [0, TAU / 6, TAU / 3]) {
    for (let i = 0; i < along.length - 1; i++) {
      for (let j = 0; j < across.length - 1; j++) {
        const [a, ka] = at(turn, i, j);
        const [b, kb] = at(turn, i + 1, j);
        const [c, kc] = at(turn, i + 1, j + 1);
        const [d, kd] = at(turn, i, j + 1);
        m.tri(a, b, c, ka, kb, kc).tri(a, c, d, ka, kc, kd);
      }
    }
  }
  return m.done();
}

/** A star of four points. */
const star = () =>
  flat((m) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const p = (turn: number, r: number): V3 => [Math.cos(turn) * r, Math.sin(turn) * r, 0];
      m.tri([0, 0, 0], p(a - 0.78, 0.035), p(a, i % 2 ? 0.26 : 0.17), 0xffffff);
      m.tri([0, 0, 0], p(a, i % 2 ? 0.26 : 0.17), p(a + 0.78, 0.035), 0xffffff);
    }
  });

/** A soft shine: a round patch of light that fades to nothing, turned towards the car by `shine`. `colour` = what the middle adds. */
function halo(colour: V3, radius: number): BufferGeometry {
  const col = new Color();
  const m = new Mesher();
  const rings = 5;
  const sides = 14;
  const at = (i: number, j: number): [V3, number] => {
    const f = i / rings;
    const k = (1 - f * f) ** 2;
    const a = (j / sides) * TAU;
    return [[Math.cos(a) * radius * f, Math.sin(a) * radius * f, 0], col.setRGB(colour[0] * k, colour[1] * k, colour[2] * k, 'srgb-linear').getHex()];
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const [a, ka] = at(i, j);
      const [b, kb] = at(i + 1, j);
      const [c, kc] = at(i + 1, j + 1);
      const [d, kd] = at(i, j + 1);
      m.tri(a, b, c, ka, kb, kc).tri(a, c, d, ka, kc, kd);
    }
  }
  return m.done();
}

function shine(now: LiveNow, puppet: Puppet, part: number, x: number, y: number, z: number, size: number, k: number) {
  const dx = now.carX - x;
  const dz = now.carZ - z;
  const d = Math.hypot(dx, dz) || 1;
  // A little nearer to the eye, so that what it surrounds does not cut it in half.
  puppet.put(part, 0, x + (dx / d) * 0.25, y, z + (dz / d) * 0.25, 0, Math.atan2(dx, dz), 0, size, bright(0xffffff, k));
}

/** Which signs light together, from the left over the top to the right. */
const WAKING = [[0, 1], [2, 3, 4], [5, 6]];

const swordLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: paint(new IcosahedronGeometry(0.066, 1).scale(1, 1.15, 0.75), 0xffffff), look: 'glow', count: 3 },
    // Three groups that wake one after another.
    ...WAKING.map((group): LivePart => ({ geometry: merge(group.map((i) => rune(i, 0.1, 0.016, 0xffffff).rotateX(-0.197).translate(RUNE_AT[i][0], RUNE_AT[i][1], face(RUNE_AT[i][1]) + 0.016))), look: 'glow', shadow: false })),
    { geometry: ray(), look: 'beam' },
    { geometry: star(), look: 'glow', count: 14, shadow: false },
    { geometry: swordInStone(), look: 'plain' },
  ],
  move: (now, puppet, mind) => {
    const sin = Math.sin(SWORD.lean);
    const cos = Math.cos(SWORD.lean);
    const near = now.near < 24;
    mind.wake = clamp((mind.wake ?? 0) + (near ? now.dt / 4.5 : -now.dt / 2), 0, 1);
    const wake = mind.wake;
    // The blue stone, on both faces of the pommel.
    const shine = 0.55 + wake * (0.75 + 0.35 * Math.sin(now.time * 2.2)) + now.dark * 0.4;
    for (const s of [1, -1]) puppet.put(0, 0, -sin * POMMEL, SWORD.y + cos * POMMEL, 0.062 * s, 0, 0, SWORD.lean, 1.4, bright(0x2a8cff, shine * (1 - now.lit * 0.25)));
    // In the dark, and awake, a cold light runs along the groove.
    const edge = now.dark * (0.35 + wake * 0.45 + 0.1 * Math.sin(now.time * 2.9)) * (1 - now.lit * 0.6);
    if (edge > 0.05) puppet.put(0, 0, -sin * 0.8, SWORD.y + cos * 0.8, 0.055, 0, 0, SWORD.lean, [0.16, 9.5, 0.2], bright(0x8ad0ff, edge));
    // Runes wake group by group.
    for (let i = 0; i < 3; i++) {
      const on = smoothstep(i * 0.25, i * 0.25 + 0.3, wake);
      if (on > 0) puppet.put(1 + i, 0, 0, 0, 0, 0, 0, 0, 1, bright(0x58d8ff, on * (1.15 + 0.3 * Math.sin(now.time * 1.7 - i * 1.6) + now.dark * 0.3)));
    }
    const calm = 1 - now.lit * 0.74;
    puppet.put(6, 0, 0, 0, 0, 0, 0, 0, 1, tint.setRGB(calm, calm, calm * 1.05));
    // Sun by day, moon by night, and it never quite rests.
    const k = ((0.62 + 0.2 * Math.sin(now.time * 0.8)) * (1 - now.dark * 0.45) * (1 - now.rain * 0.6) + wake * 0.2) * (1 - now.lit * 0.75);
    puppet.put(4, 0, 0, 0, 0, 0, 0, 0, 1, bright(now.dark > 0.5 ? 0xb8c8ff : 0xffffff, k));
    // A glint climbs the blade.
    const t = (now.time % 3.6) / 1.5;
    if (t < 1) {
      const y = 0.05 + t * 2.15;
      const size = Math.sin(t * Math.PI) * (0.8 + wake * 0.5);
      puppet.put(5, 0, -sin * y + 0.05, SWORD.y + cos * y, 0.1, 0, 0, t * 1.4, size, bright(0xffffff, 1.5));
    }
    // Motes.
    for (let i = 0; i < 11; i++) {
      const f = (now.time * (0.09 + (i % 4) * 0.014) + i * 0.0917) % 1;
      const a = i * 2.4 + now.time * 0.25;
      const r = 0.3 + (i % 5) * 0.14;
      puppet.put(5, 0, Math.sin(a) * r, 0.7 + f * 2.6, Math.cos(a) * r * 0.8 + 0.25, 0, 0, now.time + i, Math.sin(f * Math.PI) * 0.22, bright(0xffe9a8, 1 + now.dark * 0.5 + wake * 0.4));
    }
    // The blade sings when somebody stands before it.
    mind.sing = (mind.sing ?? 0) - now.dt;
    if (near && mind.sing < 0 && now.near < 22) {
      mind.sing = 9 + now.rng() * 5;
      puppet.say('blade', 1, 0, 2, 0);
    }
  },
};

/* ---------------------------------------------------------------- the ship in a bottle ---- */

/** Height of the axis of the bottle and its radius; it lies along X, its neck towards +X. */
const BOTTLE = { y: 1.78, r: 1.48 };
/** Profile: place along the bottle and radius there. */
const PROFILE: [number, number][] = [[-4.35, 0.02], [-4.42, 0.8], [-4.34, 1.3], [-4.1, 1.46], [-3.7, 1.48], [1.5, 1.48], [2.05, 1.36], [2.55, 1.05], [2.95, 0.7], [3.3, 0.52], [4.2, 0.48]];
const SEA = BOTTLE.y - 0.62;

/** A round thing along X made from a profile. */
const turned = (profile: [number, number][], sides: number, hex: number) =>
  paint(new LatheGeometry(profile.map(([x, r]) => new Vector2(r, x)), sides).rotateZ(-Math.PI / 2).translate(0, BOTTLE.y, 0), hex);
/** A point of the glass: along, and the angle from the top towards the road. */
const onGlass = (x: number, a: number, lift = 0.012): V3 => {
  let i = 1;
  while (i < PROFILE.length - 1 && PROFILE[i][0] < x) i++;
  const [x0, r0] = PROFILE[i - 1];
  const [x1, r1] = PROFILE[i];
  const r = r0 + (r1 - r0) * clamp((x - x0) / (x1 - x0 || 1), 0, 1) + lift;
  return [x, BOTTLE.y + Math.cos(a) * r, Math.sin(a) * r];
};

/** The light on the glass: thin strips, soft at their ends. */
function gleams(): BufferGeometry {
  const m = new Mesher();
  const col = new Color();
  const strip = (x0: number, x1: number, a: number, wide: number, k: number) => {
    const n = 14;
    const c = (i: number) => col.setScalar(Math.sin((i / n) * Math.PI) ** 0.6 * k).getHex();
    for (let i = 0; i < n; i++) {
      const u = x0 + ((x1 - x0) * i) / n;
      const v = x0 + ((x1 - x0) * (i + 1)) / n;
      m.tri(onGlass(u, a - wide), onGlass(v, a - wide), onGlass(v, a + wide), c(i), c(i + 1), c(i + 1)).tri(onGlass(u, a - wide), onGlass(v, a + wide), onGlass(u, a + wide), c(i), c(i + 1), c(i));
    }
  };
  strip(-3.9, 1.3, 0.62, 0.045, 0.75);
  strip(-3.2, 0.2, 0.82, 0.015, 0.55);
  strip(-3.8, 1.6, 2.2, 0.025, 0.3);
  strip(1.9, 3.1, 0.55, 0.07, 0.6);
  strip(3.4, 4.2, 0.6, 0.1, 0.55);
  strip(2.5, 4.2, 1.9, 0.08, 0.5);
  strip(3.3, 4.2, -0.9, 0.08, 0.45);
  strip(-3.6, 1.2, -0.75, 0.03, 0.35);
  // Round the shoulders.
  const bend = (x: number, a0: number, a1: number, k: number) => {
    for (let i = 0; i < 10; i++) {
      const a = a0 + ((a1 - a0) * i) / 10;
      const b = a0 + ((a1 - a0) * (i + 1)) / 10;
      const c = (j: number) => col.setScalar(Math.sin((j / 10) * Math.PI) * k).getHex();
      m.tri(onGlass(x, a), onGlass(x + 0.07, a), onGlass(x + 0.07, b), c(i), c(i), c(i + 1)).tri(onGlass(x, a), onGlass(x + 0.07, b), onGlass(x, b), c(i), c(i + 1), c(i + 1));
    }
  };
  bend(-4.12, -0.2, 2.1, 0.55);
  bend(1.75, -0.4, 2.3, 0.4);
  return m.done();
}

/** Water of the little sea, and its bed in the belly of the bottle. */
function seaBody(): BufferGeometry {
  const xs = [-4.18, -3.9, -3.0, -1.0, 1.0, 1.6, 2.1];
  const rs = [1.0, 1.4, 1.42, 1.42, 1.42, 1.36, 1.12];
  const depth = SEA - BOTTLE.y;
  return flat((m) => {
    const ringAt = (i: number): V3[] => {
      const half = Math.acos(clamp(-depth / rs[i], -1, 1));
      // From the near edge of the water round the bottom to the far edge.
      return Array.from({ length: 9 }, (_, k) => {
        const a = Math.PI + half - (half * 2 * k) / 8;
        return [xs[i], BOTTLE.y + Math.cos(a) * rs[i], -Math.sin(a) * rs[i]];
      });
    };
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = ringAt(i);
      const b = ringAt(i + 1);
      for (let k = 0; k < 8; k++) m.quad(a[k], b[k], b[k + 1], a[k + 1], k < 2 || k > 5 ? 0x1c6f96 : 0x114a70);
      m.quad(a[8], b[8], b[0], a[0], 0x2a8cae);
    }
    for (const [i, s] of [[0, -1], [xs.length - 1, 1]]) {
      const a = ringAt(i);
      for (let k = 0; k < 8; k++) {
        if (s > 0) m.tri([xs[i], SEA, 0], a[k + 1], a[k], 0x1c6f96);
        else m.tri([xs[i], SEA, 0], a[k], a[k + 1], 0x1c6f96);
      }
    }
  });
}

function bottleStill(): Part[] {
  const sand: BufferGeometry[] = [
    // An islet with a lighthouse at the far end of the sea.
    blob(0.42, -3.45, SEA - 0.04, -0.2, 0.55, 0xd9bc80, 1),
    blob(0.2, -3.05, SEA - 0.02, 0.2, 0.55, 0x8d877a, 0),
    ...[0, 1, 2, 3].map((i) => cyl(0.16 - i * 0.02, 0.14 - i * 0.02, 0.2, -3.5, SEA + 0.1 + i * 0.2, -0.2, i % 2 ? 0xf6f1e2 : 0xd8382b, 8)),
    cyl(0.12, 0.12, 0.025, -3.5, SEA + 0.9, -0.2, 0x2f3338, 8),
    cone(0.1, 0.13, -3.5, SEA + 1.05, -0.2, 0xd8382b, 8),
    ...[0, 1.57, 3.14, 4.71].map((a) => box(0.016, 0.14, 0.016, -3.5 + Math.sin(a) * 0.075, SEA + 0.985, -0.2 + Math.cos(a) * 0.075, 0x2f3338)),
    box(0.05, 0.11, 0.02, -3.5, SEA + 0.17, -0.02, 0x5b4636),
    ...[0, 1, 2, 3, 4].map((i) => bar([-3.15, SEA + 0.42, 0.02], [-3.15 + Math.cos(i * 1.256) * 0.2, SEA + 0.38, 0.02 + Math.sin(i * 1.256) * 0.2], 0.025, 0x4d8f3f)),
    bar([-3.22, SEA + 0.02, 0.05], [-3.15, SEA + 0.42, 0.02], 0.022, 0x9a6b3f),
  ];
  const logs: BufferGeometry[] = [-3.1, 0.9].flatMap((x, i) => [
    ...trunk([x, 0.14, -1.55], [x + (i ? 0.1 : -0.1), 0.14, 1.6], 0.27, i ? 0x7a563a : 0x6b4a33),
    ...[1, -1].map((s) => taper(0, 0.34, [0.19, 0.24, -0.24], [0.19, 0.04, -0.04], 0x8a6444).translate(x, 0.2, s * 0.85)),
  ]);
  const cork: BufferGeometry[] = [
    lying(0.42, 0.5, 4.42, BOTTLE.y, 0, 'x', 0xc99a62, 12),
    lying(0.44, 0.14, 4.66, BOTTLE.y, 0, 'x', 0xb8854e, 12),
    // Red wax and a string with a seal.
    lying(0.52, 0.2, 4.2, BOTTLE.y, 0, 'x', 0xc4342a, 12),
    ...[0, 1, 2, 3].map((i) => bar([4.2, BOTTLE.y - 0.45, 0.15 - i * 0.09], [4.14 + (i % 2) * 0.1, BOTTLE.y - 0.66 - (i % 3) * 0.08, 0.17 - i * 0.09], 0.04, 0xc4342a)),
    bar([4.2, BOTTLE.y - 0.3, 0.44], [4.35, 0.75, 0.62], 0.012, 0xd9d2bc),
    lying(0.13, 0.04, 4.35, 0.68, 0.63, 'z', 0xc4342a, 10),
    lying(0.06, 0.05, 4.35, 0.68, 0.64, 'z', 0xe86a50, 6),
  ];
  const lips = [turned([[4.16, 0.49], [4.2, 0.6], [4.34, 0.6], [4.38, 0.46]], 16, 0x66c2ac)];
  const vines: BufferGeometry[] = [];
  const leaves: BufferGeometry[] = [];
  for (const [x0, x1, a0, a1] of [[-4.0, -4.38, 1.9, 0.35], [-3.6, -4.25, 2.3, 1.1], [-3.7, -2.7, 2.35, 1.6], [2.0, 2.9, 2.3, 1.25], [-4.1, -3.3, -1.9, -0.3]]) {
    const way: V3[] = Array.from({ length: 6 }, (_, i) => {
      const f = i / 5;
      return onGlass(x0 + (x1 - x0) * f + Math.sin(i * 2.3) * 0.1, a0 + (a1 - a0) * f, 0.035);
    });
    vines.push(tube([[way[0][0], 0.02, way[0][2] * 1.15], ...way], 0.028, 0xb0a890, 14, 4));
    way.forEach((p, i) => {
      for (const s of [1, -1]) leaves.push(ball(0.13 - i * 0.011, p[0] + s * 0.11, p[1] + 0.02 * s, p[2] * 1.015, i % 2 ? 0xffffff : 0xd8e8d0, 1.1, 0.8, 0.45, 0));
    });
  }
  const tufts: BufferGeometry[] = [[-4.3, 1.0, 0.5], [-3.7, 1.35, 0.35], [-4.6, -0.2, 0.55], [-1.7, 1.45, 0.26], [-0.8, 1.55, 0.2], [2.2, 1.15, 0.38], [2.9, 0.75, 0.28], [-2.2, -1.5, 0.55], [0.2, -1.6, 0.6], [2.0, -1.2, 0.5], [4.0, -0.6, 0.3], [1.7, 1.45, 0.22]].map(([x, z, r], i) => blob(r, x, 0.04, z, 0.75, i % 2 ? 0xffffff : 0xdcdcdc, 0));
  const flowers: BufferGeometry[] = [[-4.1, 1.45], [-3.5, 1.7], [-1.3, 1.75], [-0.5, 1.6], [1.5, 1.8], [2.5, 1.45], [3.3, 0.9], [-2.4, 1.8], [-4.8, 0.5]].flatMap(([x, z], i) => [
    bar([x, -0.05, z], [x, 0.24, z], 0.012, 0x4f7a35),
    ball(0.07, x, 0.26, z, [0xfbf8ee, 0xf7c92b, 0xb48ae0][i % 3], 1, 0.5, 1, 0),
    ball(0.03, x, 0.3, z, 0xf0a020, 1, 0.8, 1, 0),
  ]);
  return [
    part('shipBottle', 'plain', [seaBody(), ...sand, ...logs, ...cork, ...lips]),
    part('shipBottle', 'bush', tufts),
    part('shipBottle', 'ivy', [...vines, ...leaves]),
    part('shipBottle', 'cloth', flowers),
  ];
}

/** Green-blue glass, smooth: merge() would cut it into facets. */
const smoothBottle = () => turned(PROFILE, 28, 0x5ed6c2);

/** A sailing ship, its waterline at the origin, bow towards +X. */
function hull(): BufferGeometry {
  // Along, half width, height of the rail, depth.
  const at: [number, number, number, number][] = [[-1.2, 0.26, 0.54, 0], [-0.95, 0.36, 0.42, -0.14], [-0.3, 0.4, 0.3, -0.18], [0.45, 0.38, 0.28, -0.16], [0.95, 0.26, 0.34, -0.1], [1.3, 0.02, 0.46, 0.05]];
  const body = flat((m) => {
    for (let i = 0; i + 1 < at.length; i++) {
      const [x0, w0, t0, b0] = at[i];
      const [x1, w1, t1, b1] = at[i + 1];
      for (const s of [1, -1]) {
        const p = (x: number, w: number, y: number): V3 => [x, y, s * w];
        const band = (ya0: number, ya1: number, yb0: number, yb1: number, wa0: number, wa1: number, wb0: number, wb1: number, hex: number) => {
          const [a, b, c, d] = [p(x0, wa0, ya0), p(x1, wa1, ya1), p(x1, wb1, yb1), p(x0, wb0, yb0)];
          if (s > 0) m.quad(a, b, c, d, hex);
          else m.quad(d, c, b, a, hex);
        };
        band(b0, b1, 0.05, 0.08, w0 * 0.5, w1 * 0.5, w0 * 0.92, w1 * 0.92, 0xb0412c);
        band(0.05, 0.08, t0 - 0.13, t1 - 0.13, w0 * 0.92, w1 * 0.92, w0, w1, 0x6e3f24);
        band(t0 - 0.13, t1 - 0.13, t0 - 0.05, t1 - 0.05, w0, w1, w0, w1, 0xf0dca0);
        band(t0 - 0.05, t1 - 0.05, t0 + 0.04, t1 + 0.04, w0, w1, w0 * 0.96, w1 * 0.96, 0x52301c);
      }
      m.quad([x0, t0 - 0.06, w0 * 0.96], [x1, t1 - 0.06, w1 * 0.96], [x1, t1 - 0.06, -w1 * 0.96], [x0, t0 - 0.06, -w0 * 0.96], 0xd2a66a);
      m.quad([x0, b0, -w0 * 0.5], [x1, b1, -w1 * 0.5], [x1, b1, w1 * 0.5], [x0, b0, w0 * 0.5], 0x8a3224);
    }
    // The stern, with its windows.
    const [x, w, t] = at[0];
    m.quad([x, 0.0, -w * 0.5], [x, 0.0, w * 0.5], [x, t + 0.04, w], [x, t + 0.04, -w], 0x6e3f24);
    for (const z of [-0.12, 0, 0.12]) m.quad([x - 0.005, 0.28, z - 0.04], [x - 0.005, 0.28, z + 0.04], [x - 0.005, 0.38, z + 0.04], [x - 0.005, 0.38, z - 0.04], 0xffd46a);
  });
  const masts = MASTS.flatMap(([x, h, yards]) => [
    bar([x, 0.2, 0], [x, h, 0], 0.028, 0x8a5f3c),
    ...yards.map(([y, wide]) => bar([x + 0.05 - Math.sin(BRACE) * wide * 0.52, y, Math.cos(BRACE) * wide * 0.52], [x + 0.05 + Math.sin(BRACE) * wide * 0.52, y, -Math.cos(BRACE) * wide * 0.52], 0.022, 0x6e4a2c)),
    cyl(0.06, 0.08, 0.06, x, yards[yards.length - 1][0] + 0.03, 0, 0x6e4a2c, 6),
  ]);
  return merge([
    body,
    ...masts,
    bar([1.1, 0.4, 0], [1.9, 0.74, 0], 0.025, 0x8a5f3c),
    // A jib and the flag.
    flat((m) => m.tri([1.82, 0.72, 0], [0.82, 1.3, 0], [1.05, 0.55, 0], 0xf6f0dc).tri([1.82, 0.72, 0], [1.05, 0.55, 0], [0.82, 1.3, 0], 0xf6f0dc)),
    flat((m) => m.tri([0.05, 1.86, 0], [0.05, 1.68, 0], [-0.38, 1.77, 0.05], 0xe0382c).tri([0.05, 1.86, 0], [-0.38, 1.77, 0.05], [0.05, 1.68, 0], 0xe0382c)),
    box(0.34, 0.16, 0.44, -0.98, 0.45, 0, 0x8a5430),
    box(0.4, 0.035, 0.52, -0.98, 0.55, 0, 0xd2a66a),
    ...[-1.12, -0.95, -0.82].flatMap((x) => [1, -1].map((s) => box(0.02, 0.09, 0.02, x, 0.6, s * 0.24, 0xf0dca0))),
    ...[-0.6, -0.25, 0.1, 0.45].flatMap((x) => [1, -1].map((s) => ball(0.035, x, 0.14, s * 0.395, 0x241610, 1, 1, 0.5, 0))),
  ]);
}
/** The ship fills its bottle. */
const BIG = 1.08;
/** The yards are braced so that the sails are seen from the road. */
const BRACE = 0.85;
/** Place of each mast, its height, and its yards: height and width. */
const MASTS: [number, number, [number, number][]][] = [
  [0.72, 1.45, [[0.95, 0.82], [1.33, 0.6]]],
  [0.05, 1.86, [[0.98, 0.96], [1.42, 0.76], [1.73, 0.5]]],
  [-0.68, 1.4, [[0.98, 0.72], [1.3, 0.52]]],
];
const SAILS: [x: number, y: number, wide: number, high: number][] = MASTS.flatMap(([x, , yards]) => yards.map(([y, wide], i): [number, number, number, number] => [x + 0.05, y, wide, i === 0 ? 0.5 : y - yards[i - 1][0] - 0.05]));

/** One sail, hanging from its yard at the origin, bellied towards +Z; 1 wide and 1 high. */
function sail(): BufferGeometry {
  return flat((m) => {
    const at = (i: number, j: number): V3 => {
      const u = i / 4 - 0.5;
      const v = j / 3;
      return [u * (1 + v * 0.1), -v + Math.sin((i / 4) * Math.PI) * 0.1 * (j === 3 ? 1 : 0), Math.sin((i / 4) * Math.PI) * Math.sin(v * Math.PI * 0.75) * 0.3];
    };
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        const [a, b, c, d] = [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)];
        const hex = j === 1 ? 0xf2e8cc : 0xfffaea;
        m.quad(a, b, c, d, hex).quad(d, c, b, a, hex);
      }
    }
  });
}

/** A long low swell with foam along its crest, 1 long. */
function wave(): BufferGeometry {
  return flat((m) => {
    const n = 6;
    const crest = (i: number): V3 => [i / n - 0.5, Math.sin((i / n) * Math.PI) ** 0.7 * 0.1 + (i % 2) * 0.012, (i % 2) * 0.03];
    for (let i = 0; i < n; i++) {
      const a = crest(i);
      const b = crest(i + 1);
      const fa: V3 = [a[0], 0, a[2] + 0.04 + a[1] * 1.4];
      const fb: V3 = [b[0], 0, b[2] + 0.04 + b[1] * 1.4];
      const ba: V3 = [a[0], 0, a[2] - 0.04 - a[1] * 1.1];
      const bb: V3 = [b[0], 0, b[2] - 0.04 - b[1] * 1.1];
      const lip = (p: V3): V3 => [p[0], p[1] * 0.72, p[2] + p[1] * 0.4];
      m.quad(fa, fb, lip(b), lip(a), 0x2a8cae).quad(lip(a), lip(b), b, a, i % 3 ? 0xdff6fa : 0x9fd8e4);
      m.quad(a, b, bb, ba, 0x1f7698);
    }
  });
}

/** A little cloud. */
const cloud = () => merge([ball(0.3, 0, 0, 0, 0xffffff, 1.2, 0.7, 0.8), ball(0.22, -0.34, -0.04, 0, 0xe8e8e8, 1.1, 0.7, 0.8), ball(0.24, 0.32, -0.03, 0.04, 0xf2f2f2, 1.1, 0.7, 0.8), ball(0.18, 0.1, 0.13, 0.02, 0xffffff, 1, 0.8, 0.8)]);

/** A forked stroke of lightning, from the origin down, 1 high. */
function bolt(): BufferGeometry {
  return flat((m) => {
    const line = (points: [number, number, number][]) => {
      for (let i = 0; i + 1 < points.length; i++) {
        const [x0, y0, w0] = points[i];
        const [x1, y1, w1] = points[i + 1];
        m.quad([x0 - w0, y0, 0], [x1 - w1, y1, 0], [x1 + w1, y1, 0], [x0 + w0, y0, 0], 0xffffff);
      }
    };
    line([[0, 0, 0.04], [-0.14, -0.32, 0.035], [0.02, -0.4, 0.03], [-0.16, -0.72, 0.022], [-0.08, -1, 0.004]]);
    line([[0.02, -0.4, 0.02], [0.18, -0.58, 0.012], [0.16, -0.72, 0.003]]);
  });
}

/** A small sun with its rays. */
const sun = () =>
  flat((m) => {
    disc(m, 0, 0, 0.005, 0.15, 0.15, 0xffe27a, 14);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const p = (t: number, r: number): V3 => [Math.cos(t) * r, Math.sin(t) * r, 0];
      m.tri(p(a - 0.18, 0.18), p(a, 0.3), p(a + 0.18, 0.18), 0xffb830);
    }
  });

const bottleLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: smoothBottle(), look: 'glass' },
    { geometry: gleams(), look: 'beam' },
    { geometry: hull(), look: 'plain', shadow: false },
    { geometry: sail(), look: 'plain', count: 7, shadow: false },
    { geometry: wave(), look: 'plain', count: 14, shadow: false },
    { geometry: cloud(), look: 'glow', count: 5 },
    { geometry: bolt(), look: 'glow' },
    { geometry: sun(), look: 'glow' },
    { geometry: oct(1, 0xffffff), look: 'glow', count: 3 },
    { geometry: halo([0.24, 0.16, 0.05], 0.75), look: 'beam', count: 3 },
  ],
  move: (now, puppet, mind) => {
    // A storm of fifteen seconds, then the sun for a while.
    mind.t = mind.t ?? -1;
    mind.rest = Math.max(0, (mind.rest ?? 0) - now.dt);
    if (mind.t < 0 && now.near < 30 && mind.rest === 0) {
      mind.t = 0;
      puppet.say('tinyStorm', 1, 0, 2, 0);
    }
    if (mind.t >= 0) {
      mind.t += now.dt;
      if (mind.t > 15) {
        mind.t = -1;
        mind.rest = 14 + now.rng() * 8;
      }
    }
    const t = mind.t;
    const storm = t < 0 ? 0 : smoothstep(0.3, 3.5, t) * (1 - smoothstep(9, 12.5, t));
    mind.phase = (mind.phase ?? 0) + now.dt * (1.3 + storm * 1.9);
    const p = mind.phase;
    const after = t < 0 ? (mind.rest > 0 ? 1 : 0) : smoothstep(11, 13, t);

    puppet.put(0, 0, 0, 0, 0);
    puppet.put(1, 0, 0, 0, 0, 0, 0, 0, 1, bright(0xffffff, 1 - now.dark * 0.8));

    // The ship rides: it rolls, pitches and rises.
    const sx = -0.75 + Math.sin(p * 0.23) * 0.35;
    const sy = SEA + 0.05 + Math.sin(p * 1.6) * (0.035 + storm * 0.11);
    const roll = Math.sin(p * 1.1) * (0.045 + storm * 0.19);
    const pitch = Math.sin(p * 1.6 + 1.4) * (0.035 + storm * 0.13);
    const yaw = -0.16 + Math.sin(p * 0.19) * 0.1;
    // In full headlights sails and foam would burn.
    const calm = 1 - now.lit * 0.6;
    puppet.put(2, 0, sx, sy, 0, roll, yaw, pitch, BIG, tint.setRGB(calm, calm, calm));
    // Where a point of the ship is, rolled, pitched and turned as the ship is.
    const at = (px: number, py: number, axis: 0 | 1 | 2) => {
      const x = px * BIG;
      const y = py * BIG;
      const a = x * Math.cos(pitch) - y * Math.sin(pitch);
      const b = x * Math.sin(pitch) + y * Math.cos(pitch);
      const h = b * Math.cos(roll);
      const side = b * Math.sin(roll);
      return axis === 0 ? sx + Math.cos(yaw) * a + Math.sin(yaw) * side : axis === 1 ? sy + h : -Math.sin(yaw) * a + Math.cos(yaw) * side;
    };
    const reef = 1 - smoothstep(0.35, 0.8, storm) * 0.72;
    for (let i = 0; i < SAILS.length; i++) {
      const [x, y, wide, high] = SAILS[i];
      const belly = 1 + storm * 0.6 + Math.sin(p * 2.3 + i) * 0.12;
      puppet.put(3, 0, at(x, y, 0), at(x, y, 1), at(x, y, 2), roll, yaw + BRACE, pitch, [wide * BIG, high * reef * BIG, belly * wide * 0.8 * BIG], tint);
    }
    // Waves in three rows, running towards the stern.
    for (let i = 0; i < 14; i++) {
      const rowNo = i < 5 ? 0 : i < 10 ? 1 : 2;
      const k = i - rowNo * 5;
      const z = [0.95, 0.5, -0.75][rowNo];
      const x = ((((k * 1.2 + rowNo * 0.5 - p * 0.45) % 5.2) + 5.2) % 5.2) - 3.6;
      const lift = Math.sin(p * 2.2 + i * 1.9);
      const edge = smoothstep(-3.6, -3.1, x) * (1 - smoothstep(1.1, 1.6, x));
      puppet.put(4, 0, x + 0.3, SEA - 0.01 + lift * (0.012 + storm * 0.06), z, 0, 0, lift * 0.1, [1.15 * edge + 0.01, (0.65 + storm * 1.35 + lift * 0.2) * edge, 0.8], tint);
    }
    // Dark little clouds gather; a fair one stays.
    const grey = tint.setHex(0xffffff).lerp(glowing.setHex(0x4a5468), smoothstep(0, 0.6, storm)).multiplyScalar(1 - now.dark * 0.65);
    const clouds: [number, number, number][] = [[-1.9, 0.86, -0.3], [-0.5, 0.98, -0.15], [0.9, 0.86, -0.25], [1.5, 0.6, 0.1], [-2.7, 0.7, 0.1]];
    for (let i = 0; i < 5; i++) {
      const size = i === 4 ? 0.55 : smoothstep(i * 0.12, 0.5 + i * 0.12, storm);
      if (size <= 0.01) continue;
      const [x, y, z] = clouds[i];
      puppet.put(5, 0, x + Math.sin(p * 0.37 + i * 2) * 0.16, BOTTLE.y + y, z, 0, 0, 0, size, grey);
    }
    // A stroke every two or three seconds, and soft.
    if (storm > 0.6) {
      mind.next = (mind.next ?? 0.5) - now.dt;
      if (mind.next < 0) {
        mind.next = 2.1 + now.rng() * 1.2;
        mind.flash = 0;
        mind.where = ((mind.where ?? 0) + 1) % 3;
      }
    }
    mind.flash = (mind.flash ?? 9) + now.dt;
    const flash = Math.max(0, 1 - mind.flash / 0.45) * smoothstep(0, 0.04, mind.flash);
    if (flash > 0) {
      const [x, y, z] = clouds[mind.where ?? 0];
      puppet.put(6, 0, x, BOTTLE.y + y - 0.1, z + 0.2, 0, 0, 0, [1, BOTTLE.y + y - 0.1 - SEA - 0.1, 1], bright(0xe8f0ff, 0.5 + flash * 1.2));
      puppet.put(8, 0, x, BOTTLE.y + y - 0.05, z, 0, 0, 0, [0.42, 0.2, 0.3], bright(0xcfdcff, 0.5 + flash * 0.7));
    }
    if (after > 0.01) {
      const up = after * (1 - storm);
      puppet.put(7, 0, 1.25, BOTTLE.y + 0.25 + up * 0.5, -0.25, 0, 0, now.time * 0.25, up * (0.9 + 0.05 * Math.sin(now.time * 1.6)), bright(0xffffff, 1.15 - now.dark * 0.5));
    }
    // The stern lantern swings; the lamp of the islet turns bright in the dusk.
    const swing = Math.sin(p * 2.4) * (0.02 + storm * 0.09);
    puppet.put(8, 0, at(-1.27 - swing, 0.66, 0), at(-1.27, 0.66, 1), at(-1.27 - swing, 0.66, 2), 0, 0, 0, 0.065, bright(0xffb040, 1.1 + now.dark * 0.9 + storm * 0.4));
    puppet.put(8, 0, -3.5, SEA + 0.985, -0.2, 0, 0, 0, [0.065, 0.07, 0.065], bright(0xffdc8a, 0.55 + now.dark * (1.2 + 0.4 * Math.sin(now.time * 1.4))));
    const dusk = smoothstep(0.3, 0.7, now.dark);
    if (dusk > 0) {
      shine(now, puppet, 9, at(-1.27 - swing, 0.66, 0), at(-1.27, 0.66, 1), at(-1.27 - swing, 0.66, 2), 1, dusk);
      // Its own moon lies on its own sea.
      puppet.put(9, 0, -0.9, BOTTLE.y - 0.1, 0.9, 0, Math.atan2(now.carX + 0.9, now.carZ), 0, [2.8, 1.5, 1], tint.setRGB(0.3 * dusk, 1.1 * dusk, 7 * dusk));
      shine(now, puppet, 9, -3.5, SEA + 0.985, -0.2, 1.4, dusk * (0.75 + 0.25 * Math.sin(now.time * 1.4)));
    }
  },
};

/* ---------------------------------------------------------------- the bathtub ---- */

const ENAMEL = 0xf8f4ea;
const BRASS = 0xd9a84a;

/** A point of the rim of the tub: angle round it, half length and half width there. */
const oval = (a: number, along: number, across: number): [number, number] => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [Math.sign(c) * Math.abs(c) ** 0.72 * along, Math.sign(s) * Math.abs(s) ** 0.8 * across];
};
/** The head of the tub, towards -X, rises like the back of a slipper. */
const rise = (a: number, k: number) => 0.2 * Math.max(0, -Math.cos(a)) ** 3 * k;

function tubBody(): BufferGeometry {
  const N = 32;
  // Height, half length, half width, how much of the raised head.
  const outer: [number, number, number, number][] = [[0.27, 0.5, 0.2, 0], [0.32, 0.82, 0.37, 0], [0.45, 0.98, 0.47, 0.1], [0.66, 1.06, 0.52, 0.4], [0.9, 1.12, 0.55, 1]];
  const inner: [number, number, number, number][] = [[0.9, 1.02, 0.47, 1], [0.7, 0.96, 0.43, 0.5], [0.44, 0.82, 0.34, 0], [0.4, 0.45, 0.18, 0]];
  const skin = flat((m) => {
    const p = ([y, l, w, k]: [number, number, number, number], a: number): V3 => {
      const [x, z] = oval(a, l, w);
      return [x, y + rise(a, k), z];
    };
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const b = ((i + 1) / N) * TAU;
      for (let j = 0; j + 1 < outer.length; j++) m.quad(p(outer[j], b), p(outer[j], a), p(outer[j + 1], a), p(outer[j + 1], b), ENAMEL);
      for (let j = 0; j + 1 < inner.length; j++) m.quad(p(inner[j], b), p(inner[j], a), p(inner[j + 1], a), p(inner[j + 1], b), 0xdce8ea);
      m.quad(p(outer[4], b), p(outer[4], a), p(inner[0], a), p(inner[0], b), ENAMEL);
      // The water under the foam.
      const [x0, z0] = oval(a, 0.99, 0.45);
      const [x1, z1] = oval(b, 0.99, 0.45);
      m.tri([0, 0.8, 0], [x1, 0.8, z1], [x0, 0.8, z0], 0xa8dce4);
      m.tri([0, 0.27, 0], p(outer[0], a), p(outer[0], b), ENAMEL);
    }
  });
  const rim = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU;
    const [x, z] = oval(a, 1.1, 0.54);
    return new Vector3(x, 0.915 + rise(a, 1), z);
  });
  return merge([skin, paint(new TubeGeometry(new CatmullRomCurve3(rim, true), 40, 0.062, 6, true), 0xfffdf6)]);
}

/** Feet of a beast, of brass. */
function claws(): BufferGeometry[] {
  return [1, -1].flatMap((sx) =>
    [1, -1].flatMap((sz) => {
      const top: V3 = [sx * 0.7, 0.42, sz * 0.34];
      const knee: V3 = [sx * 0.86, 0.3, sz * 0.46];
      const foot: V3 = [sx * 0.86, 0.11, sz * 0.46];
      return [
        ball(0.11, top[0], top[1], top[2], BRASS, 1, 0.9, 1, 1),
        bar(top, knee, 0.072, BRASS),
        ball(0.082, knee[0], knee[1], knee[2], 0xe8ba5a, 1, 1, 1, 0),
        bar(knee, foot, 0.048, BRASS),
        ball(0.085, foot[0], 0.085, foot[2], 0xc4932e, 1, 1, 1, 1),
        ...[-0.6, 0, 0.6].map((t) => {
          const a = Math.atan2(sx, sz) + t;
          return bar([foot[0] + Math.sin(a) * 0.04, 0.18, foot[2] + Math.cos(a) * 0.04], [foot[0] + Math.sin(a) * 0.11, 0.05, foot[2] + Math.cos(a) * 0.11], 0.024, 0xf0c468);
        }),
      ];
    }),
  );
}

/** A towel that hangs over the rim: along X, over at z = the rim. */
function towel(x: number, wide: number, colour: number, stripe: number): BufferGeometry {
  return flat((m) => {
    const way: [number, number][] = [[0.36, 0.66], [0.47, 0.99], [0.57, 1.0], [0.635, 0.9], [0.66, 0.66], [0.655, 0.5], [0.65, 0.42]];
    const colours = [colour, colour, colour, colour, stripe, colour];
    for (let i = 0; i + 1 < way.length; i++) {
      const [z0, y0] = way[i];
      const [z1, y1] = way[i + 1];
      const [a, b, c, d]: V3[] = [[x - wide / 2, y1, z1], [x + wide / 2, y1, z1], [x + wide / 2, y0, z0], [x - wide / 2, y0, z0]];
      m.quad(a, b, c, d, colours[i]).quad(d, c, b, a, colours[i]);
    }
    for (let i = 0; i < 9; i++) {
      const u = x - wide / 2 + ((i + 0.3) / 9) * wide;
      rect(m, u, 0.34, u + wide / 18, 0.42, 0.65, stripe);
    }
  });
}

/** A soft hill of little balls. */
function foam(): BufferGeometry[] {
  const list: BufferGeometry[] = [];
  for (let i = 0; i < 68; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 0.5) / 68);
    const [x, z] = oval(a, 0.93 * r, 0.4 * r);
    const high = 0.87 + (1 - r * r) * 0.1 + ((i * 37) % 10) * 0.006 + (x < -0.5 ? 0.04 : 0);
    list.push(ball(0.08 + ((i * 13) % 7) * 0.009, x, high, z, i % 5 === 0 ? 0xe4f2f8 : 0xfffefa, 1, 0.85, 1, i % 3 === 0 ? 1 : 0));
  }
  return list;
}

/** The lamp on the foam and the rim from above: the brightest thing of the night. */
const bathLight = () => merge([lit(foam(), [-0.35, 2.3, 0.45], 1.9, 1.9, 0.35), lit([tubBody(), towel(0.55, 0.46, 0xe8705c, 0xfff2dc)], [-0.6, 2.3, 0.4], 0.8, 1.7)]);

/** The tub with its taps, shower, screen, foam and towel: all that is white or brass. It is drawn live, to be dimmed in full headlights. */
function tubWhites(): BufferGeometry {
  // Taps at the foot of the tub.
  const taps: BufferGeometry[] = [
    bar([1.18, 0.02, -0.12], [1.18, 1.08, -0.12], 0.035, BRASS),
    bar([1.18, 1.08, -0.12], [0.92, 1.17, -0.04], 0.034, BRASS),
    bar([0.92, 1.17, -0.04], [0.86, 1.08, -0.02], 0.038, BRASS),
    ...[[1.18, -0.3, 0xd8382b], [1.18, 0.14, 0x3f7fa6]].flatMap(([x, z, k]) => [
      bar([x, 0.88, -0.12], [x, 0.98, z], 0.022, BRASS),
      box(0.17, 0.028, 0.028, x, 1.02, z, BRASS),
      box(0.028, 0.028, 0.17, x, 1.02, z, BRASS),
      ball(0.033, x, 1.045, z, k, 1, 0.7, 1, 0),
    ]),
  ];
  // The shower: a pipe out of the ground that bends over.
  const shower: BufferGeometry[] = [
    tube([[1.55, -0.1, -0.42], [1.55, 1.2, -0.42], [1.55, 2.2, -0.42], [1.35, 2.52, -0.34], [0.98, 2.54, -0.2], [0.82, 2.36, -0.14]], 0.038, BRASS, 24, 6),
    paint(new CylinderGeometry(0.055, 0.17, 0.11, 12).rotateZ(-0.32).translate(0.79, 2.29, -0.13), 0xe8ba5a),
    paint(new CylinderGeometry(0.155, 0.155, 0.02, 12).rotateZ(-0.32).translate(0.772, 2.235, -0.13), 0x8a6a2c),
    ...[0.1, 1.2, 2.18].map((y) => cyl(0.058, 0.058, 0.07, 1.55, y, -0.42, 0xc4932e, 8)),
    cyl(0.14, 0.1, 0.06, 1.55, 0, -0.42, 0x8d8a80, 8),
  ];
  // A screen of three leaves behind, with a gown thrown over it.
  const leaf = (x: number, z: number, turn: number, cloth: number) =>
    stand(
      [
        ...[-0.37, 0.37].map((u) => box(0.06, 1.85, 0.06, u, 0.93, 0, 0x7a4e30)),
        ...[0.2, 1.78].map((y) => box(0.78, 0.07, 0.065, 0, y, 0, 0x7a4e30)),
        box(0.68, 1.52, 0.025, 0, 0.99, 0, cloth),
        ...[-0.37, 0.37].map((u) => ball(0.05, u, 1.9, 0, BRASS, 1, 1, 1, 0)),
        // A branch in bloom, embroidered.
        bar([-0.22, 0.45, 0.02], [0.02, 1.0, 0.02], 0.014, 0x5c4030),
        bar([0.02, 1.0, 0.02], [0.2, 1.42, 0.02], 0.011, 0x5c4030),
        bar([0.02, 1.0, 0.02], [-0.16, 1.3, 0.02], 0.009, 0x5c4030),
        ...[[0.2, 1.45], [0.13, 1.28], [-0.16, 1.32], [-0.07, 1.14], [0.08, 0.92]].map(([u, y], i) => ball(0.045, u, y, 0.025, i % 2 ? 0xf6c8d4 : 0xfff2ee, 1, 1, 0.4, 0)),
      ],
      turn,
      x,
      0,
      z,
    );
  const gown = stand(
    [
      taper(0.75, 1.9, [0.3, 0.11, -0.05], [0.16, 0.08, -0.06], 0xf2cc58),
      box(0.14, 0.75, 0.1, 0.3, 1.4, 0.02, 0xeabc48, 0.2),
      box(0.08, 0.66, 0.03, 0, 1.52, 0.1, 0xfff0c0),
      box(0.45, 0.07, 0.19, 0, 1.3, 0.02, 0xc8402b),
    ],
    0.45,
    -1.08,
    0,
    -0.86,
  );
  return merge([tubBody(), ...claws(), ...taps, ...shower, ...leaf(-1.0, -0.95, 0.45, 0x8fbcb0), ...leaf(-0.3, -1.14, -0.1, 0xe8a498), ...leaf(0.45, -1.02, -0.35, 0x8fbcb0), ...gown, ...foam(), towel(0.55, 0.46, 0xe8705c, 0xfff2dc)]);
}

function tubStill(): Part[] {
  const grate: BufferGeometry[] = [
    ...[0, 1, 2, 3, 4, 5].map((i) => box(1.0, 0.035, 0.09, 0.1, 0.1, 0.78 + i * 0.115, i % 2 ? 0xc69a62 : 0xd4aa72)),
    ...[-0.32, 0.52].map((x) => box(0.08, 0.08, 0.68, x, 0.05, 1.07, 0x8a6240)),
    // Slippers that wait.
    ...[0.02, 0.28].flatMap((x, i) => [
      ball(0.1, x, 0.14, 1.12, 0xd8667a, 0.75, 0.35, 1.45, 1).translate(0, 0, i * 0.04),
      ball(0.075, x, 0.17, 1.2 + i * 0.04, 0xf08a9c, 1, 0.75, 1, 1),
    ]),
  ];
  // A stool with soap, a brush and a book.
  const stool: BufferGeometry[] = [
    cyl(0.27, 0.27, 0.05, 0, 0.46, 0, 0xc69a62, 12),
    ...[0, 2.09, 4.18].map((a) => bar([Math.sin(a) * 0.14, 0.47, Math.cos(a) * 0.14], [Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24], 0.028, 0x8a6240)),
    box(0.26, 0.04, 0.19, -0.04, 0.53, 0.04, 0x3f7fa6).rotateY(0.1),
    box(0.24, 0.028, 0.17, -0.04, 0.565, 0.045, 0xf6f1e2).rotateY(0.1),
    box(0.26, 0.012, 0.19, -0.04, 0.585, 0.04, 0x3f7fa6).rotateY(0.1),
    cyl(0.055, 0.065, 0.14, 0.14, 0.51, -0.1, 0x86c0b0, 8),
    cyl(0.022, 0.022, 0.06, 0.14, 0.65, -0.1, BRASS, 6),
    ball(0.075, -0.07, 0.62, 0.03, 0xf0a8c0, 1.2, 0.55, 0.8, 1),
  ].map((g) => g.translate(-1.52, 0, 0.55));
  // The lamp hangs from a pole that bends over.
  const lamp: BufferGeometry[] = [
    tube([[-1.75, -0.1, -0.35], [-1.76, 1.4, -0.35], [-1.7, 2.45, -0.33], [-1.38, 2.82, -0.2], [-1.0, 2.76, -0.02], [-0.92, 2.58, 0.02]], 0.035, 0x2f3338, 24, 6),
    cyl(0.16, 0.09, 0.1, -1.75, 0, -0.35, 0x2f3338, 8),
    ...[0, 1, 2, 3].map((i) => ring(0.032, 0.008, -0.92, 2.52 - i * 0.055, 0.02, 0x2f3338)),
    paint(new CylinderGeometry(0.07, 0.29, 0.22, 12, 1, true).translate(-0.92, 2.2, 0.02), 0x2f6e5c),
    paint(new CylinderGeometry(0.29, 0.07, 0.22, 12, 1, true).scale(0.985, -1, 0.985).translate(-0.92, 2.2, 0.02), 0xf6e8b8),
    cyl(0.085, 0.05, 0.08, -0.92, 2.3, 0.02, BRASS, 8),
    ring(0.29, 0.014, 0, 0, 0, BRASS).rotateX(Math.PI / 2).translate(-0.92, 2.09, 0.02),
  ];
  const grass: BufferGeometry[] = [[-1.9, 1.0], [1.75, 0.55], [1.9, -0.2], [-2.0, -0.7], [0.4, -1.3], [-0.9, 1.6], [1.2, 1.55]].map(([x, z], i) => blob(0.24 + (i % 3) * 0.05, x, 0.02, z, 0.6, 0xe8e8e8, 0));
  const flowers: BufferGeometry[] = [[-2.2, 1.1], [-1.75, 1.45], [-1.2, 1.75], [0.9, 1.75], [1.55, 1.35], [2.05, 0.75], [2.15, -0.5], [-2.3, -0.2], [0.6, 1.95]].flatMap(([x, z], i) => [
    bar([x, -0.05, z], [x, 0.2, z], 0.011, 0x4f7a35),
    ball(0.065, x, 0.22, z, [0xfbf8ee, 0xf7c92b, 0x8fb8f0][i % 3], 1, 0.5, 1, 0),
    ball(0.028, x, 0.255, z, 0xf0a020, 1, 0.8, 1, 0),
  ]);
  return [
    part('bathtub', 'plain', [...grate, ...stool, ...lamp]),
    part('bathtub', 'bush', grass),
    part('bathtub', 'cloth', flowers),
  ];
}

/** A rubber duck looking along +Z, sitting on its belly. */
function duck(): BufferGeometry {
  const YELLOW = 0xffd21f;
  return merge([
    ball(0.17, 0, 0.11, -0.02, YELLOW, 1, 0.82, 1.3, 1),
    cone(0.09, 0.16, 0, 0, 0, YELLOW, 6).rotateX(-0.8).translate(0, 0.14, -0.19),
    ball(0.115, 0, 0.29, 0.1, YELLOW, 1, 1, 1, 1),
    ball(0.062, 0, 0.265, 0.21, 0xf5821f, 1.1, 0.42, 1.1, 1),
    ...[1, -1].flatMap((s) => [ball(0.023, s * 0.06, 0.325, 0.19, 0x171310, 1, 1.2, 0.7, 0), ball(0.008, s * 0.053, 0.335, 0.208, 0xffffff, 1, 1, 1, 0), ball(0.085, s * 0.145, 0.13, -0.03, 0xf5bc12, 0.35, 0.65, 1.3, 1)]),
    ball(0.03, 0, 0.41, 0.09, YELLOW, 0.7, 1.2, 1, 0),
  ]);
}

/** Where bubbles are born. */
const BUBBLES = 34;

const tubLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: paint(new IcosahedronGeometry(1, 1), 0xd8f4ff), look: 'glass', count: BUBBLES },
    { geometry: oct(1, 0xffffff), look: 'glow', count: BUBBLES * 2 },
    { geometry: duck(), look: 'plain' },
    { geometry: halo([0.07, 0.07, 0.078], 1), look: 'beam', count: 12 },
    { geometry: paint(new IcosahedronGeometry(1, 1), 0xffffff), look: 'glow', count: 3 },
    { geometry: halo([0.2, 0.13, 0.05], 1.25), look: 'beam' },
    { geometry: bathLight(), look: 'beam' },
    { geometry: tubWhites(), look: 'plain' },
  ],
  move: (now, puppet, mind) => {
    const near = now.near < 26;
    mind.much = clamp((mind.much ?? 0) + (near ? now.dt / 2 : -now.dt / 4), 0, 1);
    const lamp = smoothstep(0.25, 0.6, now.dark);
    // In full headlights white would burn: it is drawn greyer, and the lamp gives way to them.
    const calm = 1 - now.lit * 0.72;
    puppet.put(7, 0, 0, 0, 0, 0, 0, 0, 1, tint.setRGB(calm, calm, calm * 1.04));
    // Bubbles: born on the foam, rise, drift with the wind and burst.
    for (let i = 0; i < BUBBLES; i++) {
      const extra = i >= 12;
      const fade = extra ? smoothstep((i - 12) / 40, (i - 12) / 40 + 0.4, mind.much) : 1;
      if (fade <= 0) continue;
      const life = 3.2 + ((i * 29) % 17) * 0.22;
      const f = (now.time / life + i * 0.618) % 1;
      const x0 = -0.75 + ((i * 53) % 31) * 0.05;
      const z0 = -0.28 + ((i * 17) % 13) * 0.045;
      const high = 0.8 + ((i * 41) % 23) * 0.09;
      const x = x0 + now.wind * f * f * 1.3 + Math.sin(now.time * 1.3 + i * 2.1) * 0.12 * f;
      const y = 0.95 + f * high + Math.sin(now.time * 2 + i) * 0.03;
      const z = z0 + Math.sin(now.time * 0.9 + i * 1.7) * 0.2 * f + f * ((i % 5) - 2) * 0.14;
      const size = (0.035 + ((i * 11) % 7) * 0.014) * (0.3 + 0.7 * smoothstep(0, 0.25, f)) * fade;
      const warm = lamp * Math.max(0, 1 - Math.hypot(x + 0.92, y - 2.1, z) / 2.4);
      if (f < 0.93) {
        puppet.put(0, 0, x, y, z, 0, 0, 0, size, tint.setHex(0xffffff).lerp(glowing.setHex(0xffd49a), warm));
        const twinkle = 0.75 + 0.25 * Math.sin(now.time * 2.6 + i * 1.9);
        puppet.put(1, 0, x - size * 0.45, y + size * 0.5, z + size * 0.72, 0, 0, 0.7, size * (0.17 + lamp * 0.1), bright(lamp > 0.3 ? 0xffd590 : 0xffffff, 1.1 + lamp * (0.4 + warm * 1.8) * twinkle));
      } else {
        // Burst: four drops fly apart.
        const g = (f - 0.93) / 0.07;
        for (let k = 0; k < 4; k++) {
          const a = k * 1.57 + i;
          puppet.put(1, 0, x + Math.cos(a) * size * (1 + g * 1.6), y + Math.sin(a) * size * (1 + g * 1.6) - g * g * 0.08, z, 0, 0, 0, 0.014 * (1 - g), bright(0xdff4ff, 1.1 * (1 - now.dark * 0.6)));
        }
      }
    }
    // The duck bobs, and turns to see who has come.
    const to = near ? Math.atan2(now.carX - 0.4, now.carZ) : 1.2 + Math.sin(now.time * 0.23) * 0.5;
    mind.yaw = mind.yaw ?? 1.2;
    let turn = to - mind.yaw;
    turn -= Math.round(turn / TAU) * TAU;
    mind.yaw += turn * Math.min(1, now.dt * 1.4);
    puppet.put(2, 0, 0.42, 0.97 + Math.sin(now.time * 1.8) * 0.012, 0.13, Math.sin(now.time * 1.4) * 0.05, mind.yaw, Math.sin(now.time * 1.1) * 0.07, 1.15, tint.setRGB((1 + lamp * 1.3 * (1 - now.lit)) * calm, (1 + lamp * 0.7 * (1 - now.lit)) * calm, calm));
    // Steam, the thicker the colder.
    const cold = 0.35 + now.winter * 0.3 + now.dark * 0.3;
    for (let i = 0; i < 12; i++) {
      const f = (now.time * 0.14 + i * 0.0833) % 1;
      const x = -0.7 + ((i * 7) % 12) * 0.12 + now.wind * f * f;
      shine(now, puppet, 3, x + Math.sin(now.time * 0.7 + i) * 0.12, 1.0 + f * 1.5, Math.sin(i * 2.4) * 0.22, 0.18 + f * 0.36, Math.sin(f * Math.PI) * cold * (1 - now.dark * 0.45));
    }
    // A drop from the tap, and its ring.
    const t = now.time % 2.3;
    if (t < 0.34) puppet.put(4, 0, 0.86, 1.05 - t * t * 1.3, -0.02, 0, 0, 0, [0.022, 0.034 * smoothstep(0, 0.1, t) + 0.006, 0.022], bright(0xbfe8f8, 1 - now.dark * 0.6));
    // The bulb.
    puppet.put(4, 0, -0.92, 2.13, 0.02, 0, 0, 0, 0.08, lamp > 0 ? bright(0xffc870, 0.6 + lamp * 1.5) : bright(0xfff2c8, 0.7));
    if (lamp > 0) {
      shine(now, puppet, 5, -0.92, 2.1, 0.02, 1, lamp * (1 - now.lit * 0.7));
      if (now.lit < 0.98) puppet.put(6, 0, 0, 0, 0, 0, 0, 0, 1, bright(0xffffff, lamp * (1 - now.lit)));
    }
    // Murmur of the water.
    mind.voice = (mind.voice ?? 1) - now.dt;
    if (mind.voice < 0 && now.near < 36) {
      mind.voice = 3.5 + now.rng() * 4;
      puppet.say('bubbles', 1, 0, 1, 0);
    }
  },
};

/* ---------------------------------------------------------------- the sofa and the television ---- */

const SOFA = { x: -1.3, z: 0.05, turn: 0.62 };
const SET = { x: 1.25, z: 0.0, turn: -0.3 };
const PLUSH = 0xa8503c;

function sofa(): BufferGeometry[] {
  const list: BufferGeometry[] = [
    box(2.0, 0.26, 0.82, 0, 0.3, 0, 0x8a3e30),
    // Two seats that have been sat on.
    ...[1, -1].flatMap((s) => [
      taper(0.43, 0.55, [0.45, 0.42, -0.26], [0.43, 0.4, -0.26], PLUSH).translate(s * 0.46, 0, 0),
      ball(0.3, s * 0.46, 0.53, 0.08, 0xb45c46, 1.35, 0.14, 1.05, 1),
    ]),
    box(2.0, 0.62, 0.22, 0, 0.72, -0.35, 0x964636),
    lying(0.15, 1.96, 0, 1.04, -0.36, 'x', PLUSH, 10),
    ...[1, -1].flatMap((s) => [
      box(0.24, 0.4, 0.86, s * 1.05, 0.52, 0, 0x964636),
      lying(0.165, 0.9, s * 1.07, 0.75, 0, 'z', PLUSH, 10),
      lying(0.11, 0.02, s * 1.07, 0.75, 0.455, 'z', 0xc46c52, 10),
      ...[0.34, -0.34].map((z) => cyl(0.04, 0.065, 0.17, s * 0.95, 0, z, 0x5c4030, 6)),
    ]),
    // A yellow cushion, leaning.
    ball(0.25, -0.68, 0.76, -0.14, 0xf0b83a, 1, 0.92, 0.45, 1),
    ball(0.045, -0.68, 0.76, -0.02, 0xc88a20, 1, 1, 0.6, 0),
  ];
  // The knitted blanket: squares of wool over the back and down the arm.
  const wool = [0x3f7fa6, 0xf0d060, 0xf4efe0, 0x4d8f5f, 0xd8667a];
  const way: [number, number][] = [[-0.49, 0.72], [-0.52, 1.05], [-0.42, 1.19], [-0.3, 1.18], [-0.21, 1.04], [-0.2, 0.86], [-0.2, 0.7]];
  list.push(
    flat((m) => {
      for (let c = 0; c < 4; c++) {
        const x0 = 0.18 + c * 0.17;
        for (let i = 0; i + 1 < way.length; i++) {
          const [z0, y0] = way[i];
          const [z1, y1] = way[i + 1];
          const hex = wool[(c * 2 + i) % 5];
          const drop = i === way.length - 2 ? (c % 2) * 0.05 : 0;
          const [a, b, d, e]: V3[] = [[x0, y1 - drop, z1], [x0 + 0.165, y1 - drop, z1], [x0 + 0.165, y0, z0], [x0, y0, z0]];
          m.quad(a, b, d, e, hex).quad(e, d, b, a, hex);
        }
        rect(m, x0 + 0.06, 0.62 - (c % 2) * 0.05, x0 + 0.09, 0.7 - (c % 2) * 0.05, -0.2, 0xf4efe0);
      }
    }),
  );
  return list;
}

/** Slippers, lost in front of the sofa. */
const slippers = (): BufferGeometry[] =>
  [-0.55, -0.27].flatMap((x, i) => [ball(0.1, x, 0.07, 0.72 + i * 0.07, 0x4a6a8a, 0.8, 0.38, 1.5, 1), ball(0.078, x, 0.1, 0.8 + i * 0.07, 0x5e86ac, 1, 0.75, 1, 1), ball(0.045, x, 0.16, 0.84 + i * 0.07, 0xf4efe0, 1, 1, 1, 0)]);

/** Height of the middle of the screen, its half sizes and where it is, in the coordinates of the set. */
const SCREEN = { x: -0.14, y: 0.89, z: 0.335, w: 0.37, h: 0.285 };

function televisionSet(): BufferGeometry[] {
  const WALNUT = 0x8a5530;
  return [
    ...[1, -1].flatMap((sx) => [1, -1].map((sz) => bar([sx * 0.46, 0.5, sz * 0.2], [sx * 0.58, 0.01, sz * 0.3], 0.028, 0x4a2e1c))),
    box(1.14, 0.78, 0.56, 0, 0.88, 0, WALNUT),
    box(1.18, 0.05, 0.6, 0, 1.285, 0, 0xa46a3c),
    box(1.18, 0.05, 0.6, 0, 0.49, 0, 0xa46a3c),
    // The frame of the screen and its dark glass.
    box(SCREEN.w * 2 + 0.1, SCREEN.h * 2 + 0.1, 0.03, SCREEN.x, SCREEN.y, 0.29, 0xd9b36a),
    box(SCREEN.w * 2 + 0.02, SCREEN.h * 2 + 0.02, 0.03, SCREEN.x, SCREEN.y, 0.31, 0x1e2a2c),
    flat((m) => m.tri([SCREEN.x - 0.3, SCREEN.y + 0.02, 0.327], [SCREEN.x - 0.04, SCREEN.y + 0.22, 0.327], [SCREEN.x - 0.3, SCREEN.y + 0.22, 0.327], 0x4a5e62)),
    // Knobs and the slats of the loudspeaker.
    ...[1.12, 0.96].flatMap((y) => [lying(0.055, 0.05, 0.42, y, 0.3, 'z', 0xf0e0b8, 10), box(0.015, 0.08, 0.012, 0.42, y, 0.33, 0x4a2e1c)]),
    ...[0.62, 0.67, 0.72, 0.77, 0.82].map((y) => box(0.18, 0.022, 0.02, 0.42, y, 0.285, 0xd9c090)),
    // The back board with its slits for the warmth.
    box(0.96, 0.62, 0.02, 0, 0.88, -0.29, 0xb98a55),
    ...[0.7, 0.76, 0.82, 0.88, 0.94].map((y) => box(0.5, 0.022, 0.01, -0.12, y, -0.302, 0x3a2416)),
    // The aerial from the windowsill.
    cyl(0.12, 0.09, 0.05, 0.1, 1.31, -0.05, 0x2f3338, 10),
    ball(0.055, 0.1, 1.37, -0.05, 0x2f3338, 1, 0.8, 1, 0),
    ...[1, -1].flatMap((s) => [bar([0.1, 1.37, -0.05], [0.1 + s * 0.36, 1.82, -0.1], 0.011, 0xd0d8de), ball(0.028, 0.1 + s * 0.36, 1.82, -0.1, 0xe4eaee, 1, 1, 1, 0)]),
    // A lace cloth and a little china dog.
    flat((m) => {
      m.quad([-0.5, 1.315, 0.22], [-0.2, 1.315, 0.22], [-0.2, 1.315, -0.2], [-0.5, 1.315, -0.2], 0xa8a498);
      m.tri([-0.5, 1.315, 0.3], [-0.2, 1.315, 0.3], [-0.35, 1.22, 0.308], 0xf8f4e8).tri([-0.5, 1.315, 0.3], [-0.35, 1.22, 0.308], [-0.2, 1.315, 0.3], 0xf8f4e8);
      m.quad([-0.5, 1.315, 0.3], [-0.2, 1.315, 0.3], [-0.2, 1.315, 0.22], [-0.5, 1.315, 0.22], 0xf8f4e8);
    }),
    ball(0.07, -0.36, 1.38, 0, 0xfbf6ea, 1.2, 0.9, 0.8, 1),
    ball(0.052, -0.29, 1.47, 0.02, 0xfbf6ea, 1, 1, 1, 1),
    ...[1, -1].map((s) => ball(0.025, -0.29 + s * 0.045, 1.47, 0.015, 0x9a6038, 0.7, 1.5, 1, 0)),
    ball(0.028, -0.288, 1.452, 0.065, 0xfbf6ea, 1.1, 0.85, 1.2, 0),
    ball(0.013, -0.287, 1.462, 0.1, 0x171310, 1, 1, 1, 0),
    ...[1, -1].map((s) => ball(0.008, -0.29 + s * 0.02, 1.488, 0.068, 0x171310, 1, 1, 1, 0)),
    ...[-0.4, -0.33].map((x) => ball(0.022, x, 1.335, 0.055, 0xfbf6ea, 1, 0.9, 1.3, 0)),
  ];
}

/** A piece of a room wall, torn at the top, with a window through which one sees the field. */
function wall(): BufferGeometry[] {
  const PAPER = 0x58745f;
  const Z = -1.35;
  const slab = (x0: number, x1: number, y0: number, y1: number) => box(x1 - x0, y1 - y0, 0.14, (x0 + x1) / 2, (y0 + y1) / 2, Z, PAPER);
  const [wl, wr, wb, wt] = [0.35, 1.15, 0.98, 1.92];
  const list: BufferGeometry[] = [
    slab(-1.3, wl, 0, 2.2),
    slab(wr, 1.75, 0, 2.05),
    slab(wl, wr, 0, wb),
    slab(wl, wr, wt, 2.2),
    // Ragged top and the bricks under the plaster.
    ...[[-1.15, 0.2, 2.2], [-0.8, 0.09, 2.2], [-0.2, 0.14, 2.2], [0.2, 0.07, 2.2], [0.9, 0.11, 2.2], [1.5, 0.16, 2.05]].map(([x, h, y]) => taper(y, y + h, [0.19, 0.07, -0.07], [0.04, 0.07, -0.07], PAPER).translate(x, 0, Z)),
    ...[[-1.36, 1.95], [-1.36, 1.55], [-1.4, 0.75], [-1.36, 0.12], [1.8, 1.8], [1.82, 1.02], [1.8, 0.35], [-0.5, 2.28], [1.25, 2.12]].map(([x, y], i) => box(0.2, 0.11, 0.16, x, y, Z, i % 2 ? 0xb8603c : 0xa4502f)),
    ...Array.from({ length: 10 }, (_, i) => -1.2 + i * 0.31).flatMap((x) => (x > wl - 0.06 && x < wr + 0.06 ? [box(0.035, wb - 0.14, 0.012, x, wb / 2 + 0.07, Z + 0.074, 0x66846e)] : [box(0.035, x > wr ? 1.86 : 2.0, 0.012, x, x > wr ? 1.08 : 1.15, Z + 0.074, 0x66846e)])),
    // From behind: bare plaster, and bricks where it has fallen off.
    box(1.5, 2.0, 0.012, -0.45, 1.05, Z - 0.075, 0x9a907c),
    box(0.55, 2.0, 0.012, 1.45, 1.0, Z - 0.075, 0x9a907c),
    ...[[-0.9, 0.3], [-0.66, 0.3], [-0.78, 0.43], [-0.54, 0.43], [-0.66, 0.56], [0.05, 1.5], [-0.19, 1.5], [-0.07, 1.63], [1.42, 0.7], [1.54, 0.83]].map(([x, y], i) => box(0.21, 0.1, 0.012, x, y, Z - 0.085, i % 3 ? 0xb8603c : 0xa4502f)),
    // Skirting.
    box(3.05, 0.16, 0.18, 0.22, 0.08, Z, 0x9c988c),
    // Window: white frame, a cross, a sill with a geranium, red curtains.
    ...[wl, wr].map((x) => box(0.08, wt - wb + 0.08, 0.19, x, (wb + wt) / 2, Z, 0x9c988c)),
    box(wr - wl, 0.08, 0.19, (wl + wr) / 2, wt, Z, 0x9c988c),
    box(wr - wl + 0.2, 0.07, 0.3, (wl + wr) / 2, wb, Z + 0.04, 0x9c988c),
    box(0.045, wt - wb, 0.05, (wl + wr) / 2, (wb + wt) / 2, Z, 0x9c988c),
    box(wr - wl, 0.045, 0.05, (wl + wr) / 2, wt - 0.36, Z, 0x9c988c),
    bar([wl - 0.2, wt + 0.14, Z + 0.14], [wr + 0.2, wt + 0.14, Z + 0.14], 0.018, 0x86641e),
    ...[[wl - 0.04, 1], [wr + 0.04, -1]].map(([x, s]) =>
      flat((m) => {
        const z = Z + 0.13;
        const [a, b, c, d, e, f]: V3[] = [[x - 0.13 * s, wt + 0.13, z], [x + 0.19 * s, wt + 0.13, z], [x, 1.34, z + 0.03], [x - 0.13 * s, 1.34, z + 0.02], [x + 0.1 * s, 0.86, z + 0.02], [x - 0.15 * s, 0.86, z]];
        const two = (p: V3, q: V3, r: V3, hex: number) => m.tri(p, q, r, hex).tri(p, r, q, hex);
        two(a, b, c, 0xc8402b);
        two(a, c, d, 0xb03624);
        two(d, c, e, 0xc8402b);
        two(d, e, f, 0xb03624);
      }),
    ),
    cyl(0.07, 0.09, 0.13, 0.56, wb + 0.03, Z + 0.1, 0xb8653c, 8),
    ...[[0, 0.27, 0], [-0.07, 0.22, 0.03], [0.07, 0.23, -0.02]].map(([x, y, z]) => ball(0.055, 0.56 + x, wb + y, Z + 0.1 + z, 0xe0382c, 1, 0.8, 1, 0)),
    ...[[-0.06, 0.17], [0.05, 0.18]].map(([x, y]) => ball(0.07, 0.56 + x, wb + y, Z + 0.1, 0x4f7a35, 1, 0.6, 1, 0)),
    // A picture of mountains, hung crooked.
    ...[
      box(0.72, 0.55, 0.05, 0, 0, 0, 0x8a6a2a),
      box(0.6, 0.43, 0.02, 0, 0, 0.03, 0x6890ac),
      flat((m) => {
        m.tri([-0.3, -0.215, 0.045], [0.06, -0.215, 0.045], [-0.12, 0.1, 0.045], 0x5f7f9a);
        m.tri([-0.08, -0.215, 0.048], [0.3, -0.215, 0.048], [0.12, 0.05, 0.048], 0x7894aa);
        m.tri([-0.16, 0.03, 0.05], [-0.08, 0.03, 0.05], [-0.12, 0.1, 0.05], 0xb0b0b0);
        rect(m, -0.3, -0.215, 0.3, -0.12, 0.052, 0x6f9a48);
        disc(m, 0.19, 0.12, 0.05, 0.045, 0.045, 0xffd34a, 8);
      }),
    ].map((g) => g.rotateZ(0.07).translate(-0.55, 1.52, Z + 0.1)),
  ];
  return list;
}

function rug(): BufferGeometry {
  return flat((m) => {
    const flatQuad = (w: number, d: number, y: number, hex: number) => m.quad([-w, y, d], [w, y, d], [w, y, -d], [-w, y, -d], hex);
    flatQuad(2.1, 1.25, 0.03, 0x7a2e2c);
    flatQuad(1.95, 1.11, 0.04, 0xe0b860);
    flatQuad(1.84, 1.01, 0.05, 0x8c3832);
    // A medallion in the middle.
    for (const [r, hex, y] of [[0.75, 0xe0b860, 0.058], [0.6, 0x3f6a78, 0.064], [0.34, 0xa49a82, 0.07]] as const) m.quad([-r * 1.6, y, 0], [0, y, r], [r * 1.6, y, 0], [0, y, -r], hex);
    for (let i = 0; i < 17; i++) {
      const z = -1.18 + i * 0.148;
      for (const s of [1, -1]) m.quad([s * 2.1, 0.028, z + s * 0.022], [s * 2.3, 0.022, z + s * 0.018], [s * 2.3, 0.022, z - s * 0.018], [s * 2.1, 0.028, z - s * 0.022], 0xa8a08a);
    }
  });
}

const LAMP_AT: V3 = [-2.45, 1.62, -0.62];
const CUP: V3 = [0.02, 0.51, 0.88];

/** The shade of the floor lamp with its fringes, around the origin. */
function shade(cloth: number, fringe: number): BufferGeometry {
  return merge([
    paint(new CylinderGeometry(0.17, 0.33, 0.34, 14, 1, true), cloth),
    ring(0.33, 0.018, 0, 0, 0, fringe).rotateX(Math.PI / 2).translate(0, -0.17, 0),
    ring(0.17, 0.014, 0, 0, 0, fringe).rotateX(Math.PI / 2).translate(0, 0.17, 0),
    ...Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * TAU;
      return box(0.022, 0.11 + (i % 2) * 0.03, 0.022, Math.sin(a) * 0.33, -0.235, Math.cos(a) * 0.33, fringe);
    }),
  ]);
}

function televisionStill(): Part[] {
  const table: BufferGeometry[] = [
    cyl(0.4, 0.4, 0.05, 0, 0.4, 0, 0x9a6b3f, 14),
    cyl(0.34, 0.34, 0.015, 0, 0.45, 0, 0xb98a55, 14),
    ...[0, 2.09, 4.18].map((a) => bar([Math.sin(a) * 0.2, 0.42, Math.cos(a) * 0.2], [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34], 0.03, 0x5c4030)),
    // Saucer, cup, and two ring biscuits.
    cyl(0.12, 0.13, 0.015, 0.06, 0.465, -0.02, 0xfbf6ea, 12),
    cyl(0.055, 0.075, 0.12, 0.06, 0.48, -0.02, 0xfbf6ea, 10),
    cyl(0.072, 0.074, 0.025, 0.06, 0.55, -0.02, 0xd8382b, 10),
    cyl(0.062, 0.062, 0.008, 0.06, 0.596, -0.02, 0x9a5428, 10),
    ring(0.04, 0.012, 0, 0, 0, 0xfbf6ea).translate(0.145, 0.54, -0.02),
    ...[[-0.16, 0.08], [-0.11, -0.1]].map(([x, z]) => ring(0.055, 0.024, 0, 0, 0, 0xe0a85a).rotateX(Math.PI / 2).translate(x, 0.48, z)),
  ].map((g) => g.translate(CUP[0], 0, CUP[2]));
  const lamp: BufferGeometry[] = [
    cyl(0.24, 0.18, 0.06, LAMP_AT[0], 0, LAMP_AT[2], 0x5c4030, 12),
    cyl(0.028, 0.022, 1.5, LAMP_AT[0], 0.05, LAMP_AT[2], 0x5c4030, 7),
    ...[0.5, 1.15].map((y) => ball(0.055, LAMP_AT[0], y, LAMP_AT[2], BRASS, 1, 1.2, 1, 0)),
    shade(0xd9a85a, 0xc8743c).translate(...LAMP_AT),
    bar([LAMP_AT[0] + 0.14, 1.5, LAMP_AT[2] + 0.2], [LAMP_AT[0] + 0.14, 1.2, LAMP_AT[2] + 0.22], 0.007, BRASS),
    ball(0.03, LAMP_AT[0] + 0.14, 1.19, LAMP_AT[2] + 0.22, BRASS, 1, 1.3, 1, 0),
  ];
  const tufts: BufferGeometry[] = [[-2.8, 0.3], [2.35, 0.55], [2.2, -1.1], [-1.9, -1.45], [0.9, 1.6], [-2.4, 1.2]].map(([x, z], i) => blob(0.22 + (i % 3) * 0.06, x, 0.02, z, 0.6, 0xe8e8e8, 0));
  // In winter snow gathers on the back of the sofa, on the set and on the wall.
  const snow: BufferGeometry[] = [
    ...stand([ball(0.16, 0, 0, 0, 0xffffff, 3, 0.45, 1, 1).translate(-0.45, 1.19, -0.38), ball(0.15, 0, 0, 0, 0xffffff, 1.2, 0.4, 2.2, 1).translate(-1.07, 0.92, 0), ball(0.15, 0, 0, 0, 0xffffff, 1.2, 0.4, 2.2, 1).translate(1.07, 0.92, 0)], SOFA.turn, SOFA.x, 0, SOFA.z),
    ...stand([ball(0.16, 0.28, 1.31, -0.05, 0xffffff, 1.7, 0.32, 1.5, 1)], SET.turn, SET.x, 0, SET.z),
    ...[-0.9, -0.4, 0.1, 0.7].map((x, i) => ball(0.16, x, 2.24 + (i % 2) * 0.03, -1.35, 0xffffff, 1.8, 0.4, 0.7, 1)),
    ball(0.2, LAMP_AT[0], LAMP_AT[1] + 0.19, LAMP_AT[2], 0xffffff, 1, 0.4, 1, 1),
  ];
  return [
    part('television', 'plain', [...stand(sofa(), SOFA.turn, SOFA.x, 0, SOFA.z), ...stand(slippers(), SOFA.turn, SOFA.x + 0.25, 0.02, SOFA.z + 0.05), ...stand(televisionSet(), SET.turn, SET.x, 0, SET.z), rug(), ...wall(), ...table, ...lamp]),
    part('television', 'bush', tufts),
    { kind: 'television', role: 'snow', geometry: merge(snow) },
  ];
}

/* What is on. Everything fits the screen and lies around its middle. */
const testCard = () =>
  flat((m) => {
    const { w, h } = SCREEN;
    const bars = [0xe8e8e8, 0xf0d832, 0x32c8d8, 0x3cc050, 0xd048b0, 0xd83c32, 0x3050c8];
    bars.forEach((hex, i) => rect(m, -w + (i * 2 * w) / 7, -h * 0.4, -w + ((i + 1) * 2 * w) / 7, h, 0, hex));
    for (let i = 0; i < 7; i++) rect(m, -w + (i * 2 * w) / 7, -h, -w + ((i + 1) * 2 * w) / 7, -h * 0.4, 0, new Color().setScalar((i / 6) ** 2 * 0.85).getHex());
    disc(m, 0, 0.02, 0.003, 0.15, 0.15, 0xf4f4f4, 18);
    disc(m, 0, 0.02, 0.005, 0.12, 0.12, 0x26343c, 18);
    rect(m, -0.12, 0.012, 0.12, 0.028, 0.007, 0xf4f4f4);
    rect(m, -0.008, -0.1, 0.008, 0.14, 0.007, 0xf4f4f4);
  });
const country = () =>
  flat((m) => {
    const { w, h } = SCREEN;
    rect(m, -w, -0.02, w, h, 0, 0x6cb8ee);
    rect(m, -w, -0.02, w, 0.06, 0.001, 0xaad8f6);
    disc(m, 0.22, 0.17, 0.003, 0.05, 0.05, 0xffe052, 12);
    for (const [x, y, k] of [[-0.19, 0.18, 1], [0.06, 0.21, 0.7]]) for (const [dx, r] of [[-0.05, 0.035], [0, 0.05], [0.055, 0.032]]) disc(m, x + dx * k, y, 0.004, r * k, r * k * 0.7, 0xffffff, 8);
    fan(m, [[-w, -0.05], [w, -0.05], [w, 0.04], [0.2, 0.11], [0.02, 0.03], [-0.18, 0.09], [-w, 0.01]], 0.005, 0x5c9a58);
    rect(m, -w, -h, w, -0.02, 0.007, 0x86bc44);
    // The road runs up to the horizon.
    fan(m, [[-0.2, -h], [0.2, -h], [0.035, -0.02], [-0.005, -0.02]], 0.009, 0x6a6e74);
    for (const [y, l, hw] of [[-0.26, 0.05, 0.012], [-0.17, 0.035, 0.008], [-0.095, 0.022, 0.005]]) rect(m, -hw + 0.006, y, hw + 0.006, y + l, 0.011, 0xf4f0e0);
    for (const [x, y, k] of [[-0.27, -0.06, 1], [0.27, -0.09, 1.2], [-0.21, -0.02, 0.6]]) m.tri([x - 0.04 * k, y, 0.012], [x + 0.04 * k, y, 0.012], [x, y + 0.13 * k, 0.012], 0x2f6a3a);
  });
/** A tiny car seen from the side, its wheels at the origin. */
const toyCar = () =>
  flat((m) => {
    fan(m, [[-0.09, 0.012], [0.09, 0.012], [0.095, 0.045], [0.05, 0.055], [-0.09, 0.052]], 0, 0xe0382c);
    fan(m, [[-0.055, 0.05], [0.04, 0.05], [0.012, 0.095], [-0.045, 0.095]], 0, 0xe0382c);
    fan(m, [[-0.04, 0.056], [-0.008, 0.056], [-0.008, 0.084], [-0.036, 0.084]], 0.002, 0xbfe4f8);
    fan(m, [[0.002, 0.056], [0.028, 0.056], [0.008, 0.084], [0.002, 0.084]], 0.002, 0xbfe4f8);
    for (const x of [-0.052, 0.056]) {
      disc(m, x, 0.012, 0.004, 0.024, 0.024, 0x20242a, 10);
      disc(m, x, 0.012, 0.006, 0.009, 0.009, 0xd8d8d8, 8);
    }
  });
const water = () =>
  flat((m) => {
    const { w, h } = SCREEN;
    rect(m, -w, -h, w, h, 0, 0x1c78b4);
    rect(m, -w, h * 0.45, w, h, 0.001, 0x2c98cc);
    rect(m, -w, -h, w, -h * 0.68, 0.002, 0xd8b868);
    for (const [x, t] of [[-0.29, 0.22], [-0.23, 0.14], [0.28, 0.2]]) {
      for (let i = 0; i < 3; i++) fan(m, [[x - 0.014, -0.2 + (i * t) / 3], [x + 0.014, -0.2 + (i * t) / 3], [x + (i % 2 ? -0.03 : 0.03), -0.2 + ((i + 1) * t) / 3]], 0.004 + i * 0.0002, 0x3c9a50);
    }
  });
/** A fish that looks along +X. */
const fish = () =>
  flat((m) => {
    disc(m, 0.01, 0, 0, 0.1, 0.068, 0xf5901f, 14);
    fan(m, [[-0.07, 0], [-0.16, 0.065], [-0.135, 0], [-0.16, -0.065]], 0.001, 0xf5b02f);
    fan(m, [[-0.02, 0.055], [0.04, 0.062], [-0.01, 0.11]], 0.002, 0xf5b02f);
    rect(m, -0.02, -0.062, 0.008, 0.062, 0.003, 0xfdf4e4);
    disc(m, 0.063, 0.018, 0.004, 0.02, 0.022, 0xffffff, 8);
    disc(m, 0.069, 0.018, 0.006, 0.01, 0.012, 0x101820, 8);
    disc(m, 0.19, 0.07, 0.002, 0.014, 0.014, 0xd8f4ff, 8);
    disc(m, 0.22, 0.13, 0.002, 0.02, 0.02, 0xd8f4ff, 8);
  });

const televisionLive: LiveDesign = {
  parts: (): LivePart[] => [
    { geometry: testCard(), look: 'glow' },
    { geometry: country(), look: 'glow' },
    { geometry: toyCar(), look: 'glow', shadow: false },
    { geometry: water(), look: 'glow' },
    { geometry: fish(), look: 'glow', shadow: false },
    { geometry: paint(new IcosahedronGeometry(1, 1), 0xffffff), look: 'glow' },
    { geometry: shade(0xffffff, 0xffc890), look: 'glow' },
    { geometry: halo([0.2, 0.13, 0.05], 1.4), look: 'beam' },
    { geometry: halo([0.035, 0.06, 0.1], 1.3), look: 'beam' },
    { geometry: halo([0.1, 0.1, 0.11], 1), look: 'beam', count: 4 },
  ],
  move: (now, puppet, mind) => {
    mind.on ??= 0;
    if (now.near < 27 && !mind.on) {
      mind.on = 1;
      mind.t = 0;
      mind.off = 9;
      puppet.say('tvClick', 1, SET.x, 1, SET.z);
    } else if (now.near > 33 && mind.on) {
      mind.on = 0;
      mind.off = 0;
      puppet.say('tvClick', 0.7, SET.x, 1, SET.z);
    }
    const [sin, cos] = [Math.sin(SET.turn), Math.cos(SET.turn)];
    /** A thing on the screen: u to the right, v up from its middle. */
    const show = (i: number, u: number, v: number, lift: number, size: number | readonly [number, number, number], k: number, rz = 0, ry = 0) => {
      const lx = SCREEN.x + u;
      const lz = SCREEN.z + lift;
      puppet.put(i, 0, SET.x + cos * lx + sin * lz, SCREEN.y + v, SET.z - sin * lx + cos * lz, 0, SET.turn + ry, rz, size, bright(0xffffff, k));
    };
    const power = (0.92 + now.dark * 0.16) * (1 + Math.sin(now.time * 9.1) * 0.022 + Math.sin(now.time * 5.3) * 0.022);
    mind.off = (mind.off ?? 9) + now.dt;
    if (mind.on) {
      mind.t += now.dt;
      const t = mind.t;
      // A line opens into the picture.
      const open: [number, number, number] = [smoothstep(0.1, 0.3, t), 0.03 + 0.97 * smoothstep(0.3, 0.55, t), 1];
      const loop = t % 14.6;
      if (loop < 3) {
        show(0, 0, 0, 0, t < 0.6 ? open : 1, power);
        if (!mind.tune && t > 0.5) {
          mind.tune = 1;
          puppet.say('tvTune', 0.8, SET.x, 1, SET.z);
        }
      } else mind.tune = 0;
      if (loop >= 3 && loop < 9) {
        show(1, 0, 0, 0, 1, power);
        const f = (loop - 3) / 6;
        // It comes from the left and drives down the road into the distance.
        const u = -0.27 + f * 0.29;
        const far = 1.35 - f * 0.85;
        show(2, u + (1 - f) * 0.02, -0.21 + smoothstep(0.3, 1, f) * 0.17 + Math.abs(Math.sin(now.time * 8)) * 0.004, 0.02, far, power);
      }
      if (loop >= 9) {
        show(3, 0, 0, 0, 1, power);
        const f = (loop - 9) / 5.6;
        // There and back again.
        const out = f < 0.58;
        const u = out ? -0.2 + (f / 0.58) * 0.38 : 0.18 - ((f - 0.58) / 0.42) * 0.38;
        show(4, u, Math.sin(now.time * 1.7) * 0.05, 0.02, [1.05 * (out ? 1 : -1), 1.05, 1.05], power, Math.sin(now.time * 5) * 0.07);
      }
    } else if (mind.off < 1.1) {
      // Off with a dot.
      const f = mind.off;
      if (f < 0.12) show(0, 0, 0, 0, [1, 1 - f * 8, 1], 1.3);
      show(5, 0, 0, 0.01, f < 0.22 ? [0.34 * (1 - f * 4), 0.008, 0.006] : [0.018, 0.018, 0.006], 2 * (1 - smoothstep(0.7, 1.1, f)));
    }
    // The lamp comes on with the set, and stays off otherwise.
    mind.lamp = clamp((mind.lamp ?? 0) + (mind.on ? now.dt / 0.7 : -now.dt / 1.5), 0, 1);
    const lit = mind.lamp * (0.45 + 0.55 * smoothstep(0.1, 0.6, now.dark));
    if (mind.lamp > 0.02) {
      puppet.put(6, 0, LAMP_AT[0], LAMP_AT[1], LAMP_AT[2], 0, 0, 0, 1.015, bright(0xffb45a, 0.5 + lit * 0.75));
      shine(now, puppet, 7, LAMP_AT[0], LAMP_AT[1] - 0.1, LAMP_AT[2], 1, mind.lamp * (0.15 + 0.85 * now.dark) * (1 - now.lit * 0.7));
    }
    // The set flickers over the sofa after dusk.
    const glow = mind.on ? smoothstep(0.25, 0.7, now.dark) * (0.8 + Math.sin(now.time * 7.3) * 0.12 + Math.sin(now.time * 2.9) * 0.14) : 0;
    if (glow > 0) shine(now, puppet, 8, SOFA.x + 0.3, 0.75, SOFA.z + 0.25, 1, glow);
    // Tea is still hot.
    for (let i = 0; i < 4; i++) {
      const f = (now.time * 0.3 + i * 0.25) % 1;
      shine(now, puppet, 9, CUP[0] + 0.06 + Math.sin(now.time * 1.5 + i * 2) * 0.035 * f, 0.63 + f * 0.45, CUP[2] - 0.02, 0.04 + f * 0.09, Math.sin(f * Math.PI) * (1.3 - now.dark * 0.7));
    }
  },
};

/** Too small to be known from the road: these are larger as a whole, their places in world/finds.ts with them. */
const LARGER: Partial<Record<PropKind, number>> = { sword: 1.4, bathtub: 1.35, television: 1.25 };

/** A design drawn `k` times larger: it goes on thinking in its own metres. */
function larger(design: LiveDesign, k: number): LiveDesign {
  const wide: [number, number, number] = [0, 0, 0];
  let inner: Puppet;
  const outer: Puppet = {
    put: (part, copy, x, y, z, rx, ry, rz, size = 1, colour) => {
      if (typeof size !== 'number') [wide[0], wide[1], wide[2]] = [size[0] * k, size[1] * k, size[2] * k];
      inner.put(part, copy, x * k, y * k, z * k, rx, ry, rz, typeof size === 'number' ? size * k : wide, colour);
    },
    say: (voice, level, x = 0, y = 1, z = 0) => inner.say(voice, level, x * k, y * k, z * k),
  };
  return {
    parts: design.parts,
    move: (now, puppet, mind) => {
      inner = puppet;
      const { carX, carZ } = now;
      now.carX = carX / k;
      now.carZ = carZ / k;
      design.move(now, outer, mind);
      now.carX = carX;
      now.carZ = carZ;
    },
  };
}

export function parts(): Part[] {
  const all = [...scarecrowStill(), ...nestStill(), ...swordStill(), ...bottleStill(), ...tubStill(), ...televisionStill()];
  for (const { kind, geometry } of all) if (LARGER[kind]) geometry.scale(LARGER[kind], LARGER[kind], LARGER[kind]);
  return all;
}

export const live: Partial<Record<PropKind, LiveDesign>> = {
  scarecrow: scarecrowLive,
  dragonEgg: eggLive,
  sword: larger(swordLive, LARGER.sword!),
  shipBottle: bottleLive,
  bathtub: larger(tubLive, LARGER.bathtub!),
  television: larger(televisionLive, LARGER.television!),
};
