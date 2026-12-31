import { describe, expect, it } from 'vitest';
import { findVoices } from '../src/audio/findVoices';
import { mulberry32 } from '../src/core/rng';
import { ALBUM } from '../src/modes/album';
import { LIVE, findParts } from '../src/render/finds';
import type { LiveNow, Puppet } from '../src/render/life/living';
import { STRETCH, roadsideProps, type PropKind } from '../src/world/props';
import { OLD_PRIDES, PRIDES, settlementAt } from '../src/world/settlement';
import { Terrain, newSample } from '../src/world/terrain';

const NEW: PropKind[] = PRIDES.slice(OLD_PRIDES).map((p) => p.kind);

/** Every settlement of a road up to this stretch. */
function villages(terrain: Terrain, to: number) {
  const out: { k: number; kind: PropKind }[] = [];
  for (let k = 4; k < to; k += 2) if (terrain.land.plot(k, 1) === 'village' || terrain.land.plot(k, -1) === 'village') out.push({ k, kind: settlementAt(terrain, k, STRETCH).pride.kind });
  return out;
}

describe('новые гордости деревень', () => {
  it('в свободной езде примерно каждая третья-четвёртая, и за 400 км встречаются все семнадцать', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const list = villages(new Terrain(seed, 'country', true), 3126);
      const kinds = new Set(list.map((v) => v.kind));
      expect(PRIDES.filter((p) => !kinds.has(p.kind)).map((p) => p.kind), `${seed}`).toEqual([]);
      const share = list.filter((v) => NEW.includes(v.kind)).length / list.filter((v) => v.kind !== 'axis').length;
      expect(share).toBeGreaterThan(0.23);
      expect(share).toBeLessThan(0.42);
      for (let i = 1; i < list.length; i++) if (list[i].kind !== 'axis') expect(list[i].kind).not.toBe(list[i - 1].kind);
    }
  });

  it('выбор не зависит от того, что ещё не видели впереди', () => {
    const whole = villages(new Terrain(2, 'country', true), 1200);
    const short = villages(new Terrain(2, 'country', true), 400);
    expect(whole.slice(0, short.length)).toEqual(short);
  });

  it('в заездах на время только прежние', () => {
    for (const seed of [1, 2, 3]) {
      const timed = villages(new Terrain(seed, 'country', false), 600);
      expect(timed.length).toBeGreaterThan(3);
      expect(timed.filter((v) => NEW.includes(v.kind))).toEqual([]);
    }
  });

  it('стоят в стороне от дороги и домов, и машина на них натыкается', () => {
    const met = new Set<PropKind>();
    const spot = newSample();
    for (const seed of [1, 2, 3]) {
      const terrain = new Terrain(seed, 'country', true);
      for (const { k, kind } of villages(terrain, 1400)) {
        if (!NEW.includes(kind) || met.has(kind)) continue;
        const props = [...roadsideProps(terrain, k, false, 'summer'), ...roadsideProps(terrain, k + 1, false, 'summer')];
        const p = props.find((q) => q.kind === kind);
        expect(p, kind).toBeDefined();
        met.add(kind);
        expect(p!.type).toBe('solid');
        const g = terrain.sample(p!.x, p!.z, spot);
        expect(g.d - g.halfWidth - p!.radius, kind).toBeGreaterThan(2);
        for (const q of props) if (q !== p && q.type === 'solid' && q.radius > 1.1) expect(Math.hypot(q.x - p!.x, q.z - p!.z), `${kind} ${q.kind}`).toBeGreaterThan((q.radius + p!.radius) * 0.9);
      }
    }
    expect([...met].sort()).toEqual([...NEW].sort());
  });

  it('у каждой есть форма и страница в альбоме', () => {
    const parts = findParts();
    for (const kind of NEW) {
      expect(ALBUM.some((e) => e.id === kind && e.group === 'places'), kind).toBe(true);
      const own = parts.filter((p) => p.kind === kind);
      const triangles = own.reduce((n, p) => n + p.geometry.attributes.position.count / 3, 0);
      expect(triangles, kind).toBeGreaterThan(600);
      expect(triangles, kind).toBeLessThan(9000);
    }
  });

  it('живут днём и ночью, зимой и в дождь, вблизи и вдали, без пустых чисел', () => {
    for (const kind of NEW) {
      const design = LIVE[kind]!;
      const shapes = design.parts();
      expect(shapes.length).toBeLessThanOrEqual(10);
      for (const s of shapes) for (const v of s.geometry.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
      const mind: Record<string, number> = {};
      const used = shapes.map(() => 0);
      const puppet: Puppet = {
        put(part, copy, ...rest) {
          expect(copy, kind).toBeLessThan(shapes[part].count ?? 1);
          used[part]++;
          for (const v of rest.flat()) if (typeof v === 'number') expect(Number.isFinite(v), `${kind} ${part}`).toBe(true);
        },
        say() {},
      };
      let time = 0;
      for (const [dark, winter, rain, near] of [[0, 0, 0, 80], [0, 0, 0, 15], [1, 0, 0, 15], [0, 1, 0, 15], [0.3, 0, 1, 30]]) {
        const now: LiveNow = { dt: 1 / 30, time, near, carX: 3, carZ: near, speed: 10, seen: true, lit: 0, dark, hour: 12, rain, winter, wind: 0.7, met: 1, rng: mulberry32(1) };
        for (let i = 0; i < 240; i++) {
          now.time = time += now.dt;
          design.move(now, puppet, mind);
        }
      }
      for (const n of used) expect(n, kind).toBeGreaterThan(0);
    }
  });

  it('гармонь играет чисто: тихие края и без перегруза', () => {
    const sound = findVoices.bellows(22050, mulberry32(3));
    expect(sound.length / 22050).toBeGreaterThan(3.5);
    expect(sound.length / 22050).toBeLessThan(8);
    let peak = 0;
    for (const v of sound) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeCloseTo(0.8, 2);
    expect(Math.abs(sound[0]) + Math.abs(sound[sound.length - 1])).toBeLessThan(0.01);
  });
});
