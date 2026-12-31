import { findVoices } from '../src/audio/findVoices';
import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Company } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { Life } from '../src/render/life';
import type { Animal } from '../src/render/life/animals';
import { SPECIES, type SpeciesName } from '../src/render/life/species';
import { wildLand } from '../src/render/life/wild';
import type { Season } from '../src/world/climate';
import { STRETCH } from '../src/world/props';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';

const g = newSample();
/** Woods, steppe and lakes on the first one, taiga and red rocks on the second. */
const ROADS = ['озеро 1', 'скала 10'];
const ORDINARY = new Set<SpeciesName>(['boar', 'piglet', 'squirrel', 'badger', 'stork', 'saiga', 'marmot', 'bustard', 'horse', 'swan', 'duck', 'drake', 'goose', 'heron', 'beaver', 'moose', 'moosecow', 'brownbear', 'wolf', 'lynx', 'grouse', 'bison', 'coyote', 'lizard']);
const free = (name: string, season: 'summer' | 'winter') => new World(hashString(name), { season, weather: 'clear', lively: true, deeds: true });

/** Drives along the road without physics and looks at everybody on the way. */
function tour(name: string, season: 'summer' | 'winter', dark: number, from: number, to: number, look: (a: Animal, w: World, car: Car) => void, speed = 0) {
  const w = free(name, season);
  const { road } = w.terrain;
  const life = new Life(w, [], new Company(w));
  const car = new Car(w, CARS[0].config, CARS[0].engine);
  const step = speed ? speed / 30 : 200;
  for (let s = from; s < to; s += step) {
    const h = road.at(road.heading, s);
    car.place(road.at(road.x, s), road.at(road.z, s), h);
    car.velocity.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
    life.update(1 / 30, car, dark, 0);
    for (const a of life.cast) if (!a.gone) look(a, w, car);
  }
  life.dispose();
}

/** Everybody who lives along some kilometres of road, without driving there. */
function census(name: string, season: Season, dark = 0, weather: 'clear' | 'rain' = 'clear', to = 11_000) {
  const w = new World(hashString(name), { season, weather, lively: true, deeds: true });
  const life = new Life(w, [], new Company(w));
  const car = new Car(w, CARS[0].config, CARS[0].engine);
  const { road } = w.terrain;
  const all = new Set<Animal>();
  for (let s = 300; s < to; s += 200) {
    car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
    life.update(1 / 60, car, dark, 0);
    for (const a of life.cast) if (a.habit) all.add(a);
  }
  return { w, life, car, all: [...all] };
}

