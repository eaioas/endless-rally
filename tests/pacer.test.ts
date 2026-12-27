import { describe, expect, it } from 'vitest';
import { Pacer, type Verdict } from '../src/core/pacer';

/** Drives a pretend device: cost of a frame at each level, and the shortest frame its screen allows. */
function drive(cost: number[], cap: number, start: number, seconds = 60) {
  const pacer = new Pacer();
  let level = start;
  let saved: number | null = null;
  const log: Verdict[] = [];
  for (let t = 0; t < seconds; ) {
    const frame = Math.max(cap, cost[level]);
    t += frame;
    const v = pacer.frame(frame, level > 0);
    if (!v) continue;
    log.push(v);
    if (v === 'lower') level--;
    if (v === 'undo') level++;
    if (v === 'keep') saved = level;
  }
  return { level, saved, log };
}

describe('автоматическая детализация', () => {
  const fps = (n: number) => 1 / n;

  it('на быстром устройстве ничего не меняет', () => {
    expect(drive([fps(200), fps(150), fps(120)], fps(60), 2)).toEqual({ level: 2, saved: null, log: [] });
  });

  it('на медленном спускается, пока не станет плавно, и запоминает', () => {
    const slow = drive([fps(70), fps(38), fps(20)], fps(60), 2);
    expect(slow.level).toBe(0);
    expect(slow.saved).toBe(0);
    expect(drive([fps(90), fps(58), fps(28)], fps(60), 2)).toMatchObject({ level: 1, saved: 1 });
  });

  it('если экран сам ограничен 30 кадрами, картинку не ухудшает', () => {
    const capped = drive([fps(200), fps(150), fps(120)], fps(30), 2);
    expect(capped.level).toBe(2);
    expect(capped.saved).toBeNull();
    expect(capped.log).toEqual(['lower', 'undo']);
  });

  it('паузы и рывки загрузки не считаются', () => {
    const pacer = new Pacer();
    for (let i = 0; i < 1000; i++) expect(pacer.frame(i % 3 ? 1 / 60 : 0.9, true)).toBeNull();
  });
});
