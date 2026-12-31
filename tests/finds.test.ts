import { describe, expect, it } from 'vitest';
import { Company } from '../src/modes/company';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { LIVE } from '../src/render/finds';
import { paint } from '../src/render/shapes';
import { Life } from '../src/render/life';
import { FINDS, NATIVE, PAD, PAD_USUAL, type FindKind } from '../src/world/finds';
import { PLOT_LENGTH } from '../src/world/land';
import { STRETCH } from '../src/world/props';
import { settlementAt } from '../src/world/settlement';
import { landMix } from '../src/world/lands';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { BoxGeometry } from 'three';

const free = (seed: number) => new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
const spot = newSample();

describe('тайники', () => {
  it('за долгую дорогу встречаются все, свои только в своём краю, и везде к ним можно подойти', () => {
    const met = new Set<FindKind>();
    for (const seed of [1, 2, 3, 4]) {
      const world = free(seed);
      const { deeds, lands, land, city, road } = world.terrain;
      deeds!.ensure(400_000);
      const { finds } = deeds!;
      for (let i = 0; i < finds.length; i++) {
        const f = finds[i];
        met.add(f.kind);
        if (i) expect(f.s - finds[i - 1].s).toBeGreaterThan(4900);
        const home = NATIVE[f.kind];
        if (home) for (const s of [f.s - 80, f.s + 80]) expect(lands.value(s, landMix({ [home]: 1 })), f.kind).toBe(1);
        else expect(lands.value(f.s, landMix({ canyon: 1, sea: 1, city: 1 })), f.kind).toBe(0);
        // Dry, off the road, on level ground that is not far above or below it, and no house in the way.
        const g = world.locate(f.pad.x, f.pad.z, spot);
        expect(g.water, f.kind).toBeLessThan(g.y);
        expect(g.d - g.halfWidth, f.kind).toBeGreaterThan(Math.min(5, (PAD[f.kind] ?? PAD_USUAL) + 1));
        expect(Math.abs(f.pad.y - road.at(road.y, f.s)), f.kind).toBeLessThan(5.5);
        const plot = Math.floor(f.s / PLOT_LENGTH);
        expect([land.plot(plot, 1), land.plot(plot, -1)], f.kind).not.toContain('village');
        if (home === 'city') expect(city.taken(f.pad.x, f.pad.z, f.s, 2)).toBe(false);
      }
    }
    expect([...FINDS].filter((k) => !met.has(k))).toEqual([]);
  });

  it('то, что в них движется, живёт рядом с машиной, говорит и убирается за собой', () => {
    const world = free(3);
    world.terrain.deeds!.ensure(30_000);
    const f = world.terrain.deeds!.finds[0];
    let [moves, disposed] = [0, 0];
    const before = LIVE[f.kind];
    LIVE[f.kind] = {
      parts: () => {
        const geometry = paint(new BoxGeometry(1, 1, 1), 0xffffff);
        geometry.addEventListener('dispose', () => disposed++);
        return [{ geometry, look: 'plain', count: 2 }];
      },
      move: (now, puppet, mind) => {
        moves++;
        expect(now.near).toBeLessThan(40);
        // The same numbers in every frame.
        const roll = now.rng();
        mind.roll ??= roll;
        expect(roll).toBe(mind.roll);
        puppet.put(0, 0, 0, 1, 0);
        if (!mind.said) puppet.say('plop', 1);
        mind.said = 1;
      },
    };
    try {
      const life = new Life(world, [], new Company(world));
      const car = new Car(world, CARS[0].config, CARS[0].engine);
      car.place(f.pad.x + 12, f.pad.z, 0);
      for (let i = 0; i < 5; i++) life.update(1 / 60, car, 0, 0);
      expect(moves).toBeGreaterThan(3);
      expect(life.cries.filter((c) => c.voice === 'plop')).toHaveLength(1);
      expect(Math.hypot(life.cries[0].x - f.pad.x, life.cries[0].z - f.pad.z)).toBeLessThan(2);
      life.dispose();
      expect(disposed).toBe(1);
    } finally {
      LIVE[f.kind] = before;
    }
  });

  it('так же оживает и то, чем гордится деревня', () => {
    const world = free(3);
    const { terrain } = world;
    let k = 4;
    while (terrain.land.plot(k, 1) !== 'village' && terrain.land.plot(k, -1) !== 'village') k += 2;
    const { pride } = settlementAt(terrain, k, STRETCH);
    const p = [k, k + 1].flatMap((n) => world.stretchProps(n)).find((q) => q.kind === pride.kind)!;
    let moves = 0;
    const before = LIVE[pride.kind];
    LIVE[pride.kind] = { parts: () => [], move: () => moves++ };
    try {
      const life = new Life(world, [], new Company(world));
      const car = new Car(world, CARS[0].config, CARS[0].engine);
      car.place(p.x + 15, p.z, 0);
      for (let i = 0; i < 3; i++) life.update(1 / 60, car, 0, 0);
      expect(moves).toBeGreaterThan(1);
      life.dispose();
    } finally {
      LIVE[pride.kind] = before;
    }
  });
});
