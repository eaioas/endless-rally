import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/rng';
import { CARS } from '../src/physics/cars';
import { CarDirt, DIRT, dirtShape, type Stuff } from '../src/render/carDirt';

const MUD = { r: 0.12, g: 0.07, b: 0.035 };
const DUST = { r: 0.45, g: 0.33, b: 0.2 };
const SNOW = { r: 0.82, g: 0.88, b: 0.92 };

const fresh = (seed = 1, id = 'swift') => new CarDirt(dirtShape(id), mulberry32(seed));
/** All four wheels roll so many metres. */
function roll(d: CarDirt, stuff: Stuff, tone: typeof MUD, metres: number, aside = 0) {
  for (let k = 0; k < metres * 2; k++) for (let i = 0; i < 4; i++) d.throwUp(i, stuff, tone, 0.5, 0.9, aside);
  return d;
}

describe('грязь на машине', () => {
  it('новая поездка начинается на чистой машине', () => {
    const d = roll(fresh(), 'mud', MUD, 300);
    expect(d.level).toBeGreaterThan(0.15);
    d.clear();
    expect(d.level).toBe(0);
    expect(d.wheels.every((w) => w.a === 0)).toBe(true);
  });

  it('водопад смывает почти всё, остаётся бледный след', () => {
    const d = roll(fresh(), 'mud', MUD, 300);
    const before = d.level;
    for (let k = 0; k < 11; k++) d.shower(0.5);
    expect(d.level).toBeLessThan(before * 0.4);
    expect(d.wheels.every((w) => w.a < 0.3)).toBe(true);
  });

  it('летит от колёс: внизу больше, чем вверху, крыша почти чистая', () => {
    const d = roll(fresh(), 'mud', MUD, 300);
    for (const side of ['left', 'right'] as const) expect(d.mean(side, -0.25, 0.05)).toBeGreaterThan(d.mean(side, 0.3, 0.6) * 2);
    expect(d.mean('top')).toBeLessThan(d.level * 0.4);
    expect(d.mean('nose')).toBeLessThan(d.mean('tail'));
  });

  it('в заносе борт, который идёт вперёд, пачкается сильнее', () => {
    const left = roll(fresh(), 'mud', MUD, 150, 6);
    expect(left.mean('left', -0.3, 0.5)).toBeGreaterThan(left.mean('right', -0.3, 0.5) * 1.3);
    const right = roll(fresh(), 'mud', MUD, 150, -6);
    expect(right.mean('right', -0.3, 0.5)).toBeGreaterThan(right.mean('left', -0.3, 0.5) * 1.3);
    const straight = roll(fresh(), 'mud', MUD, 300);
    const ratio = straight.mean('left', -0.3, 0.5) / straight.mean('right', -0.3, 0.5);
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(1.33);
  });

  it('две поездки дают разный узор', () => {
    const [a, b] = [1, 2].map((seed) => roll(fresh(seed), 'mud', MUD, 120));
    a.print();
    b.print();
    let other = 0;
    let dirty = 0;
    for (let i = 3; i < a.data.length; i += 4) {
      if (a.data[i] < 128 && b.data[i] < 128) continue;
      dirty++;
      if (Math.abs(a.data[i] - b.data[i]) > 60) other++;
    }
    expect(other / dirty).toBeGreaterThan(0.4);
  });

  it('пыль ложится тонким налётом, глина закрывает краску', () => {
    const share = (d: CarDirt) => {
      d.print();
      let n = 0;
      for (let i = 3; i < DIRT.w * DIRT.right * 4; i += 4) if (d.data[i] > 140) n++;
      return n / (DIRT.w * DIRT.right);
    };
    const [dust, mud] = [share(roll(fresh(), 'dust', DUST, 2500)), share(roll(fresh(), 'mud', MUD, 300))];
    expect(dust).toBeLessThan(0.02);
    expect(mud).toBeGreaterThan(0.06);
  });

  it('новый слой не стирает цвет старого вокруг себя', () => {
    const d = roll(roll(fresh(), 'dust', DUST, 2500), 'mud', MUD, 60);
    d.print();
    let [pale, dark] = [0, 0];
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i + 3] < 25) continue;
      const red = (d.data[i] / 255) ** 2;
      if (red > 0.33) pale++;
      if (red < 0.17) dark++;
    }
    expect(pale).toBeGreaterThan(2000);
    expect(dark).toBeGreaterThan(300);
  });

  it('брод моет только низ', () => {
    const d = roll(fresh(), 'mud', MUD, 300);
    const before = [d.mean('left', -0.3, -0.1), d.mean('left', 0.45, 0.8)];
    for (let i = 0; i < 90; i++) d.ford(1 / 60, 0, 1);
    expect(d.mean('left', -0.3, -0.1)).toBeLessThan(before[0] * 0.4);
    expect(d.mean('left', 0.45, 0.8)).toBeGreaterThan(before[1] * 0.8);
  });

  it('дождь смывает постепенно и оставляет разводы', () => {
    const d = roll(fresh(), 'mud', MUD, 300);
    const start = d.level;
    for (let i = 0; i < 12 * 60; i++) d.rain(1 / 60, 1, 15);
    const soon = d.level;
    for (let i = 0; i < 120 * 60; i++) d.rain(1 / 60, 1, 15);
    expect(soon).toBeLessThan(start * 0.95);
    expect(soon).toBeGreaterThan(start * 0.4);
    expect(d.level).toBeLessThan(start * 0.35);
    expect(d.level).toBeGreaterThan(0.01);
  });

  it('снег тает в тепле, а глина остаётся', () => {
    const [snow, mud] = [roll(fresh(), 'snow', SNOW, 300), roll(fresh(), 'mud', MUD, 300)];
    const before = [snow.level, mud.level];
    for (let i = 0; i < 30 * 60; i++) for (const d of [snow, mud]) d.melt(1 / 60, 0.6);
    expect(snow.level).toBeLessThan(before[0] * 0.2);
    expect(mud.level).toBeCloseTo(before[1], 5);
  });

  it('стёкла чище дверей, а дворники чистят лобовое', () => {
    const d = roll(roll(fresh(), 'dust', DUST, 1500), 'mud', MUD, 500);
    expect(d.mean('left', 0.1, 0.8, true)).toBeLessThan(d.mean('left', 0.1, 0.8, false));
    for (let i = 0; i < 60; i++) d.settle(0.5, DUST, 1);
    const before = d.mean('top', -0.5, 0.5, true);
    d.wipe(3, 0);
    expect(d.mean('top', -0.5, 0.5, true)).toBeLessThan(before * 0.85);
    expect(d.mean('top', -0.5, 0.5, true)).toBeGreaterThan(0);
  });

  it.each(CARS.map((c) => c.id))('у машины «%s» есть лобовое, до которого достают дворники, и числа без дыр', (id) => {
    const shape = dirtShape(id);
    let wiped = 0;
    for (let z = shape.screen - 0.8; z < shape.screen; z += 0.03) for (let x = -0.7; x < 0.7; x += 0.03) if (shape.glass('top', z, x) === 2) wiped++;
    expect(wiped).toBeGreaterThan(80);
    const d = roll(fresh(3, id), 'mud', MUD, 200, 3);
    d.rain(0.5, 1, 20);
    d.ford(0.1, 0.1, 8);
    expect(Number.isFinite(d.level)).toBe(true);
    expect(d.level).toBeGreaterThan(0.02);
  });
});
