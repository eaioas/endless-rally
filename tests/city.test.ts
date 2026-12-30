import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { Life } from '../src/render/life';
import { HOUSES } from '../src/world/city';
import { Lands } from '../src/world/lands';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const free = (seed: number) => new World(seed, { season: 'cycle', weather: 'auto', lively: true, deeds: true });
const spot = newSample();
/** Roads that soon lead into a town: under leaves, and between works. */
const TOWNS = ['город 2', 'город 4'].map((name) => hashString(name));

function town(world: World): { from: number; to: number } {
  for (let s = 0; ; s += 200) {
    const part = world.terrain.lands.townAt(s);
    if (part) return part;
  }
}

describe('заброшенный город', () => {
  it('встаёт только на место обычных краёв: старые дороги ведут туда же, куда раньше', () => {
    const at = (name: string, s: number) => new Lands(hashString(name), true).at(s);
    expect(at('лёд 5', 3000)).toBe('sea');
    expect(at('море 2', 3000)).toBe('sea');
    const looks = new Set<string>();
    let [parts, towns] = [0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const lands = new Lands(seed, true);
      let before = lands.at(0);
      for (let s = 0; s < 200_000; s += 100) {
        const now = lands.at(s);
        if (now === before) continue;
        const pair = [before, now];
        if (pair.includes('city')) for (const other of ['desert', 'jungle', 'sea']) expect(pair).not.toContain(other);
        before = now;
        parts++;
        if (now !== 'city') continue;
        towns++;
        looks.add(lands.look(s + 400).city);
      }
    }
    expect(looks.size).toBe(2);
    expect(towns / parts).toBeGreaterThan(0.06);
    expect(towns / parts).toBeLessThan(0.16);
  });

  it.each(TOWNS)('дома стоят в стороне от дороги и не друг в друге, дорога %i', (seed) => {
    const w = free(seed);
    const { city, road } = w.terrain;
    const part = town(w);
    let count = 0;
    for (let k = Math.floor(part.from / 128) - 4; k < part.to / 128; k++) {
      for (const h of city.houses(k)) {
        count++;
        const [half, deep] = HOUSES[h.kind];
        for (const l of [-1, -0.5, 0, 0.5, 1]) {
          for (const f of [-1, 1]) {
            const [x, z] = [h.x + Math.cos(h.turn) * l * half + Math.sin(h.turn) * f * deep, h.z - Math.sin(h.turn) * l * half + Math.cos(h.turn) * f * deep];
            const g = w.locate(x, z, spot);
            expect(g.d).toBeGreaterThan(g.halfWidth + 1.5);
          }
        }
        for (const o of [...city.houses(k), ...city.houses(k + 1)]) if (o !== h) expect(Math.hypot(o.x - h.x, o.z - h.z)).toBeGreaterThan(Math.min(deep, HOUSES[o.kind][1]) * 1.5);
      }
      for (const p of w.stretchProps(k)) {
        if (p.type !== 'solid') continue;
        const g = w.locate(p.x, p.z, spot);
        expect(g.d - p.radius).toBeGreaterThan(g.halfWidth);
      }
    }
    expect(count).toBeGreaterThan(60);
    expect(w.surfaceName(road.at(road.x, part.from + 1000), road.at(road.z, part.from + 1000))).toMatch(/asphalt|snow|ice/);
  });

  it('звери на улицах есть, сквозь стены не бегают, и сбить их нельзя', () => {
    const kinds = new Set<string>();
    for (const seed of TOWNS) {
      const w = free(seed);
      const { road, city } = w.terrain;
      const part = town(w);
      road.ensureLength(part.to + 500);
      const life = new Life(w);
      const car = new Car(w);
      const speed = 28;
      for (let s = part.from + 300, i = 0; s < part.from + 2300; s += speed / 60, i++) {
        const h = road.at(road.heading, s);
        car.place(road.at(road.x, s), road.at(road.z, s), h);
        car.velocity.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
        life.update(1 / 60, car, 0, 0);
        if (i % 6) continue;
        for (const a of life.cast) {
          kinds.add(a.kind);
          expect(Math.hypot(a.x - car.position.x, a.z - car.position.z), a.kind).toBeGreaterThan(a.habit ? 1.8 : 3);
          expect(city.taken(a.x, a.z, w.routeAt(a.z)), a.kind).toBe(false);
        }
      }
    }
    expect(kinds.has('fox')).toBe(true);
    expect(kinds.has('deer')).toBe(true);
    expect(kinds.has('cow')).toBe(false);
  });

  it('в городе горит одно окно, и видно его с дороги', () => {
    for (const seed of TOWNS) {
      const w = free(seed);
      const part = town(w);
      const lit = w.terrain.city.light(part.from + 500)!;
      expect(lit).not.toBeNull();
      expect(w.locate(lit.x, lit.z, spot).d).toBeLessThan(24);
      let windows = 0;
      for (let k = Math.floor(part.from / 128); k < part.to / 128; k++) windows += w.stretchProps(k).filter((p) => p.kind === 'lastLight').length;
      expect(windows).toBe(1);
    }
  });

  it.each(TOWNS)('автопилот проезжает его и ни во что не врезается, дорога %i', (seed) => {
    const w = free(seed);
    const { road } = w.terrain;
    const part = town(w);
    const [from, to] = [part.from - 200, part.from + 2200];
    road.ensureLength(to + 500);
    const car = new Car(w);
    const pilot = new Autopilot();
    car.place(road.at(road.x, from), road.at(road.z, from), road.at(road.heading, from));
    let s = from;
    for (let i = 0; s < to && i < 200 / DT; i++) {
      if (i % 4 === 0) pilot.update(car, w);
      car.step(DT, pilot.input);
      if (i % 12) continue;
      const g = w.locate(car.position.x, car.position.z, spot);
      expect(g.d).toBeLessThan(g.halfWidth + 2.5);
      s = g.s;
    }
    expect(s).toBeGreaterThanOrEqual(to);
  });
});
