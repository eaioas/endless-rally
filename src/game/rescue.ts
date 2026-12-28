import type { Car } from '../physics/car';

/** Notices when the player cannot drive on: the car lies on its roof or has gone under water. */
export class Rescue {
  private flipped = 0;
  private sunk = 0;

  clear() {
    this.flipped = 0;
    this.sunk = 0;
  }

  /** Returns what happened once it is time to put the car back on the road. */
  step(dt: number, car: Car): 'flipped' | 'sunk' | null {
    this.sunk = car.depth > 1.1 ? this.sunk + dt : 0;
    if (this.sunk > 0.7) return 'sunk';
    this.flipped = car.upright < 0.35 && car.velocity.lengthSq() < 6 ? this.flipped + dt : 0;
    return this.flipped > 1.8 ? 'flipped' : null;
  }
}
