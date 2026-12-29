import { lerp } from '../core/rng';

export interface Surface {
  /** Peak friction coefficient. */
  mu: number;
  /** Slip (as a tangent) where sideways grip peaks: loose ground peaks later. */
  peakLat: number;
  /** Wheel slip ratio where forward grip peaks. */
  peakLong: number;
  /** Share of the grip left when fully sliding. */
  slide: number;
  /** Rolling resistance coefficient. */
  drag: number;
  /** Height of small bumps, metres. */
  rough: number;
}

export type SurfaceName = 'gravel' | 'dirt' | 'mud' | 'grass' | 'snow' | 'ice' | 'deepSnow' | 'ford' | 'sand' | 'deepSand' | 'clay' | 'seaIce' | 'asphalt' | 'planks';

export const SURFACES: Record<SurfaceName, Surface> = {
  gravel: { mu: 1.04, peakLat: 0.19, peakLong: 0.16, slide: 0.9, drag: 0.018, rough: 0.016 },
  dirt: { mu: 1.12, peakLat: 0.17, peakLong: 0.14, slide: 0.88, drag: 0.015, rough: 0.009 },
  mud: { mu: 0.76, peakLat: 0.26, peakLong: 0.24, slide: 0.9, drag: 0.075, rough: 0.024 },
  grass: { mu: 0.8, peakLat: 0.21, peakLong: 0.18, slide: 0.88, drag: 0.038, rough: 0.034 },
  snow: { mu: 0.62, peakLat: 0.23, peakLong: 0.2, slide: 0.9, drag: 0.032, rough: 0.012 },
  deepSnow: { mu: 0.58, peakLat: 0.26, peakLong: 0.24, slide: 0.92, drag: 0.085, rough: 0.026 },
  ford: { mu: 0.78, peakLat: 0.23, peakLong: 0.2, slide: 0.88, drag: 0.09, rough: 0.03 },
  // Sand lets the wheels dig in: grip comes late and stays in a slide, so slides are long and wide, but it holds the car back.
  sand: { mu: 0.86, peakLat: 0.27, peakLong: 0.25, slide: 0.95, drag: 0.042, rough: 0.01 },
  deepSand: { mu: 0.68, peakLat: 0.3, peakLong: 0.28, slide: 0.95, drag: 0.092, rough: 0.02 },
  // Damp red earth: firm until it lets go.
  clay: { mu: 0.97, peakLat: 0.2, peakLong: 0.17, slide: 0.82, drag: 0.026, rough: 0.013 },
  // Planks of a bridge: dry wood holds well and shakes the car.
  planks: { mu: 1.0, peakLat: 0.17, peakLong: 0.14, slide: 0.86, drag: 0.014, rough: 0.014 },
  // Old asphalt: grips at once and hard, lets go suddenly, and rolls easily.
  asphalt: { mu: 1.26, peakLat: 0.135, peakLong: 0.115, slide: 0.82, drag: 0.011, rough: 0.005 },
  // Ice of the sea, rough with frost and swept by a plough: it lets go early and gently, and nothing holds the car back.
  seaIce: { mu: 0.61, peakLat: 0.25, peakLong: 0.2, slide: 0.96, drag: 0.008, rough: 0.005 },
  ice: { mu: 0.32, peakLat: 0.13, peakLong: 0.1, slide: 0.78, drag: 0.008, rough: 0.003 },
};

export const SURFACE_LABELS: Record<SurfaceName, string> = {
  gravel: 'Гравий',
  dirt: 'Сухая земля',
  mud: 'Грязь',
  grass: 'Трава',
  snow: 'Снег',
  ice: 'Лёд',
  deepSnow: 'Глубокий снег',
  ford: 'Брод',
  sand: 'Песок',
  deepSand: 'Глубокий песок',
  clay: 'Красная глина',
  seaIce: 'Морской лёд',
  asphalt: 'Асфальт',
  planks: 'Доски',
};

export function mixSurface(a: Surface, b: Surface, t: number, out: Surface): Surface {
  out.mu = lerp(a.mu, b.mu, t);
  out.peakLat = lerp(a.peakLat, b.peakLat, t);
  out.peakLong = lerp(a.peakLong, b.peakLong, t);
  out.slide = lerp(a.slide, b.slide, t);
  out.drag = lerp(a.drag, b.drag, t);
  out.rough = lerp(a.rough, b.rough, t);
  return out;
}
