import type { BufferGeometry } from 'three';
import { carById } from '../physics/cars';
import { colorsOf, type Livery } from './carPaint';
import { WHEEL_Y, barrel, block, cabinShell, creased, flap, join, skin, unwrap, wheelOf } from './carShell';
import { saloon, shoebox, wedge } from './cars/classics';
import { brick, climber, torpedo } from './cars/offroad';
import { berlinetta, cub, lion, quattro } from './cars/groupB';
import { boxer, dancer, fourEyes } from './cars/japan';
import { cat, knife, shorty } from './cars/modern';
import type { Light } from './cars/lamps';
import { delta } from './cars/nineties';
import { STEEL, both, type Design } from './cars/parts';

const DESIGNS: Record<string, Design> = { spark: delta, granite: quattro, swift: lion, arrow: berlinetta, hedgehog: cub, impreza: boxer, evo: dancer, celica: fourEyes, yaris: shorty, i20: knife, puma: cat, stratos: wedge, mini: shoebox, escort: saloon, vfts: brick, niva: climber, p911: torpedo };
export const designOf = (id: string): Design => DESIGNS[id] ?? delta;

/** The paint schemes one can choose for a car. */
export const looksOf = (id: string): Livery[] => designOf(id).looks;
export const lookOf = (id: string, n: number): Livery => looksOf(id)[n] ?? looksOf(id)[0];

/** Lamps of a car, built once: finding their place on the shell takes a while. */
const lit = new Map<string, Light>();
export function lightsOf(id: string): Light {
  const { plan, lights } = designOf(id);
  const found = lit.get(id) ?? lights(plan);
  lit.set(id, found);
  return found;
}

/** The plan is drawn around the middle of the wheelbase; the car turns around its centre of mass. */
export const shiftOf = (id: string): number => {
  const { frontAxle, rearAxle } = carById(id).config;
  return (frontAxle - rearAxle) / 2;
};

export function shellOf(id: string): BufferGeometry {
  return skin(designOf(id).plan).translate(0, 0, shiftOf(id));
}

/** The glass house alone, for its panes. */
export function glassOf(id: string): BufferGeometry {
  const { plan } = designOf(id);
  return unwrap(creased(cabinShell(plan)), plan, false).translate(0, 0, shiftOf(id));
}

/** Everything that is not painted from the drawing: bumpers, mirrors, lamps, wings, flaps. */
export function trimOf(id: string, livery: Livery): BufferGeometry {
  const d = designOf(id);
  const p = d.plan;
  const c = colorsOf(livery);
  const { w } = wheelOf(p);
  // Wells reach from wheel to wheel.
  const well = p.wheel ? 2 * (p.track - w / 2) + 0.03 : 1.34;
  const parts = [
    // A dark floor and wheel wells close the view under the arches.
    block(Math.min(1.1, well), 0.12, p.nose - p.tail - 0.5, 0, -0.19, (p.nose + p.tail) / 2, '#0e1114'),
    ...[p.axle, -p.axle].map((z) => block(well, 0.34, p.archR * 1.9, 0, WHEEL_Y + 0.2, z, '#0b0d0f')),
    barrel(0.055, 0.2, d.exhaust[0], d.exhaust[1], d.exhaust[2] + 0.1, STEEL),
    barrel(0.042, 0.02, d.exhaust[0], d.exhaust[1], d.exhaust[2], '#0a0b0c'),
    ...both((s) => [p.axle, -p.axle].map((z) => flap(s * p.track, z - p.archR - 0.02, c.stripe, w))),
    ...d.extras(c, p),
    ...lightsOf(id).parts,
  ];
  return join(parts).translate(0, 0, shiftOf(id));
}

