import { expect, it } from 'vitest';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { World } from '../src/world/world';
import { DT, finite } from './helpers';

it.each([21, 22, 23])('автопилот проезжает 20 км через все сезоны и не застревает, seed %i', (seed) => {
  const world = new World(seed);
  const road = world.terrain.road;
  const car = new Car(world);
  const pilot = new Autopilot();
  car.place(road.at(road.x, 40), road.at(road.z, 40), road.at(road.heading, 40));
  let s = 40;
  let time = 0;
  let still = 0;
  let resets = 0;
  let step = 0;
  while (s < 20_000 && time < 1800) {
    if (step % 4 === 0) pilot.update(car, world);
    car.step(DT, pilot.input);
    time += DT;
    if (step++ % 12 === 0) {
      s = world.progress(car.position.x, car.position.z);
      still = car.velocity.length() < 1.5 ? still + 12 * DT : 0;
      if (still > 4 || car.upright < 0.2) {
        resets++;
        still = 0;
        car.place(road.at(road.x, s + 5), road.at(road.z, s + 5), road.at(road.heading, s + 5));
      }
      if (step % 1200 === 1) world.prune(car.position.x, car.position.z, 400);
    }
  }
  expect(finite(car)).toBe(true);
  expect(s).toBeGreaterThanOrEqual(20_000);
  expect(resets).toBeLessThanOrEqual(1);
  expect(((s / time) * 3.6)).toBeGreaterThan(60);
}, 30_000);
