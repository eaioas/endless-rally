import { describe, expect, it } from 'vitest';
import { Color, type BufferGeometry } from 'three';
import { findVoices } from '../src/audio/findVoices';
import { mulberry32 } from '../src/core/rng';
import { live, parts } from '../src/render/finds/homelands';
import type { LiveNow, Puppet } from '../src/render/life/living';
import { FIND_BODY, PAD, PAD_USUAL } from '../src/world/finds';

const KINDS = ['legHut', 'circles', 'floater', 'meteor', 'goldCart', 'whale'] as const;
const triangles = (g: BufferGeometry) => g.attributes.position.count / 3;

describe('тайники ближних краёв', () => {
  it('стоят на своей площадке и не слишком тяжёлые', () => {
    const still = parts();
    for (const kind of KINDS) {
      let sum = 0;
      for (const p of still.filter((q) => q.kind === kind)) {
        sum += triangles(p.geometry);
        p.geometry.computeBoundingBox();
        expect(p.geometry.attributes.position.array.every(Number.isFinite), kind).toBe(true);
      }
      const moving = live[kind]!.parts();
      const alive = moving.reduce((n, p) => n + triangles(p.geometry) * (p.count ?? 1), 0);
      console.log(kind, 'still', sum, 'live', alive, moving.length);
      expect(sum, kind).toBeLessThan(9000);
      expect(moving.length, kind).toBeLessThanOrEqual(10);
      for (const [x, z, r] of FIND_BODY[kind]) expect(Math.hypot(x, z) + r, kind).toBeLessThan((PAD[kind] ?? PAD_USUAL) + 0.5);
    }
  });

  it('оживают днём и ночью, вблизи и вдали, без пустых чисел', () => {
    for (const kind of KINDS) {
      const design = live[kind]!;
      const made = design.parts();
      const mind: Record<string, number> = {};
      const said: string[] = [];
      let bad = 0;
      const used = made.map(() => 0);
      const puppet: Puppet = {
        put(i, copy, x, y, z, rx = 0, ry = 0, rz = 0, size = 1, colour = 0xffffff) {
          const all = [x, y, z, rx, ry, rz, ...[size].flat(), ...(colour instanceof Color ? colour.toArray() : [colour])];
          if (!all.every(Number.isFinite)) bad++;
          if (copy >= (made[i].count ?? 1)) bad++;
          used[i]++;
        },
        say: (voice) => said.push(voice),
      };
      const rng = mulberry32(1);
      for (const [dark, winter] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        for (let k = 0; k < 60 * 40; k++) {
          const near = 70 - (k / (60 * 40)) * 68;
          const now: LiveNow = { dt: 1 / 60, time: k / 60, near, carX: 3, carZ: near, speed: 3, seen: true, lit: 0, dark, hour: dark ? 23 : 12, rain: 0, winter, wind: 0.5, met: near < 30 ? 1 : 0, rng };
          design.move(now, puppet, mind);
        }
      }
      expect(bad, kind).toBe(0);
      expect(used.every((n) => n > 0), `${kind} ${used}`).toBe(true);
      expect(said.length, kind).toBeGreaterThan(1);
      // Not a machine gun: fewer than one voice in two seconds.
      expect(said.length, kind).toBeLessThan(80);
    }
  });

  it('голоса чистые: без щелчков и перегруза', () => {
    for (const name of ['hutCreak', 'hutCluck', 'fieldHum', 'plop', 'sizzle', 'cartRoll', 'ribWind'] as const) {
      for (const seed of [1, 2, 3]) {
        const wave = findVoices[name](22050, mulberry32(seed));
        let peak = 0;
        for (const v of wave) peak = Math.max(peak, Math.abs(v));
        expect(wave.length / 22050, name).toBeGreaterThan(0.3);
        expect(wave.length / 22050, name).toBeLessThan(8);
        expect(peak, name).toBeGreaterThan(0.5);
        expect(peak, name).toBeLessThan(0.95);
        expect(Math.abs(wave[0]) + Math.abs(wave[wave.length - 1]), name).toBeLessThan(0.02);
      }
    }
  });
});
