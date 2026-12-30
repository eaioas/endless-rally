import { ExtrudeGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import { DARK, groove, ribbon } from '../carPaint';
import { barrel, block, curve, fin, smooth, solid, tube, wing, type Plan } from '../carShell';
import { board, doors, mirror, switches } from './cabin';
import { Spot, egg, gather, neonLamp, scaled, shape, smokedLamp } from './lamps';
import { AMBER, RUBBER, apron, both, bumper, door, handle, intake, mirrors, place, slats, twice, type Design, type P2 } from './parts';

/** Dark mouth of any outline with a fine net in it, looking forward. right = corners of its left half from the top down, x and y. */
function mouth(right: P2[], z: number): BufferGeometry[] {
  const g = new ExtrudeGeometry(new Shape([...right, ...[...right].reverse().map(([x, y]): P2 => [-x, y])].map(([x, y]) => new Vector2(x, y))), { depth: 0.012, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 });
  const [top, low] = [right[0][1], right[right.length - 1][1]];
  const half = (y: number) => {
    const i = Math.max(1, right.findIndex((q) => q[1] <= y));
    const [a, b] = [right[i - 1], right[i]];
    return a[0] + ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1] || 1);
  };
  const wide = Math.max(...right.map((q) => q[0]));
  const high = (x: number): [number, number] => {
    const ys = Array.from({ length: 41 }, (_, i) => low + ((top - low) * i) / 40).filter((y) => half(y) >= x);
    return [ys[0], ys[ys.length - 1]];
  };
  return [
    solid(g.translate(0, 0, z - 0.02), '#090b0d'),
    ...Array.from({ length: 5 }, (_, i) => low + ((top - low) * (i + 0.5)) / 5).map((y) => block(half(y) * 1.94, 0.006, 0.008, 0, y, z + 0.002, '#3a4248', 0.002)),
    ...Array.from({ length: 11 }, (_, i) => -wide * 0.92 + (wide * 1.84 * i) / 10).map((x) => {
      const [a, b] = high(Math.abs(x));
      return block(0.006, (b - a) * 0.94, 0.008, x, (a + b) / 2, z + 0.001, '#2b3237', 0.002);
    }),
  ];
}

interface Aero {
  /** The wing: height and place of its lower plane, width, colour of the planes and of the plates at its ends. */
  wing: [y: number, z: number, w: number, plane: string, plate: string];
  lip: string;
  /** Where the boxes over the wheels end at the door in front and begin behind it. */
  front: number;
  rear: number;
}

/** What every car of today's top class carries: ducts in the wheel boxes, a splitter, sills, a wing of two planes, a scoop on the roof, a finned floor. */
function aero(p: Plan, o: Aero): BufferGeometry[] {
  const { tail, cab } = p;
  const [y, z, w, plane, plate] = o.wing;
  const top = cab.roof(-0.1);
  return [
    // A dark chin makes the front look lower, the splitter lies under it.
    apron(p, 1, { wrap: 0.42, round: 0.34, color: '#15181b' }, [[0.05, -0.135], [0.094, -0.14], [0.1, -0.19], [0.082, -0.262], [-0.05, -0.268]]),
    apron(p, 1, { wrap: 0.36, round: 0.34, color: o.lip }, [[-0.05, -0.27], [0.11, -0.272], [0.13, -0.284], [0.12, -0.3], [-0.05, -0.302]]),
    apron(p, -1, { wrap: 0.3, round: 0.2, color: '#14171a' }, [[-0.03, -0.1], [0.055, -0.105], [0.07, -0.13], [0.04, -0.27], [-0.05, -0.28]]),
    ...[-0.42, -0.21, 0, 0.21, 0.42].map((x) => block(0.014, 0.13, 0.1, x, -0.2, tail - 0.06, '#2a2f33', 0.004)),
    ...both((s) => [
      block(0.12, 0.3, 0.02, s * 0.855, 0.12, o.front - 0.012, '#090b0d', 0.004),
      ...[0.2, 0.12, 0.04].map((k) => block(0.12, 0.008, 0.024, s * 0.855, k, o.front - 0.016, '#3a4248', 0.002)),
      block(0.12, 0.34, 0.02, s * 0.86, 0.12, o.rear + 0.012, '#090b0d', 0.004),
      ...[0.2, 0.1, 0].map((k) => block(0.12, 0.008, 0.024, s * 0.86, k, o.rear + 0.016, '#3a4248', 0.002)),
      block(0.12, 0.05, o.front - o.rear, s * 0.835, -0.255, (o.front + o.rear) / 2, '#14171a', 0.015),
      fin([[z + 0.24, y - 0.05], [z + 0.22, y + 0.08], [z - 0.16, y + 0.2], [z - 0.36, y + 0.21], [z - 0.35, y - 0.12], [z - 0.1, y - 0.16]], 0.022, s * (w / 2 + 0.01), plate),
      fin([[z + 0.16, y - 0.2], [z + 0.12, y + 0.01], [z - 0.1, y + 0.01], [z - 0.04, y - 0.24]], 0.026, s * 0.3, '#14171a'),
    ]),
    wing(w, 0.36, 0.042, 0.1, y, z, plane),
    wing(w, 0.18, 0.028, 0.46, y + 0.115, z - 0.24, plane),
    fin([[0.14, top - 0.01], [0.12, top + 0.075], [0.04, top + 0.09], [-0.42, top + 0.03], [-0.46, top - 0.02]], 0.4, 0, '#16191c'),
    block(0.34, 0.05, 0.02, 0, top + 0.04, 0.138, '#050607', 0.006),
    ...[0.22, -0.22].map((x) => tube([x, cab.roof(-0.7) - 0.02, -0.7], [x, cab.roof(-0.7) + 0.27, -0.82], 0.004, DARK, 5)),
  ];
}

