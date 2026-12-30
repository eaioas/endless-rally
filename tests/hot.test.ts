import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { SURFACES } from '../src/physics/surfaces';
import { Life } from '../src/render/life';
import type { RoadState, SeasonMix, Weather } from '../src/world/climate';
import { Lands, landMix, type LandName } from '../src/world/lands';
import { STRETCH, TILE, roadsideProps } from '../src/world/props';
import { settlementAt } from '../src/world/settlement';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const free = (seed: number, season: 'cycle' | 'winter' = 'cycle') => new World(seed, { season, weather: 'auto', lively: true, deeds: true });
const spot = newSample();
/** Places well inside a country. */
function* inside(world: World, land: LandName, to: number, step = 200) {
  const { lands } = world.terrain;
  for (let s = 0; s < to; s += step) if (lands.value(s, landMix({ [land]: 1 })) === 1) yield s;
}

describe('пустыня и джунгли', () => {
  it('снега и льда там не бывает никогда, а в пустыне и дождя', () => {
    const state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
    const mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };
    const sky: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
    for (const season of ['cycle', 'winter'] as const) {
      const w = free(3, season);
      let [seen, rain] = [0, 0];
      for (const land of ['desert', 'jungle'] as const) {
        for (const s of inside(w, land, 400_000)) {
          seen++;
          w.roadState(s, state);
          expect(state.snow + state.ice + state.leaves).toBe(0);
          expect(w.climate.winter(s)).toBeCloseTo(0, 6);
          expect(w.climate.mix(s, mix).summer).toBeCloseTo(1, 6);
          expect(['snow', 'blizzard']).not.toContain(w.climate.weatherAt(s));
          expect(w.climate.labelAt(s)).not.toMatch(/Зима|снег|Оттепель/i);
          const { fall } = w.climate.weather(s, sky);
          if (land === 'desert') expect(fall).toBeCloseTo(0, 6);
          else if (fall > 0.4) rain++;
        }
      }
      expect(seen).toBeGreaterThan(100);
      expect(rain).toBeGreaterThan(5);
    }
  });

  it('не стоят рядом с тайгой и друг с другом, а виды чередуются', () => {
    const bad = new Set(['desert-taiga', 'desert-lakes', 'desert-jungle', 'jungle-taiga', 'jungle-red']);
    const looks = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const lands = new Lands(seed, true);
      let before = lands.at(0);
      const last: Partial<Record<LandName, string>> = {};
      for (let s = 0; s < 300_000; s += 100) {
        const now = lands.at(s);
        if (now === before) continue;
        expect(bad.has([before, now].sort().join('-'))).toBe(false);
        before = now;
        if (now !== 'desert' && now !== 'jungle') continue;
        const look = lands.look(s + 400)[now];
        expect(look).not.toBe(last[now]);
        last[now] = look;
        looks.add(lands.label(s + 400));
      }
    }
    expect(looks.size).toBe(4);
  });

  it('зимой у самой границы пальмы, верблюды и слоны не стоят в снегу', () => {
    const exotic = new Set(['palm', 'kapok', 'treefern', 'banana', 'hibiscus', 'cactus', 'pear', 'agave', 'bones', 'adobe', 'domed', 'windTower', 'hut', 'longhouse', 'totem']);
    let [borders, strangers, most] = [0, 0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const w = free(seed, 'winter');
      const { lands, road } = w.terrain;
      for (let s = 3000; s < 160_000; s += 100) {
        const edge = lands.at(s) !== lands.at(s + 100) && [lands.at(s), lands.at(s + 100)].some((l) => l === 'desert' || l === 'jungle');
        if (!edge) continue;
        borders++;
        const [z0, z1] = [road.at(road.z, s - 700), road.at(road.z, s + 900)];
        const ix = Math.floor(road.at(road.x, s) / TILE);
        for (let iz = Math.floor(z0 / TILE); iz <= Math.floor(z1 / TILE); iz++) {
          for (const p of w.tileProps(ix, iz)) {
            if (!exotic.has(p.kind)) continue;
            strangers++;
            most = Math.max(most, w.snowAt(p.x, p.z));
          }
        }
        for (let k = Math.floor((s - 700) / 128); k <= Math.floor((s + 900) / 128); k++) for (const p of w.stretchProps(k)) if (exotic.has(p.kind)) most = Math.max(most, w.snowAt(p.x, p.z));
        for (let q = s - 700; q < s + 900; q += 20) if (lands.hotAt(q)) expect(w.climate.winter(q)).toBeLessThan(0.08);
      }
    }
    // Less than a dusting that nobody can see.
    expect(most).toBeLessThan(0.03);
    expect(borders).toBeGreaterThan(8);
    expect(strangers).toBeGreaterThan(200);
  });

  it('снег кончается задолго до первой дюны и первой пальмы, а на табло там уже лето', () => {
    let borders = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { climate, terrain } = free(seed, 'winter');
      const hot = (s: number) => ['desert', 'jungle'].includes(terrain.lands.at(s));
      for (let s = 3000; s < 160_000; s += 100) {
        if (hot(s) === hot(s + 100)) continue;
        // Outwards from the border, whichever side the hot country is on.
        const way = hot(s) ? 1 : -1;
        if (terrain.lands.coast(s + way * 350) > 0) continue;
        borders++;
        for (let q = 0; q <= 300; q += 20) expect(climate.winter(s + way * q), `${seed} ${s} ${q}`).toBeLessThan(0.03);
        if (terrain.lands.at(s + way * 350) !== 'savanna') expect(climate.labelAt(s + way * 350)).toBe('Лето');
      }
    }
    expect(borders).toBeGreaterThan(8);
  });

  it('под колёсами песок и глина, а за дорогой песок глубокий', () => {
    const w = free(5);
    const { road } = w.terrain;
    const names = { road: new Set<string>(), side: new Set<string>(), clay: new Set<string>() };
    for (const s of inside(w, 'desert', 200_000)) {
      names.road.add(w.surfaceName(road.at(road.x, s), road.at(road.z, s)));
      const h = road.at(road.heading, s);
      names.side.add(w.surfaceName(road.at(road.x, s) + Math.cos(h) * 12, road.at(road.z, s) - Math.sin(h) * 12));
      expect(w.gripAhead(s)).toBeLessThan(SURFACES.gravel.mu);
    }
    for (const s of inside(w, 'jungle', 200_000)) names.clay.add(w.surfaceName(road.at(road.x, s), road.at(road.z, s)));
    expect(names.road).toEqual(new Set(['sand']));
    expect(names.side.has('deepSand')).toBe(true);
    expect(names.side.has('grass')).toBe(false);
    expect(names.clay.has('clay')).toBe(true);
  });

  it('посёлки там свои, и на дороге ничего не стоит', () => {
    const plans = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const w = free(seed);
      const { terrain } = w;
      for (let k = 4; k < 1600; k += 2) {
        const land = terrain.lands.at(k * STRETCH * 2);
        if ((land !== 'desert' && land !== 'jungle') || terrain.land.plot(k, 1) !== 'village') continue;
        plans.add(settlementAt(terrain, k, STRETCH).plan);
        for (const p of [...roadsideProps(terrain, k), ...roadsideProps(terrain, k + 1)]) {
          if (p.type !== 'solid') continue;
          const g = w.locate(p.x, p.z, spot);
          expect(g.d - p.radius).toBeGreaterThan(g.halfWidth);
        }
      }
    }
    expect(plans).toEqual(new Set(['kasbah', 'huts', 'mine']));
  });

  it.each(['desert', 'jungle'] as const)('никого нельзя сбить: %s', (land) => {
    const kinds = new Set<string>();
    for (const seed of [2, 5]) {
      const w = free(seed);
      const { road } = w.terrain;
      const [from] = inside(w, land, 400_000);
      road.ensureLength(from + 2500);
      const car = new Car(w);
      const pilot = new Autopilot();
      const life = new Life(w);
      car.place(road.at(road.x, from), road.at(road.z, from), road.at(road.heading, from));
      let closest = Infinity;
      for (let i = 0, s = from; s < from + 1500 && i < 100 / DT; i++) {
        if (i % 4 === 0) pilot.update(car, w);
        car.step(DT, pilot.input);
        if (i % 2) continue;
        life.update(DT * 2, car, 0, 0);
        const f = car.forwardAxis;
        for (const a of life.cast) {
          kinds.add(a.kind);
          const [dx, dz] = [a.x - car.position.x, a.z - car.position.z];
          closest = Math.min(closest, Math.hypot(Math.max(0, Math.abs(dx * f.x + dz * f.z) - 2), Math.max(0, Math.abs(dx * f.z - dz * f.x) - 0.9)));
        }
        if (i % 12 === 0) s = w.progress(car.position.x, car.position.z);
      }
      expect(closest).toBeGreaterThan(1.2);
    }
    for (const kind of ['deer', 'fox', 'cow', 'sheep']) expect(kinds.has(kind)).toBe(false);
    expect(kinds.size).toBeGreaterThan(0);
  });
});
