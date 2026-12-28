import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/rng';
import { withAssists, withDrift, type AssistLevel, type DriftStyle } from '../src/physics/assists';
import { Car } from '../src/physics/car';
import type { SurfaceName } from '../src/physics/surfaces';
import { World } from '../src/world/world';
import { DT, carOn, finite, kmh, run } from './helpers';

function timeTo(target: number, name: SurfaceName): number {
  const car = carOn(name);
  return run(car, 40, { throttle: 1 }, () => kmh(car) >= target);
}

function brakingDistance(name: SurfaceName): number {
  const car = carOn(name);
  car.velocity.set(0, 0, 100 / 3.6);
  for (const w of car.wheels) w.omega = 100 / 3.6 / car.config.wheelRadius;
  const start = car.position.z;
  run(car, 40, { brake: 1 }, () => car.speed < 0.3);
  return car.position.z - start;
}

describe('стоянка', () => {
  it('машина стоит без дрожи', () => {
    const car = carOn('gravel');
    const y = car.position.y;
    let moved = 0;
    run(car, 5, {}, () => {
      moved = Math.max(moved, Math.abs(car.position.y - y), Math.abs(car.position.x), Math.abs(car.velocity.y));
    });
    expect(moved).toBeLessThan(0.002);
  });

  it('не сползает со склона', () => {
    const car = carOn('gravel', 0.1);
    const z = car.position.z;
    run(car, 5, {});
    expect(Math.abs(car.position.z - z)).toBeLessThan(0.05);
  });
});

describe('разгон и торможение', () => {
  it('разгон до 100 км/ч по гравию за 2,8–4 секунды', () => {
    const t = timeTo(100, 'gravel');
    expect(t).toBeGreaterThan(2.8);
    expect(t).toBeLessThan(4);
  });

  it('максимальная скорость 190–225 км/ч', () => {
    const car = carOn('gravel');
    run(car, 45, { throttle: 1 });
    expect(kmh(car)).toBeGreaterThan(190);
    expect(kmh(car)).toBeLessThan(225);
  });

  it('тормозной путь: гравий < снег < лёд', () => {
    const gravel = brakingDistance('gravel');
    const snow = brakingDistance('snow');
    const ice = brakingDistance('ice');
    expect(gravel).toBeLessThan(snow * 0.75);
    expect(snow).toBeLessThan(ice * 0.75);
  });

  it('тормоз после остановки включает задний ход', () => {
    const car = carOn('gravel');
    run(car, 2, { brake: 1 });
    expect(car.speed).toBeLessThan(-2);
    run(car, 3, { throttle: 1 });
    expect(car.speed).toBeGreaterThan(2);
  });
});

