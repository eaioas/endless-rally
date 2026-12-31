import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { ALBUM } from '../src/modes/album';
import { Company, PLANE_EVERY, PLANE_PATIENCE, clearSky, isColumn, planeFrom } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { Scout } from '../src/game/scout';
import { Life } from '../src/render/life';
import type { Cry } from '../src/render/life/calls';
import { LowPlane } from '../src/render/life/lowPlane';
import type { Mood } from '../src/render/mood';
import { RARE, type Season, type Weather, type WeatherKind } from '../src/world/climate';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';

const free = (seed: number, season: Season | 'cycle' = 'summer', weather: WeatherKind = 'clear') => new World(seed, { season, weather, lively: true, deeds: true });
const carAt = (world: World, s: number, speed = 0) => {
  const { road } = world.terrain;
  road.ensureLength(s + 1200);
  const car = new Car(world, CARS[0].config, CARS[0].engine);
  const h = road.at(road.heading, s);
  car.place(road.at(road.x, s), road.at(road.z, s), h);
  car.velocity.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
  return car;
};
/** A clear place for a plane on this road. */
function visit(world: World, n = 0): number {
  for (;; n++) {
    const from = planeFrom(world.seed, n);
    for (let s = from; s < from + PLANE_PATIENCE - 500; s += 100) if (clearSky(world, s)) return s;
  }
}
const mood = (dark: number) => ({ dark, rainbow: 0, meteors: 0, aurora: 0, sunDir: new Vector3(0, 1, 0) }) as unknown as Mood;
const spot = newSample();
const calm: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };

/** Drives a plane along with a car standing at s; returns what it did. */
function fly(world: World, s: number, dark = 0) {
  const plane = new LowPlane(world, new Vector3());
  const car = carAt(world, s);
  const cries: Cry[] = [];
  let [seen, lowest, nearest, passes] = [0, Infinity, Infinity, 0];
  let was = false;
  for (let i = 0; i < 60 * 30; i++) {
    plane.update(1 / 30, car, s, i / 30, dark, cries);
    if (plane.flying && !was) passes++;
    was = plane.flying;
    if (!plane.flying) continue;
    if (plane.ahead > 0 && plane.ahead < 400) seen += 1 / 30;
    if (Math.abs(plane.ahead) < nearest) {
      nearest = Math.abs(plane.ahead);
      lowest = plane.at.y - car.position.y;
    }
  }
  plane.dispose();
  return { passes, seen, lowest, cries };
}

describe('низкий самолёт', () => {
  it('изредка проходит прямо над крышей, гудит один раз и уходит', () => {
    for (const seed of [1, 2]) {
      const world = free(seed);
      const flight = fly(world, visit(world));
      expect(flight.passes).toBe(1);
      expect(flight.lowest).toBeGreaterThan(12);
      expect(flight.lowest).toBeLessThan(24);
      expect(flight.seen).toBeGreaterThan(5);
      expect(flight.seen).toBeLessThan(12);
      expect(flight.cries.map((c) => c.voice)).toEqual(['flyby']);
    }
  });

  it('не летает ночью, в туман, в грозу и между визитами', () => {
    const world = free(1);
    const s = visit(world);
    expect(fly(world, s, 0.6).passes).toBe(0);
    expect(fly(free(1, 'summer', 'fog'), s).passes).toBe(0);
    expect(fly(free(1, 'summer', 'storm'), s).passes).toBe(0);
    expect(fly(world, planeFrom(1, 0) - 500).passes).toBe(0);
    expect(fly(world, planeFrom(1, 0) + PLANE_PATIENCE + 500).passes).toBe(0);
  });

  it('один визит на сорок с лишним километров', () => {
    for (const seed of [1, 7, 99]) {
      for (let k = 0; k < 20; k++) {
        const from = planeFrom(seed, k);
        expect(from).toBeGreaterThan(k * PLANE_EVERY);
        expect(from + PLANE_PATIENCE).toBeLessThan((k + 1) * PLANE_EVERY);
      }
    }
  });
});

describe('колонна грузовиков', () => {
  it('примерно одна встреча из семи', () => {
    for (const seed of [1, 2, 3]) {
      const share = Array.from({ length: 2000 }, (_, id) => isColumn(seed, id)).filter(Boolean).length / 2000;
      expect(share).toBeGreaterThan(0.11);
      expect(share).toBeLessThan(0.18);
    }
  });
});

