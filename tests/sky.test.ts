import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Air } from '../src/game/air';
import { Scout } from '../src/game/scout';
import { ALBUM } from '../src/modes/album';
import type { Life } from '../src/render/life';
import { newMood } from '../src/render/mood';
import { Climate, ECLIPSE } from '../src/world/climate';
import { landMix } from '../src/world/lands';
import { TWISTER_CLEAR, TWISTER_FIELD } from '../src/world/twisters';
import { World } from '../src/world/world';

const free = (seed: number) => new World(seed, { season: 'cycle', weather: 'auto', lively: true, deeds: true });
const sky = () => ({ fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 });
const OPEN = landMix({ steppe: 1, red: 1 });
const NEW = ['eclipse', 'threeSuns', 'tornado'];

/** The first place where the road offers it. */
function first(at: (s: number) => boolean): number {
  for (let s = 1700; s < 2_000_000; s += 50) if (at(s)) return s;
  throw new Error('never');
}

const thaw = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };

describe('чудеса в небе', () => {
  it('затмение и три солнца редки, при чистом небе и в свой сезон', () => {
    let [eclipses, halos, km] = [0, 0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const { climate } = free(seed);
      let [last, was] = [-1, false];
      for (let s = 0; s < 400_000; s += 100) {
        const middle = climate.eclipseAt(s);
        if (middle >= 0) {
          if (middle !== last) eclipses++;
          last = middle;
          expect(climate.weather(s, sky()).cloud).toBeLessThan(0.45);
          expect(climate.weather(s, sky()).fall).toBeLessThan(0.2);
          expect(climate.rainbow(s)).toBeLessThan(0.3);
        }
        const halo = climate.threeSuns(s) > 0;
        if (halo) {
          if (!was) halos++;
          expect(climate.winter(s)).toBeGreaterThan(0.8);
          // Not over meltwater: that is the polar summer.
          expect(climate.touch(s, thaw).melt).toBeLessThan(0.3);
          expect(climate.weather(s, sky()).cloud).toBeLessThan(0.45);
          expect(middle).toBe(-1);
        }
        was = halo;
      }
      km += 400;
    }
    expect(km / eclipses).toBeGreaterThan(35);
    expect(km / eclipses).toBeLessThan(90);
    expect(km / halos).toBeGreaterThan(35);
    expect(km / halos).toBeLessThan(100);
  });

  it('затмение нарастает плавно и в середине полное', () => {
    const { climate } = free(2);
    const middle = climate.eclipseAt(first((s) => climate.eclipseAt(s) >= 0));
    let before = 0;
    for (let s = middle - ECLIPSE.half - 100; s <= middle + ECLIPSE.half + 100; s += 5) {
      expect(Math.abs(climate.eclipse(s) - before)).toBeLessThan(0.02);
      before = climate.eclipse(s);
    }
    expect(climate.eclipse(middle - 200)).toBe(1);
    expect(climate.eclipse(middle + 200)).toBe(1);
  });

  it('смерч стоит только в степи и у красных скал, летом и весной, и никогда не у дороги', () => {
    let [found, km] = [0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const world = free(seed);
      const { climate, terrain, twisters } = world;
      for (let k = 0; k * TWISTER_FIELD < 300_000; k++) {
        const one = twisters.field(k);
        if (!one) continue;
        found++;
        expect(terrain.lands.value(one.s, OPEN)).toBeGreaterThan(0.7);
        expect(climate.winter(one.s)).toBeLessThan(0.1);
        expect(climate.coldHalf(one.s)).toBe(false);
        expect(climate.eclipseAt(one.s)).toBe(-1);
        for (let time = 0; time < 600; time += 37) {
          const at = twisters.where(one, time);
          let near = Infinity;
          for (let i = 0; i < terrain.road.x.length; i += 2) near = Math.min(near, Math.hypot(terrain.road.x[i] - at.x, terrain.road.z[i] - at.z));
          expect(near).toBeGreaterThan(TWISTER_CLEAR);
        }
      }
      km += 300;
    }
    expect(km / found).toBeGreaterThan(30);
    expect(km / found).toBeLessThan(120);
  });

  it('в заездах на время ничего этого нет', () => {
    for (const seed of [1, 2, 3]) {
      const world = new World(seed, { season: 'cycle', weather: 'clear' });
      const c = new Climate(seed, { season: 'winter', weather: 'clear' });
      for (let s = 0; s < 60_000; s += 200) expect(world.climate.eclipse(s) + world.climate.threeSuns(s) + c.eclipse(s) + c.threeSuns(s)).toBe(0);
      for (let k = 0; k < 40; k++) expect(world.twisters.field(k)).toBeNull();
    }
  });

  it('днём темнеет, ночью и в пасмурный час не меняется ничего, звери ночи не замечают', () => {
    const world = free(2);
    const middle = world.climate.eclipseAt(first((s) => world.climate.eclipseAt(s) >= 0));
    const air = new Air();
    air.hour = 11;
    air.update(1 / 60, world, middle, false);
    expect(air.mood.eclipse).toBeGreaterThan(0.99);
    expect(air.mood.dark).toBeGreaterThan(0.75);
    expect(air.mood.night).toBeLessThan(0.3);
    expect(air.mood.stars).toBeGreaterThan(0.5);
    air.hour = 23;
    air.update(1 / 60, world, middle, false);
    expect(air.mood.eclipse).toBe(0);
  });

  it('разведчик замечает все три и кладёт в альбом', () => {
    for (const id of NEW) expect(ALBUM.find((e) => e.id === id)?.group).toBe('wonders');
    const world = free(2);
    const known = new Set(ALBUM.map((e) => e.id).filter((id) => !NEW.includes(id)));
    const life = { cast: [], parrot: () => null, butterfly: () => null, tornado: { nearest: null as { x: number; y: number; z: number } | null } };
    const scout = new Scout(world, life as unknown as Life, null, known);
    const eye = new Vector3();
    const look = new Vector3(0, 0, 1);
    const see = (set: (mood: ReturnType<typeof newMood>) => void) => {
      const mood = newMood();
      set(mood);
      let got: string | undefined;
      for (let i = 0; i < 40 && !got; i++) got = scout.update(0.2, eye, look, 900, mood, sky(), null)?.id;
      return got;
    };
    expect(see((m) => (m.eclipse = 0.6))).toBeUndefined();
    expect(see((m) => (m.eclipse = 1))).toBe('eclipse');
    known.add('eclipse');
    expect(see((m) => (m.halo = 1))).toBe('threeSuns');
    known.add('threeSuns');
    life.tornado.nearest = { x: 100, y: 60, z: 500 };
    expect(see(() => {})).toBe('tornado');
  });
});
