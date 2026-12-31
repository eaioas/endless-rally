import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { natureVoice } from '../src/audio/natureVoices';
import { findVoices } from '../src/audio/findVoices';
import { mulberry32 } from '../src/core/rng';
import { live, parts } from '../src/render/finds/tales';
import type { LiveNow, Puppet } from '../src/render/life/living';
import { PAD, PAD_USUAL, type FindKind } from '../src/world/finds';

const KINDS: FindKind[] = ['scarecrow', 'dragonEgg', 'sword', 'shipBottle', 'bathtub', 'television'];
const triangles = (g: BufferGeometry) => g.attributes.position.count / 3;

describe('тайники из сказок', () => {
  it('неподвижное помещается на площадке и укладывается в треугольники', () => {
    const all = parts();
    for (const kind of KINDS) {
      let sum = 0;
      for (const p of all.filter((q) => q.kind === kind)) {
        sum += triangles(p.geometry);
        p.geometry.computeBoundingBox();
        const { min, max } = p.geometry.boundingBox!;
        const room = PAD[kind] ?? PAD_USUAL;
        expect(Math.max(-min.x, max.x, -min.z, max.z), kind).toBeLessThan(room);
        expect(min.y, kind).toBeGreaterThan(-0.6);
        expect([...p.geometry.attributes.position.array].every(Number.isFinite), kind).toBe(true);
      }
      expect(sum, kind).toBeGreaterThan(1000);
      expect(sum, kind).toBeLessThan(9000);
    }
  });

  it('живое двигается днём и ночью, вблизи и вдали, без пустых чисел', () => {
    for (const kind of KINDS) {
      const design = live[kind]!;
      const made = design.parts();
      for (const [dark, near, winter] of [[0, 10, 0], [1, 10, 0], [0, 80, 1], [1, 22, 1]]) {
        const used = made.map(() => 0);
        const bad: string[] = [];
        const puppet: Puppet = {
          put: (part, _copy, x, y, z, rx = 0, ry = 0, rz = 0, size = 1) => {
            used[part]++;
            if (![x, y, z, rx, ry, rz, ...(typeof size === 'number' ? [size] : size)].every(Number.isFinite)) bad.push(`${kind} ${part}`);
          },
          say: (voice) => expect(natureVoice(voice, 8000, 1).length).toBeGreaterThan(0),
        };
        const rng = mulberry32(5);
        const now: LiveNow = { dt: 1 / 20, time: 0, near, carX: 0, carZ: near, speed: 0, seen: true, lit: 0, dark, hour: dark ? 23 : 12, rain: 0, winter, wind: 0.3, met: 0, rng };
        const mind: Record<string, number> = {};
        const most = made.map(() => 0);
        for (let i = 0; i < 20 * 40; i++) {
          now.time += now.dt;
          used.fill(0);
          design.move(now, puppet, mind);
          used.forEach((n, k) => (most[k] = Math.max(most[k], n)));
          // At most ten draws at once: lamplight and singers are never there together.
          expect(used.filter(Boolean).length, kind).toBeLessThanOrEqual(10);
        }
        expect(bad).toEqual([]);
        // Never more copies than were asked for; the sparks of the sword share one part.
        most.forEach((n, k) => expect(n, `${kind} ${k}`).toBeLessThanOrEqual((made[k].count ?? 1)));
      }
      let sum = 0;
      for (const p of made) sum += triangles(p.geometry);
      // The bath itself is among the living, to be dimmed in the headlights.
      expect(sum, kind).toBeLessThan(kind === 'bathtub' ? 11_000 : 6000);
      // All copies of the scarecrow, the light of the night aside: birds are many.
      if (kind === 'scarecrow') expect(made.filter((p) => p.look !== 'beam').reduce((n, p) => n + triangles(p.geometry) * (p.count ?? 1), 0)).toBeLessThanOrEqual(5000);
    }
  });

  it('голоса чистые: не длиннее восьми секунд, без перегруза, тихие на краях', () => {
    for (const name of ['baton', 'eggCrack', 'purr', 'blade', 'tinyStorm', 'bubbles', 'tvClick', 'tvTune'] as const) {
      const sound = findVoices[name](22050, mulberry32(3));
      const seconds = sound.length / 22050;
      expect(seconds, name).toBeGreaterThan(0.3);
      expect(seconds, name).toBeLessThan(8);
      let peak = 0;
      for (const v of sound) peak = Math.max(peak, Math.abs(v));
      expect(peak, name).toBeGreaterThan(0.4);
      expect(peak, name).toBeLessThanOrEqual(0.801);
      expect(Math.abs(sound[0]) + Math.abs(sound[sound.length - 1]), name).toBeLessThan(0.02);
    }
  });
});
