import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Company } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { Life } from '../src/render/life';
import type { Animal } from '../src/render/life/animals';
import type { SpeciesName } from '../src/render/life/species';
import type { Season } from '../src/world/climate';
import type { LandName } from '../src/world/lands';
import { STRETCH } from '../src/world/props';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';

const g = newSample();

/** Everybody along a piece of road, and the world they live in. */
function census(name: string, from: number, to: number, season: Season = 'summer', dark = 0) {
  const w = new World(hashString(name), { season, weather: 'clear', lively: true, deeds: true });
  const life = new Life(w, [], new Company(w));
  const car = new Car(w, CARS[0].config, CARS[0].engine);
  const { road } = w.terrain;
  const all = new Set<Animal>();
  for (let s = from; s < to; s += 200) {
    car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
    life.update(1 / 60, car, dark, 0);
    for (const a of life.cast) if (a.habit) all.add(a);
  }
  life.dispose();
  return { w, all: [...all] };
}
const kinds = (list: Animal[]) => new Set(list.map((a) => a.kind));

/** Where each of them may be met; elsewhere it would be a mistake. */
const HOME: Partial<Record<SpeciesName, LandName[]>> = {
  meerkat: ['desert'], fennec: ['desert'], monitor: ['desert'], tiger: ['jungle'], crocodile: ['jungle', 'savanna'], ostrich: ['savanna'], hippo: ['savanna'], rhino: ['savanna'], warthog: ['savanna'], lioncub: ['savanna'], flamingo: ['savanna'],
  snowleopard: ['canyon'], puma: ['canyon'], walrus: ['sea'], arcticfox: ['sea'], snowowl: ['sea'],
};

