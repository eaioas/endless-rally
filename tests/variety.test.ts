import { describe, expect, it } from 'vitest';
import { Climate, type SeasonMix } from '../src/world/climate';
import { PLOT_LENGTH } from '../src/world/land';
import { LANDS, Lands, type LandName } from '../src/world/lands';
import { STRETCH, roadsideProps } from '../src/world/props';
import { settlementAt, type Plan } from '../src/world/settlement';
import { Terrain } from '../src/world/terrain';
import { PERIODS, type PeriodName } from '../src/world/year';

const mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };

describe('живой год', () => {
  it('доли сезонов всегда в сумме дают единицу и меняются плавно', () => {
    const c = new Climate(5, { season: 'cycle', weather: 'auto', lively: true });
    let before = c.winter(0);
    for (let s = 0; s < 60_000; s += 20) {
      c.mix(s, mix);
      expect(mix.summer + mix.autumn + mix.winter + mix.spring).toBeCloseTo(1, 5);
      expect(Math.abs(mix.winter - before)).toBeLessThan(0.08);
      before = mix.winter;
    }
  });

  it('все периоды встречаются, а годы не похожи один на другой', () => {
    const seen = new Set<string>();
    const lengths = new Set<number>();
    for (const seed of [1, 2, 3]) {
      const c = new Climate(seed, { season: 'cycle', weather: 'auto', lively: true });
      let last = '';
      let from = 0;
      for (let s = 0; s < 120_000; s += 50) {
        const label = c.labelAt(s);
        if (label !== last) lengths.add(s - from);
        if (label !== last) from = s;
        seen.add((last = label));
      }
    }
    expect(seen).toEqual(new Set(Object.keys(PERIODS).map((k) => PERIODS[k as PeriodName].label)));
    expect(lengths.size).toBeGreaterThan(30);
  });

  it('выбранный сезон остаётся собой', () => {
    const c = new Climate(4, { season: 'summer', weather: 'auto', lively: true });
    for (let s = 0; s < 40_000; s += 200) expect(['Лето', 'Жара']).toContain(c.labelAt(s));
  });
});

describe('края', () => {
  it('в свободной езде встречаются все, в заездах на время только перелески', () => {
    const free = new Lands(3, true);
    const seen = new Set<LandName>();
    for (let s = 0; s < 120_000; s += 100) seen.add(free.at(s));
    expect(seen.size).toBe(LANDS.length);
    const timed = new Lands(3, false);
    for (let s = 0; s < 20_000; s += 500) expect(timed.at(s)).toBe('forest');
  });
});

describe('посёлки', () => {
  const visit = (seed: number, look: (terrain: Terrain, stretch: number, plan: Plan) => void) => {
    const terrain = new Terrain(seed, 'country', true);
    for (let k = 4; k < 500; k += 2) {
      if (terrain.land.plot(k, 1) === 'village' && terrain.land.plot(k, -1) === 'village') look(terrain, k, settlementAt(terrain, k, STRETCH).plan);
    }
  };

  it('планировок много, и соседние посёлки гордятся разным', () => {
    const plans = new Set<Plan>();
    for (const seed of [1, 2, 3, 4, 5]) {
      let before = '';
      visit(seed, (t, k, plan) => {
        plans.add(plan);
        const { name } = settlementAt(t, k, STRETCH).pride;
        expect(name).not.toBe(before);
        before = name;
      });
    }
    expect(plans.size).toBeGreaterThanOrEqual(7);
  });

  it('поздний посёлок не занимает чужого места и не стоит вплотную к соседу', () => {
    let late = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { land, deeds, crossings } = new Terrain(seed, 'country', true, true);
      let last = -Infinity;
      for (let k = 2; k < 1000; k += 2) {
        if (land.plot(k, 1) !== 'village') continue;
        const [a, b] = [k * PLOT_LENGTH, (k + 2) * PLOT_LENGTH];
        expect(a - last).toBeGreaterThan(1500);
        last = a;
        if (land.origin(k, 1) === 'village') continue;
        late++;
        expect(land.plot(k, -1)).toBe('village');
        expect(crossings!.busy(a, b)).toBe(false);
        for (const f of deeds!.finds) expect(f.s > a - 60 && f.s < b + 60, `${seed} ${a}`).toBe(false);
        for (const d of deeds!.list) if (d.kind !== 'dust' && d.kind !== 'traffic') expect(d.from < b && d.to > a, `${seed} ${a} ${d.kind}`).toBe(false);
      }
    }
    expect(late).toBeGreaterThan(8);
  });

  it('на дороге ничего не стоит ни в одно время года, а жизнь там разная', () => {
    let checked = 0;
    // One road alone has only a few of them.
    for (const seed of [2, 3]) visit(seed, (t, k) => {
      if (checked++ > 8) return;
      const kinds = (['summer', 'autumn', 'winter', 'spring'] as const).map((season) => {
        const props = [...roadsideProps(t, k, false, season), ...roadsideProps(t, k + 1, false, season)];
        for (const p of props) {
          if (p.type !== 'solid') continue;
          const g = t.sample(p.x, p.z, { y: 0, d: 0, u: 0, s: 0, halfWidth: 0, water: 0 });
          expect(g.d - g.halfWidth - p.radius).toBeGreaterThan(0.2);
        }
        return new Set(props.map((p) => p.kind));
      });
      expect([...kinds[2]].some((x) => !kinds[0].has(x)) || [...kinds[0]].some((x) => !kinds[2].has(x))).toBe(true);
    });
    expect(checked).toBeGreaterThan(3);
  });
});
