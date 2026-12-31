import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { findVoices, type FindVoice } from '../src/audio/findVoices';
import { mulberry32 } from '../src/core/rng';
import { live, parts } from '../src/render/finds/faraway';
import type { LiveNow, Puppet } from '../src/render/life/living';
import { FIND_BODY, PAD, PAD_USUAL, type FindKind } from '../src/world/finds';

const KINDS: FindKind[] = ['temple', 'paintings', 'submarine', 'sodaMachine', 'termiteCastle', 'phoneBox'];
const triangles = (g: BufferGeometry) => g.attributes.position.count / 3;

describe('тайники дальних краёв', () => {
  const all = parts();

  it('не слишком тяжёлые, стоят на своей площадке и ни во что не проваливаются', () => {
    for (const kind of KINDS) {
      const own = all.filter((p) => p.kind === kind);
      const sum = own.reduce((n, p) => n + triangles(p.geometry), 0);
      expect(sum, kind).toBeGreaterThan(1500);
      expect(sum, kind).toBeLessThan(9000);
      // The boulders round the paintings go on into the wall of the canyon.
      const pad = (PAD[kind] ?? PAD_USUAL) + (kind === 'paintings' ? 1.2 : 0);
      for (const p of own) {
        p.geometry.computeBoundingBox();
        const { min, max } = p.geometry.boundingBox!;
        expect(Math.max(-min.x, max.x, max.z), kind).toBeLessThan(pad + 1);
        expect(min.y, kind).toBeGreaterThan(-1.5);
        for (const v of p.geometry.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
      }
      for (const [left, ahead, r] of FIND_BODY[kind]) expect(Math.hypot(left, ahead) + r, kind).toBeLessThan(pad + 1.5);
    }
  });

  it('живое движется днём и ночью, вблизи и издалека, и не больше десяти частей', () => {
    for (const kind of KINDS) {
      const design = live[kind]!;
      const cast = design.parts();
      expect(cast.length, kind).toBeLessThanOrEqual(10);
      for (const dark of [0, 1]) {
        for (const lit of [0, 1]) {
          const mind: Record<string, number> = {};
          let time = 0;
          // Comes from afar, stands before it for a while and leaves.
          for (let frame = 0; frame < 1500; frame++) {
            const near = frame < 300 ? 90 - frame * 0.27 : frame < 1100 ? 8 : 8 + (frame - 1100) * 0.2;
            let draws = 0;
            const now: LiveNow = { dt: 1 / 60, time: (time += 1 / 60), near, carX: 1, carZ: near, speed: frame < 300 || frame > 1100 ? 15 : 0, seen: true, lit, dark, hour: dark ? 23 : 12, rain: 0, winter: 0, wind: 0.3, met: time, rng: () => mulberry32(draws++)() };
            const used = new Array(cast.length).fill(0);
            const puppet: Puppet = {
              put: (part, _copy, ...values) => {
                used[part]++;
                if (!values.flat().every((v) => typeof v !== 'number' || Number.isFinite(v))) throw new Error(`${kind} ${part}: not a number`);
              },
              say: (voice) => expect(findVoices[voice as FindVoice]).toBeTruthy(),
            };
            design.move(now, puppet, mind);
            used.forEach((n, i) => {
              if (n > (cast[i].count ?? 1)) throw new Error(`${kind} ${i}: ${n} copies`);
            });
          }
        }
      }
    }
  });

  it('голоса мягкие, без перегруза и с тишиной по краям', () => {
    for (const name of ['stoneGrind', 'drums', 'sonar', 'soda', 'termites', 'phoneRing', 'hiss'] as const) {
      const out = findVoices[name](44100, mulberry32(5));
      let peak = 0;
      for (const v of out) peak = Math.max(peak, Math.abs(v));
      expect(out.length / 44100, name).toBeGreaterThan(0.3);
      expect(out.length / 44100, name).toBeLessThan(8);
      expect(peak, name).toBeGreaterThan(0.15);
      expect(peak, name).toBeLessThan(0.95);
      expect(Math.abs(out[0]), name).toBeLessThan(0.02);
      expect(Math.abs(out[out.length - 1]), name).toBeLessThan(0.02);
    }
  });
});
