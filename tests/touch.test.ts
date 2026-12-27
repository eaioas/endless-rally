import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, MAX_SIZE, MIN_SIZE, SCHEME_CONTROLS, cleanLayout, copyLayout, rollFrom, thumbToSteer, tiltToSteer } from '../src/core/touch';

describe('сенсорное управление', () => {
  it('палец влево поворачивает влево, вправо — вправо, центр мёртвый', () => {
    for (const k of [0, 0.5, 1]) {
      expect(thumbToSteer(-1, k)).toBeCloseTo(1, 5);
      expect(thumbToSteer(1, k)).toBeCloseTo(-1, 5);
      expect(Math.abs(thumbToSteer(0.03, k))).toBe(0);
      let before = 0;
      for (let x = 0; x <= 1; x += 0.05) {
        const now = -thumbToSteer(x, k);
        expect(now).toBeGreaterThanOrEqual(before);
        before = now;
      }
    }
  });

  it('чем выше чувствительность, тем меньше нужно движение', () => {
    expect(thumbToSteer(-0.4, 1)).toBeGreaterThan(thumbToSteer(-0.4, 0.5));
    expect(thumbToSteer(-0.4, 0.5)).toBeGreaterThan(thumbToSteer(-0.4, 0));
    expect(tiltToSteer(-10, 1)).toBeGreaterThan(tiltToSteer(-10, 0));
  });

  it('наклон вправо означает «вправо», как телефон ни держи', () => {
    // The same real roll of 20 degrees to the right, as the sensors report it in each position.
    expect(rollFrom(0, 20, 0)).toBeCloseTo(20, 3);
    expect(rollFrom(20, 0, 90)).toBeCloseTo(20, 3);
    expect(rollFrom(-20, 0, 270)).toBeCloseTo(20, 3);
    expect(rollFrom(-20, 0, -90)).toBeCloseTo(20, 3);
    expect(rollFrom(0, -20, 180)).toBeCloseTo(20, 3);
    expect(tiltToSteer(20, 0.5)).toBeLessThan(0);
    expect(tiltToSteer(1, 0.5)).toBe(0);
    // Leaning the phone back towards the player must not steer.
    expect(Math.abs(rollFrom(0, -55, 90))).toBeLessThan(0.001);
  });

  it('повреждённая расстановка чинится, а не ломает игру', () => {
    expect(cleanLayout(null)).toEqual(DEFAULT_LAYOUT);
    const fixed = cleanLayout({ gas: { side: 'left', x: 0.3, y: 'nope', size: 99 }, brake: 5, extra: {} });
    expect(fixed.gas).toEqual({ side: 'left', x: 0.3, y: DEFAULT_LAYOUT.gas.y, size: MAX_SIZE });
    expect(fixed.brake).toEqual(DEFAULT_LAYOUT.brake);
    expect(cleanLayout({ steer: { size: 0 } }).steer.size).toBe(MIN_SIZE);
    const copy = copyLayout(DEFAULT_LAYOUT);
    copy.gas.x = 1;
    expect(DEFAULT_LAYOUT.gas.x).not.toBe(1);
  });

  it('в каждой схеме можно тормозить и дёрнуть ручник', () => {
    for (const ids of Object.values(SCHEME_CONTROLS)) expect(ids).toEqual(expect.arrayContaining(['brake', 'hand']));
  });
});
