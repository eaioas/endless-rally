import { describe, expect, it } from 'vitest';
import { findVoices } from '../src/audio/findVoices';
import { mulberry32 } from '../src/core/rng';
import type { LiveNow, Puppet } from '../src/render/life/living';
import { live, parts, PLIES, CHESS_START } from '../src/render/finds/playground';
import { PAD, PAD_USUAL, type FindKind } from '../src/world/finds';

const KINDS = ['chess', 'robot', 'driveIn', 'carousel', 'satellite', 'clock'] as const;

describe('тайники: игрушки и машины', () => {
  it('формы не выходят за площадку, и треугольников в меру', () => {
    const all = parts();
    for (const kind of KINDS) {
      let [triangles, far] = [0, 0];
      for (const p of all.filter((one) => one.kind === kind)) {
        const at = p.geometry.attributes.position;
        triangles += at.count / 3;
        for (let i = 0; i < at.count; i++) far = Math.max(far, Math.hypot(at.getX(i), at.getZ(i)));
        for (const v of at.array) expect(Number.isFinite(v)).toBe(true);
      }
      console.log(kind, 'still', triangles, 'far', far.toFixed(1));
      expect(triangles, kind).toBeGreaterThan(1500);
      expect(triangles, kind).toBeLessThan(9000);
      expect(far, kind).toBeLessThan((PAD[kind as FindKind] ?? PAD_USUAL) + 3);
    }
  });

  it('живое движется днём, ночью, вблизи и издали без пустых чисел и не переполняет свои копии', () => {
    for (const kind of KINDS) {
      const design = live[kind]!;
      const made = design.parts();
      expect(made.length, kind).toBeLessThanOrEqual(10);
      console.log(kind, 'live', made.reduce((n, p) => n + (p.geometry.index?.count ?? p.geometry.attributes.position.count) / 3, 0));
      const used = made.map(() => 0);
      // Faults are gathered, not asserted on the spot: there are hundreds of thousands of copies.
      const faults = new Set<string>();
      const puppet: Puppet = {
        put: (part, copy, ...rest) => {
          if (copy >= (made[part].count ?? 1) || ++used[part] > (made[part].count ?? 1)) faults.add(`копии ${part}`);
          for (let i = 0; i < 6; i++) if (rest[i] !== undefined && !Number.isFinite(rest[i] as number)) faults.add(`число ${part}`);
        },
        say: () => {},
      };
      const mind: Record<string, number> = {};
      const now: LiveNow = { dt: 1 / 10, time: 0, near: 50, carX: 3, carZ: 12, speed: 8, seen: false, lit: 0, dark: 0, hour: 11.9, rain: 0, winter: 0, wind: 0.3, met: 0, rng: () => 0.4 };
      for (const [dark, winter, rain] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 1]]) {
        Object.assign(now, { dark, winter, rain });
        for (let i = 0; i < 700; i++) {
          now.time += now.dt;
          now.hour = (now.hour + 0.004) % 24;
          now.near = i % 500 < 250 ? 9 : 120 - (i % 100);
          now.seen = i % 300 < 150;
          used.fill(0);
          design.move(now, puppet, mind);
        }
      }
      expect([...faults], kind).toEqual([]);
      // Somebody did play while nobody looked.
      if (kind === 'chess') expect(mind.ply).toBeGreaterThan(2);
    }
  });

  it('партия в шахматы идёт по клеткам без наложений и возвращается к началу', () => {
    const at = CHESS_START.movers.map((m) => m.at);
    for (const [who, f, r] of PLIES) {
      const taken = [...at.map((p) => `${p}`), ...CHESS_START.still.map((s) => `${s[1]},${s[2]}`)];
      expect(taken).not.toContain(`${f},${r}`);
      at[who] = [f, r];
    }
    expect(at).toEqual(CHESS_START.movers.map((m) => m.at));
  });

  it('голоса тихие по краям, не обрезаны и нужной длины', () => {
    for (const voice of ['chessKnock', 'servo', 'projector', 'waltz', 'beep', 'strike'] as const) {
      const sound = findVoices[voice](24000, mulberry32(11));
      const peak = sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(sound.length / 24000, voice).toBeGreaterThan(0.3);
      expect(sound.length / 24000, voice).toBeLessThan(13);
      expect(peak, voice).toBeGreaterThan(0.45);
      expect(peak, voice).toBeLessThan(0.95);
      expect(Math.abs(sound[0]) + Math.abs(sound[sound.length - 1]), voice).toBeLessThan(0.02);
    }
  });
});
