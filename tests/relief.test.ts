import { describe, expect, it } from 'vitest';
import { RELIEFS, type ReliefName } from '../src/world/relief';
import { Terrain } from '../src/world/terrain';

const NAMES = Object.keys(RELIEFS) as ReliefName[];

/** Height of the road surface at a distance and an offset, positive = left. */
function surface(t: Terrain, s: number, u: number): number {
  const { road } = t;
  const h = road.at(road.heading, s);
  return t.height(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u);
}

describe('рельеф дороги', () => {
  it('в повороте дорога наклонена внутрь, и чем суровее, тем сильнее', () => {
    const lean = NAMES.map((name) => {
      const t = new Terrain(12, name);
      t.road.ensureLength(6000);
      let sum = 0;
      let n = 0;
      for (let i = 100; i < 2900; i++) {
        const k = t.road.curvature[i];
        if (Math.abs(k) < 1 / 45) continue;
        // Left minus right, turned so that plus means lower on the inside.
        sum += ((surface(t, i * 2, -2) - surface(t, i * 2, 2)) / 4) * Math.sign(k);
        n++;
      }
      return sum / n;
    });
    expect(lean[0]).toBeGreaterThan(0.04);
    expect(lean[1]).toBeGreaterThan(lean[0]);
    expect(lean[2]).toBeGreaterThan(lean[1]);
  });

  it('линия дороги от рельефа не зависит', () => {
    const [a, b] = [new Terrain(12, 'smooth').road, new Terrain(12, 'rough').road];
    a.ensureLength(4000);
    b.ensureLength(4000);
    expect(b.x.slice(0, 2000)).toEqual(a.x.slice(0, 2000));
    expect(b.y.slice(0, 2000)).toEqual(a.y.slice(0, 2000));
  });

  it('ямы есть только там, где обещаны, и не глубже положенного', () => {
    for (const name of NAMES) {
      const { relief } = new Terrain(12, name);
      const holes = Array.from({ length: 800 }, (_, c) => relief.dents(c)).flat().filter((d) => d.height < 0);
      if (name === 'smooth') expect(holes).toHaveLength(0);
      else expect(holes.length).toBeGreaterThan(40);
      for (const d of holes) expect(-d.height).toBeLessThanOrEqual(RELIEFS[name].holeDepth);
      // The start line stays even.
      for (let c = 0; c < 10; c++) expect(relief.dents(c)).toHaveLength(0);
    }
  });

  it('на дороге нет ступенек: колесо 0,1 м пути проходит без скачка', () => {
    for (const name of NAMES) {
      const t = new Terrain(12, name);
      let worst = 0;
      for (const u of [-2, -1, 0, 1, 2]) {
        let before = surface(t, 60, u);
        for (let s = 60; s < 1500; s += 0.1) {
          const y = surface(t, s, u);
          worst = Math.max(worst, Math.abs(y - before));
          before = y;
        }
      }
      expect(worst).toBeLessThan(0.11);
    }
  });
});
