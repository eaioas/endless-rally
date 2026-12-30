import { CylinderGeometry } from 'three';
import { DARK, groove, ribbon, type Face } from '../carPaint';
import { barrel, block, curve, fin, smooth, solid, tube, wing } from '../carShell';
import { board, dial, doors, hood, mirror, switches, tripmeter } from './cabin';
import { Spot, egg, gather, glassLamp, roundLamp, shape, tailLamp } from './lamps';
import { CHROME, RED, RUBBER, apron, both, bumper, door, handle, intake, mirrors, place, ring, slats, twice, type Design, type P2 } from './parts';

/** Points of a soft line, evenly along the car. */
const trace = (from: number, to: number, y: (z: number) => number, n = 36): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [from + ((to - from) * i) / n, y(from + ((to - from) * i) / n)]);

/** A pointed leaf from a to b; bulge = how far its upper and its lower edge stand off the straight line. */
function leaf(f: Face, color: string, a: P2, b: P2, upper: number, lower: number) {
  const edge = (off: number) =>
    Array.from({ length: 15 }, (_, i): P2 => {
      const t = i / 14;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 4 * off * t * (1 - t)];
    });
  f.fill(color, [...edge(upper), ...edge(lower).reverse()]);
}

/** Number plate: a pale board in a dark frame. */
const plate = (y: number, z: number, color = '#f4f2ea') => [block(0.44, 0.12, 0.02, 0, y, z, RUBBER, 0.006), block(0.41, 0.095, 0.026, 0, y, z, color, 0.004)];

/**
 * Two-door saloon with round flanks and swollen wings: wide lamps that bend around the corners, a scoop
 * on the bonnet, a tall wing on two swept posts, thin gold wheels.
 */
