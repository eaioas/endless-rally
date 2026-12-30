import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { clamp, lerp } from '../src/core/rng';
import { CARS } from '../src/physics/cars';
import { designOf, lookOf, looksOf, shellOf, shiftOf, trimOf } from '../src/render/carBodies';
import { furnish } from '../src/render/cars/cabin';
import { WHEEL_Y, girth, wheelOf } from '../src/render/carShell';

const bounds = (g: BufferGeometry) => new Box3().setFromBufferAttribute(g.attributes.position as never);

describe.each(CARS)('кузов «$name»', ({ id, config }) => {
  const { plan } = designOf(id);
  const shell = shellOf(id);
  const trim = trimOf(id, lookOf(id, 0));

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
    expect(wheelOf(plan).r).toBe(config.wheelRadius);
    expect(plan.archR).toBeGreaterThan(config.wheelRadius + 0.05);
    for (const z of [plan.axle, -plan.axle]) {
      const wing = plan.wide ? girth(plan, z) : plan.half(z) + plan.flare;
      const tyre = plan.track + wheelOf(plan).w / 2;
      expect(wing - tyre).toBeGreaterThan(-0.02);
      expect(wing - tyre).toBeLessThan(0.08);
      expect(plan.belt(z)).toBeGreaterThan(WHEEL_Y + plan.archR);
    }
  });

  const { cabin, looks } = designOf(id);
  it('водитель сидит внутри и видит дорогу, салон не торчит наружу', () => {
    const [up, along] = cabin.eye;
    const { cab } = plan;
    expect(up).toBeLessThan(cab.roof(along) - 0.12);
    expect(cabin.apart + 0.15).toBeLessThan(cab.high(along));
    // Over the dashboard one sees the road from ten metres on, and the sky under the edge of the roof.
    const drop = (0.55 + up) / 10;
    const { room } = furnish(plan, cabin);
    const p = room.attributes.position;
    let [wide, high] = [0, -9];
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (y > plan.top(z)) wide = Math.max(wide, Math.abs(x) - lerp(cab.low(z), cab.high(z), clamp((y - plan.top(z)) / Math.max(0.05, cab.roof(z) - plan.top(z)), 0, 1)));
      if (z > along + 0.4 && Math.abs(x - cabin.side * cabin.apart) < 0.12 && y < up) high = Math.max(high, (y - up) / (z - along));
      if (z < cab.front && z > cab.back) expect(y).toBeLessThan(Math.max(cab.roof(z), plan.top(z)) + 0.02);
    }
    expect(wide).toBeLessThan(0.01);
    expect(high).toBeLessThan(-drop);
    // The bonnet hides no more than the first thirteen metres.
    for (let z = cab.front; z < plan.nose; z += 0.05) expect((plan.top(z) + (plan.bulge?.(z) ?? 0) - up) / (z - along)).toBeLessThan(-(0.55 + up) / 13);
    expect((cab.roof(cab.roofFront) - 0.06 - up) / (cab.roofFront - along)).toBeGreaterThan(0.25);
  });

  it('три раскраски с разными именами и номерами', () => {
    expect(looksOf(id)).toHaveLength(3);
    expect(new Set(looks.map((l) => l.name)).size).toBe(3);
    expect(new Set(looks.map((l) => l.number)).size).toBe(3);
  });
});
