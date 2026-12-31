import { describe, expect, it } from 'vitest';
import { clamp } from '../src/core/rng';
import { Autopilot } from '../src/modes/autopilot';
import { Company, TRAIN_LENGTH, VEHICLES, isColumn } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import type { Deed, DeedKind } from '../src/world/deeds';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const FRAME = DT * 2;
const spot = newSample();

/** Drives towards the first event of a kind. steer = what a player who wants to hit somebody aims at, metres to the left of the road's middle. */
function meet(seed: number, kind: DeedKind, kmh: number, from: number, seconds: number, each: (company: Company, car: Car, s: number) => void, aim?: (company: Company, s: number) => number | null, fits: (deed: Deed, seed: number) => boolean = () => true) {
  const world = new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
  const { deeds, road } = world.terrain;
  // Herds and trains are rare: the first one may be far away.
  const wanted = (d: Deed) => d.kind === kind && fits(d, seed);
  for (let to = 24_000; !deeds!.list.some(wanted); to += 24_000) deeds!.ensure(to);
  const deed = deeds!.list.find(wanted)!;
  let start = deed.from - from;
  // Nobody can be thrown into a hairpin at full speed: back to a calmer place.
  const tight = (at: number) => Array.from({ length: 45 }, (_, i) => Math.abs(road.at(road.curvature, at + i * 2))).some((k) => k > 1 / 80);
  while (kmh > 90 && start > 60 && tight(start)) start -= 10;
  const car = new Car(world, CARS[0].config, CARS[0].engine);
  const h = road.at(road.heading, start);
  car.place(road.at(road.x, start), road.at(road.z, start), h);
  car.velocity.set(Math.sin(h), 0, Math.cos(h)).multiplyScalar(kmh / 3.6);
  for (const w of car.wheels) w.omega = kmh / 3.6 / 0.32;
  const pilot = new Autopilot();
  const company = new Company(world);
  let s = start;
  for (let i = 0; i < seconds / DT; i++) {
    if (i % 4 === 0) s = world.progress(car.position.x, car.position.z);
    const own = pilot.update(car, world);
    const input = { ...own, throttle: car.speed * 3.6 < kmh ? own.throttle : 0, brake: Math.max(own.brake, car.speed * 3.6 > kmh + 10 ? 0.4 : 0) };
    const goal = aim?.(company, s) ?? null;
    if (goal !== null) {
      const u = world.locate(car.position.x, car.position.z, spot).u;
      const turn = car.heading - road.at(road.heading, s + 4);
      input.steer = clamp((goal - u) * 0.35 - Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2, -1, 1);
    }
    car.step(DT, input);
    if (i % 2) company.update(FRAME, car, s);
    if (i % 2) each(company, car, s);
  }
  return { company, world, deed };
}

describe('попутные машины', () => {
  it('едут не спеша, уступают дорогу и в конце встают на обочине', () => {
    for (const seed of [1, 2, 3]) {
      let seen = 0;
      let yielded = false;
      const { company } = meet(seed, 'traffic', 75, 330, 85, (c) => {
        seen = Math.max(seen, c.vehicles.length);
        for (const v of c.vehicles) {
          expect(v.v).toBeLessThan(VEHICLES[v.kind].speed + 14);
          yielded ||= v.yields;
        }
      });
      expect(seen).toBeGreaterThan(0);
      expect(yielded).toBe(true);
      expect(company.honks).toBeGreaterThan(0);
    }
  });

  it('врезаться в них нельзя, даже если целиться', () => {
    for (const seed of [1, 2, 4]) {
      let closest = Infinity;
      meet(
        seed, 'traffic', 105, 260, 75,
        (c, car, s) => {
          const u = c.vehicles.length ? spotU(c, car) : 0;
          for (const v of c.vehicles) {
            const spec = VEHICLES[v.kind];
            const along = Math.abs(v.s - s) - spec.length / 2 - 2;
            const across = Math.abs(v.u - u) - spec.half - 0.87;
            closest = Math.min(closest, Math.max(along, across));
          }
        },
        (c, s) => c.vehicles.filter((v) => v.s > s - 3 && v.s < s + 45).sort((a, b) => a.s - b.s)[0]?.u ?? null,
      );
      expect(closest).toBeLessThan(12);
      expect(closest).toBeGreaterThan(-0.35);
    }
  });
});

const column = (d: Deed, seed: number) => isColumn(seed, d.id);