describe('повороты и занос', () => {
  it('руль влево поворачивает влево, вправо — вправо', () => {
    for (const steer of [1, -1]) {
      const car = carOn('gravel');
      run(car, 3, { throttle: 0.4, steer });
      expect(Math.sign(car.position.x)).toBe(steer);
    }
  });

  it('ручник разворачивает машину', () => {
    const car = carOn('gravel');
    run(car, 3, { throttle: 1 });
    const before = car.heading;
    run(car, 0.9, { steer: 1, handbrake: 1 });
    expect(car.heading - before).toBeGreaterThan(0.6);
  });

  it('на гравии с полным газом и рулём машина идёт боком, но под контролем', () => {
    const car = carOn('gravel');
    run(car, 2, { throttle: 1 });
    let peak = 0;
    run(car, 2.5, { throttle: 1, steer: 1 }, () => {
      peak = Math.max(peak, Math.abs(car.drift));
    });
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThan(0.8);
  });

  /** Slides to the left after a pull on the handbrake; the angle is positive while the nose points into the corner. */
  const sliding = (style: DriftStyle = 'obedient') => {
    const car = carOn('gravel');
    Object.assign(car.config, withDrift(car.config, style));
    run(car, 2, { throttle: 1 });
    run(car, 0.6, { steer: 1, handbrake: 1 });
    run(car, 0.3, { throttle: 1 });
    return car;
  };
  const angle = (car: Car) => -car.drift;

  it('ручник срывает в занос, газ его держит, а сброс газа выпрямляет', () => {
    const car = sliding();
    expect(angle(car)).toBeGreaterThan(0.4);
    run(car, 1, { throttle: 1 });
    expect(angle(car)).toBeGreaterThan(0.3);
    const straight = run(car, 3, {}, () => Math.abs(car.drift) < 0.05 && Math.abs(car.spin.y) < 0.1);
    expect(straight).toBeLessThan(1.2);
  });

  it('в заносе руль меняет угол и траекторию', () => {
    const [into, none, out] = [1, 0, -0.5].map((steer) => {
      const car = sliding();
      run(car, 0.5, { throttle: 1, steer });
      return { angle: angle(car), path: Math.atan2(car.velocity.x, car.velocity.z) };
    });
    expect(into.angle).toBeGreaterThan(none.angle + 0.1);
    expect(none.angle).toBeGreaterThan(out.angle + 0.1);
    expect(into.path).toBeGreaterThan(none.path);
    expect(none.path).toBeGreaterThan(out.path);
  });

  it('с рулём до упора занос не переходит в разворот, угол зависит от настройки', () => {
    const [calm, obedient, wide] = (['calm', 'obedient', 'wide'] as const).map((style) => {
      const car = sliding(style);
      let peak = 0;
      run(car, 2, { throttle: 1, steer: 1 }, () => {
        peak = Math.max(peak, Math.abs(car.drift));
      });
      return peak;
    });
    expect(calm).toBeLessThan(obedient);
    expect(obedient).toBeLessThan(wide);
    expect(wide).toBeLessThan(1.2);
  });

  it('руль навстречу ловит занос и не бросает машину в другую сторону', () => {
    const car = sliding();
    const t = run(car, 3, { throttle: 1, steer: -1 }, () => angle(car) < 0.05);
    expect(t).toBeLessThan(1.2);
    run(car, 0.2, { throttle: 1 });
    expect(Math.abs(car.drift)).toBeLessThan(0.25);
  });

  it('в обычном повороте колёса не подруливают сами', () => {
    const car = carOn('gravel');
    run(car, 2, { throttle: 1 });
    run(car, 0.35, { throttle: 0.6, steer: 1 });
    let alone = 0;
    run(car, 2, { throttle: 0.6 }, (t) => {
      if (t > 0.2) alone = Math.max(alone, Math.abs(car.steer));
    });
    expect(alone).toBeLessThan(0.005);
    expect(Math.abs(car.spin.y)).toBeLessThan(0.02);
  });

  it('кузов заметно кренится в повороте и клюёт при торможении', () => {
    const car = carOn('gravel');
    run(car, 2.5, { throttle: 1 });
    let lean = 0;
    run(car, 1.5, { throttle: 0.7, steer: 1 }, () => {
      lean = Math.max(lean, car.wheels[1].compression - car.wheels[0].compression);
    });
    expect(lean).toBeGreaterThan(0.07);
    let dive = 0;
    run(car, 1, { brake: 1 }, () => {
      dive = Math.min(dive, car.forwardAxis.y);
    });
    expect(dive).toBeLessThan(-0.04);
  });

  it('резкие повороты на ровной земле не переворачивают машину', () => {
    const car = carOn('dirt');
    run(car, 5, { throttle: 1 });
    let upright = 1;
    for (let i = 0; i < 6; i++) {
      run(car, 0.6, { throttle: 0.6, steer: i % 2 ? 1 : -1 }, () => {
        upright = Math.min(upright, car.upright);
      });
    }
    expect(upright).toBeGreaterThan(0.9);
  });
});

describe('устойчивость расчёта', () => {
  // 10 minutes in total, split across worlds so no single run hides a rare blow-up.
  it.each([11, 12, 13, 14, 15])('2 минуты случайного управления, мир %i', (seed) => {
    const world = new World(seed);
    const road = world.terrain.road;
    const car = new Car(world);
    car.place(road.at(road.x, 40), road.at(road.z, 40), road.at(road.heading, 40));
    const rng = mulberry32(seed);
    const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    let top = 0;
    let lowest = Infinity;
    for (let i = 0; i < 120 / DT; i++) {
      if (i % 40 === 0) {
        input.throttle = rng() < 0.75 ? rng() : 0;
        input.brake = rng() < 0.2 ? rng() : 0;
        input.steer = rng() * 2 - 1;
        input.handbrake = rng() < 0.1 ? 1 : 0;
      }
      car.step(DT, input);
      top = Math.max(top, car.velocity.length());
      if (i % 20 === 0) {
        expect(finite(car)).toBe(true);
        lowest = Math.min(lowest, car.position.y - world.height(car.position.x, car.position.z));
      }
    }
    expect(top).toBeLessThan(75);
    expect(lowest).toBeGreaterThan(-0.6);
  });
});

describe('сила помощников', () => {
  it('легко — меньше снос, без помощи занос труднее успокоить', () => {
    const slide = (level: AssistLevel) => {
      const car = carOn('gravel');
      Object.assign(car.config, withAssists(car.config, level));
      run(car, 2.4, { throttle: 1 });
      let peak = 0;
      run(car, 1.6, { steer: 1 }, () => {
        peak = Math.max(peak, Math.abs(car.drift));
      });
      return { peak, calm: run(car, 6, {}, () => Math.abs(car.drift) < 0.05 && Math.abs(car.spin.y) < 0.1) };
    };
    const [easy, normal, off] = (['easy', 'normal', 'off'] as const).map(slide);
    expect(easy.peak).toBeLessThan(normal.peak);
    expect(normal.calm).toBeLessThan(off.calm);
  });
});
