import { BufferAttribute, BufferGeometry, Color } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];

/** Paints a whole geometry one colour and strips what merged low-poly parts do not need. */
export function paint(geometry: BufferGeometry, hex: number): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new Color(hex);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('Parts of a model have different attributes');
  g.computeVertexNormals();
  return g;
}

/** Six-sided block from a bottom and a top quad, each listed as front-left, front-right, back-right, back-left. */
export function block(bottom: V3[], top: V3[], hex: number): BufferGeometry {
  const [a, b, c, d] = bottom;
  const [e, f, g, h] = top;
  const quads = [
    [d, c, b, a],
    [e, f, g, h],
    [a, b, f, e],
    [b, c, g, f],
    [c, d, h, g],
    [d, a, e, h],
  ];
  const out: number[] = [];
  for (const [p, q, r, s] of quads) out.push(...p, ...r, ...q, ...p, ...s, ...r);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  geo.computeVertexNormals();
  return paint(geo, hex);
}

/** Tapered box: half-widths and front/back ends given separately for the bottom and the top. */
export function taper(
  y0: number,
  y1: number,
  bottom: [half: number, front: number, back: number],
  top: [half: number, front: number, back: number],
  hex: number,
): BufferGeometry {
  const quad = (y: number, [w, f, b]: [number, number, number]): V3[] => [
    [w, y, f],
    [-w, y, f],
    [-w, y, b],
    [w, y, b],
  ];
  return block(quad(y0, bottom), quad(y1, top), hex);
}