describe('колонна грузовиков', () => {
  it.each([[60], [90], [120]])('её можно обогнать целиком на %i км/ч и ни в кого не врезаться', (kmh) => {
    for (const seed of [1, 2, 3]) {
      let closest = Infinity;
      let passed = false;
      let widest = 0;
      let narrowest = Infinity;
      const tones = new Set<number>();
      const { company } = meet(
        seed, 'traffic', kmh, 300, 110,
        (c, car, s) => {
          const lorries = c.vehicles.filter((v) => v.kind === 'lorry');
          if (!lorries.length) return;
          if (c.honks) tones.add(c.tone);
          passed ||= lorries.every((v) => v.s < s - 8);
          const u = spotU(c, car);
          for (const [i, v] of lorries.entries()) {
            closest = Math.min(closest, Math.max(Math.abs(v.s - s) - VEHICLES.lorry.length / 2 - 2, Math.abs(v.u - u) - VEHICLES.lorry.half - 0.87));
            const ahead = lorries[i - 1];
            // Gaps on the move, before anybody has reached the lay-by.
            if (ahead && ahead.v > 9 && v.v > 9 && ahead.end - ahead.s > 40) {
              widest = Math.max(widest, ahead.s - v.s - VEHICLES.lorry.length);
              narrowest = Math.min(narrowest, ahead.s - v.s - VEHICLES.lorry.length);
            }
          }
        },
        undefined, column,
      );
      expect(passed).toBe(true);
      expect(closest).toBeGreaterThan(-0.35);
      expect(narrowest).toBeGreaterThan(22);
      expect(widest).toBeLessThan(38);
      expect(company.honks).toBeGreaterThanOrEqual(5);
      expect(tones.size).toBeGreaterThan(2);
    }
  });

  it('врезаться нельзя, даже если целиться', () => {
    for (const seed of [1, 2, 4]) {
      let closest = Infinity;
      meet(
        seed, 'traffic', 105, 260, 75,
        (c, car, s) => {
          const u = c.vehicles.length ? spotU(c, car) : 0;
          for (const v of c.vehicles) closest = Math.min(closest, Math.max(Math.abs(v.s - s) - VEHICLES[v.kind].length / 2 - 2, Math.abs(v.u - u) - VEHICLES[v.kind].half - 0.87));
        },
        (c, s) => c.vehicles.filter((v) => v.s > s - 3 && v.s < s + 45).sort((a, b) => a.s - b.s)[0]?.u ?? null,
        column,
      );
      expect(closest).toBeLessThan(12);
      expect(closest).toBeGreaterThan(-0.35);
    }
  });

  it('встаёт в конце друг за другом, не на мосту', () => {
    for (const seed of [1, 2, 3, 5]) {
      let company!: Company;
      let deed!: Deed;
      let world!: World;
      ({ company, deed, world } = meet(seed, 'traffic', 0, 200, 140, () => {}, undefined, column));
      const list = company.vehicles.filter((v) => v.deed === deed);
      expect(list.length).toBeGreaterThanOrEqual(5);
      for (const [i, v] of list.entries()) {
        expect(v.v).toBeLessThan(0.5);
        expect(v.s).toBeLessThanOrEqual(deed.to);
        expect(world.terrain.crossings?.busy(v.s - 4, v.s + 4) ?? false).toBe(false);
        if (i) expect(list[i - 1].s - v.s).toBeGreaterThan(VEHICLES.lorry.length + 3);
      }
    }
  });
});

function spotU(c: Company, car: Car): number {
  return (c as unknown as { world: World }).world.locate(car.position.x, car.position.z, spot).u;
}

describe('стадо', () => {
  it.each([[30], [80], [120]])('переходит дорогу и не попадает под машину на %i км/ч', (kmh) => {
    for (const seed of [1, 2, 3, 5]) {
      let onRoad = 0;
      let inside = 0;
      const { company } = meet(seed, 'herd', kmh, 260, 45, (c, car) => {
        if (!c.herd) return;
        const h = car.heading;
        let n = 0;
        for (const b of c.herd.beasts) {
          const px = b.x - car.position.x;
          const pz = b.z - car.position.z;
          if (Math.abs(px * Math.sin(h) + pz * Math.cos(h)) < 2.2 && Math.abs(px * Math.cos(h) - pz * Math.sin(h)) < 1.2) inside++;
          const g = (c as unknown as { world: World }).world.locate(b.x, b.z, spot);
          if (g.d < g.halfWidth) n++;
          expect(Number.isFinite(b.x + b.z)).toBe(true);
        }
        onRoad = Math.max(onRoad, n);
      });
      expect(onRoad).toBeGreaterThan(2);
      expect(inside).toBe(0);
      if (company.herd && kmh === 30) expect(company.herd.beasts.filter((b) => b.left > 3).length).toBeLessThan(company.herd.beasts.length);
    }
  });
});

describe('поезд', () => {
  it('идёт рядом с дорогой, из тоннеля в тоннель, и с ним можно соревноваться', () => {
    for (const seed of [1, 2, 3]) {
      let started = false;
      let gap = 0;
      const { company, deed, world } = meet(seed, 'train', 82, 40, 50, (c, _car, s) => {
        const t = c.train;
        if (!t?.running) return;
        started = true;
        if (s < t.deed.to) gap = Math.max(gap, Math.abs(t.nose - ((s - t.deed.from) / (t.deed.to - t.deed.from)) * t.rail.length));
      });
      expect(started).toBe(true);
      expect(gap).toBeLessThan(160);
      expect(company.train === null || company.train.nose > 100).toBe(true);
      expect(TRAIN_LENGTH).toBeLessThan(deed.rail!.length / 3);
      // The track keeps away from the road and has no steps.
      const { rail } = deed;
      for (let m = 0; m < rail!.length; m += 4) {
        const g = world.locate(rail!.at(rail!.x, m), rail!.at(rail!.z, m), spot);
        expect(g.d).toBeGreaterThan(16);
        expect(Math.abs(g.y + 0.4 - rail!.at(rail!.y, m))).toBeLessThan(0.3);
        expect(Math.abs(rail!.at(rail!.y, m + 4) - rail!.at(rail!.y, m)) / 4).toBeLessThan(0.1);
      }
    }
  });
});
