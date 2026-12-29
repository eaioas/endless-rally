import type { Car } from '../physics/car';

/** Notices when the player cannot drive on: the car lies on its roof, has gone under water or has fallen into a gorge. */
export class Rescue {
  private flipped = 0;
  private sunk = 0;
  private fallen = 0;
  /** Where the car was a moment ago: it sinks only slowly, so a fall leaves it far above. */
  private high = -Infinity;

  clear() {
    this.flipped = 0;
    this.sunk = 0;
    this.fallen = 0;
    this.high = -Infinity;
  }

  /** gorge = the car is between the walls of one. Returns what happened once it is time to put the car back on the road. */
  step(dt: number, car: Car, gorge = false): 'flipped' | 'sunk' | 'fallen' | null {
    this.high = Math.max(car.position.y, this.high - 2.5 * dt);
    this.fallen = gorge && (this.fallen > 0 || this.high - car.position.y > 9) ? this.fallen + dt : 0;
    if (this.fallen > 1.6) return 'fallen';
    this.sunk = car.depth > 1.1 ? this.sunk + dt : 0;
    if (this.sunk > 0.7) return 'sunk';
    this.flipped = car.upright < 0.35 && car.velocity.lengthSq() < 6 ? this.flipped + dt : 0;
    return this.flipped > 1.8 ? 'flipped' : null;
  }
}
