import { describe, expect, it } from 'vitest';
import { Gauge, KEPT } from '../src/core/gauge';

const drive = (each: (i: number) => [gap: number, cpu: number, gpu: number], frames = KEPT) => {
  const g = new Gauge();
  for (let i = 0; i < frames; i++) g.add(...each(i));
  return g;
};

describe('показ нагрузки', () => {
  it('ровная езда: 60 кадров, рывков нет', () => {
    const g = drive((i) => [16.6 + (i % 2) * 0.1, 3, 5]);
    expect(Math.round(g.fps)).toBe(60);
    expect(Math.round(g.worst)).toBe(60);
    expect(g.limit).toBeCloseTo(1000 / 60);
    expect(g.cpu).toBeCloseTo(3);
    expect(g.gpu).toBeCloseTo(5);
    expect(g.blame).toBeNull();
  });

  it('быстрый экран узнаёт, а медленную игру за медленный экран не принимает', () => {
    expect(drive(() => [8.33, 2, 3]).limit).toBeCloseTo(1000 / 120);
    expect(drive(() => [33.3, 20, 3]).limit).toBeCloseTo(1000 / 60);
  });

  it('называет виновника рывков', () => {
    const jerk = (i: number) => i % 50 === 20;
    expect(drive((i) => (jerk(i) ? [40, 30, 4] : [16.7, 3, 4])).blame).toBe('cpu');
    // The graphics card answers two frames later.
    expect(drive((i) => [jerk(i) ? 40 : 16.7, 3, jerk(i - 2) ? 30 : 4]).blame).toBe('gpu');
    expect(drive((i) => (jerk(i) ? [40, 3, 4] : [16.7, 3, 4])).blame).toBe('outside');
    // The browser saves energy and draws every second frame only.
    expect(drive(() => [33.3, 3, 4]).blame).toBe('outside');
  });

  it('после паузы начинает заново', () => {
    const g = drive(() => [40, 30, 4]);
    g.add(5000, 3, 4);
    expect(g.count).toBe(0);
    expect(g.fps).toBe(0);
    expect(g.worst).toBe(0);
  });
});
