import { describe, expect, it } from 'vitest';
import { loadDeed, saveDeed } from '../src/core/save';
import { DeedRun, type DeedEvent } from '../src/modes/deedRun';
import { Autopilot } from '../src/modes/autopilot';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { propParts } from '../src/render/propShapes';
import { FINDS } from '../src/world/deeds';
import { NATIVE } from '../src/world/finds';
import { PLOT_LENGTH } from '../src/world/land';
import { STRETCH, roadsideProps } from '../src/world/props';
import { ROAD_STEP } from '../src/world/road';
import { mailAfter } from '../src/world/settlement';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

const free = (seed: number) => new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
const spot = newSample();

/** Puts a car on the road at full speed and lets the autopilot steer. */
function drive(world: World, from: number, to: number, kmh: number): { events: DeedEvent[]; car: Car; run: DeedRun } {
  const { road } = world.terrain;
  road.ensureLength(to + 300);
  const car = new Car(world, CARS[0].config, CARS[0].engine);
  const pilot = new Autopilot();
  const run = new DeedRun(world.terrain);
  const h = road.at(road.heading, from);
  car.place(road.at(road.x, from), road.at(road.z, from), h);
  car.velocity.set(Math.sin(h), 0, Math.cos(h)).multiplyScalar(kmh / 3.6);
  for (const w of car.wheels) w.omega = kmh / 3.6 / 0.32;
  const events: DeedEvent[] = [];
  for (let i = 0; i < 120 * 120; i++) {
    const s = world.progress(car.position.x, car.position.z);
    if (s > to) break;
    const input = pilot.update(car, world);
    car.step(DT, { ...input, throttle: car.speed * 3.6 < kmh ? 0.7 : 0, brake: car.speed * 3.6 > kmh + 8 ? 0.5 : 0 });
    world.locate(car.position.x, car.position.z, spot);
    const e = run.step(DT, car, s, spot.d - spot.halfWidth);
    if (e) events.push(e);
  }
  return { events, car, run };
}

