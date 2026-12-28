import { describe, expect, it } from 'vitest';
import { Climate, SEASONS, SEASON_LENGTH, type RoadState, type SeasonMix, type Weather } from '../src/world/climate';
import { World } from '../src/world/world';

const mix = (): SeasonMix => ({ summer: 0, autumn: 0, winter: 0, spring: 0 });
const sky = (): Weather => ({ fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 });
const state = (): RoadState => ({ dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 });

describe('сезоны', () => {
  it('идут по кругу и сменяются плавно', () => {
    const c = new Climate(1);
    const seen = [0, 1, 2, 3, 4].map((i) => c.seasonAt((i + 0.4) * SEASON_LENGTH));
    expect(seen).toEqual([...SEASONS, SEASONS[0]]);
    let before = c.mix(0, mix());
    for (let s = 5; s < 45_000; s += 5) {
      const now = c.mix(s, mix());
      expect(now.summer + now.autumn + now.winter + now.spring).toBeCloseTo(1, 6);
      expect(c.winter(s)).toBeCloseTo(now.winter, 6);
      for (const k of SEASONS) expect(Math.abs(now[k] - before[k])).toBeLessThan(0.02);
      before = now;
    }
  });

  it('закреплённый сезон не меняется', () => {
    const c = new Climate(1, { season: 'winter', weather: 'auto' });
    for (let s = 0; s < 40_000; s += 500) expect(c.seasonAt(s)).toBe('winter');
  });
});

describe('погода', () => {
  it('одинакова для одного seed и меняется без скачков', () => {
    const a = new Climate(9);
    const b = new Climate(9);
    // Asked in a different order: the answer may not depend on it.
    for (let s = 30_000; s >= 0; s -= 700) b.weather(s, sky());
    let before = a.weather(0, sky());
    const kinds = new Set<string>();
    for (let s = 5; s < 60_000; s += 5) {
      const now = a.weather(s, sky());
      if (s % 700 === 0) expect(b.weather(s, sky())).toEqual(now);
      for (const k of Object.keys(now) as (keyof Weather)[]) expect(Math.abs(now[k] - before[k])).toBeLessThan(0.03);
      before = now;
      kinds.add(a.weatherAt(s));
    }
    expect(kinds.size).toBeGreaterThanOrEqual(5);
  });
});

describe('покрытие дороги', () => {
  const average = (season: 'summer' | 'winter' | 'spring', key: keyof RoadState) => {
    const w = new World(6, { season, weather: 'auto' });
    let sum = 0;
    for (let s = 0; s < 20_000; s += 10) sum += w.roadState(s, state())[key];
    return sum / 2000;
  };

  it('зимой снег и участки льда, весной грязь, летом сухо', () => {
    expect(average('winter', 'snow')).toBeGreaterThan(0.95);
    expect(average('winter', 'ice')).toBeGreaterThan(0.05);
    expect(average('winter', 'ice')).toBeLessThan(0.4);
    expect(average('summer', 'snow')).toBe(0);
    expect(average('spring', 'mud')).toBeGreaterThan(average('summer', 'mud') * 2);
  });

  it('летом сцепление выше, чем зимой', () => {
    const grip = (season: 'summer' | 'winter') => {
      const w = new World(6, { season, weather: 'auto' });
      let sum = 0;
      for (let s = 0; s < 10_000; s += 10) sum += w.gripAhead(s);
      return sum / 1000;
    };
    expect(grip('summer')).toBeGreaterThan(grip('winter') * 1.5);
  });
});
