import { clamp } from '../core/rng';
import type { Car, CarInput } from '../physics/car';
import { ROAD_STEP } from '../world/road';
import type { World } from '../world/world';

/** Follows the road by looking ahead. Used by the tests and as a demo (P key). */
export class Autopilot {
  /** 1 = brisk, lower = more careful. */
  pace = 0.75;
  readonly input: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

  update(car: Car, world: World): CarInput {
    const road = world.terrain.road;
    const s = world.progress(car.position.x, car.position.z);
    const v = Math.max(0, car.speed);

    const aim = s + 7 + v * 0.42;
    const dx = road.at(road.x, aim) - car.position.x;
    const dz = road.at(road.z, aim) - car.position.z;
    let error = Math.atan2(dx, dz) - car.heading;
    error = Math.atan2(Math.sin(error), Math.cos(error));

    // Fastest speed now that still allows slowing for every corner ahead.
    // Under the wheels and ahead: ice after a corner must not come as a surprise.
    const here = car.grounded ? car.wheels[0].surface.mu + 0.1 : 1;
    let target = 46;
    for (let a = 0; a < 170; a += ROAD_STEP * 2) {
      const k = Math.abs(road.at(road.curvature, s + a));
      const grip = Math.min(here, world.gripAhead(s + a)) * car.config.gravity * 0.82 * this.pace;
      const corner = Math.sqrt((grip * 0.72) / Math.max(k, 0.0008));
      target = Math.min(target, Math.sqrt(corner * corner + 2 * grip * 0.55 * a));
    }

    const out = this.input;
    out.steer = clamp(error * 2.6 - car.spin.y * 0.12, -1, 1);
    const diff = target - v;
    out.throttle = clamp(diff * 0.5, 0, 1) * (Math.abs(error) > 0.7 ? 0.45 : 1);
    out.brake = diff < -1 ? clamp(-diff * 0.3, 0, 1) : 0;
    out.handbrake = 0;
    return out;
  }
}
