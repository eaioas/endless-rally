import { BufferAttribute, BufferGeometry, DodecahedronGeometry } from 'three';
import { RING } from '../world/canyon';
import type { Part } from './propShapes';
import { block, merge, paint } from './shapes';

type V3 = [number, number, number];

/** The hole: half as wide as this and so high in the middle. Two cars could pass each other in it. */
const HALF = 5.9;
const HIGH = 7.3;
/** Bulges of the rock face, the same everywhere: no two corners at one depth. */
const bulge = (x: number, y: number) => 1.1 * Math.sin(x * 0.47 + y * 0.31) + 0.9 * Math.sin(x * 0.83 - y * 0.57 + 2) + 0.5 * Math.sin(x * 1.9 + y * 1.3);

/** The rock around the mouth of a tunnel: a rough face from wall to wall in layers of stone, with a hole in it. Looks along +Z. */
function mouth(): BufferGeometry {
  const COLUMNS = 24;
  const rows = [-3, -0.4, 1.4, 3.1, 4.7, 6.1, 7.7, 9.9, 12, 14.6, 16.8, 19.6, 22, 24.5];
  const tones = [0xd2d2d2, 0xf2f2f2, 0xbebebe, 0xe6e6e6, 0xffffff, 0xc6c6c6, 0xececec, 0xb4b4b4, 0xf8f8f8, 0xd8d8d8, 0xc0c0c0, 0xf0f0f0, 0xdedede];
  /** Is it in the hole? Then it moves to its edge. */
  const node = (c: number, r: number): { at: V3; open: boolean } => {
    const wide = 27 - Math.max(0, r - 9) * 1.5;
    const x = ((c / COLUMNS) * 2 - 1) * wide + (r > 0 ? 0.35 * Math.sin(c * 2.7 + r * 1.9) : 0);
    // The upper edge is broken.
    const y = rows[r] + (r === rows.length - 1 ? 1.8 * Math.sin(c * 1.3) + 1.1 * Math.sin(c * 2.9 + 1) : 0.25 * Math.sin(c * 1.7 + r * 2.3));
    const reach = Math.hypot(x / HALF, Math.max(0, y) / HIGH);
    if (reach < 1.04) {
      const k = 1 / Math.max(reach, 0.05);
      return { at: [reach < 0.05 ? 0 : x * k, y <= 0 ? y : Math.min(HIGH, y * k), 4.3], open: true };
    }
    return { at: [x, y, 5 + bulge(x, y) * Math.min(1, (reach - 1) * 1.6) - y * 0.13], open: false };
  };
  const faces: Record<number, number[]> = {};
  const add = (tone: number, ...points: V3[]) => (faces[tone] ??= []).push(...points.flat());
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const [a, b, d, e] = [node(c, r), node(c + 1, r), node(c + 1, r + 1), node(c, r + 1)];
      if (a.open && b.open && d.open && e.open) continue;
      if ((r + c) % 2) add(tones[r], a.at, b.at, d.at, a.at, d.at, e.at);
      else add(tones[r], a.at, b.at, e.at, b.at, d.at, e.at);
    }
  }
  // The top leans back into the mountain.
  for (let c = 0; c < COLUMNS; c++) {
    const [a, b] = [node(c, rows.length - 1).at, node(c + 1, rows.length - 1).at];
    const back = (p: V3): V3 => [p[0], p[1] + 1.5, p[2] - 13];
    add(0xe2e2e2, a, b, back(b), a, back(b), back(a));
  }
  return merge(
    Object.entries(faces).map(([tone, at]) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
      g.computeVertexNormals();
      return paint(g, Number(tone));
    }),
  );
}

/** One ring of the inside: rough stones set in an arch, seen from below. */
function ring(): BufferGeometry {
  const out: BufferGeometry[] = [];
  const n = 9;
  const long = RING / 2 + 0.35;
  const at = (a: number, r: number): [number, number] => [Math.cos(a) * HALF * r, Math.max(-1.4, Math.sin(a) ** 0.8 * HIGH * r)];
  for (let i = 0; i < n; i++) {
    const [a0, a1] = [(i / n) * Math.PI, ((i + 1) / n) * Math.PI];
    const rough = 0.985 + ((i * 5) % 4) * 0.018;
    const [[x0, y0], [x1, y1]] = [at(a0, rough), at(a1, rough)];
    const [[u0, v0], [u1, v1]] = [at(a0, 1.22), at(a1, 1.22)];
    const low = i === 0 ? -1.4 : y0;
    const end = i === n - 1 ? -1.4 : y1;
    out.push(block([[x0, low, long], [x1, end, long], [x1, end, -long], [x0, low, -long]], [[u0, v0 + 0.4, long], [u1, v1 + 0.4, long], [u1, v1 + 0.4, -long], [u0, v0 + 0.4, -long]], [0xffffff, 0xd8d8d8, 0xececec, 0xc8c8c8][i % 4]));
  }
  return merge(out);
}

/** A stone as large as a house that has come down from the wall. */
function boulder(): BufferGeometry {
  return merge([paint(new DodecahedronGeometry(1.5, 0).scale(1.15, 0.85, 1).rotateY(0.4).translate(0, 0.7, 0), 0xf4f4f4), paint(new DodecahedronGeometry(0.8, 0).scale(1, 0.8, 1.1).translate(1.6, 0.25, 0.7), 0xd4d4d4), paint(new DodecahedronGeometry(0.55, 0).translate(-1.3, 0.15, 1), 0xe2e2e2)]);
}

export const canyonParts = (): Part[] => [
  { kind: 'mouth', role: 'stone', geometry: mouth() },
  { kind: 'ring', role: 'stone', geometry: ring() },
  { kind: 'boulder', role: 'stone', geometry: boulder() },
];
