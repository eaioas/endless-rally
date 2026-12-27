import { clamp, smoothstep } from '../core/rng';
import type { CarConfig } from './carConfig';

/**
 * Hidden helpers. Each one is a single number in CarConfig and does nothing at 0.
 */

export type AssistLevel = 'easy' | 'normal' | 'off';

/** One switch over all helpers. 'normal' is the tuning as it stands. */
export function withAssists(cfg: CarConfig, level: AssistLevel): CarConfig {
  if (level === 'normal') return { ...cfg };
  if (level === 'easy') {
    return {
      ...cfg,
      assistCounterSteer: cfg.assistCounterSteer + 0.2,
      assistYawDamp: cfg.assistYawDamp * 1.35,
      assistSpin: cfg.assistSpin * 1.4,
      assistTraction: 1,
      tractionFrom: Math.min(cfg.tractionFrom, 0.8),
      assistAbs: 1,
      turnAngle: cfg.turnAngle * 0.7,
      gripRear: cfg.gripRear * 1.04,
      gripFront: cfg.gripFront * 1.03,
    };
  }
  return {
    ...cfg,
    assistCounterSteer: 0,
    assistYawDamp: cfg.assistYawDamp * 0.25,
    assistSpin: 0,
    assistTraction: 0,
    assistAbs: 0.2,
    assistAir: cfg.assistAir * 0.4,
    steerBite: 0,
    turnIn: cfg.turnIn * 0.45,
    turnLift: cfg.turnLift * 0.7,
    turnBrake: cfg.turnBrake * 0.7,
  };
}

/**
 * Front wheel angle for a -1..1 stick: smaller at speed. The wheels never move by
 * themselves until the slide is clearly wider than the one the car is built to hold. */
export function steerAngle(input: number, speed: number, drift: number, cfg: CarConfig): number {
  const ratio = speed / cfg.steerFadeSpeed;
  const limit = cfg.steerHigh + (cfg.steerLow - cfg.steerHigh) / (1 + ratio * ratio);
  const slide = Math.sign(drift) * clamp(Math.abs(drift) - cfg.turnAngle - 0.08, 0, 0.7);
  const help = cfg.assistCounterSteer * slide * smoothstep(3, 9, speed);
  return clamp(input * limit + help, -0.78, 0.78);
}

/**
 * Holds the front wheels at their best angle to the direction they actually travel.
 * travel = that direction in car space; without this full lock slides instead of steering.
 */
export function biteLimit(angle: number, travel: number, peak: number, input: number, speed: number, cfg: CarConfig): number {
  if (cfg.steerBite <= 0 || Math.abs(input) < 0.02 || speed < 5) return angle;
  const reach = Math.atan(peak * cfg.steerBite);
  const best = input > 0 ? Math.min(angle, travel + reach) : Math.max(angle, travel - reach);
  // Never steer against the driver's hand.
  const kept = input > 0 ? Math.max(best, Math.min(angle, 0.02)) : Math.min(best, Math.max(angle, -0.02));
  return angle + (kept - angle) * smoothstep(5, 9, speed);
}

/** Yaw acceleration that calms the rear, but lets go when the driver asks for a slide. */
export function yawAssist(
  yawRate: number,
  drift: number,
  speed: number,
  steer: number,
  handbrake: number,
  throttle: number,
  brake: number,
  grip: number,
  cfg: CarConfig,
): number {
  const free = (1 - 0.8 * Math.abs(steer)) * (1 - 0.8 * handbrake);
  let accel = -yawRate * cfg.assistYawDamp * free;
  // Weight on the nose lets the tail swing: closing the throttle or braking turns the car in.
  const into = -drift * Math.sign(steer);
  const room = 1 - smoothstep(cfg.turnAngle * 0.45, cfg.turnAngle, into);
  const push = cfg.turnIn + cfg.turnLift * (1 - throttle) * (1 - brake) + cfg.turnBrake * brake;
  accel += steer * push * Math.min(1.1, grip) * smoothstep(2.5, 9, speed) * room;
  // Well past the wanted angle, push back so a slide does not turn into a spin.
  const over = Math.abs(drift) - (cfg.turnAngle + 0.12 + 0.3 * handbrake);
  if (over > 0 && speed > 6) accel += Math.sign(drift) * over * cfg.assistSpin * (1 - handbrake);
  return accel;
}

/** Straight ahead a rear-drive car is kept in line; turning the wheel is a request to slide. */
export function tractionScale(slipRatio: number, steer: number, cfg: CarConfig): number {
  const from = cfg.tractionFrom + (1.4 - cfg.tractionFrom) * Math.abs(steer);
  return 1 - cfg.assistTraction * clamp((slipRatio - from) / ((from * 8) / 7), 0, 1);
}

export function absScale(slipRatio: number, cfg: CarConfig): number {
  return 1 - cfg.assistAbs * clamp((slipRatio - 1.2) / 1.2, 0, 1);
}