export const boxer: Design = {
  plan: {
    axle: 1.26, track: 0.77, nose: 2.1, tail: -2.08, archR: 0.4, flare: 0.11, swell: 1.6, crown: 0.034,
    wide: smooth([[-2.08, 0.02], [-1.75, 0.065], [-1.26, 0.118], [-0.84, 0.07], [-0.52, 0], [0.54, 0], [0.86, 0.07], [1.26, 0.112], [1.66, 0.06], [2.1, 0]]),
    top: smooth([[-2.08, 0.43], [-2.02, 0.475], [-1.5, 0.488], [0.7, 0.435], [0.88, 0.428], [1.3, 0.395], [1.75, 0.33], [2.0, 0.265], [2.07, 0.235], [2.1, 0.205]]),
    belt: curve([[-2.08, 0.33], [-1, 0.345], [0.7, 0.335], [1.3, 0.31], [2.1, 0.16]]),
    half: smooth([[-2.08, 0.5], [-2.045, 0.61], [-1.98, 0.695], [-1.85, 0.757], [-1.6, 0.788], [-1, 0.8], [0.5, 0.8], [1.3, 0.785], [1.75, 0.735], [1.94, 0.65], [2.02, 0.575], [2.075, 0.47], [2.1, 0.36]]),
    sill: curve([[-2.08, -0.1], [-1.7, -0.18], [-1.26, -0.25], [1.26, -0.25], [1.7, -0.2], [2.1, -0.14]]),
    cab: {
      front: 0.88, roofFront: 0.17, roofBack: -0.76, back: -1.52,
      roof: curve([[-1.52, 0.492], [-1.15, 0.665], [-0.88, 0.782], [-0.74, 0.822], [-0.3, 0.846], [0.06, 0.838], [0.19, 0.812], [0.5, 0.655], [0.88, 0.425]]),
      low: curve([[-1.52, 0.635], [-0.8, 0.715], [0.15, 0.725], [0.88, 0.665]]),
      high: curve([[-1.52, 0.57], [-0.75, 0.555], [-0.25, 0.575], [0.17, 0.56], [0.88, 0.6]]),
    },
  },
  art: {
    number: '3', door: [0.26, 0.04, 0.135],
    panes: [[0.66, -0.4], [-0.48, -1.08]],
    side(f, c) {
      // Three leaves blown back from the door.
      leaf(f, c.stripe, [0.02, -0.08], [-1.18, 0.33], 0.02, -0.17);
      leaf(f, c.stripe, [-0.12, 0.13], [-1.02, 0.36], 0.03, -0.045);
      leaf(f, c.stripe, [-0.2, 0.25], [-0.9, 0.4], 0.03, -0.012);
    },
    roof(f, c) {
      for (const s of [1, -1]) {
        leaf(f, c.stripe, [1.98, 0.16 * s], [1.16, 0.62 * s], 0.13 * s, -0.02 * s);
        leaf(f, c.stripe, [1.62, 0.16 * s], [1.0, 0.44 * s], 0.075 * s, -0.01 * s);
      }
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.66, -0.42);
        groove(f, [[0.72, belt(0.72) + 0.05], [1.8, belt(1.8) + 0.06]], 2);
        handle(f, -0.3, 0.265);
        f.rect('#f08a24', 0.78, 0.2, 0.05, 0.03);
        f.line([[0.62, 0.0], [-0.4, 0.0]], 3, 'rgba(10,14,18,0.35)');
        f.disc('rgba(12,16,20,0.45)', -1.52, 0.3, 0.052);
      },
      top(f) {
        groove(f, [[1.98, 0.5], [1.6, 0.63], [0.92, 0.7]], 2.5);
        groove(f, [[1.98, -0.5], [1.6, -0.63], [0.92, -0.7]], 2.5);
        groove(f, [[0.91, 0.7], [0.91, -0.7]], 3);
        for (const s of [1, -1]) slats(f, 1.3, s * 0.38, 0.17, 2);
        groove(f, [[-1.56, 0.56], [-2.04, 0.56], [-2.04, -0.56], [-1.56, -0.56]], 2.5);
      },
      front(f) {
        f.rect('#0b0d0f', -0.34, 0.205, 0.68, 0.1);
      },
      back(f) {
        groove(f, [[-0.36, 0.4], [-0.36, 0.17], [0.36, 0.17], [0.36, 0.4]], 2);
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.5, 0.158, 2.06], 0.4, 0.12), shape([[-0.16, -0.05], [0.15, -0.058], [0.215, -0.034], [0.2, 0.034], [0.12, 0.058], [-0.16, 0.05]], 0.016), { bulbs: [[-0.077, -0.001, 0.042], [0.036, -0.001, 0.046]], amber: 0.112, ribs: 9 }),
    tailLamp(new Spot(p, -1, [0.55, 0.285, -2.06], 0.42, 0.08), shape([[-0.18, -0.046], [0.15, -0.052], [0.215, -0.02], [0.18, 0.045], [-0.18, 0.05]], 0.016), { fields: [[0.24, 'clear'], [0.84, 'red'], [1, 'amber']], stop: [1], ribs: 5 }),
  ),
  exhaust: [0.5, -0.2, -2.18],
  rim: { kind: 'six', color: '#dcaa42' },
  looks: [
    { name: 'Синяя с жёлтым', paint: 0x1c49b4, stripe: 0xd9e83a, second: 0x15357f, third: 0xf2f0ea, rim: '#dcaa42', number: '3' },
    { name: 'Синяя дорожная', paint: 0x2563c4, stripe: 0x2563c4, second: 0x1a2430, third: 0x2563c4, rim: '#dcaa42', number: '22', draw: { side() {}, roof() {} } },
    {
      name: 'Белая с синим', paint: 0xf1f0ec, stripe: 0x2563c4, second: 0x1f4fa6, third: 0xd2322a, rim: '#dcaa42', number: '10',
      draw: {
        side(f, c) {
          const y = smooth([[-2.2, 0.36], [-1.2, 0.2], [0.2, 0.06], [1.2, 0.02], [2.2, 0.08]]);
          f.fill(c.stripe, [...trace(2.2, -2.2, y), [-2.2, -0.5], [2.2, -0.5]]);
          f.fill(c.third, ribbon(trace(2.2, -2.2, y), 0.045, 0.028));
        },
        roof(f, c) {
          twice(f, c.stripe, [[2.1, 0.14], [1.0, 0.42], [1.0, 0.24], [2.1, 0.04]]);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.585, -0.2], hoop: -0.54,
    trim: '#34393e', seat: '#2a4fae', belts: '#d9e83a', suit: '#1f3f95', helmet: '#d9e83a', cage: '#d5d9d8',
    wheel: { y: 0.28, z: 0.23, tilt: 0.42, r: 0.17, spokes: [Math.PI * 0.56, -Math.PI * 0.56, Math.PI], rim: '#17181a', metal: '#26292c', hub: '#2a4fae', mark: '#d9e83a' },
    panels: [
      {
        at: [0.345, 0.378, 0.44], size: [0.4, 0.13], tilt: 0.24, back: '#141619', face: '#0d0e10', ink: '#f0f0ea', needle: '#ff3a2a',
        dials: [dial('rpm', 0, 0, 0.06, 9, 3, { red: 7.5 }), dial('speed', 0.13, -0.004, 0.049, 240, 60), dial('boost', -0.128, 0.0, 0.045, 3, 1)],
        lamps: [[0.066, 0.052, 0.01, '#d0302a'], [-0.066, 0.052, 0.01, '#2f9a55']],
      },
      {
        // Small display over the middle, everything on it in one colour.
        at: [0.0, 0.392, 0.452], size: [0.17, 0.05], tilt: 0.3, back: '#0a0c0b', face: '#0a0c0b', ink: '#b8e23a', needle: '#b8e23a', dials: [],
        lamps: Array.from({ length: 9 }, (_, i): [number, number, number, string] => [0.066 - i * 0.0165, 0, 0.012, i < 6 ? '#b8e23a' : i < 8 ? '#e8a42a' : '#d0302a']),
      },
    ],
    gear: { at: [0.05, -0.06, 0.16], long: 0.33, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.03, -0.06, 0.08], long: 0.29, lean: 0.12, color: '#8d969b' },
    fit(p) {
      const [hard, soft] = ['#2f3438', '#23272a'];
      return [
        ...board(p, { face: 0.5, high: 0.375, deep: 0.17, hard, soft }),
        // A round hump over the instruments, softer than the boxes of the eighties.
        ...hood([0.345, 0.378, 0.44], [0.4, 0.13], soft, 0.13),
        solid(new CylinderGeometry(0.25, 0.25, 0.16, 20, 1, false, -0.95, 1.9).rotateX(-Math.PI / 2).scale(1, 0.34, 1), soft).translate(0.345, 0.375, 0.53),
        block(0.2, 0.075, 0.08, 0, 0.392, 0.5, soft, 0.025),
        // Middle: two round vents, a plate of carbon with switches, the drum of the centre lock.
        block(0.25, 0.27, 0.06, 0, 0.205, 0.5, '#1a1d20', 0.02),
        ...[0.06, -0.06].flatMap((x) => [barrel(0.045, 0.02, x, 0.31, 0.468, '#0c0e10'), ring(0.045, 0.006, x, 0.31, 0.458, '#5a6368'), block(0.08, 0.006, 0.012, x, 0.31, 0.456, '#5a6368', 0.002)]),
        ...switches(0, 0.225, 0.462, 6, 0.034, ['#c9ccc6', '#c9ccc6', '#d0302a'], 0.026),
        ...switches(0, 0.18, 0.462, 6, 0.034, ['#8d969b', '#e8a42a'], 0.02),
        ...tripmeter(-0.34, 0.41, 0.53, 1, '#1e2225'),
        barrel(0.042, 0.02, 0.64, 0.33, 0.448, '#0c0e10'),
        ring(0.042, 0.006, 0.64, 0.33, 0.438, '#5a6368'),
        tube([0.345, 0.28, 0.24], [0.345, 0.21, 0.5], 0.03, '#17191c', 9),
        ...doors(p, 0.2, '#2f55b0'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      bumper(p, 1, { low: -0.28, high: 0.092, out: 0.07, wrap: 0.42, round: 0.3, color: c.front }),
      bumper(p, -1, { low: -0.24, high: 0.15, out: 0.06, wrap: 0.36, round: 0.22, color: c.back }),
      // Grille with the mouth of the bumper below it; round covers sit where the fog lamps were.
      block(0.6, 0.085, 0.04, 0, 0.158, nose - 0.008, '#0c0e10', 0.02),
      block(0.56, 0.014, 0.02, 0, 0.158, nose + 0.012, c.paint, 0.004),
      ...intake(0, -0.075, nose + 0.066, 0.7, 0.12, 0, 4, '#2a3035'),
      ...intake(0, -0.215, nose + 0.062, 0.9, 0.05, 0, 1, '#2a3035'),
      ...both((s) => [
        block(0.17, 0.034, 0.03, s * 0.5, 0.02, nose + 0.05, '#c2361f', 0.01),
        barrel(0.085, 0.03, s * 0.5, -0.11, nose + 0.056, c.paint),
        ring(0.085, 0.006, s * 0.5, -0.11, nose + 0.07, '#15181b'),
        fin([[-1.7, 0.47], [-1.82, 0.72], [-1.98, 0.79], [-2.14, 0.79], [-2.12, 0.72], [-1.98, 0.66], [-1.94, 0.47]], 0.045, s * 0.62, c.paint),
        block(0.06, 0.08, 1.62, s * 0.8, -0.24, 0, c.paint, 0.03),
      ]),
      wing(1.3, 0.22, 0.032, 0.1, 0.77, -2.02, c.paint),
      block(0.5, 0.022, 0.012, 0, 0.782, -2.13, RED, 0.004),
      // Scoop: a lid that rises towards the driver, its dark mouth in front.
      fin([[1.36, 0.385], [1.33, 0.455], [1.28, 0.47], [0.98, 0.44], [0.96, 0.4]], 0.36, 0, c.paint),
      block(0.32, 0.045, 0.03, 0, 0.425, 1.35, '#0a0c0e', 0.008),
      ...plate(0.02, tail - 0.066),
      ...mirrors(p, c.paint),
      block(0.36, 0.055, 0.3, 0, 0.872, -0.12, c.paint, 0.025),
      block(0.3, 0.034, 0.02, 0, 0.876, 0.034, '#0c0e10', 0.006),
      tube([0, 0.84, -0.62], [0, 1.12, -0.86], 0.004, DARK, 5),
    ];
  },
};

/**
 * Four-door saloon that is all bumper: a mouth from lamp to lamp, narrow angular eyes,
 * holes in the bonnet, a wing on two thick blocks, white wheels with ten spokes.
 */
export const dancer: Design = {
  plan: {
    axle: 1.255, track: 0.77, nose: 2.06, tail: -2.08, archR: 0.4, flare: 0.112, swell: 1.4, crown: 0.022,
    wide: smooth([[-2.08, 0.02], [-1.72, 0.08], [-1.255, 0.115], [-0.88, 0.09], [-0.62, 0], [0.62, 0], [0.86, 0.085], [1.255, 0.112], [1.66, 0.075], [2.06, 0.01]]),
    top: smooth([[-2.08, 0.45], [-2.03, 0.495], [-1.5, 0.51], [0.7, 0.445], [0.92, 0.438], [1.35, 0.405], [1.8, 0.335], [1.98, 0.285], [2.04, 0.255], [2.06, 0.225]]),
    belt: curve([[-2.08, 0.35], [-1, 0.365], [0.7, 0.34], [1.3, 0.315], [2.06, 0.18]]),
    half: smooth([[-2.08, 0.54], [-2.045, 0.645], [-1.98, 0.718], [-1.85, 0.768], [-1.6, 0.79], [-1, 0.798], [0.5, 0.798], [1.3, 0.788], [1.78, 0.745], [1.92, 0.69], [1.99, 0.63], [2.035, 0.53], [2.06, 0.42]]),
    sill: curve([[-2.08, -0.1], [-1.7, -0.18], [-1.26, -0.25], [1.26, -0.25], [1.7, -0.2], [2.06, -0.14]]),
    cab: {
      front: 0.92, roofFront: 0.23, roofBack: -0.8, back: -1.48,
      roof: curve([[-1.48, 0.515], [-1.15, 0.69], [-0.92, 0.8], [-0.8, 0.834], [-0.3, 0.86], [0.11, 0.852], [0.25, 0.824], [0.55, 0.67], [0.92, 0.435]]),
      low: curve([[-1.48, 0.645], [-0.85, 0.715], [0.2, 0.725], [0.92, 0.665]]),
      high: curve([[-1.48, 0.585], [-0.8, 0.56], [-0.25, 0.578], [0.23, 0.565], [0.92, 0.605]]),
    },
  },
  art: {
    number: '1', door: [0.26, 0.03, 0.135],
    panes: [[0.7, -0.15], [-0.24, -0.76], [-0.81, -1.04]],
    side(f, c) {
      f.fill(c.second, [[1.05, 0.27], [0.55, 0.22], [-2.2, 0.32], [-2.2, 0.27], [0.4, 0.13], [0.86, 0.1]]);
      f.fill(c.third, [[0.62, 0.17], [-2.2, 0.27], [-2.2, 0.245], [0.44, 0.115]]);
      f.fill(c.stripe, [[2.2, -0.13], [-2.2, -0.13], [-2.2, -0.5], [2.2, -0.5]]);
    },
    roof(f, c) {
      twice(f, c.second, [[1.95, 0.5], [0.92, 0.66], [0.92, 0.52], [1.5, 0.42]]);
      twice(f, c.third, [[1.5, 0.42], [0.92, 0.52], [0.92, 0.48], [1.5, 0.39]]);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.66, -0.2);
        groove(f, [[-0.2, -0.19], [-0.8, -0.19], [-0.86, -0.02], [-1.0, 0.18], [-1.06, belt(-1.06) + 0.08]]);
        groove(f, [[0.74, belt(0.74) + 0.05], [1.85, belt(1.85) + 0.06]], 2);
        handle(f, -0.1, 0.275);
        handle(f, -0.94, 0.285);
        f.rect('#f08a24', 0.74, 0.15, 0.05, 0.03);
        // Gills in front of the wheel.
        for (let i = 0; i < 3; i++) f.fill('#101316', [[1.82, 0.1 - i * 0.06], [1.72, 0.09 - i * 0.06], [1.72, 0.065 - i * 0.06], [1.82, 0.075 - i * 0.06]]);
      },
      top(f) {
        groove(f, [[1.95, 0.56], [1.6, 0.66], [0.96, 0.71]], 2.5);
        groove(f, [[1.95, -0.56], [1.6, -0.66], [0.96, -0.71]], 2.5);
        groove(f, [[0.95, 0.71], [0.95, -0.71]], 3);
        slats(f, 1.18, 0.19, 0.3, 5);
        slats(f, 1.36, -0.24, 0.24, 3);
        groove(f, [[-1.52, 0.6], [-2.04, 0.6], [-2.04, -0.6], [-1.52, -0.6]], 2.5);
      },
      front(f) {
        f.rect('#0b0d0f', -0.32, 0.225, 0.64, 0.1);
      },
      back(f, _c, number) {
        f.rect('#0d1013', -0.27, 0.335, 0.54, 0.155);
        f.rect('#f4f2ea', -0.22, 0.31, 0.44, 0.105);
        f.digits(number, 0, 0.257, 0.075, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.485, 0.186, 2.03], 0.32, 0.16), shape([[-0.155, -0.042], [0.15, -0.056], [0.225, -0.014], [0.205, 0.04], [-0.135, 0.056]], 0.014), { bulbs: [[-0.07, 0.004, 0.039], [0.035, 0.0, 0.043]], amber: 0.104, ribs: 9 }),
    roundLamp(0.56, -0.06, 2.142, 0.05, { rim: '#3a4248' }),
    tailLamp(new Spot(p, -1, [0.53, 0.268, -2.06], 0.34, 0.05), shape([[-0.19, 0.0], [-0.17, -0.05], [0.15, -0.062], [0.215, -0.015], [0.17, 0.06], [-0.12, 0.062]], 0.016), { fields: [[0.32, 'clear'], [0.86, 'red'], [1, 'amber']], stop: [1], ribs: 6 }),
  ),
  exhaust: [-0.42, -0.2, -2.18],
  rim: { kind: 'ten', color: '#f3f2ec' },
  looks: [
    { name: 'Красная с белым', paint: 0xcb2420, stripe: 0xf3f1eb, second: 0x24262a, third: 0xb9bdbf, front: 0xf3f1eb, rim: '#f3f2ec', number: '1' },
    { name: 'Белая с красным', paint: 0xf3f1eb, stripe: 0xf3f1eb, second: 0xcb2420, third: 0x24262a, rim: '#f3f2ec', number: '7' },
    {
      name: 'Синяя', paint: 0x23418f, stripe: 0xe3e5e4, second: 0xe3e5e4, third: 0xf0b81c, rim: '#e3e5e4', number: '12',
      draw: {
        side(f, c) {
          for (const [y, w, color] of [[0.02, 0.1, c.stripe], [-0.055, 0.035, c.third]] as const) f.fill(color, [[2.2, y + w / 2], [0.5, y + w / 2], [-2.2, y + 0.2 + w / 2], [-2.2, y + 0.2 - w / 2], [0.5, y - w / 2], [2.2, y - w / 2]]);
        },
        roof(f, c) {
          f.rect(c.stripe, -2.2, 0.34, 4.4, 0.16);
          f.rect(c.third, -2.2, 0.165, 4.4, 0.05);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.6, -0.15], hoop: -0.5,
    trim: '#3a3d41', seat: '#a3211d', belts: '#f0b81c', suit: '#c42a22', helmet: '#f3f1eb', cage: '#8d9599',
    wheel: { y: 0.295, z: 0.28, tilt: 0.38, r: 0.17, spokes: [Math.PI * 0.55, -Math.PI * 0.55, Math.PI], rim: '#17181a', metal: '#b9bfc2', hub: '#cb2420', mark: '#cb2420' },
    panels: [
      {
        at: [0.345, 0.392, 0.49], size: [0.4, 0.125], tilt: 0.22, back: '#1b1d20', face: '#e9e8e2', ink: '#1a1b1d', needle: '#d0251c',
        dials: [dial('rpm', 0.062, 0, 0.056, 9, 3, { red: 7.2 }), dial('speed', -0.066, 0, 0.056, 240, 60), dial('still', 0.165, 0, 0.03, 4, 2, { rest: 0.7 }), dial('still', -0.166, 0, 0.03, 4, 2, { rest: 0.45 })],
      },
      {
        // Three small clocks stand on top of the board, over the middle.
        at: [0.0, 0.445, 0.555], size: [0.235, 0.076], tilt: 0.2, back: '#1b1d20', face: '#0d0e10', ink: '#ff5a34', needle: '#ffffff',
        dials: [dial('boost', 0.078, 0, 0.033, 3, 1), dial('still', 0, 0, 0.033, 4, 2, { rest: 0.55 }), dial('still', -0.078, 0, 0.033, 4, 2, { rest: 0.4 })],
      },
    ],
    gear: { at: [0.05, -0.06, 0.2], long: 0.36, lean: -0.1, color: '#e9e8e2' },
    brake: { at: [-0.03, -0.06, 0.12], long: 0.31, lean: 0.12, color: '#cb2420' },
    fit(p) {
      const [hard, soft] = ['#34373b', '#26292c'];
      return [
        ...board(p, { face: 0.55, high: 0.392, deep: 0.19, hard, soft }),
        ...hood([0.345, 0.392, 0.49], [0.4, 0.125], soft, 0.14),
        // Housings of the three clocks.
        ...[0.078, 0, -0.078].map((x) => barrel(0.042, 0.09, x, 0.445, 0.605, '#1b1d20')),
        block(0.26, 0.24, 0.05, 0, 0.23, 0.545, '#1a1c1f', 0.012),
        block(0.2, 0.06, 0.02, 0, 0.3, 0.52, '#0c0e10', 0.006),
        ...[0.05, -0.05].map((x) => block(0.085, 0.006, 0.012, x, 0.3, 0.508, '#5a6368', 0.002)),
        ...switches(0, 0.23, 0.512, 5, 0.04, ['#cb2420', '#e9e8e2', '#e9e8e2', '#e8a42a'], 0.03),
        ...[0.06, 0, -0.06].map((x) => barrel(0.018, 0.024, x, 0.17, 0.51, '#8d969b')),
        // Red seam along the whole board.
        block(1.3, 0.008, 0.01, 0, 0.345, 0.553, '#cb2420', 0.002),
        ...tripmeter(-0.36, 0.43, 0.58, 1, '#b9bfc2'),
        tube([0.345, 0.295, 0.29], [0.345, 0.22, 0.55], 0.03, '#17191c', 9),
        ...doors(p, 0.25, '#3f4347'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose } = p;
    return [
      apron(p, 1, { wrap: 0.42, round: 0.24, color: c.front }, [[-0.04, 0.115], [0.05, 0.112], [0.078, 0.09], [0.082, -0.1], [0.1, -0.2], [0.115, -0.265], [0.09, -0.29], [-0.05, -0.29]]),
      bumper(p, -1, { low: -0.2, high: 0.13, out: 0.055, wrap: 0.36, round: 0.18, color: c.back }),
      apron(p, -1, { wrap: 0.34, round: 0.18, color: c.stripe }, [[-0.02, -0.17], [0.06, -0.175], [0.085, -0.2], [0.08, -0.26], [-0.04, -0.27]]),
      // Small grille between the lamps, split by a bar in body colour.
      block(0.36, 0.07, 0.03, 0, 0.18, nose + 0.002, '#0c0e10', 0.01),
      block(0.1, 0.075, 0.03, 0, 0.18, nose + 0.008, c.paint, 0.01),
      // The mouth, and the cooler that shines in it.
      block(0.8, 0.2, 0.03, 0, -0.06, nose + 0.074, '#0a0c0e', 0.03),
      block(0.68, 0.13, 0.02, 0, -0.06, nose + 0.086, '#565f64', 0.006),
      ...[-0.045, -0.015, 0.015, 0.045].map((y) => block(0.68, 0.006, 0.012, 0, -0.06 + y, nose + 0.096, '#23282c', 0.002)),
      ...intake(0, -0.225, nose + 0.1, 1.0, 0.035, 0, 0, c.paint),
      ...both((s) => [
        block(0.2, 0.14, 0.03, s * 0.56, -0.06, nose + 0.058, '#0a0c0e', 0.03),
        // Thick blocks carry the wing.
        fin([[-1.76, 0.5], [-1.84, 0.7], [-1.96, 0.79], [-2.16, 0.8], [-2.18, 0.68], [-2.08, 0.58], [-2.04, 0.5]], 0.09, s * 0.64, c.paint),
        block(0.07, 0.1, 1.6, s * 0.79, -0.235, 0, c.stripe, 0.03),
      ]),
      wing(1.24, 0.2, 0.03, 0.14, 0.755, -2.06, c.front),
      block(1.2, 0.05, 0.06, 0, 0.52, -2.02, c.paint, 0.02),
      ...mirrors(p, c.paint),
      block(0.4, 0.06, 0.28, 0, 0.888, -0.06, c.paint, 0.025),
      block(0.34, 0.036, 0.02, 0, 0.892, 0.084, '#0c0e10', 0.006),
      tube([0, 0.85, -0.6], [0, 1.16, -0.82], 0.004, DARK, 5),
    ];
  },
};

/**
 * Long round coupe with four eyes: two large oval lamps and two small ones sunk into the nose, no grille above them,
 * a glass tail, a wing that arches from flank to flank.
 */
export const fourEyes: Design = {
  plan: {
    axle: 1.2675, track: 0.77, nose: 2.08, tail: -2.1, archR: 0.4, flare: 0.108, swell: 1.6, crown: 0.045,
    wide: smooth([[-2.1, 0.01], [-1.78, 0.06], [-1.2675, 0.112], [-0.84, 0.07], [-0.5, 0], [0.5, 0], [0.86, 0.07], [1.2675, 0.108], [1.7, 0.05], [2.08, 0]]),
    top: smooth([[-2.1, 0.4], [-2.04, 0.45], [-1.7, 0.475], [0.7, 0.4], [1.02, 0.385], [1.4, 0.35], [1.8, 0.278], [1.98, 0.225], [2.05, 0.19], [2.08, 0.155]]),
    belt: curve([[-2.1, 0.31], [-1, 0.33], [0.7, 0.305], [1.35, 0.275], [2.08, 0.11]]),
    half: smooth([[-2.1, 0.46], [-2.06, 0.58], [-1.99, 0.675], [-1.85, 0.745], [-1.6, 0.785], [-1, 0.8], [0.5, 0.8], [1.27, 0.787], [1.68, 0.735], [1.9, 0.65], [2.02, 0.545], [2.08, 0.44]]),
    sill: curve([[-2.1, -0.1], [-1.7, -0.18], [-1.27, -0.25], [1.27, -0.25], [1.7, -0.2], [2.08, -0.14]]),
    cab: {
      front: 1.02, roofFront: 0.25, roofBack: -0.6, back: -1.76,
      roof: curve([[-1.76, 0.478], [-1.3, 0.615], [-0.9, 0.722], [-0.6, 0.768], [-0.25, 0.784], [0.12, 0.774], [0.27, 0.746], [0.6, 0.6], [1.02, 0.382]]),
      low: curve([[-1.76, 0.61], [-0.7, 0.71], [0.2, 0.722], [1.02, 0.66]]),
      high: curve([[-1.76, 0.53], [-0.6, 0.545], [-0.2, 0.56], [0.25, 0.55], [1.02, 0.6]]),
    },
  },
  art: {
    number: '6', door: [0.24, 0.02, 0.135],
    panes: [[0.8, -0.34], [-0.42, -1.12]],
    side(f, c) {
      // Two bands curl around each wheel, one after the other.
      const front = smooth([[0.58, -0.36], [0.72, 0.02], [0.95, 0.27], [1.3, 0.34], [1.7, 0.25], [2.05, 0.02]]);
      const rear = smooth([[-1.75, 0.72], [-1.5, 0.45], [-1.2, 0.33], [-0.86, 0.17], [-0.62, -0.08], [-0.44, -0.4]]);
      const [a, b] = [trace(2.05, 0.58, front), trace(-0.44, -1.75, rear)];
      f.fill(c.second, ribbon(a, -0.02, 0.13));
      f.fill(c.stripe, ribbon(a, 0.09, 0.085));
      f.fill(c.stripe, ribbon(b, 0.03, 0.13));
      f.fill(c.second, ribbon(b, -0.085, 0.095));
    },
    roof(f, c) {
      twice(f, c.second, [[1.9, 0.3], [1.3, 0.6], [1.02, 0.7], [1.02, 0.58], [1.35, 0.42], [1.78, 0.16]]);
      twice(f, c.stripe, [[1.78, 0.16], [1.35, 0.42], [1.02, 0.58], [1.02, 0.52], [1.4, 0.32], [1.72, 0.1]]);
      f.fill(c.stripe, [[-0.2, 1], [-0.34, 1], [-0.34, -1], [-0.2, -1]]);
      f.fill(c.second, [[-0.36, 1], [-0.56, 1], [-0.56, -1], [-0.36, -1]]);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.78, -0.36);
        groove(f, [[0.84, belt(0.84) + 0.05], [1.7, belt(1.7) + 0.06]], 2);
        handle(f, -0.26, 0.25);
        f.rect('#f08a24', 0.82, 0.14, 0.05, 0.026);
        f.disc('rgba(12,16,20,0.4)', -1.55, 0.28, 0.05);
      },
      top(f) {
        groove(f, [[1.72, 0.52], [1.4, 0.64], [1.06, 0.7]], 2.5);
        groove(f, [[1.72, -0.52], [1.4, -0.64], [1.06, -0.7]], 2.5);
        groove(f, [[1.88, 0.4], [1.88, -0.4]], 2.5);
        groove(f, [[1.05, 0.7], [1.05, -0.7]], 3);
        slats(f, 1.22, 0, 0.5, 4);
        groove(f, [[-1.8, 0.56], [-2.06, 0.54], [-2.06, -0.54], [-1.8, -0.56]], 2.5);
      },
      front() {},
      back(f, _c, number) {
        f.rect('#0d1013', -0.24, 0.31, 0.48, 0.14);
        f.rect('#f4f2ea', -0.2, 0.295, 0.4, 0.105);
        f.digits(number, 0, 0.242, 0.075, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    // Ovals of clear glass that bulge a little out of the round nose.
    glassLamp(new Spot(p, 1, [0.595, 0.155, 1.95], 0.55, 0.42), egg(0.102, 0.088, 0.2, 0.08), { bulbs: [[0, 0, 0.062]], ribs: 6, swell: 0.016 }),
    glassLamp(new Spot(p, 1, [0.385, 0.146, 2.05], 0.24, 0.36), egg(0.07, 0.063, 0.1), { bulbs: [[0, 0, 0.045]], ribs: 4, swell: 0.012 }),
    roundLamp(0.4, -0.15, 2.154, 0.042, { rim: '#3a4248' }),
    tailLamp(new Spot(p, -1, [0.48, 0.262, -2.07], 0.42, 0.1), shape([[-0.2, -0.05], [0.16, -0.054], [0.225, -0.015], [0.18, 0.05], [-0.2, 0.046]], 0.018), { fields: [[0.24, 'clear'], [0.85, 'red'], [1, 'amber']], stop: [1], ribs: 5 }),
  ),
  exhaust: [0.46, -0.2, -2.2],
  rim: { kind: 'slots', color: '#f1f0ea' },
  looks: [
    { name: 'Белая с зелёным и красным', paint: 0xf4f2ec, stripe: 0xcf2a2c, second: 0x16864a, third: 0xcf2a2c, rim: '#f1f0ea', number: '6' },
    { name: 'Красная дорожная', paint: 0xc4231f, stripe: 0xc4231f, second: 0x22252a, third: 0x22252a, rim: '#c9ced0', number: '20', draw: { side() {}, roof() {} } },
    {
      name: 'Бело-сине-оранжевая', paint: 0xf4f2ec, stripe: 0xef7a22, second: 0x1f3f96, third: 0x1f3f96, back: 0x1f3f96, rim: '#f1f0ea', number: '2',
      draw: {
        side(f, c) {
          f.fill(c.second, [[0.1, 1], [-0.62, -0.5], [-2.2, -0.5], [-2.2, 1]]);
          f.fill(c.stripe, [[0.24, 1], [-0.48, -0.5], [-0.62, -0.5], [0.1, 1]]);
          f.fill(c.stripe, [[2.2, 0.02], [0.5, -0.02], [0.44, -0.13], [2.2, -0.1]]);
        },
        roof(f, c) {
          f.fill(c.second, [[-0.3, 1], [-2.2, 1], [-2.2, -1], [-0.3, -1]]);
          f.fill(c.stripe, [[-0.16, 1], [-0.3, 1], [-0.3, -1], [-0.16, -1]]);
          twice(f, c.stripe, [[1.9, 0.18], [1.06, 0.4], [1.06, 0.26], [1.9, 0.08]]);
        },
        ends(f, c, back) {
          if (back) f.rect(c.second, -1, 0.6, 2, 1.2);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.335, eye: [0.54, -0.06], hoop: -0.42,
    trim: '#2f3236', seat: '#1d6b42', belts: '#cf2a2c', suit: '#f1efe8', helmet: '#cf2a2c', cage: '#f1f0ea',
    wheel: { y: 0.235, z: 0.37, tilt: 0.44, r: 0.17, spokes: [Math.PI * 0.42, -Math.PI * 0.42, Math.PI * 0.72, -Math.PI * 0.72], rim: '#1a1b1d', metal: '#1f2225', hub: '#2b2f33', mark: '#cf2a2c' },
    panels: [
      {
        at: [0.335, 0.335, 0.585], size: [0.42, 0.12], tilt: 0.28, back: '#121416', face: '#0d0e10', ink: '#ffb24a', needle: '#ff5a2a',
        dials: [dial('speed', 0.066, 0, 0.055, 260, 65), dial('rpm', -0.066, 0, 0.055, 9, 3, { red: 7.2 }), dial('still', 0.17, 0, 0.032, 4, 2, { rest: 0.5 }), dial('boost', -0.17, 0, 0.032, 2, 1)],
      },
    ],
    gear: { at: [0.05, -0.12, 0.3], long: 0.33, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.03, -0.12, 0.22], long: 0.29, lean: 0.12, color: '#cf2a2c' },
    fit(p) {
      const [hard, soft] = ['#2f3236', '#24272a'];
      // The middle of the board turns towards the driver like the cockpit of a plane.
      const turned = (parts: Parameters<typeof place>[0]) => place(parts, -0.52, -0.02, 0, 0.6);
      return [
        ...board(p, { face: 0.65, high: 0.335, deep: 0.16, hard, soft }),
        ...hood([0.335, 0.335, 0.585], [0.42, 0.12], soft, 0.14),
        ...turned([
          block(0.24, 0.3, 0.07, 0, 0.2, 0, soft, 0.03),
          block(0.19, 0.055, 0.02, 0, 0.31, -0.034, '#0c0e10', 0.006),
          ...[0.048, -0.048].map((x) => block(0.08, 0.006, 0.012, x, 0.31, -0.046, '#5a6368', 0.002)),
          block(0.19, 0.045, 0.02, 0, 0.25, -0.034, '#0c1512', 0.006),
          block(0.1, 0.02, 0.01, 0.02, 0.25, -0.044, '#ffb24a', 0.002),
          ...switches(0, 0.2, -0.036, 5, 0.034, ['#d9d6cc', '#cf2a2c'], 0.026),
          ...[0.055, 0, -0.055].map((x) => barrel(0.02, 0.024, x, 0.145, -0.036, '#8d969b')),
        ]),
        ...tripmeter(-0.36, 0.365, 0.68, 1, '#1e2225'),
        tube([0.335, 0.235, 0.38], [0.335, 0.16, 0.64], 0.03, '#17191c', 9),
        ...doors(p, 0.35, '#e9e8e2'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      bumper(p, 1, { low: -0.28, high: 0.045, out: 0.065, wrap: 0.46, round: 0.36, color: c.front }),
      bumper(p, -1, { low: -0.24, high: 0.14, out: 0.055, wrap: 0.38, round: 0.28, color: c.back }),
      ...intake(0, -0.02, nose + 0.06, 0.52, 0.06, 0, 2, '#2a3035'),
      block(0.94, 0.13, 0.03, 0, -0.15, nose + 0.052, '#0a0c0e', 0.03),
      ...[-0.03, 0.01].map((y) => block(0.6, 0.008, 0.02, 0, -0.15 + y, nose + 0.066, '#3a4248', 0.002)),
      block(1.1, 0.02, 0.14, 0, -0.285, nose + 0.01, RUBBER, 0.008),
      ...both((s) => [
        block(0.14, 0.036, 0.03, s * 0.58, -0.01, nose + 0.022, '#e8842a', 0.01),
        // The wing grows out of the flanks.
        fin([[-1.62, 0.44], [-1.76, 0.66], [-1.9, 0.8], [-2.12, 0.86], [-2.16, 0.78], [-2.02, 0.64], [-1.94, 0.44]], 0.04, s * 0.655, c.paint),
        block(0.06, 0.08, 1.62, s * 0.8, -0.24, 0, c.paint, 0.03),
      ]),
      wing(1.36, 0.24, 0.035, 0.14, 0.835, -2.03, c.paint),
      block(1.34, 0.024, 0.014, 0, 0.862, -2.15, c.stripe, 0.004),
      ...mirrors(p, c.paint),
      block(0.36, 0.05, 0.28, 0, 0.806, -0.02, c.paint, 0.025),
      block(0.3, 0.032, 0.02, 0, 0.81, 0.124, '#0c0e10', 0.006),
      tube([0.28, 0.77, -0.4], [0.28, 1.06, -0.62], 0.004, DARK, 5),
      block(0.12, 0.012, 0.02, 0, 0.36, tail + 0.03, CHROME, 0.004),
    ];
  },
};
