import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Company } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { Life } from '../src/render/life';
import { Lands, type LandName } from '../src/world/lands';
import { STRETCH, TILE, type Prop } from '../src/world/props';
import { PEN, penSide, settlementAt } from '../src/world/settlement';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';

const free = (name: string, season: 'summer' | 'winter' = 'summer', weather: 'clear' | 'auto' = 'clear') => new World(hashString(name), { season, weather, lively: true, deeds: true });
const g = newSample();
/** Golden grass, and baobabs; both begin after two kilometres. The first one has a village at its beginning. */
const [GOLD, RED] = ['саванна 5', 'саванна 20'];

describe('саванна', () => {
  it('встаёт только на место обычных краёв, рядом с ней нет холодных и мокрых', () => {
    const at = (name: string, s: number) => new Lands(hashString(name), true).at(s);
    expect([at('лёд 5', 3000), at('море 2', 3000), at('город 2', 3000), at('город 4', 3000)]).toEqual(['sea', 'sea', 'city', 'city']);
    const looks: string[] = [];
    let [all, own] = [0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const lands = new Lands(seed, true);
      let before: LandName = lands.at(0);
      let last = '';
      for (let s = 0; s < 160_000; s += 100) {
        const now = lands.at(s);
        all++;
        if (now === 'savanna') own++;
        if (now === before) continue;
        const pair = [before, now];
        if (pair.includes('savanna')) for (const other of ['taiga', 'lakes', 'sea', 'city']) expect(pair).not.toContain(other);
        if (now === 'savanna') {
          const look = lands.look(s + 600).savanna;
          expect(look).not.toBe(last);
          looks.push((last = look));
        }
        before = now;
      }
    }
    expect(new Set(looks).size).toBe(2);
    expect(own / all).toBeGreaterThan(0.03);
    expect(own / all).toBeLessThan(0.12);
  });

  it('снег кончается задолго до первой акации, а на табло там уже лето', () => {
    for (const name of [GOLD, RED]) {
      const { climate, terrain } = free(name, 'winter');
      let first = 0;
      while (terrain.lands.at(first) !== 'savanna') first += 20;
      for (let s = first - 300; s < first + 1500; s += 20) expect(climate.winter(s), `${name} ${s}`).toBeLessThan(0.02);
      // Further back it is winter as everywhere.
      expect(climate.winter(first - 1200)).toBeGreaterThan(0.4);
      expect(climate.labelAt(first - 350)).toBe('Лето');
      expect(climate.labelAt(first + 400)).toBe('Сезон дождей');
      expect(free(name).climate.labelAt(first + 400)).toBe('Сухой сезон');
    }
  });

  it('в сезон дождей всё зелёное и льёт чаще', () => {
    const touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
    expect(free(GOLD, 'winter').climate.touch(3500, touch).rains).toBe(1);
    expect(free(GOLD, 'summer').climate.touch(3500, touch).rains).toBe(0);
    const showers = (season: 'summer' | 'winter') => {
      let [wet, all] = [0, 0];
      for (let k = 1; k <= 14; k++) {
        const { climate, terrain } = free(`саванна ${k}`, season, 'auto');
        for (let s = 0; s < 60_000; s += 200) {
          if (terrain.lands.hotAt(s) !== 'savanna') continue;
          all++;
          const kind = climate.weatherAt(s);
          expect(['snow', 'blizzard']).not.toContain(kind);
          if (kind === 'rain' || kind === 'storm') wet++;
        }
      }
      return wet / all;
    };
    expect(showers('winter')).toBeGreaterThan(showers('summer') * 1.3);
  });

  it('деревня стоит кругами, дома не задевают дорогу, коровы ночуют за колючками', () => {
    const w = free(GOLD);
    const { terrain } = w;
    let k = 0;
    while (terrain.land.plot(k, 1) !== 'village' || terrain.lands.at(k * STRETCH * 2) !== 'savanna') k += 2;
    const place = settlementAt(terrain, k, STRETCH);
    expect(place.plan).toBe('kraal');
    const props = [...w.stretchProps(k), ...w.stretchProps(k + 1)];
    const houses = props.filter((p) => p.kind === 'rondavel');
    expect(houses.length).toBeGreaterThan(10);
    for (const p of props) {
      if (p.type !== 'solid') continue;
      w.locate(p.x, p.z, g);
      expect(g.d - g.halfWidth - p.radius, p.kind).toBeGreaterThan(0.2);
    }
    for (const [i, a] of houses.entries()) for (const b of houses.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius - 0.2);
    // The dry season has hay, the wet one gardens.
    const kinds = (season: 'summer' | 'winter') => new Set([...free(GOLD, season).stretchProps(k), ...free(GOLD, season).stretchProps(k + 1)].map((p) => p.kind));
    expect(kinds('summer').has('bale')).toBe(true);
    expect(kinds('winter').has('bale')).toBe(false);
    expect(kinds('winter').has('garden') || kinds('winter').has('flowerbed')).toBe(true);
    const life = new Life(w, [], new Company(w));
    const car = new Car(w, CARS[0].config, CARS[0].engine);
    const s = place.middle * 2 - 60;
    car.place(terrain.road.at(terrain.road.x, s), terrain.road.at(terrain.road.z, s), terrain.road.at(terrain.road.heading, s));
    life.update(1 / 60, car, 0, 0);
    const cows = life.cast.filter((a) => a.kind === 'cow');
    expect(cows.length).toBeGreaterThan(3);
    for (const c of cows) {
      w.locate(c.x, c.z, g);
      expect(Math.sign(g.u)).toBe(penSide(terrain, place.middle));
      expect(Math.hypot(g.s - place.middle * 2 - PEN.d, g.d - g.halfWidth - PEN.u)).toBeLessThan(PEN.r + 2);
    }
    life.dispose();
  });

  it('скалы далеко от дороги, а львы на них лежат и не боятся машины', () => {
    let [lions, stones] = [0, 0];
    for (const name of [GOLD, RED]) {
      const w = free(name);
      const { road } = w.terrain;
      road.ensureLength(9000);
      const life = new Life(w, [], new Company(w));
      const car = new Car(w, CARS[0].config, CARS[0].engine);
      const rocks = new Set<Prop>();
      for (let s = 2400; s < 7000; s += 60) {
        const [x, z] = [road.at(road.x, s), road.at(road.z, s)];
        for (const dx of [-1, 0, 1]) for (const p of w.tileProps(Math.floor(x / TILE) + dx, Math.floor(z / TILE))) if (p.kind === 'kopje') rocks.add(p);
        car.position.copy(new Vector3(x, w.height(x, z) + 0.5, z));
        car.velocity.set(0, 0, 25);
        life.update(1 / 60, car, 0, 0);
        for (const a of life.cast) {
          if (a.kind !== 'lion' && a.kind !== 'lioness') continue;
          lions++;
          expect(a.pace).toBe(0);
          const rock = [...rocks].find((p) => Math.hypot(p.x - a.x, p.z - a.z) < p.radius + 1);
          if (rock) expect(a.y).toBeGreaterThan(rock.y + 2);
        }
      }
      for (const p of rocks) {
        w.locate(p.x, p.z, g);
        expect(g.d - g.halfWidth - p.radius).toBeGreaterThan(8);
      }
      stones += rocks.size;
      life.dispose();
    }
    expect(stones).toBeGreaterThan(3);
    expect(lions).toBeGreaterThan(0);
  });
});
