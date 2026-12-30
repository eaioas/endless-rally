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
      driftAngle: cfg.driftAngle * 0.8,
      driftRest: cfg.driftRest * 0.8,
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
    driftHold: cfg.driftHold * 0.35,
  };
}

export type DriftStyle = 'calm' | 'obedient' | 'wide';

/** The character of slides chosen in the settings. 'obedient' is the tuning as it stands. */
export function withDrift(cfg: CarConfig, style: DriftStyle): CarConfig {
  if (style === 'obedient') return cfg;
  const [angle, rest, rate, carry, pull, from] = style === 'calm' ? [0.75, 0.68, 0.77, 0.7, 0.75, 1] : [1.31, 1.37, 1.18, 1.4, 1.33, 0.44];
  return {
    ...cfg,
    driftAngle: cfg.driftAngle * angle,
    driftRest: cfg.driftRest * rest,
    driftRate: cfg.driftRate * rate,
    driftCarry: cfg.driftCarry * carry,
    driftPull: cfg.driftPull * pull,
    driftFrom: cfg.driftFrom * from,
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

/**
 * A slide has to be asked for: by the handbrake, or by lifting off or braking in a corner. A corner
 * taken on the throttle stays an ordinary corner until it is very wide. Ends when the car is nearly straight.
 */
export function isSliding(was: boolean, angle: number, speed: number, throttle: number, handbrake: number, cfg: CarConfig): boolean {
  if (cfg.driftHold <= 0 || speed < 5) return false;
  if (was) return angle > 0.12;
  return angle > (handbrake > 0.3 ? 0.2 : throttle < 0.5 ? cfg.turnAngle + 0.08 : cfg.turnAngle + cfg.driftFrom);
}

/** Front wheels in a slide look where the car is going, a little more or less into the corner as the driver asks. */
export function slideSteer(into: number, side: number, travel: number, peak: number): number {
  const reach = into > 0 ? 0.75 + 0.5 * into : 0.75 + 0.85 * into;
  return clamp(travel + side * Math.atan(peak * reach), -0.78, 0.78);
}

/**
 * Yaw acceleration that gives the driver the angle of the slide. The wheel widens or closes it, the
 * throttle keeps it, and without the throttle the car straightens.
 * angle = size of the slide, side = where the nose points (1 left), path = how fast the direction of travel turns.
 */
export function slideAssist(
  yawRate: number,
  angle: number,
  side: number,
  path: number,
  steer: number,
  handbrake: number,
  throttle: number,
  cfg: CarConfig,
): number {
  const into = steer * side;
  const { driftRate: rate, driftAngle: widest, driftRest: rest } = cfg;
  let change: number;
  if (into > 0.05) change = rate * into * (0.45 + 0.55 * throttle + 0.9 * handbrake) * clamp((widest + 0.35 * handbrake - angle) / 0.22, -1, 1);
  else {
    // The throttle holds what there is, up to a comfortable angle; the further past it, the sooner it comes back.
    change = -clamp((angle - rest) * 2, 0, 1.2) * throttle - 1.5 * (1 - throttle) * (1 - handbrake) * clamp(angle / 0.35, 0.3, 1);
    // Against the slide: closes it steadily, slower near the end, so the car does not whip over.
    change += rate * into * clamp(angle / 0.3, 0.35, 1);
  }
  return clamp((path + side * change - yawRate) * 11, -13, 13);
}

/** Straight ahead a rear-drive car is kept in line; turning the wheel is a request to slide. Driven front wheels must not spin in a turn: they would stop steering. */
export function tractionScale(slipRatio: number, steer: number, cfg: CarConfig): number {
  const from = cfg.tractionFrom + ((cfg.driveFront >= 1 ? 0.5 : 1.4) - cfg.tractionFrom) * Math.abs(steer);
  return 1 - cfg.assistTraction * clamp((slipRatio - from) / ((from * 8) / 7), 0, 1);
}

export function absScale(slipRatio: number, cfg: CarConfig): number {
  return 1 - cfg.assistAbs * clamp((slipRatio - 1.2) / 1.2, 0, 1);
}
