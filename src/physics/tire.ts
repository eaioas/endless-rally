import type { Surface } from './surfaces';

/**
 * Normalised grip curve. x = 1 is the peak: grip builds smoothly up to it
 * and then fades to the sliding level, so breaking away is progressive.
 */
export function gripCurve(x: number, slide: number): number {
  if (x < 1) return x * (2 - x);
  const over = (x - 1) * 0.9;
  return slide + (1 - slide) / (1 + over * over);
}

export interface TireState {
  /** Combined slip, 1 = limit of grip. */
  slip: number;
  /** Force per m/s of slip, forward and sideways. */
  kLong: number;
  kLat: number;
  /** Grip limit, newtons. */
  limit: number;
}

/** Below this speed slip is measured against a fixed value, which keeps a parked car calm. */
const LOW_SPEED = 3;

/**
 * One shared grip budget for driving, braking and cornering.
 * Returned as stiffness so the wheel spin can be solved implicitly (no jitter at 120 Hz).
 */
export function solveTire(
  vLong: number,
  vLat: number,
  wheelSpeed: number,
  load: number,
  refLoad: number,
  grip: number,
  s: Surface,
  out: TireState,
): TireState {
  const ref = Math.max(Math.abs(vLong), LOW_SPEED);
  const sx = (wheelSpeed - vLong) / ref / s.peakLong;
  const sy = -vLat / ref / s.peakLat;
  const slip = Math.hypot(sx, sy);
  const sensitivity = Math.max(0.65, Math.min(1.1, 1 - 0.09 * (load / refLoad - 1)));
  const limit = s.mu * grip * sensitivity * load;
  const perSlip = slip < 1e-5 ? 2 : gripCurve(slip, s.slide) / slip;
  out.slip = slip;
  out.limit = limit;
  out.kLong = (limit * perSlip) / (s.peakLong * ref);
  out.kLat = (limit * perSlip) / (s.peakLat * ref);
  return out;
}