describe('события в дороге', () => {
  it('стоят не слишком часто, не повторяются подряд и всегда на тех же местах', () => {
    const all = new Set<string>();
    for (const seed of [1, 2, 3, 4]) {
      const a = free(seed).terrain.deeds!;
      const b = free(seed).terrain.deeds!;
      a.ensure(30_000);
      for (let s = 0; s < 30_000; s += 700) b.ensure(s);
      b.ensure(30_000);
      expect(b.list).toEqual(a.list);
      expect(a.list.length).toBeGreaterThan(18);
      const kinds = new Set(a.list.map((d) => d.kind));
      // Where a town stands there are fewer kinds, and thirty kilometres may hold two of them.
      expect(kinds.size).toBeGreaterThan(5);
      for (const kind of kinds) all.add(kind);
      expect(b.finds).toEqual(a.finds);
      a.ensure(130_000);
      for (const d of a.list) all.add(d.kind);
      const { lands } = free(seed).terrain;
      // All general finds come before the first one of them repeats; those of a country stand only there.
      const general = a.finds.filter((f) => !NATIVE[f.kind]).map((f) => f.kind);
      const every = FINDS.filter((k) => !NATIVE[k]).length;
      for (let i = 0; i + every <= general.length; i += every) expect(new Set(general.slice(i, i + every)).size).toBe(every);
      expect(new Set(general.slice(0, every)).size).toBe(Math.min(every, general.length));
      for (const f of a.finds) if (NATIVE[f.kind]) expect(lands.at(f.s)).toBe(NATIVE[f.kind]);
      for (let i = 1; i < a.list.length; i++) {
        // A herd is announced 45 m before the place that was drawn for it.
        expect(a.list[i].from - a.list[i - 1].to).toBeGreaterThan(280);
        expect(a.list[i].kind).not.toBe(a.list[i - 1].kind);
      }
    }
    expect(all.size).toBe(9);
  });

  it('то, что попадает в альбом, встречается редко, остальное как раньше', () => {
    const count = new Map<string, number>();
    let finds = 0;
    let villages = 0;
    /** Metres of road through empty towns, where nobody lives. */
    let empty = 0;
    const seeds = [1, 2, 3, 4];
    const long = 200_000;
    for (const seed of seeds) {
      const { deeds, land, lands } = free(seed).terrain;
      for (let s = 0; s < long; s += 200) if (lands.at(s) === 'city') empty += 200;
      deeds!.ensure(long);
      for (const d of deeds!.list) count.set(d.kind, (count.get(d.kind) ?? 0) + 1);
      finds += deeds!.finds.length;
      expect(deeds!.finds[0].s).toBeLessThan(8000);
      for (let i = 1; i < deeds!.finds.length; i++) expect(deeds!.finds[i].s - deeds!.finds[i - 1].s).toBeGreaterThan(4900);
      for (let twin = 1; twin < long / (PLOT_LENGTH * 2); twin++) if (land.plot(twin * 2, 1) === 'village') villages++;
    }
    /** Kilometres of road for one of them. */
    const every = (n: number) => (long * seeds.length) / 1000 / n;
    for (const kind of ['herd', 'train', 'dust']) expect(every(count.get(kind) ?? 0)).toBeGreaterThan(35);
    for (const kind of ['traffic', 'jump', 'drift']) expect(every(count.get(kind)!)).toBeLessThan(9);
    expect(every(finds)).toBeGreaterThan(6.5);
    expect(every(finds)).toBeLessThan(10);
    const settled = every(villages) * (1 - empty / (long * seeds.length));
    expect(settled).toBeGreaterThan(8);
    expect(settled).toBeLessThan(11);
  });

  it('участок заноса длинный, каждый раз другой, и поворотов на нём хватает', () => {
    const lengths = new Set<number>();
    const shapes = new Set(propParts().map((p) => p.kind));
    for (const seed of [1, 2, 3, 4, 5]) {
      const { terrain } = free(seed);
      terrain.deeds!.ensure(60_000);
      for (const d of terrain.deeds!.list.filter((x) => x.kind === 'drift')) {
        const long = d.to - d.from;
        lengths.add(Math.round(long));
        expect(Math.round(long) % 100).toBe(0);
        expect(long).toBeGreaterThan(399);
        expect(long).toBeLessThan(1001);
        let turn = 0;
        for (let s = d.from; s < d.to; s += ROAD_STEP) turn += Math.abs(terrain.road.at(terrain.road.curvature, s)) * ROAD_STEP;
        expect((turn * 180) / Math.PI).toBeGreaterThan(90);
        // Its length stands on the first arch.
        const plate = roadsideProps(terrain, Math.floor(d.from / ROAD_STEP / STRETCH)).find((p) => p.kind.startsWith('long'))!;
        expect(plate.kind).toBe(`long${Math.round(long)}`);
        expect(shapes.has(plate.kind)).toBe(true);
      }
    }
    expect(lengths.size).toBeGreaterThan(4);
  });

  it('в заездах на время их нет, и дорога там прежняя', () => {
    const timed = new World(5, { season: 'summer', weather: 'clear', deeds: true });
    expect(timed.terrain.deeds).toBeNull();
    const seen = new Set(Array.from({ length: 30 }, (_, k) => roadsideProps(timed.terrain, k)).flat().map((p) => p.kind));
    for (const kind of ['archStart', 'radar', 'flag', 'mail'] as const) expect(seen.has(kind)).toBe(false);
  });

  it('на дороге от них нет ничего твёрдого', () => {
    const w = free(6);
    let legs = 0;
    for (let k = 0; k < 160; k++) {
      for (const p of roadsideProps(w.terrain, k)) {
        if (p.kind === 'leg') legs++;
        if (p.type !== 'solid') continue;
        const g = w.locate(p.x, p.z, spot);
        expect(g.d - p.radius).toBeGreaterThan(g.halfWidth);
      }
    }
    expect(legs).toBeGreaterThan(8);
  });

  it('трамплин подбрасывает, и чем быстрее, тем дальше; машина остаётся на колёсах', () => {
    const w = free(7);
    w.terrain.deeds!.ensure(20_000);
    for (const d of w.terrain.deeds!.list.filter((x) => x.kind === 'jump').slice(0, 3)) {
      const far = [60, 100, 140].map((kmh) => {
        const { events, car } = drive(w, d.from - 24, d.from + 95, kmh);
        expect(car.upright).toBeGreaterThan(0.7);
        const e = events.find((x) => x.type === 'score');
        return e?.type === 'score' ? e.value : 0;
      });
      expect(far[0]).toBeGreaterThan(4);
      expect(far[1]).toBeGreaterThan(far[0] + 3);
      expect(far[2]).toBeGreaterThan(far[1] + 3);
    }
  });

  it('радар меряет один раз, а после возврата на дорогу не меряет', () => {
    const w = free(8);
    w.terrain.deeds!.ensure(20_000);
    const d = w.terrain.deeds!.list.find((x) => x.kind === 'radar')!;
    const { events, car, run } = drive(w, d.from - 40, d.from + 30, 90);
    const scores = events.filter((e) => e.type === 'score');
    expect(scores).toHaveLength(1);
    expect(scores[0].type === 'score' && scores[0].value).toBeGreaterThan(70);
    run.step(DT, car, d.from - 3, -1);
    run.interrupt();
    expect(run.step(DT, car, d.from + 1, -1)).toBeNull();
  });

  it('спокойная езда очков за занос не даёт', () => {
    const w = free(9);
    w.terrain.deeds!.ensure(20_000);
    const d = w.terrain.deeds!.list.find((x) => x.kind === 'drift')!;
    const { events, run } = drive(w, d.from - 20, d.to + 10, 45);
    expect(events.filter((e) => e.type === 'score')).toHaveLength(0);
    expect(run.slide).toBeNull();
  });
});