describe('светлячки', () => {
  const share = (season: Season, land: (name: string) => boolean) => {
    let [lit, all] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const world = free(seed, season);
      for (let s = 0; s < 60_000; s += 100) {
        if (!land(world.terrain.lands.at(s))) continue;
        all++;
        if (world.climate.fireflies(s) > 0.5) lit++;
      }
    }
    return all ? lit / all : 0;
  };

  it('тёплыми ночами в лесу и у озёр, примерно на каждом пятом куске', () => {
    const woods = share('summer', (l) => l === 'forest' || l === 'lakes' || l === 'taiga');
    expect(woods).toBeGreaterThan(0.5 / RARE);
    expect(woods).toBeLessThan(1.6 / RARE);
  });

  it('их нет зимой, в пустыне, степи, городе и на льду, а в джунглях и зимой тепло', () => {
    expect(share('winter', (l) => l !== 'jungle')).toBeLessThan(0.005);
    expect(share('summer', (l) => ['desert', 'sea', 'city', 'savanna', 'steppe'].includes(l))).toBeLessThan(0.03);
    expect(share('winter', (l) => l === 'jungle')).toBeGreaterThan(0.5 / RARE);
  });

  it('в заездах на время их нет', () => {
    const stage = new World(5, { season: 'summer', weather: 'clear' });
    for (let s = 0; s < 40_000; s += 100) expect(stage.climate.fireflies(s)).toBe(0);
    const life = new Life(stage, [], null);
    expect(life.fireflies).toBeNull();
    expect(life.lowPlane).toBeNull();
    life.dispose();
  });

  it('гаснут днём и под дождём, не висят над дорогой', () => {
    const world = free(hashString('озеро 1'));
    let s = 300;
    while (world.climate.fireflies(s) < 0.95) s += 50;
    const life = new Life(world, [], new Company(world));
    const car = carAt(world, s);
    const step = (dark: number) => life.update(1 / 30, car, dark, 0);
    step(1);
    const flies = life.fireflies!;
    expect(flies.lit).toBeGreaterThan(150);
    expect(flies.lit).toBeLessThanOrEqual(260);
    for (const f of flies.list) {
      const g = world.locate(f.x, f.z, spot);
      expect(g.d).toBeGreaterThan(g.halfWidth + 1);
    }
    step(0);
    expect(flies.lit).toBe(0);
    life.dispose();
  });
});

describe('новые встречи в альбоме', () => {
  const eye = new Vector3();
  const look = new Vector3();
  const known = () => new Set(ALBUM.map((e) => e.id).filter((id) => !['lowPlane', 'convoy', 'fireflies'].includes(id)));
  const sighted = (world: World, life: Life, company: Company, car: Car, s: number, at: { x: number; z: number }, dark: number) => {
    eye.copy(car.position);
    look.set(at.x - eye.x, 0, at.z - eye.z).normalize();
    return new Scout(world, life, company, known()).update(1, eye, look, s, mood(dark), calm, null)?.id;
  };

  it('самолёт, колонна и светлячки замечены', () => {
    const world = free(1);
    const company = new Company(world);
    const life = new Life(world, [], company);
    let s = visit(world);
    let car = carAt(world, s);
    const plane = life.lowPlane!;
    for (let i = 0; i < 900 && !(plane.flying && plane.ahead > 50); i++) plane.update(1 / 30, car, s, i / 30, 0, []);
    expect(sighted(world, life, company, car, s, plane.at, 0)).toBe('lowPlane');
    plane.flying = false;

    const { deeds, road } = world.terrain;
    const column = () => deeds!.list.find((d) => d.kind === 'traffic' && isColumn(world.seed, d.id));
    for (let to = 20_000; !column(); to += 20_000) deeds!.ensure(to);
    s = column()!.from - 100;
    car = carAt(world, s);
    for (let i = 0; i < 600; i++) company.update(1 / 30, car, s);
    const lorry = company.vehicles.filter((v) => v.kind === 'lorry').at(-1)!;
    expect(company.vehicles.length).toBeGreaterThanOrEqual(5);
    s = lorry.s - 24;
    car = carAt(world, s);
    expect(sighted(world, life, company, car, s, { x: road.at(road.x, lorry.s), z: road.at(road.z, lorry.s) }, 0)).toBe('convoy');

    const night = free(hashString('озеро 1'));
    const crowd = new Company(night);
    const lights = new Life(night, [], crowd);
    for (s = 300; night.climate.fireflies(s) < 0.95; s += 50);
    car = carAt(night, s);
    lights.update(1 / 30, car, 1, 0);
    eye.copy(car.position);
    let id2: string | undefined;
    // Whichever way the road turns there, some of them are in front.
    for (const turn of [0, 0.5, -0.5, 1, -1]) id2 ??= sighted(night, lights, crowd, car, s, { x: eye.x + Math.sin(night.terrain.road.at(night.terrain.road.heading, s) + turn), z: eye.z + Math.cos(night.terrain.road.at(night.terrain.road.heading, s) + turn) }, 1);
    expect(id2).toBe('fireflies');
    life.dispose();
    lights.dispose();
  });
});
