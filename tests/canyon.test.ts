import { describe, expect, it } from 'vitest';
import { pipe } from '../src/audio/echo';
import { headlights } from '../src/game/air';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { Life } from '../src/render/life';
import { DEPTH, RING } from '../src/world/canyon';
import { Lands } from '../src/world/lands';
import { roadsideProps, STRETCH } from '../src/world/props';
import { ROAD_STEP } from '../src/world/road';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const free = (seed: number) => new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
const spot = newSample();
/** The beginning of the first canyon that is one from wall to wall for a while. */
function firstCanyon(w: World): number {
  const { canyon } = w.terrain;
  let s = 1000;
  while (canyon.share(s) < 1) s += 50;
  return s;
}

describe('каньон', () => {
  it('стены стоят с обеих сторон, а дорога по дну остаётся ровной', () => {
    for (const seed of [1, 2, 3]) {
      const w = free(seed);
      const { road } = w.terrain;
      const from = firstCanyon(w);
      let [walls, places] = [0, 0];
      for (let s = from; s < from + 1200; s += 20) {
        const h = road.at(road.heading, s);
        const y = (u: number) => w.height(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u);
        const bottom = road.at(road.y, s);
        for (const u of [-2.5, 0, 2.5]) expect(Math.abs(y(u) - bottom)).toBeLessThan(1.3);
        // On the inside of a hairpin the other leg of the road is where a wall would be.
        for (const side of [1, -1]) {
          places++;
          if (y(side * 45) - bottom > DEPTH * 0.6) walls++;
        }
      }
      expect(walls / places).toBeGreaterThan(0.75);
    }
  });

  it('красный бывает только после сухих краёв, серый после остальных', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 25; seed++) {
      const lands = new Lands(seed, true);
      let before = lands.at(0);
      for (let s = 0; s < 150_000; s += 100) {
        const now = lands.at(s);
        // A town takes the place of another country, and the canyon behind it keeps the look it had from that one.
        if (now !== before && now === 'canyon' && before !== 'city') {
          const { canyon } = lands.look(s + 500);
          expect(canyon).toBe(['desert', 'red', 'steppe'].includes(before) ? 'red' : 'gorge');
          seen.add(lands.label(s + 500));
        }
        before = now;
      }
    }
    expect(seen).toEqual(new Set(['Красный каньон', 'Тёмное ущелье']));
  });

  it('тоннели видно заранее, в них нет ни домов, ни деревьев, ни событий, и дорога свободна', () => {
    let tunnels = 0;
    for (const seed of [1, 2, 3, 4]) {
      const w = free(seed);
      const { road, canyon, deeds, land } = w.terrain;
      for (const t of canyon.near(1000, 90_000)) {
        tunnels++;
        expect(Math.round(t.to - t.from) % RING).toBe(0);
        for (let s = t.from - 34; s <= t.to; s += ROAD_STEP) expect(Math.abs(road.curvature[Math.round(s / ROAD_STEP)])).toBeLessThan(1 / 70);
        for (const f of land.fordsNear(t.from, 300)) expect(f.s < t.from - 30 || f.s > t.to + 30).toBe(true);
        for (const d of deeds!.between(t.from, t.to)) expect(['traffic', 'dust']).toContain(d.kind);
        for (let k = Math.floor(t.from / 128); k <= Math.floor(t.to / 128); k++) {
          for (const p of roadsideProps(w.terrain, k)) {
            const g = w.locate(p.x, p.z, spot);
            if (canyon.inside(g.s) < 1 || g.d > 12) continue;
            expect(['ring', 'mouth', 'leg']).toContain(p.kind);
            if (p.type === 'solid') expect(g.d - p.radius).toBeGreaterThan(g.halfWidth + 0.6);
          }
        }
      }
    }
    expect(tunnels).toBeGreaterThan(8);
    expect(roadsideProps(new World(1).terrain, 30, false).length / STRETCH).toBeGreaterThan(0);
  });

  it('в тоннеле машину ничто не держит', () => {
    let tunnels = 0;
    for (const seed of [1, 2, 3]) {
      const w = free(seed);
      const { road, canyon } = w.terrain;
      let left = 2;
      for (const t of canyon.near(1000, 60_000)) {
        if (left-- === 0) break;
        tunnels++;
        const car = new Car(w);
        const pilot = new Autopilot();
        pilot.pace = 1;
        const from = t.from - 60;
        road.ensureLength(t.to + 300);
        const h = road.at(road.heading, from);
        car.place(road.at(road.x, from), road.at(road.z, from), h);
        car.velocity.set(Math.sin(h) * 28, 0, Math.cos(h) * 28);
        for (const wheel of car.wheels) wheel.omega = 28 / car.config.wheelRadius;
        let slowest = Infinity;
        let s = from;
        for (let i = 0; s < t.to && i < 30 / DT; i++) {
          if (i % 4 === 0) pilot.update(car, w);
          car.step(DT, pilot.input);
          s = w.progress(car.position.x, car.position.z);
          if (s > t.from) slowest = Math.min(slowest, car.speed * 3.6);
        }
        expect(s).toBeGreaterThanOrEqual(t.to);
        expect(slowest).toBeGreaterThan(60);
      }
    }
    expect(tunnels).toBeGreaterThan(4);
  });

  it('под крышей темно и сухо, а в заездах на время каньонов нет', () => {
    const w = free(2);
    const t = w.terrain.canyon.near(1000, 200_000).next().value!;
    expect(w.terrain.canyon.roof((t.from + t.to) / 2)).toBe(1);
    expect(w.terrain.canyon.roof(t.from - 5)).toBe(0);
    const state = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
    for (const [season, weather] of [['winter', 'blizzard'], ['summer', 'storm'], ['autumn', 'rain']] as const) {
      const wild = new World(2, { season, weather, lively: true, deeds: true });
      const inside = wild.roadState((t.from + t.to) / 2, state);
      expect(inside.wet + inside.mud + inside.snow + inside.ice + inside.leaves).toBe(0);
      const outside = wild.roadState(t.from - 40, state);
      expect(outside.wet + outside.snow).toBeGreaterThan(0.15);
    }
    const timed = new World(2, { season: 'summer', weather: 'clear' }).terrain.canyon;
    expect(timed.near(0, 100_000).next().value).toBeUndefined();
    expect(timed.share(50_000)).toBe(0);
  });

  it('днём фары горят только в глубине тоннеля и гаснут до выезда на солнце', () => {
    const w = free(1);
    const t = [...w.terrain.canyon.near(1000, 60_000)].find((it) => it.to - it.from > 60)!;
    const middle = (t.from + t.to) / 2;
    expect(headlights(0, w, middle - 5, 1)).toBeGreaterThan(0.5);
    for (const s of [t.from - 30, t.from, t.to - 24, t.to - 5, t.to + 5]) expect(headlights(0, w, s, 1)).toBe(0);
    // Whoever has turned round drives out at the other end.
    expect(headlights(0, w, middle + 5, -1)).toBeGreaterThan(0.5);
    expect(headlights(0, w, t.from + 15, -1)).toBe(0);
    for (const s of [t.from - 30, t.to - 5]) expect(headlights(1, w, s, 1)).toBe(1);
    expect(headlights(1, w, middle - 5, 1)).toBeGreaterThanOrEqual(1);
    // Under a cliff with a waterfall one side is open, and it is light enough.
    const cliff = w.terrain.crossings!.ledgesBetween(0, 300_000).next().value!;
    expect(w.roof((cliff.from + cliff.to) / 2)).toBe(1);
    expect(headlights(0, w, (cliff.from + cliff.to) / 2, 1)).toBe(0);
  });

  it('козы стоят на уступах, и до дороги им далеко', () => {
    let goats = 0;
    for (const seed of [1, 3]) {
      const w = free(seed);
      const { road } = w.terrain;
      const from = firstCanyon(w) + 100;
      road.ensureLength(from + 2600);
      const car = new Car(w);
      const pilot = new Autopilot();
      const life = new Life(w);
      car.place(road.at(road.x, from), road.at(road.z, from), road.at(road.heading, from));
      for (let i = 0, s = from; s < from + 1600 && i < 110 / DT; i++) {
        if (i % 4 === 0) pilot.update(car, w);
        car.step(DT, pilot.input);
        if (i % 4) continue;
        life.update(DT * 4, car, 0, 0);
        s = w.progress(car.position.x, car.position.z);
        for (const a of life.cast) {
          if (a.kind !== 'goat') continue;
          goats++;
          expect(Math.hypot(a.x - car.position.x, a.z - car.position.z)).toBeGreaterThan(8);
        }
      }
    }
    expect(goats).toBeGreaterThan(0);
  });

  it('гул тоннеля затихает за секунду и не щёлкает', () => {
    const x = pipe(24_000, 5);
    const loud = (from: number, to: number) => Math.sqrt(x.slice(from * 24_000, to * 24_000).reduce((n, v) => n + v * v, 0) / ((to - from) * 24_000));
    expect(x.every((v) => Number.isFinite(v) && Math.abs(v) < 1.5)).toBe(true);
    expect(loud(0, 0.1)).toBeGreaterThan(loud(0.4, 0.5) * 3);
    expect(loud(1.1, 1.2)).toBeLessThan(loud(0, 0.1) * 0.03);
    expect(Math.abs(x[x.length - 1])).toBeLessThan(0.01);
  });
});
