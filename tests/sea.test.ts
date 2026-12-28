import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { Life } from '../src/render/life';
import type { RoadState, SeasonMix } from '../src/world/climate';
import { Lands } from '../src/world/lands';
import { STRETCH } from '../src/world/props';
import { SEA_LEVEL } from '../src/world/sea';
import { settlementAt } from '../src/world/settlement';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const free = (seed: number, season: 'cycle' | 'winter' | 'summer' = 'cycle') => new World(seed, { season, weather: 'auto', lively: true, deeds: true });
const spot = newSample();

/** Seas along a road: where the ice is complete. */
function seas(world: World, to: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (let s = 0; s < to; s += 200) {
    const part = world.terrain.lands.seaAt(s);
    if (part && out[out.length - 1]?.from !== part.from) out.push({ from: part.from, to: part.to });
  }
  return out;
}

describe('замёрзшее море', () => {
  it('не стоит рядом с жаркими и сухими краями, а виды чередуются', () => {
    const looks = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const lands = new Lands(seed, true);
      let before = lands.at(0);
      let last = '';
      for (let s = 0; s < 300_000; s += 100) {
        const now = lands.at(s);
        if (now === before) continue;
        const pair = [before, now];
        if (pair.includes('sea')) for (const other of ['desert', 'jungle', 'red', 'steppe']) expect(pair).not.toContain(other);
        before = now;
        if (now !== 'sea') continue;
        const { sea } = lands.look(s + 400);
        expect(sea).not.toBe(last);
        looks.add((last = sea));
      }
    }
    expect(looks.size).toBe(2);
  });

  it('летом лёд не тает: снег, холод и ни капли дождя', () => {
    const state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
    const mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };
    let seen = 0;
    for (const season of ['summer', 'cycle'] as const) {
      const w = free(3, season);
      for (const sea of seas(w, 200_000)) {
        for (let s = sea.from; s < sea.to - 540; s += 100) {
          seen++;
          expect(w.climate.mix(s, mix).winter).toBeCloseTo(1, 6);
          expect(['rain', 'storm']).not.toContain(w.climate.weatherAt(s));
          w.roadState(s, state);
          expect(state.snow).toBeCloseTo(1, 6);
          expect(state.mud + state.leaves).toBe(0);
          expect(['snow', 'seaIce']).toContain(w.surfaceName(w.terrain.road.at(w.terrain.road.x, s), w.terrain.road.at(w.terrain.road.z, s)));
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('лёд ровный, на дороге ничего не стоит, корабль рядом с ней', () => {
    let ships = 0;
    for (const seed of [1, 3]) {
      const w = free(seed);
      const { terrain } = w;
      const { road } = terrain;
      for (const sea of seas(w, 90_000)) {
        for (let s = sea.from + 200; s < sea.to - 600; s += 40) expect(Math.abs(road.at(road.y, s) - SEA_LEVEL)).toBeLessThan(0.6);
        const wreck = terrain.sea.wreckAt(sea.from + 900);
        if (wreck) {
          ships++;
          expect(terrain.sample(wreck.x, wreck.z, spot).d).toBeGreaterThan(24);
        }
        for (let k = Math.floor(sea.from / 128); k <= sea.to / 128; k++) {
          const s = k * 128;
          const [ix, iz] = [Math.floor(road.at(road.x, s) / 96), Math.floor(road.at(road.z, s) / 96)];
          for (const p of [...w.stretchProps(k), ...w.tileProps(ix, iz)]) {
            if (p.type !== 'solid') continue;
            const g = w.locate(p.x, p.z, spot);
            expect(g.d - p.radius).toBeGreaterThan(g.halfWidth);
          }
        }
      }
    }
    expect(ships).toBeGreaterThan(1);
  });

  it('на льду стоит только станция, далеко от корабля, а у лунок на дороге никого', () => {
    const plans = new Set<string>();
    let [stations, holes] = [0, 0];
    for (const seed of [1, 3, 5, 8]) {
      const { terrain } = free(seed);
      for (const sea of seas(free(seed), 200_000)) {
        const wreck = terrain.sea.wreckAt(sea.from + 900);
        for (let k = Math.ceil(sea.from / 128); k < sea.to / 128; k++) {
          const hole = terrain.sea.holeOn(k, STRETCH);
          if (hole) {
            holes++;
            const g = terrain.sample(hole.x, hole.z, spot);
            expect(g.d).toBeGreaterThan(g.halfWidth + 6);
          }
          if (terrain.land.plot(k, 1) !== 'village') continue;
          stations++;
          plans.add(settlementAt(terrain, k, STRETCH).plan);
          // Never half on the shore.
          expect(terrain.sea.share(k * 128)).toBe(1);
          if (wreck) expect(Math.abs(wreck.s - (k + 0.5) * 128)).toBeGreaterThan(100);
        }
      }
    }
    expect(plans).toEqual(new Set(['station']));
    expect(stations).toBeGreaterThan(1);
    expect(holes).toBeGreaterThan(3);
  });

  it('тюлени уползают в лунку, а не на дорогу', () => {
    const w = free(1);
    const { road, sea } = w.terrain;
    const [part] = seas(w, 200_000);
    let k = Math.ceil(part.from / 128);
    while (!sea.holeOn(k, STRETCH)) k++;
    const hole = sea.holeOn(k, STRETCH)!;
    const s = hole.i * 2;
    const car = new Car(w);
    const life = new Life(w);
    car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
    car.velocity.set(0, 0, 12);
    let before = 0;
    for (let i = 0; i < 60 * 8; i++) {
      life.update(1 / 60, car, 0, 0);
      const seals = life.cast.filter((a) => a.kind === 'seal');
      if (i === 0) before = seals.length;
      for (const a of seals) {
        const g = w.locate(a.x, a.z, spot);
        expect(g.d).toBeGreaterThan(g.halfWidth + 3);
      }
    }
    expect(before).toBeGreaterThan(0);
    expect(life.cast.filter((a) => a.kind === 'seal' && !a.gone).length).toBe(0);
  });

  it('автопилот съезжает на лёд и не слетает с дороги, а медведя не сбить', () => {
    const w = free(1);
    const { road } = w.terrain;
    const [sea] = seas(w, 200_000);
    road.ensureLength(sea.to + 500);
    const car = new Car(w);
    const pilot = new Autopilot();
    const life = new Life(w);
    const [from, to] = [sea.from - 300, sea.from + 2600];
    car.place(road.at(road.x, from), road.at(road.z, from), road.at(road.heading, from));
    let [closest, bears, s] = [Infinity, 0, from];
    for (let i = 0; s < to && i < 260 / DT; i++) {
      if (i % 4 === 0) pilot.update(car, w);
      car.step(DT, pilot.input);
      if (i % 4) continue;
      life.update(DT * 4, car, 0, 0);
      for (const a of life.cast) {
        if (a.kind === 'bear') bears++;
        closest = Math.min(closest, Math.hypot(a.x - car.position.x, a.z - car.position.z));
      }
      const g = w.locate(car.position.x, car.position.z, spot);
      expect(g.d).toBeLessThan(g.halfWidth + 2);
      s = g.s;
    }
    expect(s).toBeGreaterThanOrEqual(to);
    expect(bears).toBeGreaterThan(0);
    expect(closest).toBeGreaterThan(3);
  });
});
