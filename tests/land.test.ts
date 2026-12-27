import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/modes/autopilot';
import { PaceNotes } from '../src/modes/paceNotes';
import { Car } from '../src/physics/car';
import { Life } from '../src/render/life';
import { lakeShare, type Ford, type Lake } from '../src/world/land';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const collect = (world: World, to: number) => {
  const { land } = world.terrain;
  const lakes = new Set<Lake>();
  const fords = new Set<Ford>();
  for (let s = 0; s < to; s += 200) {
    for (const l of land.lakesNear(s)) lakes.add(l);
    for (const f of land.fordsNear(s)) fords.add(f);
  }
  return { lakes: [...lakes], fords: [...fords] };
};

describe('озёра и речки', () => {
  it.each([1, 2, 3])('озёра не заливают дорогу, seed %i', (seed) => {
    const world = new World(seed, { season: 'summer', weather: 'clear' });
    const { road } = world.terrain;
    const { lakes, fords } = collect(world, 30_000);
    expect(lakes.length).toBeGreaterThan(8);
    expect(fords.length).toBeGreaterThan(4);
    for (const l of lakes) {
      const near = road.indexAtZ(l.z);
      for (let i = Math.max(0, near - 250); i < near + 250; i++) {
        expect(lakeShare(l, road.x[i], road.z[i])).toBeGreaterThan(1.05);
      }
      expect(world.water(l.x, l.z)).toBeCloseTo(l.level, 5);
      expect(world.height(l.x, l.z)).toBeLessThan(l.level - 1.5);
    }
  });

  it('вода на дороге бывает только у бродов, и она мелкая', () => {
    const world = new World(4, { season: 'summer', weather: 'clear' });
    const { road } = world.terrain;
    const { fords } = collect(world, 20_000);
    const g = newSample();
    let wet = 0;
    for (let i = 20; i < 10_000; i++) {
      world.locate(road.x[i], road.z[i], g);
      const depth = g.water - g.y;
      if (depth <= 0) continue;
      wet++;
      expect(depth).toBeLessThan(0.55);
      expect(fords.some((f) => Math.abs(f.s - i * 2) < 16)).toBe(true);
    }
    expect(wet).toBeGreaterThan(5);
  });

  it('замёрзший брод проезжается без ступенек', () => {
    for (const seed of [21, 22, 23]) {
      const world = new World(seed, { season: 'winter', weather: 'clear' });
      const { road } = world.terrain;
      for (const f of collect(world, 25_000).fords) {
        let before = NaN;
        for (let s = f.s - 14; s < f.s + 14; s += 0.1) {
          const y = world.height(road.at(road.x, s), road.at(road.z, s));
          if (!Number.isNaN(before)) expect(Math.abs(y - before)).toBeLessThan(0.04);
          before = y;
        }
      }
    }
  });

  it('зимой лёд держит машину, летом вода её тормозит', () => {
    const winter = new World(1, { season: 'winter', weather: 'clear' });
    const summer = new World(1, { season: 'summer', weather: 'clear' });
    const lake = collect(winter, 20_000).lakes[0];
    const drive = (world: World) => {
      const car = new Car(world);
      car.place(lake.x, lake.z, 0);
      car.velocity.set(0, 0, 12);
      for (let i = 0; i < 120; i++) car.step(DT, { throttle: 0, brake: 0, steer: 0, handbrake: 0 });
      return car;
    };
    const onIce = drive(winter);
    expect(onIce.position.y).toBeGreaterThan(lake.level);
    expect(onIce.depth).toBe(0);
    const inWater = drive(summer);
    expect(inWater.depth).toBeGreaterThan(0.5);
    expect(inWater.velocity.length()).toBeLessThan(onIce.velocity.length() * 0.5);
  });
});

describe('стрелки', () => {
  it('показывают подъёмы, спуски и броды там, где они есть', () => {
    const world = new World(4, { season: 'summer', weather: 'clear' });
    const { road, land } = world.terrain;
    const notes = new PaceNotes(road, 40, land);
    notes.scanTo(20_000);
    const hills = notes.notes.filter((n) => n.kind === 'climb' || n.kind === 'descent');
    expect(hills.length).toBeGreaterThan(20);
    for (const n of hills) {
      const rise = road.at(road.y, n.end) - road.at(road.y, n.s);
      expect(Math.sign(rise)).toBe(n.kind === 'climb' ? 1 : -1);
      expect(n.slope).toBeGreaterThanOrEqual(5);
    }
    const fords = collect(world, 19_500).fords.filter((f) => f.s > 60 && f.s < 19_500);
    expect(notes.notes.filter((n) => n.kind === 'ford').length).toBeGreaterThanOrEqual(fords.length);
    expect(notes.upcoming(5000, 30).length).toBeLessThanOrEqual(4);
  });
});

describe('живые существа', () => {
  it.each([51, 52, 53])('никого нельзя сбить, seed %i', (seed) => {
    const world = new World(seed, { season: 'summer', weather: 'clear' }, true);
    const { road } = world.terrain;
    const car = new Car(world);
    const pilot = new Autopilot();
    pilot.pace = 0.95;
    const life = new Life(world);
    car.place(road.at(road.x, 40), road.at(road.z, 40), road.at(road.heading, 40));
    let closest = Infinity;
    let seen = 0;
    let s = 40;
    for (let i = 0; s < 6000 && i < 400 / DT; i++) {
      if (i % 4 === 0) pilot.update(car, world);
      car.step(DT, pilot.input);
      if (i % 2 === 0) {
        life.update(DT * 2, car, 0, 0);
        const f = car.forwardAxis;
        for (const a of life.cast) {
          const dx = a.x - car.position.x;
          const dz = a.z - car.position.z;
          const along = Math.max(0, Math.abs(dx * f.x + dz * f.z) - 2);
          const across = Math.max(0, Math.abs(dx * f.z - dz * f.x) - 0.9);
          closest = Math.min(closest, Math.hypot(along, across));
        }
        seen = Math.max(seen, life.cast.length);
      }
      if (i % 12 === 0) s = world.progress(car.position.x, car.position.z);
    }
    expect(s).toBeGreaterThanOrEqual(6000);
    expect(seen).toBeGreaterThan(3);
    expect(closest).toBeGreaterThan(1.5);
  });
});
