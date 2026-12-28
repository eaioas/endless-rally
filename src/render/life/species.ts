import { BoxGeometry, ConeGeometry, IcosahedronGeometry, type BufferGeometry } from 'three';
import { merge, paint, taper } from '../shapes';

export type SpeciesName = 'deer' | 'fox' | 'hare' | 'cow' | 'sheep';

export interface Species {
  body: BufferGeometry;
  leg: BufferGeometry;
  /** Hip positions: x, y, z. */
  hips: [number, number, number][];
  run: number;
  /** Distance at which a standing car would be noticed. */
  shy: number;
  /** Bounding gait instead of a trot. */
  leap: number;
}

export const box = (w: number, h: number, l: number, x: number, y: number, z: number, c: number) => paint(new BoxGeometry(w, h, l).translate(x, y, z), c);
const legs = (x: number, y: number, z: number): [number, number, number][] => [[x, y, z], [-x, y, z], [x, y, -z], [-x, y, -z]];
const leg = (w: number, h: number, c: number, hoof: number) => merge([box(w, h, w, 0, -h / 2, 0, c), box(w * 1.1, h * 0.14, w * 1.2, 0, -h * 0.94, 0.01, hoof)]);

/** Low-poly animals: a body and one leg that is drawn four times and swung. */
export function makeSpecies(): Record<SpeciesName, Species> {
  const deer = 0xa9703f;
  const fox = 0xd9702b;
  return {
    deer: {
      body: merge([
        taper(0.82, 1.3, [0.2, 0.55, -0.62], [0.17, 0.5, -0.58], deer),
        box(0.36, 0.1, 1.0, 0, 0.84, 0, 0xe4cda6),
        taper(1.15, 1.75, [0.1, 0.66, 0.36], [0.08, 0.86, 0.64], deer),
        box(0.18, 0.2, 0.4, 0, 1.78, 0.88, deer),
        box(0.12, 0.1, 0.06, 0, 1.74, 1.1, 0x33271f),
        box(0.14, 0.16, 0.08, 0, 1.2, -0.63, 0xf3ead8),
        ...[1, -1].flatMap((s) => [
          box(0.12, 0.05, 0.05, s * 0.15, 1.9, 0.72, deer),
          paint(new BoxGeometry(0.04, 0.5, 0.04).rotateZ(-s * 0.45).translate(s * 0.2, 2.1, 0.72), 0xe0cfae),
          paint(new BoxGeometry(0.035, 0.28, 0.035).rotateZ(s * 0.5).translate(s * 0.2, 2.22, 0.76), 0xe0cfae),
        ]),
      ]),
      leg: leg(0.09, 0.86, 0x8c5c35, 0x2f251e),
      hips: legs(0.13, 0.88, 0.42),
      run: 12,
      shy: 34,
      leap: 0.45,
    },
    fox: {
      body: merge([
        taper(0.3, 0.52, [0.11, 0.3, -0.32], [0.09, 0.28, -0.3], fox),
        box(0.16, 0.05, 0.5, 0, 0.31, 0, 0xf5ecdd),
        taper(0.46, 0.7, [0.11, 0.5, 0.24], [0.09, 0.46, 0.28], fox),
        paint(new ConeGeometry(0.075, 0.24, 4).rotateX(Math.PI / 2).translate(0, 0.54, 0.6), 0xf5ecdd),
        ...[1, -1].map((s) => paint(new ConeGeometry(0.045, 0.13, 3).translate(s * 0.07, 0.75, 0.36), 0x3a2a22)),
        paint(new ConeGeometry(0.1, 0.55, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.4, -0.55), fox),
        paint(new ConeGeometry(0.07, 0.2, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.35, -0.82), 0xf5ecdd),
      ]),
      leg: leg(0.05, 0.32, 0x3a2a22, 0x2a1f1a),
      hips: legs(0.07, 0.33, 0.22),
      run: 9.5,
      shy: 27,
      leap: 0.14,
    },
    hare: {
      body: merge([
        paint(new IcosahedronGeometry(0.19, 0).scale(0.8, 0.85, 1.25).translate(0, 0.24, -0.04), 0xffffff),
        paint(new IcosahedronGeometry(0.11, 0).translate(0, 0.38, 0.2), 0xffffff),
        ...[1, -1].map((s) => box(0.04, 0.24, 0.03, s * 0.045, 0.57, 0.15, 0xf0f0f0)),
        box(0.08, 0.08, 0.08, 0, 0.27, -0.28, 0xffffff),
      ]),
      leg: leg(0.05, 0.16, 0xe6e6e6, 0xcccccc),
      hips: legs(0.08, 0.16, 0.13),
      run: 8.5,
      shy: 20,
      leap: 0.34,
    },
    cow: {
      body: merge([
        taper(0.62, 1.36, [0.34, 0.85, -0.85], [0.3, 0.8, -0.82], 0xf2ece0),
        box(0.64, 0.42, 0.6, 0.01, 1.12, -0.3, 0x3a302b),
        box(0.62, 0.3, 0.36, -0.02, 1.0, 0.5, 0x3a302b),
        box(0.34, 0.38, 0.52, 0, 1.18, 1.06, 0xf2ece0),
        box(0.36, 0.2, 0.18, 0, 1.06, 1.32, 0xe3a9a0),
        box(0.3, 0.16, 0.34, 0, 0.58, -0.45, 0xe3a9a0),
        ...[1, -1].flatMap((s) => [box(0.2, 0.08, 0.06, s * 0.26, 1.32, 0.92, 0x3a302b), box(0.05, 0.16, 0.05, s * 0.13, 1.44, 0.94, 0xe8dcc0)]),
        box(0.05, 0.6, 0.05, 0, 1.0, -0.88, 0x3a302b),
      ]),
      leg: leg(0.16, 0.66, 0xf2ece0, 0x2f2a26),
      hips: legs(0.22, 0.68, 0.62),
      run: 4,
      shy: 7,
      leap: 0.03,
    },
    sheep: {
      body: merge([
        paint(new IcosahedronGeometry(0.42, 1).scale(0.85, 0.8, 1.25).translate(0, 0.68, 0), 0xf7f3e8),
        box(0.2, 0.26, 0.3, 0, 0.82, 0.58, 0x3d3632),
        box(0.24, 0.1, 0.2, 0, 0.98, 0.5, 0xf7f3e8),
        ...[1, -1].map((s) => box(0.14, 0.05, 0.06, s * 0.15, 0.9, 0.5, 0x3d3632)),
      ]),
      leg: leg(0.08, 0.36, 0x3d3632, 0x2a2421),
      hips: legs(0.15, 0.38, 0.27),
      run: 5,
      shy: 9,
      leap: 0.1,
    },
  };
}
