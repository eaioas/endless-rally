import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import type { Season } from '../src/world/climate';
import { World } from '../src/world/world';
import { DT, finite } from './helpers';

// Apart from cars.test.ts: files run side by side, and these drives are long.
describe.each(CARS)('$name', (spec) => {
  it.each(['summer', 'winter', 'spring'] as Season[])('автопилот проезжает 3 км, %s', (season) => {
    const world = new World(31, { season, weather: 'auto' });
    const road = world.terrain.road;
    const car = new Car(world, { ...spec.config }, spec.engine);
    const pilot = new Autopilot();
    car.place(road.at(road.x, 40), road.at(road.z, 40), road.at(road.heading, 40));
    let s = 40;
    let still = 0;
    for (let i = 0; s < 3000 && i < 300 / DT; i++) {
      if (i % 4 === 0) pilot.update(car, world);
      car.step(DT, pilot.input);
      if (i % 12 === 0) {
        s = world.progress(car.position.x, car.position.z);
        still = car.velocity.length() < 1.5 ? still + 12 * DT : 0;
        expect(still).toBeLessThan(5);
      }
    }
    expect(finite(car)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(3000);
  });
});