/** Board of a car built only for racing: a thin shelf, bare sheets below it, a pad of buttons, a second display for the co-driver. */
function capsule(p: Plan, o: { face: number; high: number; soft: string; sheet: string; pad: string[]; glow: string; column: [y: number, z: number] }): BufferGeometry[] {
  const { face, high } = o;
  const [y, z] = o.column;
  return [
    ...board(p, { face, high, deep: 0.07, hard: o.sheet, soft: o.soft }),
    // The bonnet is high: a lid and a wall close the gap between the shelf and the glass.
    block(1.16, 0.012, 0.13, 0, p.top(p.cab.front) - 0.001, p.cab.front - 0.075, o.soft, 0.004),
    block(1.24, p.top(p.cab.front) - high + 0.03, 0.014, 0, (p.top(p.cab.front) + high) / 2 - 0.014, p.cab.front - 0.05, o.soft, 0.004),
    // The display stands on the column of the wheel in a box of its own.
    block(0.27, 0.15, 0.03, 0.345, y, z + 0.034, '#101316', 0.012),
    block(0.27, 0.01, 0.034, 0.345, y + 0.08, z + 0.026, '#101316', 0.004),
    tube([0.345, y - 0.09, z - 0.17], [0.345, y - 0.13, z + 0.12], 0.032, '#17191c', 9),
    // Buttons in rows, tilted towards both of the crew.
    block(0.24, 0.17, 0.025, 0, 0, 0, '#15181b', 0.012).rotateX(0.35).translate(-0.02, high - 0.1, face - 0.02),
    ...Array.from({ length: 12 }, (_, i) =>
      barrel(0.0155, 0.022, 0.058 - (i % 4) * 0.05, 0.05 - Math.floor(i / 4) * 0.048, -0.012, o.pad[i % o.pad.length]).rotateX(0.35).translate(-0.005, high - 0.1, face - 0.026),
    ),
    block(0.2, 0.11, 0.03, -0.35, high + 0.03, face + 0.02, '#101316', 0.012),
    block(0.17, 0.08, 0.01, -0.35, high + 0.03, face + 0.002, '#0b1a1f', 0.004),
    ...[0.022, 0, -0.022].map((k, i) => block(0.13 - i * 0.03, 0.009, 0.006, -0.345 + i * 0.015, high + 0.03 + k, face - 0.004, o.glow, 0.002)),
    // Box of the gearbox and the tower of the two tall levers.
    block(0.24, 0.22, 0.4, 0.06, -0.08, face - 0.24, o.sheet, 0.02),
    ...[0.24, -0.52].map((x) => tube([x, high - 0.07, face + 0.08], [x, -0.1, face + 0.16], 0.014, o.sheet)),
    ...doors(p, face - 0.3, o.sheet),
    mirror(p),
  ];
}

/** An edge torn into teeth, from a to b; deep = length of the teeth. */
const torn = (a: P2, b: P2, teeth: number, deep: number): P2[] =>
  Array.from({ length: teeth * 2 + 1 }, (_, i): P2 => {
    const t = i / (teeth * 2);
    return [a[0] + (b[0] - a[0]) * t + (i % 2 ? deep * (0.6 + 0.4 * ((i * 7) % 5) / 4) : 0), a[1] + (b[1] - a[1]) * t];
  });

/**
 * Three-door hatchback, short and wide: the roof falls to the tail, lamps are drawn back into the wings,
 * the mouth takes the whole front, one dark band joins the tail lamps.
 */
