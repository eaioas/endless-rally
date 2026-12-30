import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Rescue } from '../src/game/rescue';
import { Company, VEHICLES } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { Shelter } from '../src/render/effects/shelter';
import { STRETCH } from '../src/world/props';
import { ROAD_STEP } from '../src/world/road';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT, IDLE } from './helpers';

const free = (name: string, season: 'summer' | 'winter' = 'summer', weather: 'clear' | 'rain' = 'clear') => new World(hashString(name), { season, weather, lively: true, deeds: true });
const ROADS = ['мост 1', 'мост 2', 'мост 5', 'мост 8', 'водопад 1', 'водопад 3', 'ущелье 4'];
const FAR = 60_000;
const g = newSample();
/** A point beside the road. */
const beside = ({ terrain: { road } }: World, s: number, u: number): [number, number] => {
  const h = road.at(road.heading, s);
  return [road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u];
};

describe('мосты и водопады', () => {
  it('в заездах на время их нет, рекорды прежние', () => {
    expect(new World(7, { season: 'summer', weather: 'clear' }).terrain.crossings).toBeNull();
  });

  it('встречаются редко, а мосты двух видов чередуются', () => {
    let [bridges, ledges, veils] = [0, 0, 0];
    for (const name of ROADS) {
      const c = free(name).terrain.crossings!;
      let last = '';
      for (const b of c.bridgesBetween(0, FAR)) {
        expect(b.look).not.toBe(last);
        last = b.look;
        bridges++;
      }
      for (const _ of c.ledgesBetween(0, FAR)) ledges++;
      for (const _ of c.veilsBetween(0, FAR)) veils++;
    }
    const each = (ROADS.length * FAR) / 1000;
    expect(each / bridges).toBeGreaterThan(8);
    expect(each / bridges).toBeLessThan(35);
    for (const n of [ledges, veils]) expect(n).toBeGreaterThan(3);
  });

  it('не стоят там, где уже что-то есть: тоннели, посёлки, броды, трамплины, события', () => {
    for (const name of ROADS) {
      const { terrain } = free(name);
      const { crossings, road, land, canyon, lands } = terrain;
      const deeds = terrain.deeds!;
      deeds.ensure(FAR);
      for (const p of [...crossings!.bridgesBetween(0, FAR), ...crossings!.ledgesBetween(0, FAR)]) {
        const what = `${name}, ${p.kind} ${p.from}`;
        expect(['sea', 'city', 'desert', 'canyon'], what).not.toContain(lands.at(p.from));
        expect([...canyon.near(p.from, p.to)], what).toHaveLength(0);
        expect(road.jumps.some((j) => j.s > p.from && j.s < p.to), what).toBe(false);
        expect([...land.fordsNear(p.from, 100)].some((f) => f.s > p.from - 20 && f.s < p.to + 20), what).toBe(false);
        // Only cars and dust storms pass here.
        expect(deeds.list.filter((d) => d.to > p.from && d.from < p.to && d.kind !== 'traffic' && d.kind !== 'dust').map((d) => d.kind), what).toEqual([]);
        for (const side of [1, -1]) expect(land.plot(Math.floor(p.from / ROAD_STEP / STRETCH), side), what).not.toBe('village');
      }
    }
  });

  it('настил продолжает дорогу без ступеньки, а под ним глубоко и течёт река', () => {
    for (const name of ROADS) {
      const world = free(name);
      const { crossings, road } = world.terrain;
      for (const b of crossings!.bridgesBetween(0, 12_000)) {
        for (const end of [b.from, b.to]) expect(Math.abs(crossings!.deck(b, end) - road.at(road.y, end))).toBeLessThan(0.01);
        for (let s = b.from - 6; s < b.to + 6; s += 0.5) expect(Math.abs(world.height(...beside(world, s + 0.5, 1)) - world.height(...beside(world, s, 1))), `${name} ${s}`).toBeLessThan(0.16);
        const middle = (b.from + b.to) / 2;
        world.terrain.sample(...beside(world, middle, 0), g);
        expect(g.y - g.floor!).toBeGreaterThan(13);
        expect(g.water).toBe(-Infinity);
        // Beside the deck one looks down at the water.
        world.terrain.sample(...beside(world, middle, 9), g);
        expect(g.water).toBeCloseTo(b.level);
      }
    }
  });

  it('на настиле ничего не стоит, и ничего не растёт там, где канаты уходят в землю', () => {
    for (const name of ROADS) {
      const world = free(name);
      const { crossings, road } = world.terrain;
      for (const b of crossings!.bridgesBetween(0, 12_000)) {
        for (let s = b.from - 16; s < b.to + 16; s += 8) {
          const [x, z] = beside(world, s, 0);
          for (const p of world.obstacles(x, z)) {
            world.terrain.sample(p.x, p.z, g);
            const edge = g.d - g.halfWidth - p.radius;
            if (g.s < b.from - 14 || g.s > b.to + 14 || p.type !== 'solid' || p.y + p.height < road.at(road.y, g.s) - 1.5) continue;
            expect(edge, `${name} ${s}`).toBeGreaterThan(0.5);
          }
        }
      }
    }
  });

  it('с моста не упасть, и под водопадом не выехать в озеро', () => {
    for (const name of ['мост 1', 'мост 5', 'мост 8', 'водопад 1', 'водопад 3']) {
      const world = free(name);
      const { crossings, road } = world.terrain;
      const place = crossings!.bridgesBetween(0, 8000).next().value ?? crossings!.ledgesBetween(0, 8000).next().value!;
      for (const spec of [CARS[0], CARS[1]]) {
        for (const [kmh, deg] of [[60, 60], [90, -12], [140, 12], [140, -35], [180, 12], [180, -20]]) {
          const car = new Car(world, spec.config, spec.engine);
          const s = place.from + 10;
          const h = road.at(road.heading, s) + (deg * Math.PI) / 180;
          car.place(road.at(road.x, s), road.at(road.z, s), h);
          car.velocity.set((Math.sin(h) * kmh) / 3.6, 0, (Math.cos(h) * kmh) / 3.6);
          for (let i = 0; i < 360; i++) {
            car.step(DT, { ...IDLE, throttle: 1 });
            if (i % 6) continue;
            world.terrain.sample(car.position.x, car.position.z, g);
            if (g.s > place.to || g.s < place.from) break;
            expect(g.d - g.halfWidth, `${name} ${spec.id} ${kmh} км/ч ${deg}°`).toBeLessThan(2.4);
          }
        }
      }
    }
  });

  it('попутные машины на мосту держатся внутри перил, даже когда на них едут', () => {
    const world = free('мост 1');
    const { crossings, road, deeds } = world.terrain;
    deeds!.ensure(8000);
    const b = crossings!.bridgesBetween(0, 8000).next().value!;
    const deed = deeds!.list.find((d) => d.kind === 'traffic' && d.from < b.from && d.to > b.to)!;
    expect(deed).toBeDefined();
    const company = new Company(world);
    const car = new Car(world, CARS[0].config, CARS[0].engine);
    let met = 0;
    let s = deed.from - 60;
    for (let i = 0; i < 90 * 60; i++) {
      // The player swerves behind them and tries to push them off.
      const v = company.vehicles.at(-1);
      const pace = v && v.s - s < 9 ? v.v + 1 : 24;
      s += pace / 60;
      const u = 3.2 * Math.sin(i / 50);
      const h = road.at(road.heading, s);
      car.position.set(road.at(road.x, s) + Math.cos(h) * u, 0, road.at(road.z, s) - Math.sin(h) * u);
      car.velocity.set(Math.sin(h) * pace, 0, Math.cos(h) * pace);
      company.update(1 / 60, car, s);
      for (const w of company.vehicles) {
        if (!crossings!.bridgeAt(w.s)) continue;
        met++;
        expect(Math.abs(w.u) + VEHICLES[w.kind].half, `${w.kind} на ${w.s.toFixed(0)}`).toBeLessThan(road.at(road.halfWidth, w.s) + 0.9);
      }
    }
    expect(met).toBeGreaterThan(200);
  });

  it('под скалой сухо, а на настиле не бывает грязи', () => {
    const state = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
    const rainy = free('водопад 1', 'summer', 'rain');
    const l = rainy.terrain.crossings!.ledgesBetween(0, 8000).next().value!;
    expect(rainy.roadState(l.from - 60, state).wet).toBeGreaterThan(0.3);
    expect(rainy.roadState((l.from + l.to) / 2, state).wet).toBe(0);
    expect(rainy.roof((l.from + l.to) / 2)).toBe(1);
    const world = free('мост 1', 'summer', 'rain');
    const b = world.terrain.crossings!.bridgesBetween(0, 8000).next().value!;
    const middle = (b.from + b.to) / 2;
    expect(world.roadState(middle, state).mud).toBe(0);
    expect(world.surfaceName(...beside(world, middle, 0))).toBe('planks');
    expect(free('мост 1', 'winter').surfaceName(...beside(world, middle, 0))).toMatch(/snow|ice/);
  });

  it('дождь не рисуется под скалой ещё до того, как туда заедешь', () => {
    const world = free('водопад 1', 'summer', 'rain');
    const { terrain } = world;
    const l = terrain.crossings!.ledgesBetween(0, FAR).next().value!;
    const shelter = new Shelter(world);
    const { dryAt, dryWay, dryHalf } = shelter.uniforms;
    const camera = new Vector3(12, 5, 7);
    /** The same question as in the shader. */
    const dry = (s: number, u: number, up: number) => {
      const [x, z] = beside(world, s, u);
      const d = new Vector3(x, terrain.road.at(terrain.road.y, s) + up, z).sub(camera).sub(dryAt.value);
      const [along, across] = [d.x * dryWay.value.x + d.z * dryWay.value.y, d.x * dryWay.value.y - d.z * dryWay.value.x];
      return d.y < 0 && Math.abs(along) < dryHalf.value.x && Math.abs(across) < dryHalf.value.y;
    };
    // From in front of it, from under it and from behind.
    for (const s of [l.from - 90, l.from - 20, (l.from + l.to) / 2, l.to + 40]) {
      shelter.update(s, camera);
      for (let q = l.from; q <= l.to; q += 4) for (const u of [-4, 0, 4]) expect(dry(q, u, 3), `${s} ${q} ${u}`).toBe(true);
      for (const q of [l.from - 9, l.to + 9]) expect(dry(q, 0, 3)).toBe(false);
      // Beyond the falling water it rains.
      expect(dry((l.from + l.to) / 2, -l.side * 11, 3)).toBe(false);
    }
    shelter.update(l.from - 400, camera);
    expect(dry(l.from + 20, 0, 3)).toBe(false);
  });

  it('упавшую в ущелье машину возвращает на дорогу, а езду под гору не трогает', () => {
    const car = { position: { y: 20 }, depth: 0, upright: 1, velocity: { lengthSq: () => 100 } };
    const rescue = new Rescue();
    const run = (seconds: number, sink: number, gorge: boolean) => {
      let out = null;
      for (let t = 0; t < seconds && !out; t += DT) {
        car.position.y -= sink * DT;
        out = rescue.step(DT, car as unknown as Car, gorge);
      }
      return out;
    };
    // Down a long slope at speed, then along the bottom of a gorge.
    expect(run(20, 2.4, false)).toBeNull();
    expect(run(5, 0, true)).toBeNull();
    // Over the edge.
    expect(run(1.2, 14, true)).toBeNull();
    expect(run(3, 0, true)).toBe('fallen');
  });
});
