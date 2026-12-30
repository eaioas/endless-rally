import { describe, expect, it } from 'vitest';
import { Car, type CarInput } from '../src/physics/car';
import { DEFAULT_CAR } from '../src/physics/carConfig';
import { CARS, CAR_GROUPS } from '../src/physics/cars';
import { kmh, pad, run } from './helpers';

const make = (spec: (typeof CARS)[number], surface: 'gravel' | 'snow' | 'asphalt') => {
  const car = new Car(pad(surface), { ...spec.config }, spec.engine);
  car.place(0, 0, 0);
  run(car, 1, {});
  return car;
};

it('езда первой машины та, что согласована с игроком', () => {
  expect(CARS[0].id).toBe('spark');
  expect(CARS[0].config).toBe(DEFAULT_CAR);
  const { mass, engineTorque, gravity, turnAngle } = DEFAULT_CAR;
  expect({ mass, engineTorque, gravity, turnAngle }).toEqual({ mass: 1220, engineTorque: 430, gravity: 12, turnAngle: 0.3 });
});

it('в гараже каждая машина стоит в одной группе, имена свои, описания помещаются', () => {
  const shown = CAR_GROUPS.flatMap((g) => g.cars);
  expect([...shown].sort()).toEqual(CARS.map((c) => c.id).sort());
  // Whoever opens the garage for the first time sees the car to begin with at the top.
  expect(shown[0]).toBe(CARS[0].id);
  expect(new Set(CARS.map((c) => c.name)).size).toBe(CARS.length);
  const makes = /Lancia|Audi|Peugeot|\bMG\b|Subaru|Mitsubishi|Toyota|Hyundai|Ford|Cooper|Lada|Porsche/i;
  for (const c of CARS) {
    expect(c.name).not.toMatch(makes);
    expect(c.name.length).toBeLessThanOrEqual(24);
    expect(`${c.layout}. ${c.about}`.length).toBeLessThanOrEqual(160);
  }
});

/** Arrives at a speed, holds full lock and reports how the car turned. */
function corner(spec: (typeof CARS)[number], speed: number, input: Partial<CarInput>, surface: 'gravel' | 'snow' = 'gravel') {
  const car = make(spec, surface);
  car.velocity.set(0, 0, speed / 3.6);
  for (const w of car.wheels) w.omega = speed / 3.6 / car.config.wheelRadius;
  let t20 = 9;
  let t90 = 9;
  let slide = 0;
  run(car, 3.5, { ...input, steer: 1 }, (t) => {
    slide = Math.max(slide, Math.abs(car.drift));
    if (t20 === 9 && car.heading > 0.35) t20 = t;
    if (car.heading > Math.PI / 2) t90 = t;
    return t90 < 9 || car.speed < 1.5;
  });
  return { car, t20, t90, slide };
}

describe.each(CARS)('$name', (spec) => {
  it('стоит спокойно, быстро разгоняется и держит прямую даже на снегу', () => {
    const still = make(spec, 'gravel');
    const y = still.position.y;
    run(still, 2, {});
    expect(Math.abs(still.position.y - y)).toBeLessThan(0.003);
    const time = run(still, 20, { throttle: 1 }, () => kmh(still) > 100);
    expect(time).toBeGreaterThan(2.5);
    // The small old one is slower on a straight, but nobody should have to wait.
    expect(time).toBeLessThan(spec.id === 'mini' ? 5.5 : 4.6);

    const snow = make(spec, 'snow');
    let drift = 0;
    run(snow, 20, { throttle: 1 }, () => {
      drift = Math.max(drift, Math.abs(snow.drift));
    });
    expect(drift).toBeLessThan(0.05);
    expect(kmh(snow)).toBeGreaterThan(spec.id === 'mini' ? 140 : 150);
  });

  it('сразу отвечает на руль и заходит в поворот на небольшой скорости', () => {
    const coast = corner(spec, 50, {});
    expect(coast.t20).toBeLessThan(0.42);
    expect(coast.t90).toBeLessThan(1.4);
    expect(corner(spec, 50, { throttle: 0.4 }).t90).toBeLessThan(1.9);
    expect(corner(spec, 50, { throttle: 1 }).t90).toBeLessThan(2.6);
    expect(corner(spec, 80, {}).t90).toBeLessThan(2.6);
  });

  it('сброс газа и тормоз доворачивают машину, а не выпрямляют её', () => {
    const gas = corner(spec, 80, { throttle: 1 });
    const lift = corner(spec, 80, {});
    const brake = corner(spec, 80, { brake: 0.5 });
    expect(lift.t20).toBeLessThan(gas.t20);
    expect(brake.t20).toBeLessThanOrEqual(lift.t20 + 0.01);
    expect(brake.car.heading).toBeGreaterThan(1);
  });

  it('снос красивый, но не разворот, и быстро успокаивается', () => {
    const { car, slide } = corner(spec, 80, {});
    expect(slide).toBeGreaterThan(0.3);
    expect(slide).toBeLessThan(0.95);
    const calm = run(car, 4, { throttle: 0.5 }, () => Math.abs(car.drift) < 0.06 && Math.abs(car.spin.y) < 0.12);
    expect(calm).toBeLessThan(1.4);
  });

  it('на асфальте не опрокидывается, как ни крути руль', () => {
    const car = make(spec, 'asphalt');
    car.velocity.set(0, 0, 25);
    for (const w of car.wheels) w.omega = 25 / car.config.wheelRadius;
    let upright = 1;
    for (const steer of [1, -1, 1]) run(car, 1.2, { throttle: 1, steer }, () => {
      upright = Math.min(upright, car.upright);
    });
    expect(upright).toBeGreaterThan(0.95);
  });

  it('после заноса ручником ловится и не переворачивается', () => {
    const car = make(spec, 'gravel');
    run(car, 2, { throttle: 1 });
    let upright = 1;
    run(car, 0.6, { steer: 1, handbrake: 1 }, () => {
      upright = Math.min(upright, car.upright);
    });
    const caught = run(car, 4, { throttle: 0.4 }, () => Math.abs(car.drift) < 0.05 && Math.abs(car.spin.y) < 0.1);
    expect(caught).toBeLessThan(2);
    expect(upright).toBeGreaterThan(0.9);
  });
});
