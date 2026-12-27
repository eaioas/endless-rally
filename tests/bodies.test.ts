import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CARS } from '../src/physics/cars';
import { designOf, shellOf, shiftOf, trimOf } from '../src/render/carBodies';
import { LIVERIES } from '../src/render/carPaint';
import { WHEEL_R, WHEEL_W, WHEEL_Y } from '../src/render/carShell';

const bounds = (g: BufferGeometry) => new Box3().setFromBufferAttribute(g.attributes.position as never);

describe.each(CARS)('кузов «$name»', ({ id, config }) => {
  const { plan } = designOf(id);
  const shell = shellOf(id);
  const trim = trimOf(id, LIVERIES[0]);

  it('без дыр в данных, симметричен, развёртка внутри листа', () => {
    for (const g of [shell, trim]) {
      for (const name of Object.keys(g.attributes)) {
        const a = g.attributes[name].array;
        for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error(`${name}[${i}]`);
      }
    }
    const b = bounds(shell);
    expect(b.min.x + b.max.x).toBeCloseTo(0, 5);
    const uv = shell.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it('совпадает с размерами, по которым считаются столкновения', () => {
    const b = bounds(shell);
    expect(Math.abs(b.max.z - (config.bodyNose + 0.07))).toBeLessThan(0.12);
    expect(Math.abs(-b.min.z - (config.bodyTail + 0.07))).toBeLessThan(0.12);
    expect(Math.abs(b.max.x - config.bodyHalf)).toBeLessThan(0.08);
    expect(Math.abs(b.max.y - config.bodyRoof)).toBeLessThan(0.08);
    // Nothing hangs low enough to scrape a flat road.
    expect(bounds(trim).min.y).toBeGreaterThan(-0.45);
  });

  it('колёса стоят в арках и прикрыты крыльями', () => {
    expect(plan.axle * 2).toBeCloseTo(config.frontAxle + config.rearAxle, 5);
    expect(plan.axle + shiftOf(id)).toBeCloseTo(config.frontAxle, 5);
    expect(plan.track).toBeCloseTo(config.halfTrack, 5);
    expect(plan.archR).toBeGreaterThan(WHEEL_R + 0.05);
    for (const z of [plan.axle, -plan.axle]) {
      const wing = plan.half(z) + plan.flare;
      const tyre = plan.track + WHEEL_W / 2;
      expect(wing - tyre).toBeGreaterThan(-0.02);
      expect(wing - tyre).toBeLessThan(0.08);
      expect(plan.belt(z)).toBeGreaterThan(WHEEL_Y + plan.archR);
    }
  });
});