describe('посылка', () => {
  const w = free(10);
  const mail = mailAfter(w.terrain, -1)!;
  const pass = (run: DeedRun, car: Car, from: number, to: number, kmh: number) => {
    car.velocity.set(0, 0, kmh / 3.6);
    const seen: DeedEvent[] = [];
    for (let s = from; s < to; s += 0.5) {
      const e = run.step(DT, car, s, -1);
      if (e) seen.push(e);
    }
    return seen.filter((e) => e.type !== 'near').map((e) => e.type);
  };

  it('почта стоит у дороги в каждом посёлке, где для неё есть место', () => {
    const k = Math.floor(mail.s / ROAD_STEP / STRETCH);
    const box = roadsideProps(w.terrain, k).find((p) => p.kind === 'mail')!;
    expect(box).toBeDefined();
    expect(Math.abs(w.locate(box.x, box.z, spot).s - mail.s)).toBeLessThan(6);
    expect(Math.sign(spot.u)).toBe(mail.side);
  });

  it('берут и отдают на малой скорости, мимо можно проехать', () => {
    const run = new DeedRun(w.terrain);
    const car = new Car(w, CARS[0].config, CARS[0].engine);
    expect(pass(run, car, mail.s - 150, mail.s + 60, 90)).toEqual([]);
    expect(pass(run, car, mail.s - 150, mail.s + 60, 30)).toEqual(['loaded']);
    const { to } = run.parcel!;
    expect(to.s - mail.s).toBeGreaterThan(400);
    expect(pass(run, car, to.s - 150, to.s + 60, 90)).toEqual(['passed']);
    const next = run.parcel!.to;
    expect(next.s).toBeGreaterThan(to.s);
    expect(pass(run, car, next.s - 150, next.s + 60, 30)).toEqual(['delivered']);
    expect(run.parcel).toBeNull();
  });

  it('удары её мнут, но не губят', () => {
    const run = new DeedRun(w.terrain);
    const car = new Car(w, CARS[0].config, CARS[0].engine);
    pass(run, car, mail.s - 20, mail.s + 20, 30);
    car.impact = 9;
    run.step(DT, car, mail.s + 100, -1);
    expect(run.parcel!.care).toBeLessThan(0.9);
    for (let i = 0; i < 100; i++) run.step(DT, car, mail.s + 100, -1);
    expect(run.parcel!.care).toBeCloseTo(0.1);
  });
});

describe('рекорды мест', () => {
  it('хранятся по отдельности, старые со временем забываются', () => {
    expect(loadDeed('road:radar@100')).toBe(0);
    saveDeed('road:radar@100', 120);
    saveDeed('road:jump@900', 31.5);
    expect(loadDeed('road:radar@100')).toBe(120);
    for (let i = 0; i < 400; i++) saveDeed(`other:radar@${i}`, i + 1);
    expect(loadDeed('road:radar@100')).toBe(0);
    expect(loadDeed('other:radar@399')).toBe(400);
  });
});
