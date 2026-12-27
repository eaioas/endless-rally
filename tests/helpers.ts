import { Vector3 } from 'three';
import { Car, type CarInput, type Ground } from '../src/physics/car';
import { SURFACES, type Surface, type SurfaceName } from '../src/physics/surfaces';

export const DT = 1 / 120;
export const IDLE: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

/** Endless flat test pad, optionally tilted along Z. */
export function pad(name: SurfaceName, slope = 0): Ground {
  return {
    height: (_x, z) => z * slope,
    normal: (_x, _z, out: Vector3) => out.set(0, 1, -slope).normalize(),
    surface: (_x, _z, out: Surface) => Object.assign(out, SURFACES[name]),
    bump: () => 0,
    obstacles: () => [],
  };
}

export function carOn(name: SurfaceName, slope = 0): Car {
  const car = new Car(pad(name, slope));
  car.place(0, 0, 0);
  run(car, 1, IDLE);
  return car;
}

export function run(car: Car, seconds: number, input: Partial<CarInput>, each?: (t: number) => boolean | void): number {
  const full = { ...IDLE, ...input };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    car.step(DT, full);
    if (each?.((i + 1) * DT)) return (i + 1) * DT;
  }
  return seconds;
}

export const kmh = (car: Car) => car.velocity.length() * 3.6;

export function finite(car: Car): boolean {
  return [...car.position, ...car.velocity, ...car.spin, ...car.rotation].every(Number.isFinite);
}
