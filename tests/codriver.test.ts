import { describe, expect, it } from 'vitest';
import { VOICES } from '../src/core/save';
import { CLIPS } from '../src/audio/coDriverClips';
import { CoDriver, WORDS, callAhead, phrase, signAhead, type Clip } from '../src/modes/codriver';
import { PaceNotes, type PaceNote } from '../src/modes/paceNotes';
import { World } from '../src/world/world';

const corner = (s: number, dir: number, grade: number, end = s + 30): PaceNote => ({ kind: 'corner', s, end, dir, grade, degrees: 60 });

describe('штурман', () => {
  it('называет место один раз и заранее, а близкие повороты вместе', () => {
    const list = [corner(300, 1, 3), corner(345, -1, 5), corner(700, 1, 1)];
    const said: [number, Clip[]][] = [];
    const driver = new CoDriver();
    for (let s = 0; s < 800; s += 0.5) {
      const words = driver.update(list.filter((n) => n.end > s), s, 28);
      if (words) said.push([s, words]);
    }
    expect(said.map((x) => x[1])).toEqual([['L3', 'R5+'], ['L1']]);
    expect(300 - said[0][0]).toBeCloseTo(callAhead(28), 0);
    // Three seconds and more to listen and to brake.
    expect((300 - said[0][0]) / 28).toBeGreaterThan(3);
  });

  it('молчит о пологих поворотах, стоя на месте и когда уже поздно', () => {
    expect(new CoDriver().update([corner(80, 1, 6)], 0, 25)).toBeNull();
    expect(new CoDriver().update([corner(80, 1, 2)], 0, 1)).toBeNull();
    expect(new CoDriver().update([corner(80, 1, 2)], 75, 25)).toBeNull();
  });

  it('знает слова для каждого места на настоящей дороге, и говорит не без умолку', () => {
    for (const seed of [3, 4]) {
      const world = new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
      const { road, land, deeds } = world.terrain;
      const notes = new PaceNotes(road, 0, land, deeds);
      const driver = new CoDriver();
      let calls = 0;
      let signs = 0;
      for (let s = 0; s < 12_000; s += 2) {
        const list = notes.upcoming(s, 27, 12);
        for (const n of list) if (n.kind !== 'climb' && n.kind !== 'descent') expect(WORDS).toHaveProperty([phrase(n)!]);
        if (driver.update(list, s, 27)) calls++;
        const sign = driver.sign(list, s, 27);
        if (sign) {
          signs++;
          expect(sign.now.s).toBeGreaterThan(s - 4);
          expect(sign.now.s - s).toBeLessThanOrEqual(signAhead(27));
        }
      }
      const minutes = 12_000 / 27 / 60;
      expect(calls / minutes).toBeGreaterThan(4);
      expect(calls / minutes).toBeLessThan(22);
      expect(signs).toBeGreaterThan(500);
    }
  });

  it('для каждой фразы есть запись, и записи не налезают друг на друга', () => {
    for (const voice of VOICES) {
      expect(Object.keys(CLIPS[voice]).sort()).toEqual(Object.keys(WORDS).sort());
      const list = Object.values(CLIPS[voice]).sort((x, y) => x[0] - y[0]);
      list.forEach(([start, length], i) => {
        // Longer than this he would still be talking in the bend.
        expect(length).toBeGreaterThan(0.25);
        expect(length).toBeLessThan(2.4);
        if (i) expect(start).toBeGreaterThanOrEqual(list[i - 1][0] + list[i - 1][1]);
      });
    }
  });
});
