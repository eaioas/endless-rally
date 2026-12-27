import { clamp, lerp } from '../core/rng';
import type { CarConfig } from './carConfig';
import { CARS, type EngineSpec } from './cars';

const RPM_PER_RAD = 60 / (2 * Math.PI);
export const IDLE_RPM = 950;
const SHIFT_TIME = 0.14;

function torqueShare(curve: EngineSpec['curve'], rpm: number): number {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i];
    if (rpm <= r1) {
      const [r0, t0] = curve[i - 1];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  }
  return 0;
}

/** Engine and automatic five-speed gearbox. */
export class Drivetrain {
  /** -1 = reverse, 1..5 = forward. */
  gear = 1;
  rpm = IDLE_RPM;
  shiftTimer = 0;
  /** Turbo pressure, 0..1. */
  boost = 0;
  private sinceShift = 1;

  constructor(readonly spec: EngineSpec = CARS[0].engine) {}

  reset() {
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftTimer = 0;
    this.boost = 0;
    this.sinceShift = 1;
  }

  get ratio(): number {
    return this.gear < 0 ? -this.spec.reverse : this.spec.gears[this.gear - 1];
  }

  /** Returns total torque at the wheels; engine braking comes back separately in brakeOut. */
  update(
    dt: number,
    throttle: number,
    reverse: boolean,
    wheelOmega: number,
    groundOmega: number,
    cfg: CarConfig,
    brakeOut: { torque: number },
  ): number {
    const { gears, maxRpm, curve, turbo, lag } = this.spec;
    const revs = maxRpm / 7300;
    this.sinceShift += dt;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);

    if (reverse) this.gear = -1;
    else if (this.gear < 0) this.gear = 1;
    else {
      // Judge shifts mostly by road speed, so wheelspin does not make the gearbox hunt.
      const omega = Math.abs(groundOmega) * 0.6 + Math.abs(wheelOmega) * 0.4;
      const rpmNow = omega * gears[this.gear - 1] * RPM_PER_RAD;
      const upAt = lerp(4300, 6600, throttle) * revs;
      const downAt = lerp(1900, 3700, throttle) * revs;
      if (this.sinceShift > 0.35) {
        if (rpmNow > upAt && this.gear < gears.length) this.shift(1);
        else if (this.gear > 1) {
          const lower = omega * gears[this.gear - 2] * RPM_PER_RAD;
          if (rpmNow < downAt && lower < upAt * 0.92) this.shift(-1);
        }
      }
    }

    const ratio = this.ratio;
    const wheelRpm = Math.abs(wheelOmega * ratio) * RPM_PER_RAD;
    // A slipping clutch keeps the engine in its power band when pulling away.
    const launchRpm = IDLE_RPM + throttle * 2600;
    const target = clamp(Math.max(wheelRpm, launchRpm), IDLE_RPM, maxRpm + 150);
    this.rpm += (target - this.rpm) * Math.min(1, dt * 18);

    const shifting = this.shiftTimer > 0;
    const wanted = throttle * clamp((this.rpm - 2000) / 2000, 0, 1);
    this.boost += (wanted - this.boost) * (1 - Math.exp(-dt / (wanted > this.boost ? lag : 0.12)));
    const breath = 1 - turbo * (1 - this.boost);
    const pull = shifting ? 0 : throttle * breath * torqueShare(curve, Math.max(wheelRpm, launchRpm));
    brakeOut.torque = shifting ? 0 : (1 - throttle) * cfg.engineBrake * Math.abs(ratio) * clamp(wheelRpm / 3000, 0, 1.3);
    return pull * cfg.engineTorque * ratio;
  }

  private shift(dir: number) {
    this.gear += dir;
    this.shiftTimer = SHIFT_TIME;
    this.sinceShift = 0;
  }
}