export const shorty: Design = {
  plan: {
    axle: 1.28, track: 0.79, nose: 2.0, tail: -1.92, archR: 0.4, flare: 0.14, swell: 1.3, crown: 0.035,
    wide: curve([[-1.92, 0.05], [-1.7, 0.12], [-1.28, 0.148], [-0.72, 0.14], [-0.695, 0], [0.74, 0], [0.765, 0.13], [1.28, 0.142], [1.66, 0.115], [1.86, 0.06], [2.0, 0.01]]),
    cuts: [-0.72, -0.695, 0.74, 0.765],
    top: smooth([[-1.92, 0.5], [-1.87, 0.55], [-1.3, 0.565], [0.75, 0.495], [0.98, 0.485], [1.35, 0.46], [1.7, 0.41], [1.88, 0.358], [1.96, 0.318], [2.0, 0.275]]),
    belt: curve([[-1.92, 0.4], [-1, 0.42], [0.7, 0.375], [1.3, 0.35], [2.0, 0.23]]),
    half: smooth([[-1.92, 0.5], [-1.885, 0.62], [-1.8, 0.71], [-1.6, 0.765], [-1, 0.783], [0.5, 0.785], [1.28, 0.772], [1.62, 0.735], [1.8, 0.665], [1.92, 0.56], [2.0, 0.4]]),
    sill: curve([[-1.92, -0.08], [-1.7, -0.16], [-1.28, -0.25], [1.28, -0.25], [1.7, -0.2], [2.0, -0.14]]),
    cab: {
      front: 0.99, roofFront: 0.37, roofBack: -1.02, back: -1.74,
      roof: curve([[-1.74, 0.578], [-1.3, 0.765], [-1.04, 0.838], [-0.5, 0.884], [0.1, 0.9], [0.26, 0.896], [0.39, 0.868], [0.68, 0.71], [0.99, 0.486]]),
      low: curve([[-1.74, 0.6], [-1.0, 0.695], [0.35, 0.715], [0.99, 0.655]]),
      high: curve([[-1.74, 0.53], [-1.0, 0.525], [-0.3, 0.56], [0.38, 0.565], [0.99, 0.6]]),
    },
  },
  art: {
    number: '69', door: [0.22, 0.1, 0.135],
    panes: [[0.8, -0.28], [-0.36, -0.98]],
    side(f, c) {
      f.fill(c.second, [[2.2, -0.06], [0.7, -0.06], [-0.3, 0.08], [-2.2, 0.62], [-2.2, -0.5], [2.2, -0.5]]);
      f.fill(c.stripe, [[2.2, 0.0], [0.7, 0.0], [-0.3, 0.15], [-2.2, 0.72], [-2.2, 0.62], [-0.3, 0.08], [0.7, -0.06], [2.2, -0.06]]);
      f.fill(c.stripe, [[-0.98, 0.95], [-1.08, 0.95], [-1.42, 0.55], [-1.3, 0.55]]);
    },
    roof(f, c) {
      f.fill(c.second, [[0.42, 1], [0.42, -1], [-1.06, -1], [-1.06, 1]]);
      f.fill(c.second, [[1.98, 0.36], [1.02, 0.6], [1.02, 0.2], [1.7, 0.02]]);
      f.fill(c.stripe, [[1.7, 0.02], [1.02, 0.2], [1.02, 0.1], [1.84, -0.08]]);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.7, 2, 1.2);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.72, -0.32);
        groove(f, [[0.8, belt(0.8) + 0.05], [1.75, belt(1.75) + 0.07]], 2);
        handle(f, -0.22, 0.33);
      },
      top(f) {
        groove(f, [[1.9, 0.44], [1.5, 0.6], [1.02, 0.67]], 2.5);
        groove(f, [[1.9, -0.44], [1.5, -0.6], [1.02, -0.67]], 2.5);
        groove(f, [[1.02, 0.67], [1.02, -0.67]], 3);
        for (const s of [1, -1]) slats(f, 1.26, s * 0.36, 0.26, 5);
      },
      front() {},
      back(f, _c, number) {
        f.rect('#0d1013', -0.62, 0.45, 1.24, 0.1);
        f.rect('#0d1013', -0.24, 0.3, 0.48, 0.13);
        f.rect('#f4f2ea', -0.2, 0.285, 0.4, 0.1);
        f.digits(number, 0, 0.235, 0.075, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    // A long wedge that is drawn back into the wing; the line of light runs along its foot and up its end.
    smokedLamp(new Spot(p, 1, [0.545, 0.3, 1.9], 0.62, 0.62), shape([[-0.195, -0.034], [0.09, -0.06], [0.215, -0.022], [0.275, 0.1], [0.18, 0.096], [0.0, 0.044], [-0.195, 0.004]], 0.012, 34), {
      lenses: [[-0.095, -0.012, 0.023], [-0.01, -0.006, 0.027], [0.085, 0.01, 0.031]], line: [[-0.175, -0.023], [0.09, -0.047], [0.196, -0.014], [0.247, 0.082]], wide: 0.013,
    }),
    neonLamp(new Spot(p, -1, [0.55, 0.42, -1.86], 0.46, 0.3), scaled(shape([[-0.23, -0.006], [0.02, -0.022], [0.07, -0.074], [0.165, -0.064], [0.205, 0.03], [0.14, 0.054], [-0.23, 0.042]], 0.014, 34), 1.12), scaled([[-0.21, 0.018], [0.09, 0.022], [0.165, 0.006], [0.142, -0.044], [0.086, -0.05]], 1.12), 0.017),
  ),
  exhaust: [0.0, -0.16, -2.02],
  rim: { kind: 'slots', color: '#2b2e32' },
  looks: [
    { name: 'Белая с красным и чёрным', paint: 0xf2f1ec, stripe: 0xd4262a, second: 0x1f2226, third: 0xd4262a, rim: '#33373b', number: '69' },
    { name: 'Чёрная матовая', paint: 0x2a2d31, stripe: 0xd4262a, second: 0x191b1e, third: 0xd4262a, rim: '#3a3e42', number: '18' },
    {
      name: 'Красная дорожная', paint: 0xcc2024, stripe: 0xcc2024, second: 0x1c1e21, third: 0xcc2024, rim: '#26292c', number: '33',
      draw: {
        side() {},
        roof(f, c) {
          f.fill(c.second, [[0.42, 1], [0.42, -1], [-1.06, -1], [-1.06, 1]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.63, -0.07], hoop: -0.42,
    trim: '#2c2f33', seat: '#2f3337', belts: '#d4262a', suit: '#24272b', helmet: '#f2f1ec', cage: '#e6e6e0',
    wheel: { y: 0.29, z: 0.355, tilt: 0.36, r: 0.165, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#1b1c1e', metal: '#25282b', hub: '#d4262a', mark: '#d4262a', buttons: ['#2f9a55', '#d4262a', '#f0b81c', '#3f7fd0'] },
    panels: [{ at: [0.345, 0.463, 0.55], size: [0.24, 0.125], tilt: 0.2, back: '#05070a', face: '#05070a', ink: '#ffffff', needle: '#ffffff', dials: [], screen: { order: 'gear', maxRpm: 7.6, ink: '#ffffff', accent: '#ff5a3a' } }],
    gear: { at: [0.1, -0.02, 0.29], long: 0.45, lean: -0.08, color: '#15171a' },
    brake: { at: [0.02, -0.02, 0.25], long: 0.5, lean: 0.06, color: '#d4262a' },
    fit: (p) => capsule(p, { face: 0.62, high: 0.42, soft: '#25282b', sheet: '#3b3f43', pad: ['#d4262a', '#d9d6cc', '#2f9a55', '#d9d6cc', '#f0b81c'], glow: '#ff5a3a', column: [0.463, 0.55] }),
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      apron(p, 1, { wrap: 0.46, round: 0.34, color: c.front }, [[-0.06, 0.225], [0.02, 0.21], [0.06, 0.16], [0.085, -0.02], [0.09, -0.2], [0.07, -0.262], [-0.05, -0.265]]),
      bumper(p, -1, { low: -0.14, high: 0.2, out: 0.07, wrap: 0.36, round: 0.22, color: c.back }),
      ...mouth([[0.44, 0.115], [0.52, 0.03], [0.5, -0.115]], nose + 0.102),
      block(0.4, 0.024, 0.03, 0, 0.215, nose + 0.034, '#0c0e10', 0.01),
      ...both((s) => [
        // Corners of the mouth in body colour, a slit for the brakes beside them.
        ...place([block(0.16, 0.2, 0.03, 0, 0, 0, c.front, 0.03), block(0.06, 0.13, 0.034, s * 0.03, -0.01, 0.002, '#0a0c0e', 0.01)], s * 0.34, s * 0.55, -0.05, nose + 0.05),
        block(0.1, 0.03, 0.03, s * 0.52, 0.06, tail - 0.07, AMBER, 0.008),
      ]),
      block(0.84, 0.014, 0.02, 0, 0.412, tail - 0.01, '#c22a22', 0.004),
      ...intake(0, 0.02, tail - 0.07, 0.9, 0.1, 0, 3, '#343a3f'),
      ...aero(p, { wing: [0.95, -1.4, 1.42, '#15181b', c.third], lip: c.stripe, front: 0.755, rear: -0.705 }),
      ...mirrors(p, '#15181b'),
    ];
  },
};

/**
 * Five-door hatchback cut with a knife: slanted lamps, a black six-cornered mouth with a bright lip under it,
 * two slits in the bonnet, a crease that climbs to the tail.
 */
export const knife: Design = {
  plan: {
    axle: 1.3, track: 0.79, nose: 2.03, tail: -1.96, archR: 0.4, flare: 0.14, swell: 1.3, crown: 0.02,
    wide: curve([[-1.96, 0.05], [-1.72, 0.12], [-1.3, 0.148], [-0.74, 0.14], [-0.715, 0], [0.76, 0], [0.785, 0.13], [1.3, 0.142], [1.68, 0.11], [1.9, 0.05], [2.03, 0.01]]),
    cuts: [-0.74, -0.715, 0.76, 0.785],
    top: curve([[-1.96, 0.49], [-1.91, 0.54], [-1.3, 0.555], [0.8, 0.485], [1.02, 0.473], [1.4, 0.45], [1.76, 0.405], [1.92, 0.365], [2.0, 0.325], [2.03, 0.285]]),
    belt: curve([[-1.96, 0.4], [-1, 0.41], [0.7, 0.36], [1.3, 0.34], [2.03, 0.24]]),
    half: curve([[-1.96, 0.52], [-1.92, 0.64], [-1.82, 0.72], [-1.6, 0.765], [-1, 0.783], [0.5, 0.785], [1.3, 0.772], [1.66, 0.735], [1.84, 0.665], [1.95, 0.57], [2.03, 0.43]]),
    sill: curve([[-1.96, -0.08], [-1.7, -0.16], [-1.3, -0.25], [1.3, -0.25], [1.7, -0.2], [2.03, -0.14]]),
    cab: {
      front: 1.03, roofFront: 0.4, roofBack: -1.0, back: -1.76,
      roof: curve([[-1.76, 0.568], [-1.3, 0.765], [-1.02, 0.838], [-0.5, 0.876], [0.12, 0.888], [0.29, 0.884], [0.42, 0.856], [0.72, 0.7], [1.03, 0.474]]),
      low: curve([[-1.76, 0.61], [-1.0, 0.695], [0.35, 0.715], [1.03, 0.655]]),
      high: curve([[-1.76, 0.54], [-1.0, 0.53], [-0.3, 0.56], [0.4, 0.565], [1.03, 0.6]]),
    },
  },
  art: {
    number: '11', door: [0.32, 0.08, 0.13],
    panes: [[0.84, -0.06], [-0.15, -0.68], [-0.74, -1.0]],
    side(f, c) {
      f.fill(c.second, [[0.78, 0.44], [-0.74, 0.46], [-0.74, -0.5], [0.78, -0.5]]);
      f.fill(c.paint, [[0.74, -0.02], [0.52, -0.02], [-0.7, 0.3], [-0.7, 0.36]]);
      f.fill(c.paint, [[0.3, -0.16], [0.16, -0.16], [-0.7, 0.12], [-0.7, 0.2]]);
      f.fill(c.stripe, [[2.2, 0.3], [1.5, 0.37], [0.78, 0.35], [0.78, -0.5], [2.2, -0.5]]);
      f.fill(c.stripe, [[-0.74, 0.42], [-1.3, 0.48], [-1.62, 0.2], [-1.76, -0.5], [-0.74, -0.5]]);
      f.fill(c.second, [[-1.3, 0.48], [-2.2, 0.5], [-2.2, -0.5], [-1.76, -0.5], [-1.62, 0.2]]);
    },
    roof(f, c) {
      f.fill(c.second, [[0.44, 1], [0.44, -1], [-1.04, -1], [-1.04, 1]]);
      f.fill(c.stripe, [[0.3, 1], [0.44, 1], [0.44, -1], [0.3, -1]]);
      twice(f, c.stripe, [[2.1, 0.6], [1.6, 0.8], [1.05, 0.8], [1.05, 0.62], [1.7, 0.52], [2.1, 0.36]]);
      twice(f, c.second, [[1.92, 0.0], [1.92, 0.12], [1.1, 0.05], [1.1, 0.0]]);
    },
    ends(f, c) {
      f.rect(c.stripe, -1, 0.7, 2, 1.2);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.8, -0.11);
        groove(f, [[-0.11, -0.19], [-0.72, -0.19], [-0.74, 0.0], [-1.0, 0.24], [-1.04, belt(-1.04) + 0.08]]);
        groove(f, [[0.86, belt(0.86) + 0.05], [1.8, belt(1.8) + 0.07]], 2);
        handle(f, 0.0, 0.315);
        handle(f, -0.94, 0.36);
        f.line([[0.8, 0.13], [-1.02, 0.3]], 2, 'rgba(255,255,255,0.25)');
      },
      top(f) {
        groove(f, [[1.94, 0.44], [1.5, 0.6], [1.06, 0.67]], 2.5);
        groove(f, [[1.94, -0.44], [1.5, -0.6], [1.06, -0.67]], 2.5);
        groove(f, [[1.06, 0.67], [1.06, -0.67]], 3);
        // Two long slits run forward from the windscreen.
        twice(f, '#0e1114', [[1.62, 0.4], [1.24, 0.54], [1.2, 0.46], [1.58, 0.33]]);
        f.rect('#0e1114', 1.72, 0.13, 0.06, 0.26);
      },
      front() {},
      back(f, _c, number) {
        f.rect('#0d1013', -0.64, 0.45, 1.28, 0.09);
        f.rect('#0d1013', -0.24, 0.32, 0.48, 0.13);
        f.rect('#f4f2ea', -0.2, 0.305, 0.4, 0.1);
        f.digits(number, 0, 0.255, 0.075, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    smokedLamp(new Spot(p, 1, [0.54, 0.31, 1.93], 0.56, 0.56), shape([[-0.23, -0.036], [-0.02, -0.066], [0.185, -0.038], [0.28, 0.1], [0.13, 0.078], [-0.06, 0.054], [-0.23, 0.012]], 0.01, 34), {
      lenses: [[-0.07, 0.006, 0.026], [0.025, 0.013, 0.029], [0.12, 0.026, 0.029]], line: [[-0.21, -0.015], [-0.03, -0.046], [0.168, -0.018], [0.25, 0.085]], wide: (t) => 0.009 + 0.01 * t,
    }),
    neonLamp(new Spot(p, -1, [0.55, 0.42, -1.9], 0.44, 0.28), scaled(shape([[-0.23, -0.004], [0.05, -0.008], [0.03, -0.064], [0.175, -0.058], [0.215, 0.036], [-0.23, 0.048]], 0.01, 34), 1.12), scaled([[-0.21, 0.022], [0.172, 0.02], [0.14, -0.038], [0.06, -0.04]], 1.12), 0.018),
  ),
  exhaust: [0.0, -0.15, -2.06],
  rim: { kind: 'slots', color: '#f0452c' },
  looks: [
    { name: 'Голубая с оранжевым', paint: 0x86b6e8, stripe: 0xf0452c, second: 0x1c2a5e, third: 0xf0452c, front: 0xf0452c, back: 0x1c2a5e, rim: '#f0452c', number: '11' },
    {
      name: 'Белая с красным', paint: 0xf2f1ec, stripe: 0xdb2a24, second: 0x1c2a5e, third: 0xdb2a24, front: 0xdb2a24, back: 0xf2f1ec, rim: '#2b2e32', number: '8',
      draw: {
        side(f, c) {
          f.fill(c.second, [[0.78, 0.02], [-0.74, 0.18], [-0.74, -0.5], [0.78, -0.5]]);
          f.fill(c.stripe, [[2.2, 0.3], [1.5, 0.37], [0.78, 0.26], [0.78, -0.5], [2.2, -0.5]]);
          f.fill(c.stripe, [[0.78, 0.1], [-0.74, 0.26], [-0.74, 0.18], [0.78, 0.02]]);
          f.fill(c.second, [[-1.0, 0.95], [-1.16, 0.95], [-1.52, 0.55], [-1.34, 0.55]]);
        },
        ends(f, c, back) {
          if (!back) f.rect(c.stripe, -1, 0.7, 2, 1.2);
        },
      },
    },
    {
      name: 'Голубая дорожная', paint: 0x5f9fd6, stripe: 0xd2322a, second: 0x1b1e21, third: 0xd2322a, rim: '#3a3e42', number: '20',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[0.78, -0.17], [-0.74, -0.17], [-0.74, -0.2], [0.78, -0.2]]);
        },
        roof(f, c) {
          f.fill(c.second, [[0.44, 1], [0.44, -1], [-1.04, -1], [-1.04, 1]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.615, -0.03], hoop: -0.4,
    trim: '#23284a', seat: '#1c2a5e', belts: '#f0452c', suit: '#7fb0e2', helmet: '#f0452c', cage: '#86b6e8',
    wheel: { y: 0.275, z: 0.395, tilt: 0.38, r: 0.165, spokes: [Math.PI * 0.45, -Math.PI * 0.45, Math.PI * 0.8, -Math.PI * 0.8], rim: '#1b1c1e', metal: '#2a2d30', hub: '#17191c', mark: '#f0452c', buttons: ['#f0452c', '#86b6e8', '#f0b81c', '#2f9a55', '#d9d6cc', '#d9d6cc'] },
    panels: [{ at: [0.345, 0.448, 0.59], size: [0.24, 0.125], tilt: 0.22, back: '#05070a', face: '#05070a', ink: '#ffffff', needle: '#ffffff', dials: [], screen: { order: 'speed', maxRpm: 7.9, ink: '#bfe4ff', accent: '#4aa8ff' } }],
    gear: { at: [0.1, -0.03, 0.33], long: 0.45, lean: -0.08, color: '#f0452c' },
    brake: { at: [0.02, -0.03, 0.29], long: 0.5, lean: 0.06, color: '#86b6e8' },
    fit(p) {
      return [
        ...capsule(p, { face: 0.66, high: 0.405, soft: '#20242b', sheet: '#2b3566', pad: ['#86b6e8', '#f0452c', '#d9d6cc'], glow: '#4aa8ff', column: [0.448, 0.59] }),
        // A strip of orange along the edge of the board, fuses in a row below it.
        block(1.24, 0.01, 0.012, 0, 0.385, 0.664, '#f0452c', 0.002),
        ...switches(-0.36, 0.35, 0.655, 6, 0.034, ['#d9d6cc', '#f0b81c'], 0.024),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      apron(p, 1, { wrap: 0.46, round: 0.32, color: c.front }, [[-0.06, 0.235], [0.02, 0.22], [0.06, 0.17], [0.09, -0.04], [0.09, -0.2], [0.07, -0.262], [-0.05, -0.265]]),
      bumper(p, -1, { low: -0.14, high: 0.22, out: 0.07, wrap: 0.36, round: 0.22, color: c.back }),
      ...mouth([[0.3, 0.165], [0.44, 0.06], [0.44, 0.02], [0.32, -0.085]], nose + 0.102),
      block(1.02, 0.026, 0.05, 0, -0.105, nose + 0.092, c.third, 0.008),
      ...intake(0, -0.18, nose + 0.092, 1.0, 0.07, 0, 2, '#343a3f'),
      ...both((s) => [
        ...intake(s * 0.42, -0.02, tail - 0.072, 0.3, 0.1, 0, 3, '#343a3f'),
      ]),
      ...aero(p, { wing: [0.95, -1.44, 1.42, '#15181b', '#15181b'], lip: c.third, front: 0.775, rear: -0.725 }),
      block(1.38, 0.02, 0.012, 0, 1.0, -1.63, c.third, 0.004),
      ...mirrors(p, '#15181b'),
    ];
  },
};

/**
 * Tall five-door with a round back: eyes that sit high on the wings, a wide mouth that smiles,
 * a roof like a bow, tail lamps drawn far around the corners.
 */
export const cat: Design = {
  plan: {
    axle: 1.3, track: 0.79, nose: 2.02, tail: -1.98, archR: 0.4, flare: 0.142, swell: 1.3, crown: 0.055,
    wide: curve([[-1.98, 0.04], [-1.74, 0.115], [-1.3, 0.15], [-0.74, 0.142], [-0.715, 0], [0.76, 0], [0.785, 0.132], [1.3, 0.144], [1.68, 0.11], [1.88, 0.05], [2.02, 0.01]]),
    cuts: [-0.74, -0.715, 0.76, 0.785],
    top: smooth([[-1.98, 0.5], [-1.93, 0.555], [-1.4, 0.59], [0.8, 0.53], [1.04, 0.52], [1.4, 0.5], [1.72, 0.455], [1.9, 0.395], [1.98, 0.345], [2.02, 0.295]]),
    belt: curve([[-1.98, 0.4], [-1, 0.44], [0.7, 0.4], [1.3, 0.38], [2.02, 0.25]]),
    half: smooth([[-1.98, 0.48], [-1.94, 0.61], [-1.84, 0.705], [-1.62, 0.762], [-1, 0.783], [0.5, 0.785], [1.3, 0.772], [1.64, 0.735], [1.82, 0.665], [1.94, 0.56], [2.02, 0.41]]),
    sill: curve([[-1.98, -0.08], [-1.7, -0.16], [-1.3, -0.25], [1.3, -0.25], [1.7, -0.2], [2.02, -0.14]]),
    cab: {
      front: 1.05, roofFront: 0.4, roofBack: -0.96, back: -1.8,
      roof: curve([[-1.8, 0.592], [-1.4, 0.742], [-1.12, 0.816], [-0.8, 0.868], [-0.35, 0.9], [0.12, 0.908], [0.28, 0.902], [0.42, 0.872], [0.74, 0.725], [1.05, 0.52]]),
      low: curve([[-1.8, 0.6], [-1.0, 0.69], [0.35, 0.712], [1.05, 0.65]]),
      high: curve([[-1.8, 0.52], [-1.0, 0.52], [-0.3, 0.555], [0.4, 0.562], [1.05, 0.595]]),
    },
  },
  art: {
    number: '19', door: [0.32, 0.1, 0.13],
    panes: [[0.86, -0.06], [-0.15, -0.7], [-0.76, -1.12]],
    side(f, c) {
      f.fill(c.second, [[2.2, 0.6], ...torn([1.02, 0.6], [0.5, -0.5], 6, -0.2), [2.2, -0.5]]);
      f.fill(c.stripe, ribbon([[0.62, 0.02], [0.1, -0.08], [-0.6, 0.02], [-1.3, 0.3], [-2.2, 0.46]], 0, 0.07));
      f.fill(c.third, ribbon([[0.6, -0.06], [0.1, -0.16], [-0.6, -0.06], [-1.3, 0.22], [-2.2, 0.38]], 0, 0.03));
    },
    roof(f, c) {
      f.fill(c.second, [[2.2, 1], ...torn([1.3, 1], [1.3, -1], 8, -0.22), [2.2, -1]]);
      f.fill(c.stripe, [[-0.1, 0.42], [-1.9, 0.34], [-1.9, 0.22], [-0.1, 0.24]]);
      f.fill(c.third, [[-0.1, 0.2], [-1.9, 0.18], [-1.9, 0.12], [-0.1, 0.12]]);
    },
    ends(f, c, back) {
      if (!back) f.rect(c.second, -1, 0.7, 2, 1.2);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.8, -0.11);
        groove(f, [[-0.11, -0.19], [-0.72, -0.19], [-0.74, 0.0], [-1.0, 0.24], [-1.06, belt(-1.06) + 0.08]]);
        groove(f, [[0.86, belt(0.86) + 0.05], [1.74, belt(1.74) + 0.08]], 2);
        handle(f, 0.0, 0.335);
        handle(f, -0.94, 0.37);
      },
      top(f) {
        groove(f, [[1.9, 0.36], [1.5, 0.5], [1.08, 0.66]], 2.5);
        groove(f, [[1.9, -0.36], [1.5, -0.5], [1.08, -0.66]], 2.5);
        groove(f, [[1.08, 0.66], [1.08, -0.66]], 3);
        for (const s of [1, -1]) slats(f, 1.22, s * 0.28, 0.24, 4);
      },
      front() {},
      back(f, _c, number) {
        f.rect('#0d1013', -0.24, 0.36, 0.48, 0.13);
        f.rect('#f4f2ea', -0.2, 0.345, 0.4, 0.1);
        f.digits(number, 0, 0.295, 0.075, '#14181c');
        groove(f, [[-0.5, 0.46], [0.5, 0.46]], 2);
      },
    },
  },
  lights: (p) => gather(
    // The eye of a cat: an egg of glass high on the wing, a line of light under its two pupils.
    smokedLamp(new Spot(p, 1, [0.555, 0.385, 1.8], 0.5, 0.78), egg(0.165, 0.11, 0.55, 0.1, 34), {
      lenses: [[-0.048, -0.02, 0.041], [0.06, 0.026, 0.034]], line: egg(0.139, 0.087, 0.55, 0.1, 40).slice(17, 40), wide: (t) => 0.005 + 0.009 * Math.sin(Math.PI * t),
    }),
    neonLamp(new Spot(p, -1, [0.55, 0.43, -1.88], 0.48, 0.32), egg(0.2, 0.068, Math.PI - 0.12, 0.38, 34), egg(0.15, 0.041, Math.PI - 0.12, 0.38, 24), 0.015),
  ),
  exhaust: [0.0, -0.15, -2.08],
  rim: { kind: 'ten', color: '#f2f1ec' },
  looks: [
    { name: 'Сине-белая', paint: 0x1f3f9c, stripe: 0xd8302a, second: 0xf2f1ec, third: 0xf2f1ec, front: 0xf2f1ec, rim: '#f2f1ec', number: '19' },
    {
      name: 'Фиолетовая', paint: 0x53308f, stripe: 0xf5c21c, second: 0x241a52, third: 0xb99cf0, front: 0x53308f, rim: '#f2f1ec', number: '42',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[0.8, 0.46], [0.42, 0.46], [0.6, 0.1], [0.36, -0.5], [0.8, -0.5]]);
          f.fill(c.second, [[0.42, 0.46], [-0.74, 0.48], [-0.74, -0.5], [0.36, -0.5], [0.6, 0.1]]);
          // Lightning over the rear wheel.
          f.line([[-0.5, 0.4], [-0.86, 0.28], [-0.8, 0.36], [-1.3, 0.46], [-1.24, 0.38], [-1.9, 0.3]], 5, c.third);
          f.line([[-0.2, 0.02], [-0.46, -0.08], [-0.42, 0.0], [-0.72, 0.1]], 4, c.third);
        },
        roof(f, c) {
          f.line([[1.9, 0.2], [1.6, 0.36], [1.62, 0.26], [1.2, 0.5]], 5, c.third);
          f.line([[1.86, -0.14], [1.56, -0.34], [1.6, -0.22], [1.16, -0.46]], 5, c.third);
          f.fill(c.second, [[0.42, 1], [0.42, -1], [-0.98, -1], [-0.98, 1]]);
          f.fill(c.stripe, [[0.3, 1], [0.42, 1], [0.42, -1], [0.3, -1]]);
        },
        ends() {},
      },
    },
    { name: 'Белая с зелёным и синим', paint: 0xf2f1ec, stripe: 0x1f3f9c, second: 0x2a57c0, third: 0x39b54a, front: 0x2a57c0, rim: '#2b2e32', number: '16' },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.65, -0.01], hoop: -0.4,
    trim: '#34383c', seat: '#2a2d31', belts: '#f5c21c', suit: '#1f3f9c', helmet: '#f5c21c', cage: '#1f3f9c',
    wheel: { y: 0.31, z: 0.415, tilt: 0.34, r: 0.168, spokes: [Math.PI * 0.56, -Math.PI * 0.56, Math.PI], rim: '#1b1c1e', metal: '#c9ced0', hub: '#1f3f9c', mark: '#f5c21c', buttons: ['#d8302a', '#2f9a55', '#f5c21c', '#3f7fd0'] },
    panels: [{ at: [0.345, 0.48, 0.61], size: [0.25, 0.13], tilt: 0.18, back: '#05070a', face: '#05070a', ink: '#ffffff', needle: '#ffffff', dials: [], screen: { order: 'gear', maxRpm: 8.3, ink: '#f5c21c', accent: '#5fd06a' } }],
    gear: { at: [0.1, 0.0, 0.35], long: 0.45, lean: -0.08, color: '#f2f1ec' },
    brake: { at: [0.02, 0.0, 0.31], long: 0.5, lean: 0.06, color: '#f5c21c' },
    fit(p) {
      return [
        ...capsule(p, { face: 0.68, high: 0.44, soft: '#22262a', sheet: '#4a5056', pad: ['#f5c21c', '#d9d6cc', '#d9d6cc', '#d8302a', '#3f7fd0'], glow: '#5fd06a', column: [0.48, 0.61] }),
        // Orange cables: the electric half of the car.
        tube([-0.14, -0.02, 0.3], [-0.2, 0.3, 0.72], 0.014, '#f07a1c', 8),
        tube([-0.18, -0.02, 0.3], [-0.24, 0.3, 0.72], 0.014, '#f07a1c', 8),
        block(0.2, 0.09, 0.14, -0.4, 0.24, 0.72, '#f07a1c', 0.02),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      apron(p, 1, { wrap: 0.46, round: 0.34, color: c.front }, [[-0.06, 0.25], [0.02, 0.235], [0.06, 0.18], [0.088, -0.02], [0.09, -0.2], [0.07, -0.262], [-0.05, -0.265]]),
      bumper(p, -1, { low: -0.14, high: 0.24, out: 0.07, wrap: 0.36, round: 0.24, color: c.back }),
      ...mouth([[0.3, 0.165], [0.41, 0.1], [0.48, -0.06], [0.44, -0.115]], nose + 0.102),
      ...intake(0, -0.165, nose + 0.092, 1.06, 0.08, 0, 2, '#343a3f'),
      ...both((s) => [
        ...place([block(0.19, 0.075, 0.03, 0, 0, 0, '#0a0c0e', 0.03), barrel(0.024, 0.02, s * 0.03, 0, 0.014, '#dfe8ea')], s * 0.36, s * 0.63, -0.02, nose + 0.068),
        block(0.045, 0.13, 0.03, s * 0.6, 0.02, tail - 0.045, '#c22a22', 0.01),
      ]),
      ...intake(0, 0.05, tail - 0.072, 0.6, 0.12, 0, 4, '#343a3f'),
      ...aero(p, { wing: [0.97, -1.46, 1.42, '#15181b', c.stripe], lip: '#15181b', front: 0.775, rear: -0.725 }),
      ...mirrors(p, '#15181b'),
      block(0.12, 0.05, 0.03, 0, 0.6, tail + 0.02, RUBBER, 0.01),
    ];
  },
};