describe('звери остальных краёв', () => {
  it('каждый живёт только у себя', () => {
    const met = new Set<SpeciesName>();
    for (const [name, to] of [['лес 2', 13_000], ['лес 1', 6000], ['саванна 5', 8000], ['саванна 20', 7000], ['лёд 5', 8000], ['море 2', 7000], ['лес 9', 10_500]] as const) {
      const { w, all } = census(name, 1500, to);
      for (const a of all) {
        met.add(a.kind);
        const home = HOME[a.kind];
        if (home) expect(home, `${name}: ${a.kind}`).toContain(w.terrain.lands.at((a.stretch + 0.5) * STRETCH * 2));
      }
    }
    for (const kind of Object.keys(HOME)) expect([...met], kind).toContain(kind);
  });

  it('бегемоты в воде, крокодилы у воды, фламинго на мели, барс на уступе', () => {
    for (const name of ['саванна 5', 'саванна 20', 'лес 1', 'лес 9']) {
      const { w, all } = census(name, 1500, 9000);
      for (const a of all) {
        w.locate(a.x, a.z, g);
        if (a.habit!.act === 'swim') expect(g.water - g.y, `${name} ${a.kind}`).toBeGreaterThan(0.5);
        else if (a.kind === 'flamingo') expect(g.water - g.y).toBeLessThan(0.75);
        else if (a.kind === 'snowleopard' || a.kind === 'puma') expect(a.y - w.terrain.road.at(w.terrain.road.y, g.s)).toBeGreaterThan(11);
        else if (a.kind !== 'lioncub' && a.habit!.act !== 'sit' && a.habit!.act !== 'rest') expect(g.water, `${name} ${a.kind}`).toBeLessThan(g.y + (a.kind === 'crocodile' ? 0.95 : 0.55));
        if (a.habit!.act !== 'swim') expect(g.d - g.halfWidth, `${name} ${a.kind} у дороги`).toBeGreaterThan(0.3);
      }
    }
  });

  it('новые звери живут только у себя и спят, когда положено', () => {
    const HOMES: Partial<Record<SpeciesName, LandName[]>> = { eagle: ['canyon'], roadrunner: ['red', 'desert'], armadillo: ['red', 'desert'], raccoon: ['city'], jerboa: ['steppe'] };
    const roads = [['лес 9', 1500, 4500], ['лес 2', 2200, 6000], ['скала 10', 7000, 11_500], ['город 4', 1800, 5000], ['озеро 1', 2300, 5000]] as const;
    const of = (season: Season, dark: number) => roads.flatMap(([name, from, to]) => {
      const { w, all } = census(name, from, to, season, dark);
      for (const a of all) if (HOMES[a.kind]) expect(HOMES[a.kind], `${name}: ${a.kind}`).toContain(w.terrain.lands.at((a.stretch + 0.5) * STRETCH * 2));
      return all;
    });
    const [day, night, winter] = [of('summer', 0), of('summer', 1), [...of('winter', 0), ...of('winter', 1)]];
    for (const kind of ['eagle', 'roadrunner', 'armadillo'] as const) expect(kinds(day).has(kind), kind).toBe(true);
    for (const kind of ['raccoon', 'jerboa'] as const) expect(kinds(night).has(kind), kind).toBe(true);
    expect(kinds(day).has('jerboa')).toBe(false);
    expect(kinds(night).has('roadrunner')).toBe(false);
    expect(night.filter((a) => a.kind === 'raccoon').length).toBeGreaterThan(day.filter((a) => a.kind === 'raccoon').length * 3);
    for (const kind of ['jerboa', 'raccoon'] as const) expect(kinds(winter).has(kind), kind).toBe(false);
    // Among the cacti there is no winter; on the red rocks they are gone while it lasts.
    const rocks = census('скала 10', 7000, 11_500, 'winter');
    for (const a of rocks.all) if (a.kind === 'armadillo' || a.kind === 'roadrunner') expect(rocks.w.climate.seasonAt((a.stretch + 0.5) * STRETCH * 2)).not.toBe('winter');
    // The eagle sits high, well out of reach.
    for (const a of day) if (a.kind === 'eagle') expect(a.habit!.act).toBe('lookout');
  });

  it('в городе коты и собаки, ежи зимой спят', () => {
    const [summer, winter] = [census('город 2', 2200, 6500).all, census('город 2', 2200, 6500, 'winter').all];
    expect([...kinds(summer)]).toEqual(expect.arrayContaining(['cat', 'dog', 'hedgehog']));
    expect(kinds(winter).has('hedgehog')).toBe(false);
    expect(kinds(winter).has('cat')).toBe(true);
    // Some sit on cars and fences.
    expect(summer.some((a) => a.kind === 'cat' && ['sit', 'rest'].includes(a.habit!.act))).toBe(true);
  });

  it('олени не лазают по стенам каньона, а зебры не стоят среди хижин', () => {
    const cast = (name: string, from: number, to: number) => {
      const w = new World(hashString(name), { season: 'summer', weather: 'clear', lively: true, deeds: true });
      const life = new Life(w, [], new Company(w));
      const car = new Car(w, CARS[0].config, CARS[0].engine);
      const { road } = w.terrain;
      const all = new Set<Animal>();
      for (let s = from; s < to; s += 200) {
        car.place(road.at(road.x, s), road.at(road.z, s), 0);
        life.update(1 / 60, car, 0, 0);
        for (const a of life.cast) all.add(a);
      }
      return { w, all: [...all] };
    };
    for (const name of ['лес 9', 'лес 2', 'лес 7']) {
      const { w, all } = cast(name, 1000, 9000);
      for (const a of all) if (w.terrain.canyon.share((a.stretch + 0.5) * STRETCH * 2) > 0.2) expect(['deer', 'fox', 'hare'], name).not.toContain(a.kind);
    }
    const { w, all } = cast('саванна 5', 2000, 3200);
    for (const a of all) if (w.terrain.land.plot(a.stretch, 1) === 'village' && w.terrain.lands.at(a.stretch * 128) === 'savanna') expect(['zebra', 'giraffe', 'antelope', 'elephant']).not.toContain(a.kind);
  });

  it('времена года и ночь: у кого есть малыши, кто прячется, кто спит', () => {
    const smallest = (list: Animal[], kind: SpeciesName) => Math.min(...list.filter((a) => a.kind === kind).map((a) => a.size));
    // In hot countries the young are born in the rains, which come with the cold half of the year.
    const [dry, rains, night] = [census('саванна 5', 2400, 9000, 'summer').all, census('саванна 5', 2400, 9000, 'winter').all, census('саванна 5', 2400, 9000, 'summer', 1).all];
    expect(smallest(rains, 'warthog')).toBeLessThan(smallest(dry, 'warthog'));
    expect(night.filter((a) => a.kind === 'flamingo').every((a) => a.habit!.asleep)).toBe(true);
    const ashore = (list: Animal[]) => list.filter((a) => a.kind === 'hippo' && a.habit!.act !== 'swim').length;
    expect(ashore(night)).toBeGreaterThan(ashore(dry));
    // Lizards need the heat.
    expect(kinds(census('лес 2', 2200, 7200, 'summer').all).has('monitor')).toBe(true);
    expect(kinds(census('лес 2', 2200, 7200, 'winter').all).has('monitor')).toBe(false);
    expect(kinds(census('лес 2', 2200, 7200, 'summer', 1).all).has('meerkat')).toBe(false);
    // Owlets and small foxes only in the polar summer.
    const [summer, winter] = [census('лёд 5', 2100, 8000, 'summer').all, census('лёд 5', 2100, 8000, 'winter').all];
    expect(smallest(summer, 'arcticfox')).toBeLessThan(0.6);
    expect(smallest(winter, 'arcticfox')).toBeGreaterThan(0.8);
    expect(smallest(summer, 'snowowl')).toBeLessThan(smallest(winter, 'snowowl'));
    const [spring, autumn] = [census('озеро 1', 5400, 5900, 'spring').all, census('озеро 1', 5400, 5900, 'autumn').all];
    expect(kinds(spring).has('chick')).toBe(true);
    expect(kinds(autumn).has('chick')).toBe(false);
  });

  it('собака провожает машину с лаем, но не дальше своего забора и не под колёса', () => {
    const w = new World(hashString('озеро 1'), { season: 'summer', weather: 'clear', lively: true, deeds: true });
    const life = new Life(w, [], new Company(w));
    const car = new Car(w, CARS[0].config, CARS[0].engine);
    const { road } = w.terrain;
    let [barks, furthest, closest] = [0, 0, Infinity];
    const dogs = new Set<Animal>();
    for (let s = 5480; s < 6050; s += 12 / 60) {
      const h = road.at(road.heading, s);
      car.place(road.at(road.x, s), road.at(road.z, s), h);
      car.velocity.set(Math.sin(h) * 12, 0, Math.cos(h) * 12);
      life.update(1 / 60, car, 0, 0);
      barks += life.cries.filter((c) => c.voice === 'dog').length;
      life.cries.length = 0;
      for (const a of life.cast) {
        if (!a.habit?.guard) continue;
        dogs.add(a);
        furthest = Math.max(furthest, Math.hypot(a.x - a.habit.home.x, a.z - a.habit.home.z));
        closest = Math.min(closest, Math.hypot(a.x - car.position.x, a.z - car.position.z));
      }
    }
    expect(dogs.size).toBeGreaterThan(0);
    expect(barks).toBeGreaterThan(3);
    expect(furthest).toBeGreaterThan(3);
    expect(furthest).toBeLessThan(28);
    expect(closest).toBeGreaterThan(1.8);
    // And home again.
    car.velocity.set(0, 0, 0);
    for (let i = 0; i < 60 * 25; i++) life.update(1 / 60, car, 0, 0);
    for (const a of life.cast) if (a.habit?.guard && dogs.has(a)) expect(Math.hypot(a.x - a.habit.home.x, a.z - a.habit.home.z)).toBeLessThan(5);
  });

  it('деревни: куры днём и не в мороз, на станции только лайки', () => {
    const day = census('озеро 1', 5400, 5900).all;
    expect([...kinds(day)]).toEqual(expect.arrayContaining(['hen', 'rooster', 'chick', 'dog', 'cat', 'whitegoose']));
    for (const list of [census('озеро 1', 5400, 5900, 'winter').all, census('озеро 1', 5400, 5900, 'summer', 1).all]) for (const kind of ['hen', 'rooster', 'chick', 'whitegoose'] as const) expect(kinds(list).has(kind), kind).toBe(false);
    const station = census('степь 1', 18_600, 18_900, 'winter').all.filter((a) => a.stretch >= 146 && a.stretch <= 147);
    expect(kinds(station)).toEqual(new Set(['husky']));
  });

  it('в стенах и на дороге никто из деревенских не стоит', () => {
    for (const [name, at] of [['озеро 1', 5632], ['скала 10', 4608], ['лес 2', 4864], ['саванна 5', 2560], ['степь 1', 6144]] as const) {
      const { w, all } = census(name, at - 100, at + 300);
      const k = at / 128;
      const walls = [...w.stretchProps(k), ...w.stretchProps(k + 1)].filter((p) => p.type === 'solid');
      const own = all.filter((a) => ['cat', 'dog', 'husky', 'hen', 'rooster', 'whitegoose'].includes(a.kind) && a.stretch >= k && a.stretch <= k + 1);
      expect(own.length, name).toBeGreaterThan(2);
      for (const a of own) {
        w.locate(a.x, a.z, g);
        expect(g.d - g.halfWidth, `${name} ${a.kind}`).toBeGreaterThan(0.6);
        expect(walls.find((p) => Math.hypot(p.x - a.x, p.z - a.z) < p.radius * 0.8)?.kind, `${name} ${a.kind}`).toBeUndefined();
      }
    }
  });
});