describe('звери обычных краёв', () => {
  it('времена года: детёныши растут, кто-то спит, кто-то улетел, а в дождь ящериц нет', () => {
    const of = (season: Season, dark = 0, weather: 'clear' | 'rain' = 'clear') => ROADS.flatMap((name) => census(name, season, dark, weather).all);
    const [spring, summer, autumn, winter, night, rain] = [of('spring'), of('summer'), of('autumn'), of('winter'), of('summer', 1), of('summer', 0, 'rain')];
    const kinds = (list: Animal[]) => new Set(list.map((a) => a.kind));
    // Smallest cub of a bear: tiny in spring, half grown in autumn.
    const cub = (list: Animal[]) => Math.min(...list.filter((a) => a.kind === 'brownbear').map((a) => a.size));
    expect(cub(spring)).toBeLessThan(cub(summer));
    expect(kinds(summer).has('piglet')).toBe(true);
    for (const list of [autumn, winter]) expect(kinds(list).has('piglet')).toBe(false);
    for (const list of [autumn, winter]) expect(kinds(list).has('stork')).toBe(false);
    expect(kinds(autumn).has('marmot')).toBe(false);
    expect(spring.some((a) => a.kind === 'grouse' && a.habit!.act === 'dance')).toBe(true);
    expect(summer.some((a) => a.habit!.act === 'dance')).toBe(false);
    expect(kinds(rain).has('lizard') || kinds(rain).has('marmot') || kinds(rain).has('squirrel')).toBe(false);
    expect(kinds(winter).has('swan')).toBe(false);
    // At night the herds lie down and the birds put their heads under their wings.
    const lying = (list: Animal[]) => list.filter((a) => a.kind === 'bison' && a.habit!.act === 'rest').length / list.filter((a) => a.kind === 'bison').length;
    expect(lying(night)).toBeGreaterThan(lying(summer) + 0.2);
    expect(night.filter((a) => a.kind === 'swan').every((a) => a.habit!.asleep)).toBe(true);
    expect(night.filter((a) => a.kind === 'hedgehog').length).toBeGreaterThan(summer.filter((a) => a.kind === 'hedgehog').length);
  });

  it('на границе с песком, льдом, каньоном и городом звери обычных краёв кончаются', () => {
    for (const name of ['лес 2', 'лес 5', 'лес 7', 'лес 9']) {
      const { w, all } = census(name, 'summer', 0, 'clear', 9000);
      const { lands, sea, canyon, city } = w.terrain;
      for (const a of all) {
        // Those who are at home there have come later, and villages take their dogs along.
        if (!ORDINARY.has(a.kind)) continue;
        const s = (a.stretch + 0.5) * STRETCH * 2;
        expect(['desert', 'jungle', 'savanna', 'sea', 'canyon', 'city'], `${name} ${a.kind}`).not.toContain(lands.at(s));
        expect(Math.max(sea.share(s), canyon.share(s), city.share(s)), `${name} ${a.kind}`).toBeLessThan(0.2);
      }
    }
  });

  it('никто не живёт в ущелье под мостом и под скалой у водопада', () => {
    let seen = 0;
    for (const name of ['мост 8', 'мост 7', 'водопад 8']) {
      const { w, all } = census(name, 'summer', 0, 'clear', 7000);
      const { crossings } = w.terrain;
      for (const a of all) {
        seen++;
        if (a.habit!.act === 'perch' || a.habit!.act === 'climb') continue;
        expect(crossings!.gorgeAt(a.x, a.z, w.routeAt(a.z), 0), `${name} ${a.kind} ${a.habit!.act} ${a.stretch * 128} pace ${a.pace} moved ${Math.hypot(a.x - a.habit!.home.x, a.z - a.habit!.home.z)}`).toBeFalsy();
      }
    }
    expect(seen).toBeGreaterThan(60);
  });

  it('семья переходит дорогу целиком и остаётся на другой стороне', () => {
    let crossed = 0;
    for (const name of ['озеро 1', 'озеро 3', 'тайга 5']) {
      const { w, life, car, all } = census(name, 'summer', 0, 'clear', 16_000);
      const { road } = w.terrain;
      const leader = all.find((a) => a.habit!.crossing && ['boar', 'duck', 'moose', 'moosecow'].includes(a.kind));
      if (!leader) continue;
      const { crossing, to } = leader.habit!;
      const goal = { ...to! };
      const before = Math.sign(w.locate(leader.x, leader.z, g).u);
      // Somebody who drives slowly and stops well before them.
      let s = crossing!.s - 150;
      const drive = (v: number) => {
        s += v / 60;
        const h = road.at(road.heading, s);
        car.place(road.at(road.x, s), road.at(road.z, s), h);
        car.velocity.set(Math.sin(h) * v, 0, Math.cos(h) * v);
        life.update(1 / 60, car, 0, 0);
      };
      drive(0);
      // The stretch was forgotten and settled again: look for the same family.
      const again = life.cast.find((a) => a.kind === leader.kind && a.habit?.crossing && Math.abs(a.habit.crossing.s - crossing!.s) < 1)!;
      for (let i = 0; i < 60 * 45; i++) drive(s < crossing!.s - 45 ? 9 : 0);
      w.locate(again.x, again.z, g);
      expect(Math.sign(g.u), `${name} ${again.kind}`).toBe(-before);
      expect(Math.hypot(again.x - goal.x, again.z - goal.z)).toBeLessThan(16);
      for (const a of life.cast) if (a.habit?.lead === again) expect(Math.sign(w.locate(a.x, a.z, g).u), `детёныш ${a.kind}`).toBe(-before);
      crossed++;
      life.dispose();
    }
    expect(crossed).toBeGreaterThan(1);
  });

  it('голоса слышны от самих зверей, а не из пустоты, и не сливаются в шум', () => {
    const { life, car, w, all } = census(ROADS[0], 'summer', 0, 'clear', 3000);
    const { road } = w.terrain;
    expect(all.length).toBeGreaterThan(10);
    life.cries.length = 0;
    let [said, whistles] = [0, 0];
    for (let s = 2400; s < 5400; s += 17 / 60) {
      const h = road.at(road.heading, s);
      car.place(road.at(road.x, s), road.at(road.z, s), h);
      car.velocity.set(Math.sin(h) * 17, 0, Math.cos(h) * 17);
      life.update(1 / 60, car, 0, 0);
      for (const c of life.cries) {
        said++;
        if (c.voice === 'whistle') whistles++;
        // The finds beside the road have voices of their own.
        if (c.voice !== 'honk' && !(c.voice in findVoices)) expect(life.cast.some((a) => Math.hypot(a.x - c.x, a.z - c.z) < 1.5), c.voice).toBe(true);
      }
      life.cries.length = 0;
    }
    expect(whistles).toBeGreaterThan(0);
    // Three minutes of driving.
    expect(said).toBeGreaterThan(8);
    expect(said).toBeLessThan(150);
  });

  it('у каждого края свои, и ночью не те же, что днём', () => {
    const who = (season: 'summer' | 'winter', dark: number) => {
      const out: Record<string, Set<SpeciesName>> = {};
      for (const name of ROADS) {
        tour(name, season, dark, 300, 11_000, (a, w) => {
          const land = wildLand(w.terrain.lands.at((a.stretch + 0.5) * STRETCH * 2));
          if (land) (out[land] ??= new Set()).add(a.kind);
        });
      }
      return out;
    };
    const [summer, winter, night] = [who('summer', 0), who('winter', 0), who('summer', 1)];
    for (const [land, kinds] of Object.entries({ forest: ['boar', 'piglet', 'hedgehog', 'squirrel', 'badger', 'stork'], steppe: ['saiga', 'marmot', 'bustard', 'horse'], lakes: ['swan', 'duck', 'drake', 'heron', 'beaver', 'goose'], taiga: ['moose', 'moosecow', 'brownbear', 'lynx', 'grouse', 'squirrel'], red: ['bison', 'coyote', 'lizard'] })) for (const kind of kinds) expect([...summer[land]], land).toContain(kind);
    for (const land of ['steppe', 'lakes', 'taiga', 'red']) expect(summer[land].has('deer'), land).toBe(false);
    // They sleep, have flown away or are under the ice.
    for (const kinds of Object.values(winter)) for (const kind of ['brownbear', 'hedgehog', 'badger', 'marmot', 'stork', 'swan', 'duck', 'heron', 'piglet', 'bustard'] as const) expect(kinds.has(kind), kind).toBe(false);
    expect(winter.taiga.has('moose')).toBe(true);
    expect(summer.taiga.has('wolf')).toBe(false);
    expect(night.taiga.has('wolf')).toBe(true);
    expect(night.taiga.has('squirrel')).toBe(false);
  });

  it('никто не стоит на дороге, в дереве или под водой, пловцы плавают', () => {
    let seen = 0;
    const done = new Set<Animal>();
    for (const name of ROADS) {
      tour(name, 'summer', 0, 300, 10_000, (a, w) => {
        if (!a.habit || done.has(a)) return;
        done.add(a);
        seen++;
        w.locate(a.x, a.z, g);
        const { act } = a.habit;
        expect(g.d - g.halfWidth, `${a.kind} у дороги`).toBeGreaterThan(0.3);
        if (act === 'swim') expect(g.water - g.y, a.kind).toBeGreaterThan(0.2);
        else if (act === 'drink') expect(g.water, `${a.kind} на водопое`).toBeLessThan(g.y + 0.6);
        else if (act !== 'stalk') expect(g.water, a.kind).toBeLessThan(g.y + 0.2);
        if (act === 'perch') expect(a.y - g.y, a.kind).toBeGreaterThan(6);
        if (act === 'climb' || act === 'perch' || act === 'bask' || act === 'swim') return;
        const solid = w.tileProps(Math.floor(a.x / 96), Math.floor(a.z / 96)).find((p) => p.type === 'solid' && Math.hypot(p.x - a.x, p.z - a.z) < p.radius);
        expect(solid?.kind, a.kind).toBeUndefined();
      });
    }
    expect(seen).toBeGreaterThan(150);
  });

  it('сбить никого нельзя, даже на полном ходу', () => {
    const near: string[] = [];
    for (const [name, from, to] of [[ROADS[0], 300, 3600], [ROADS[1], 2000, 5200], [ROADS[1], 7000, 9000]] as const) {
      tour(name, 'summer', 0, from, to, (a, _w, car) => {
        if (!a.habit || a.habit.up > 0) return;
        const [dx, dz] = [a.x - car.position.x, a.z - car.position.z];
        const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
        if (Math.abs(dx * sin + dz * cos) < 2.3 && Math.abs(dx * cos - dz * sin) < 0.95 && a.y - car.position.y < 3) near.push(a.kind);
      }, 33);
    }
    expect(near).toEqual([]);
  });

  it('и нарочно тоже: кто едет прямо на зверя, тот проезжает мимо', () => {
    const tried = new Set<SpeciesName>();
    for (const [name, from, to] of [[ROADS[0], 300, 9000], [ROADS[1], 1500, 9000]] as const) {
      const w = free(name, 'summer');
      const { road } = w.terrain;
      const life = new Life(w, [], new Company(w));
      const car = new Car(w, CARS[0].config, CARS[0].engine);
      for (let s = from; s < to; s += 250) {
        car.place(road.at(road.x, s), road.at(road.z, s), 0);
        life.update(1 / 60, car, 0, 0);
        const target = life.cast.find((a) => a.habit && !a.gone && !tried.has(a.kind) && !['climb', 'perch', 'swim', 'bask', 'race'].includes(a.habit.act));
        if (!target) continue;
        tried.add(target.kind);
        const h = Math.atan2(target.x - car.position.x, target.z - car.position.z);
        const [sin, cos] = [Math.sin(h), Math.cos(h)];
        const [x, z] = [target.x - sin * 45, target.z - cos * 45];
        for (let m = 0; m < 80; m += 25 / 60) {
          car.place(x + sin * m, z + cos * m, h);
          car.velocity.set(sin * 25, 0, cos * 25);
          life.update(1 / 60, car, 0, 0);
          if (target.gone || (target.habit!.up > 0 && target.y > car.position.y + 1)) break;
          const [dx, dz] = [target.x - car.position.x, target.z - car.position.z];
          const inside = Math.abs(dx * sin + dz * cos) < 2.2 && Math.abs(dx * cos - dz * sin) < 0.9;
          expect(inside, `${target.kind} на ${s} м`).toBe(false);
        }
      }
      life.dispose();
    }
    expect(tried.size).toBeGreaterThan(9);
  });

  it('табун бежит рядом с машиной и остаётся на своей стороне', () => {
    let [ran, fastest] = [0, 0];
    tour(ROADS[0], 'summer', 0, 4200, 5000, (a, w) => {
      if (a.kind !== 'horse' || a.habit?.race?.state !== 'run') return;
      ran++;
      fastest = Math.max(fastest, a.pace);
      w.locate(a.x, a.z, g);
      if (g.d < 60) expect(g.d - g.halfWidth).toBeGreaterThan(3);
    }, 17);
    expect(ran).toBeGreaterThan(100);
    expect(fastest).toBeGreaterThan(11);
  });

  it('на дорогах заездов живут только прежние, без нор и гнёзд', () => {
    const w = new World(hashString('test1'), { season: 'summer', weather: 'clear' });
    const life = new Life(w);
    const car = new Car(w, CARS[0].config, CARS[0].engine);
    const { road } = w.terrain;
    for (let s = 100; s < 6000; s += 300) {
      car.place(road.at(road.x, s), road.at(road.z, s), 0);
      life.update(1 / 60, car, 0, 0);
      for (const a of life.cast) expect(['deer', 'fox', 'hare', 'cow', 'sheep']).toContain(a.kind);
    }
    for (let k = 0; k < 50; k++) for (const p of w.stretchProps(k)) expect(['nest', 'burrow', 'lodge', 'gnawed']).not.toContain(p.kind);
    life.dispose();
  });

  it('каждая форма цельная и не тяжёлая', () => {
    for (const [kind, make] of Object.entries(SPECIES)) {
      const sp = make();
      const parts = [sp.body, sp.leg, sp.head?.shape, sp.tail?.shape, sp.wing?.shape].filter((p) => p !== undefined);
      let points = 0;
      for (const p of parts) {
        for (const v of p.attributes.position.array) expect(Number.isFinite(v), kind).toBe(true);
        points += p.attributes.position.count;
      }
      expect(points / 3, kind).toBeLessThan(1800);
    }
  });

  it('новых зверей тоже не сбить: ни на дороге, ни на обочине', () => {
    const newcomers = new Set<SpeciesName>(['roadrunner', 'armadillo', 'raccoon', 'jerboa']);
    const met = new Set<SpeciesName>();
    for (const [name, from, to, dark] of [['лес 2', 2150, 4200, 0], ['город 4', 1900, 3200, 1], ['озеро 1', 2300, 3200, 1]] as const) {
      // Down the middle of the road and along both of its edges, briskly.
      for (const [shoulder, speed] of [[0, 30], [1, 15], [-1, 15], [1, 4]] as const) {
        const w = free(name, 'summer');
        const { road } = w.terrain;
        const life = new Life(w, [], new Company(w));
        const car = new Car(w, CARS[0].config, CARS[0].engine);
        for (let s = from; s < (speed < 10 ? from + 400 : to); s += speed / 60) {
          const h = road.at(road.heading, s);
          const u = shoulder * (road.at(road.halfWidth, s) + 0.5);
          car.place(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u, h);
          car.velocity.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
          life.update(1 / 60, car, dark, 0);
          for (const a of life.cast) {
            if (!newcomers.has(a.kind) || a.gone) continue;
            met.add(a.kind);
            const [px, pz] = [a.x - car.position.x, a.z - car.position.z];
            const inside = Math.abs(px * Math.sin(h) + pz * Math.cos(h)) < 2.4 && Math.abs(px * Math.cos(h) - pz * Math.sin(h)) < 1.2;
            expect(inside, `${name} ${a.kind} на ${Math.round(s)} при ${speed}`).toBe(false);
          }
        }
        life.dispose();
      }
    }
    expect([...met].sort()).toEqual([...newcomers].sort());
  });
});
