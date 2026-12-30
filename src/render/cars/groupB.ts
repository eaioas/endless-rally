import { DARK, groove, ribbon } from '../carPaint';
import { block, curve, fin, smooth, tube, wing } from '../carShell';
import { board, dial, doors, hood, mirror, switches, tripmeter } from './cabin';
import { Spot, gather, glassLamp, roundLamp, shape, tailLamp } from './lamps';
import { RUBBER, STEEL, apron, both, bumper, door, handle, intake, mirrors, podShell, slats, twice, type Design, type P2 } from './parts';

/**
 * Short coupe with boxes for wings: an upright black face, a plough of a front skirt, six round lamps,
 * dark intakes in front of the rear wheels, a wing of two storeys between tall fins.
 */
export const quattro: Design = {
  plan: {
    axle: 1.11, track: 0.79, nose: 1.93, tail: -1.92, archR: 0.4, flare: 0.115, swell: 1.3, box: true,
    wide: curve([[-1.92, 0.07], [-1.6, 0.12], [-1.11, 0.125], [-0.545, 0.125], [-0.52, 0], [0.5, 0], [0.7, 0.1], [1.11, 0.115], [1.6, 0.1], [1.93, 0.05]]),
    cuts: [-0.545, -0.52],
    top: curve([[-1.92, 0.42], [-1.87, 0.445], [-1.3, 0.455], [0.55, 0.435], [0.7, 0.43], [1.3, 0.39], [1.84, 0.33], [1.91, 0.305], [1.93, 0.275]]),
    belt: curve([[-1.92, 0.34], [-1, 0.35], [0.55, 0.34], [1.3, 0.315], [1.93, 0.235]]),
    half: curve([[-1.92, 0.745], [-1.8, 0.785], [-1, 0.8], [0.5, 0.8], [1.3, 0.79], [1.85, 0.77], [1.93, 0.745]]),
    sill: curve([[-1.92, -0.12], [-1.6, -0.2], [-1.11, -0.25], [1.11, -0.25], [1.6, -0.2], [1.93, -0.12]]),
    cab: {
      front: 0.7, roofFront: 0.17, roofBack: -0.72, back: -1.46,
      roof: curve([[-1.46, 0.46], [-0.8, 0.8], [-0.7, 0.826], [-0.3, 0.846], [0.09, 0.836], [0.19, 0.81], [0.7, 0.42]]),
      low: curve([[-1.46, 0.645], [-0.75, 0.718], [0.15, 0.725], [0.7, 0.685]]),
      high: curve([[-1.46, 0.6], [-0.7, 0.575], [-0.2, 0.59], [0.17, 0.575], [0.7, 0.63]]),
    },
  },
  art: {
    number: '5', door: [0.14, 0.02, 0.145],
    panes: [[0.52, -0.34], [-0.43, -1.0]],
    side(f, c) {
      f.fill(c.stripe, [[2.2, 0.235], [1.0, 0.265], [-2.2, 0.31], [-2.2, 0.07], [0.5, 0.07], [0.78, 0.13], [2.2, 0.1]]);
      f.line([[2.2, 0.1], [0.78, 0.13], [0.5, 0.07], [-2.2, 0.07]], 5, c.second);
      f.fill(c.stripe, [[0.7, -0.15], [-0.52, -0.05], [-0.52, -0.5], [0.7, -0.5]]);
      f.fill(c.stripe, [[-1.45, -0.02], [-2.2, 0.0], [-2.2, -0.5], [-1.45, -0.5]]);
      // Three slanting bands on the rear pillar.
      const band = (z: number, w: number, color: string) => f.fill(color, [[z, 0.88], [z - w, 0.88], [z - w - 0.33, 0.475], [z - 0.33, 0.475]]);
      band(-0.72, 0.09, c.third);
      band(-0.81, 0.13, c.second);
      band(-0.94, 0.07, '#8f9292');
    },
    roof(f, c) {
      const chevron = (z: number, w: number, color: string, reach = 0.74) => twice(f, color, [[z, 0], [z + 0.18, reach], [z + 0.18 + w, reach], [z + w, 0]]);
      chevron(0.74, 0.1, '#8f9292');
      chevron(0.84, 0.13, c.second);
      chevron(0.97, 0.09, c.third);
      chevron(-0.66, 0.09, c.third, 0.56);
      chevron(-0.79, 0.13, c.second, 0.56);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.52, -0.38);
        groove(f, [[0.58, belt(0.58) + 0.05], [1.88, belt(1.88) + 0.045]], 2);
        handle(f, -0.26, 0.26);
        // The mouth in front of the rear wheel.
        f.fill('#0d1013', [[-0.5, 0.27], [-0.62, 0.27], [-0.68, -0.19], [-0.5, -0.19]]);
        for (let i = 0; i < 3; i++) f.line([[0.9 - i * 0.04, 0.29], [0.86 - i * 0.04, 0.2]], 5, '#14181c');
      },
      top(f) {
        groove(f, [[1.9, 0.7], [0.74, 0.72]], 2.5);
        groove(f, [[1.9, -0.7], [0.74, -0.72]], 2.5);
        groove(f, [[0.73, 0.72], [0.73, -0.72]], 3);
        for (const s of [1, -1]) slats(f, 1.24, s * 0.42, 0.26, 3);
        groove(f, [[-1.5, 0.62], [-1.88, 0.62], [-1.88, -0.62], [-1.5, -0.62]], 2.5);
      },
      front(f) {
        f.rect('#0b0d0f', -0.73, 0.262, 1.46, 0.165);
      },
      back(f) {
        f.rect('#0d1013', -0.75, 0.345, 1.5, 0.2);
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.6, 0.185, 1.93], 0, 0), shape([[-0.092, -0.058], [0.092, -0.058], [0.092, 0.058], [-0.092, 0.058]], 0.012), { bulbs: [[0, 0, 0.047]], ribs: 9 }),
    ...[[0.36, 0.2, 2.1], [0.27, -0.02, 2.14], [0.51, -0.02, 2.14]].map(([x, y, z]) => roundLamp(x, y, z, 0.1, { rim: '#2a2f33' })),
    tailLamp(new Spot(p, -1, [0.59, 0.245, -1.92], 0, 0), shape([[-0.14, -0.066], [0.14, -0.066], [0.14, 0.066], [-0.14, 0.066]], 0.01), { fields: [[0.38, 'red'], [0.72, 'red'], [1, 'amber']], stop: [0] }),
  ),
  exhaust: [0.42, -0.2, -2.02],
  rim: { kind: 'five', color: '#f1f0ea' },
  looks: [
    { name: 'Белая с жёлтым', paint: 0xf4f2ec, stripe: 0xfac81c, second: 0x322f2e, third: 0xd2322a, rim: '#f1f0ea', number: '5' },
    {
      name: 'Белая с полосами', paint: 0xf4f2ec, stripe: 0xd2322a, second: 0x26272a, third: 0x8f9292, rim: '#f1f0ea', number: '2',
      draw: {
        side(f, c) {
          // Three wedges that widen towards the tail.
          f.fill(c.stripe, [[2.2, 0.03], [-2.2, 0.31], [-2.2, 0.17], [2.2, 0.0]]);
          f.fill(c.third, [[2.2, 0.0], [-2.2, 0.17], [-2.2, 0.03], [2.2, -0.03]]);
          f.fill(c.second, [[2.2, -0.03], [-2.2, 0.03], [-2.2, -0.16], [2.2, -0.07]]);
        },
        roof(f, c) {
          f.rect(c.stripe, -2.2, 0.2, 4.4, 0.13);
          f.rect(c.third, -2.2, 0.07, 4.4, 0.14);
          f.rect(c.second, -2.2, -0.07, 4.4, 0.13);
        },
      },
    },
    {
      name: 'Жёлто-синяя', paint: 0xf4f2ec, stripe: 0xfac81c, second: 0x1f4fa6, third: 0x1f4fa6, front: 0xfac81c, back: 0xfac81c, rim: '#e8e6df', number: '62',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, 0.16], [0.9, 0.16], [0.5, 0.05], [-2.2, 0.05], [-2.2, -0.5], [2.2, -0.5]]);
          f.fill(c.second, [[2.2, 0.25], [0.86, 0.25], [0.46, 0.17], [-2.2, 0.2], [-2.2, 0.05], [0.5, 0.05], [0.9, 0.16], [2.2, 0.16]]);
          f.fill(c.second, [[-0.78, 0.88], [-0.98, 0.88], [-1.31, 0.475], [-1.11, 0.475]]);
        },
        roof(f, c) {
          twice(f, c.second, [[1.92, 0.2], [0.95, 0.74], [0.75, 0.74], [0.75, 0.56], [1.92, 0.06]]);
          f.fill(c.stripe, [[-0.72, 1], [-0.92, 1], [-0.92, -1], [-0.72, -1]]);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.585, -0.36], hoop: -0.68,
    trim: '#3b3f43', seat: '#4b4f54', belts: '#c22a25', suit: '#e9e6da', helmet: '#f3c316', cage: '#e4e4de',
    wheel: { y: 0.28, z: 0.07, tilt: 0.36, r: 0.176, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI * 0.86, -Math.PI * 0.86], rim: '#1a1b1d', metal: '#1f2225', hub: '#d8d9d6', mark: '#d2322a' },
    panels: [
      {
        at: [0.345, 0.378, 0.28], size: [0.46, 0.135], tilt: 0.18, back: '#17191c', face: '#0c0e10', ink: '#eef0ea', needle: '#ff7a2a',
        dials: [dial('rpm', 0.0, 0.003, 0.058, 10, 2, { red: 8 }), dial('speed', 0.135, 0.003, 0.05, 250, 50), dial('boost', -0.132, 0.003, 0.05, 4, 1, { red: 3.2 })],
        lamps: [[0.068, 0.05, 0.013, '#d0302a'], [-0.066, 0.05, 0.013, '#2f9a55'], [0.068, -0.05, 0.013, '#e8a42a'], [-0.066, -0.05, 0.013, '#3f7fd0']],
      },
      {
        at: [-0.01, 0.35, 0.286], size: [0.2, 0.125], tilt: 0.18, back: '#23272b', face: '#0c0e10', ink: '#eef0ea', needle: '#ff7a2a',
        dials: [0.062, 0, -0.062].map((x, i) => dial('still', x, 0.026, 0.028, 4, 2, { rest: [0.5, 0.66, 0.42][i] })),
        lamps: Array.from({ length: 6 }, (_, i): [number, number, number, string] => [0.075 - i * 0.03, -0.038, 0.012, ['#d9d6cc', '#d0302a', '#d9d6cc', '#d9d6cc', '#2f9a55', '#e8a42a'][i]]),
      },
    ],
    gear: { at: [0.05, -0.06, 0.0], long: 0.3, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.03, -0.06, -0.08], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#33373b', '#24272a'];
      return [
        ...board(p, { face: 0.3, high: 0.385, deep: 0.2, hard, soft }),
        // One long square block over the instruments and the middle.
        ...hood([0.345, 0.378, 0.28], [0.46, 0.135], soft),
        block(0.24, 0.16, 0.05, -0.01, 0.35, 0.322, hard, 0.01),
        // Two rows of toggles: this car had a switch for everything.
        ...switches(-0.01, 0.255, 0.268, 7, 0.03, ['#d9d6cc', '#d9d6cc', '#c23a30'], 0.024),
        ...switches(-0.01, 0.215, 0.268, 7, 0.03, ['#8d969b', '#e8a42a', '#8d969b'], 0.024),
        block(0.25, 0.1, 0.03, -0.01, 0.235, 0.285, '#1a1c1f', 0.008),
        ...tripmeter(-0.36, 0.41, 0.34, 1, '#1e2225'),
        block(0.34, 0.09, 0.02, -0.4, 0.27, 0.294, '#1a1c1f', 0.008),
        tube([0.345, 0.28, 0.08], [0.345, 0.21, 0.36], 0.03, '#17191c', 9),
        ...doors(p, 0.05, '#3f4348'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      // The skirt runs down and forward like a plough, its edge in the second colour.
      apron(p, 1, { wrap: 0.44, round: 0.16, color: c.front }, [[-0.03, 0.02], [0.03, 0.018], [0.055, -0.02], [0.15, -0.25], [0.155, -0.285], [0.1, -0.3], [-0.05, -0.3]]),
      apron(p, 1, { wrap: 0.42, round: 0.16, color: c.stripe }, [[0.13, -0.262], [0.172, -0.268], [0.182, -0.318], [0.1, -0.32]]),
      bumper(p, -1, { low: -0.24, high: 0.1, out: 0.06, wrap: 0.3, round: 0.1, color: c.back }),
      ...intake(0, 0.0, tail - 0.058, 1.1, 0.075, 5, 0, '#30363b'),
      // Black face: net between two square lamps, a thin coloured line below, air inlets under it.
      block(0.96, 0.135, 0.02, 0, 0.185, nose + 0.008, '#0c0e10', 0.006),
      ...[-0.045, -0.022, 0, 0.022, 0.045].map((y) => block(0.94, 0.005, 0.01, 0, 0.185 + y, nose + 0.02, '#4a5358', 0.002)),
      block(1.46, 0.02, 0.03, 0, 0.092, nose + 0.006, c.stripe, 0.004),
      ...[0.36, 0, -0.36].flatMap((x) => intake(x, 0.05, nose + 0.004, 0.3, 0.05, 0, 0, c.paint)),
      ...both((s) => [
        block(0.16, 0.052, 0.04, s * 0.65, 0.048, nose + 0.004, '#e8842a', 0.01),
        ...podShell(s * 0.36, 0.2, nose + 0.165, 0.1),
        ...podShell(s * 0.27, -0.02, nose + 0.205, 0.1),
        ...podShell(s * 0.51, -0.02, nose + 0.205, 0.1),
        ...intake(s * 0.215, 0.245, tail - 0.008, 0.38, 0.13, 0, 6, '#5a6368'),
        // The intake stands in the front face of the rear box.
        block(0.1, 0.4, 0.02, s * 0.865, 0.045, -0.512, '#0a0c0e', 0.004),
        ...[0.12, 0.03, -0.06].map((y) => block(0.1, 0.008, 0.024, s * 0.865, y, -0.508, '#3a4247', 0.002)),
        // Fins that grow out of the boot and carry both wings.
        fin([[-1.42, 0.45], [-1.6, 0.68], [-1.82, 0.88], [-2.18, 0.93], [-2.22, 0.74], [-2.06, 0.5], [-1.9, 0.43]], 0.03, s * 0.7, c.paint),
        block(0.05, 0.06, 1.0, s * 0.8, -0.24, 0.0, c.stripe, 0.02),
      ]),
      wing(1.4, 0.36, 0.05, 0.3, 0.84, -1.99, c.paint),
      wing(1.38, 0.26, 0.035, 0.24, 0.63, -1.93, c.paint),
      block(1.38, 0.03, 0.02, 0, 0.905, -2.165, c.third, 0.004),
      ...mirrors(p, c.paint),
      block(0.34, 0.05, 0.26, 0, 0.862, -0.2, c.paint, 0.02),
      block(0.28, 0.03, 0.02, 0, 0.868, -0.068, '#0c0e10', 0.006),
      tube([-0.32, 0.84, -0.5], [-0.32, 1.14, -0.72], 0.004, DARK, 5),
    ];
  },
};

/** The swoosh of the small hatchback: it falls from the pillar behind the front wheel and floods the rear flank. */
const SWOOSH: P2[] = ((): P2[] => {
  const y = smooth([[-2.2, 0.27], [-1.3, 0.265], [-0.75, 0.215], [-0.3, 0.1], [0.08, 0.02], [0.36, 0.08], [0.56, 0.25], [0.68, 0.42]]);
  return Array.from({ length: 40 }, (_, i): P2 => [0.68 - (i / 39) * 2.88, y(0.68 - (i / 39) * 2.88)]);
})();

/**
 * Small hatchback with the engine behind the seats: wide slanted lamps with a lip of slats between them,
 * a humped bonnet with a black mouth, openings in the rear flanks, a black board over the rear window.
 */
export const lion: Design = {
  plan: {
    axle: 1.27, track: 0.75, nose: 1.87, tail: -1.81, archR: 0.4, flare: 0.115, swell: 1.5,
    wide: smooth([[-1.81, 0.05], [-1.65, 0.1], [-1.27, 0.13], [-0.8, 0.12], [-0.52, 0.075], [-0.34, 0], [0.68, 0], [0.9, 0.08], [1.27, 0.115], [1.62, 0.08], [1.87, 0.02]]),
    top: curve([[-1.81, 0.395], [-1.76, 0.43], [-1.3, 0.45], [0.75, 0.435], [0.92, 0.425], [1.25, 0.385], [1.68, 0.305], [1.82, 0.265], [1.87, 0.225]]),
    bulge: smooth([[0.95, 0], [1.12, 0.035], [1.4, 0.03], [1.62, 0]]),
    belt: curve([[-1.81, 0.33], [-0.9, 0.34], [0.75, 0.33], [1.25, 0.295], [1.87, 0.18]]),
    half: curve([[-1.81, 0.705], [-1.72, 0.755], [-0.9, 0.778], [0.5, 0.778], [1.25, 0.765], [1.7, 0.735], [1.83, 0.7], [1.87, 0.665]]),
    sill: curve([[-1.81, -0.1], [-1.65, -0.18], [-1.27, -0.25], [1.27, -0.25], [1.65, -0.2], [1.87, -0.14]]),
    cab: {
      front: 0.94, roofFront: 0.36, roofBack: -1.12, back: -1.74,
      roof: curve([[-1.74, 0.44], [-1.2, 0.785], [-1.1, 0.815], [-0.4, 0.845], [0.28, 0.835], [0.38, 0.808], [0.94, 0.415]]),
      low: curve([[-1.74, 0.635], [-1.1, 0.705], [0.35, 0.715], [0.94, 0.66]]),
      high: curve([[-1.74, 0.585], [-1.08, 0.555], [-0.3, 0.572], [0.36, 0.557], [0.94, 0.605]]),
    },
  },
  art: {
    number: '14', door: [0.02, 0.15, 0.13],
    panes: [[0.76, -0.24], [-0.35, -1.1]],
    side(f, c) {
      f.fill(c.second, [...SWOOSH, [-2.2, -0.5], [0.3, -0.5], [0.42, -0.2]]);
      f.fill(c.stripe, ribbon(SWOOSH, 0.02, 0.04));
      f.fill(c.third, ribbon(SWOOSH, 0.085, 0.09));
      f.fill(c.paint, [[0.44, -0.185], [-0.78, -0.185], [-0.78, -0.5], [0.44, -0.5]]);
    },
    roof(f, c) {
      // A slanted flag across the hump of the bonnet.
      const strip = (z: number, w: number, color: string) => f.fill(color, [[z, 0.34], [z + 0.2, -0.34], [z + 0.2 + w, -0.34], [z + w, 0.34]]);
      strip(0.96, 0.09, c.third);
      strip(1.05, 0.045, c.stripe);
      strip(1.095, 0.09, c.second);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.76, -0.24);
        groove(f, [[0.82, belt(0.82) + 0.05], [1.82, belt(1.82) + 0.045]], 2);
        handle(f, -0.16, 0.27);
        // Opening behind the door that feeds the engine, with a thin frame.
        f.fill('#0b0d0f', [[-0.4, 0.27], [-0.88, 0.29], [-0.8, 0.06], [-0.5, 0.02]]);
        f.line([[-0.4, 0.27], [-0.88, 0.29], [-0.8, 0.06], [-0.5, 0.02], [-0.4, 0.27]], 3, 'rgba(255,255,255,0.35)');
        // The pillar behind the small pane carries slats.
        for (let i = 0; i < 4; i++) f.line([[-1.17 - i * 0.04, 0.48], [-1.2 - i * 0.04, 0.68 - i * 0.02]], 5, '#0d1013');
      },
      top(f) {
        groove(f, [[1.8, 0.62], [0.97, 0.69]], 2.5);
        groove(f, [[1.8, -0.62], [0.97, -0.69]], 2.5);
        groove(f, [[0.96, 0.69], [0.96, -0.69]], 3);
        // The radiator breathes out through a wide mouth.
        slats(f, 1.36, 0, 0.62, 4);
      },
      front(f) {
        f.rect('#0b0d0f', -0.64, 0.215, 1.28, 0.13);
      },
      back(f, _c, number) {
        f.rect('#0d1013', -0.72, 0.335, 1.44, 0.24);
        f.rect('#f4f2ea', -0.2, 0.275, 0.4, 0.115);
        f.digits(number, 0, 0.217, 0.08, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.49, 0.152, 1.87], 0.1, 0.05), shape([[-0.145, -0.054], [0.17, -0.06], [0.2, -0.05], [0.19, 0.04], [0.13, 0.056], [-0.145, 0.046]], 0.014), { bulbs: [[-0.065, -0.004, 0.042], [0.045, -0.003, 0.044]], amber: 0.122, ribs: 9 }),
    tailLamp(new Spot(p, -1, [0.6, 0.21, -1.81], 0.08, 0), shape([[-0.112, -0.1], [0.11, -0.104], [0.114, 0.09], [0.09, 0.104], [-0.105, 0.102]], 0.014), { fields: [[0.22, 'clear'], [0.5, 'amber'], [1, 'red']], stop: [2], ribs: 8 }),
  ),
  exhaust: [0.12, -0.2, -1.93],
  rim: { kind: 'dish', color: '#eceae2' },
  looks: [
    { name: 'Белая с флагом', paint: 0xf3f1eb, stripe: 0xf0c21c, second: 0x2468b4, third: 0xa81f2c, rim: '#eceae2', number: '14' },
    { name: 'Красная', paint: 0xc3241f, stripe: 0xf3f1eb, second: 0xf0b81c, third: 0x2a2c30, rim: '#eceae2', number: '7' },
    {
      name: 'Жёлтая пустынная', paint: 0xeeb52a, stripe: 0xf3f1eb, second: 0x23508f, third: 0x23508f, front: 0xeeb52a, rim: '#f1efe8', number: '21',
      draw: {
        side(f, c) {
          f.fill(c.second, [[2.2, 0.1], [-2.2, 0.16], [-2.2, 0.03], [2.2, 0.04]]);
          f.fill(c.stripe, [[2.2, 0.04], [-2.2, 0.03], [-2.2, -0.03], [2.2, 0.01]]);
        },
        roof(f, c) {
          for (const [x, w, color] of [[0.24, 0.12, c.second], [0.09, 0.18, c.stripe], [-0.12, 0.12, c.second]] as const) f.rect(color, -2.2, x, 4.4, w);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.335, eye: [0.585, -0.12], hoop: -0.46, engine: true,
    trim: '#d3d6d3', seat: '#24407e', belts: '#d0302a', suit: '#e6e4da', helmet: '#2468b4', cage: '#eeeee8',
    wheel: { y: 0.28, z: 0.31, tilt: 0.42, r: 0.17, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#17181a', metal: '#212427', hub: '#3a3f44', mark: '#d0302a' },
    panels: [
      {
        at: [0.335, 0.378, 0.52], size: [0.42, 0.125], tilt: 0.24, back: '#101316', face: '#0b1a1c', ink: '#7fe3cf', needle: '#ff5a3a',
        dials: [dial('rpm', 0.075, 0, 0.054, 9, 3, { red: 7.8 }), dial('speed', -0.055, 0, 0.054, 240, 60), dial('still', 0.172, 0.022, 0.026, 4, 2, { rest: 0.5 }), dial('still', 0.172, -0.032, 0.022, 4, 2, { rest: 0.62 }), dial('boost', -0.156, 0.014, 0.034, 3, 1)],
        lamps: [[-0.14, -0.04, 0.012, '#d0302a'], [-0.165, -0.04, 0.012, '#e8a42a'], [-0.19, -0.04, 0.012, '#2f9a55']],
      },
    ],
    gear: { at: [0.05, -0.06, 0.24], long: 0.3, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.03, -0.06, 0.16], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#1c1f22', '#26292c'];
      return [
        // Bare white metal with one black hump that bends around the driver.
        ...board(p, { face: 0.58, high: 0.375, deep: 0.1, hard: '#c9ccc9', soft }),
        ...hood([0.335, 0.378, 0.52], [0.42, 0.125], hard, 0.16),
        block(0.26, 0.24, 0.07, 0, 0, 0, hard, 0.02).rotateY(-0.5).translate(0.015, 0.32, 0.5),
        ...[0.02, -0.03, -0.08].flatMap((k, i) => [0, 1, 2].map((n) => block(0.02, 0.02, 0.016, 0, 0, 0, ['#d0302a', '#d9d6cc', '#e8a42a'][(i + n) % 3], 0.004).rotateY(-0.5).translate(0.045 - n * 0.036, 0.36 + k, 0.482 - n * 0.02 - 0.012))),
        block(0.17, 0.12, 0.16, 0.0, 0.04, 0.56, '#c9ccc9', 0.02),
        ...tripmeter(-0.33, 0.4, 0.62, 1, '#1e2225'),
        // Fire bottle on the floor, red against the white.
        tube([-0.18, 0.06, 0.42], [-0.44, 0.06, 0.42], 0.055, '#c22a25', 12),
        tube([0.335, 0.28, 0.32], [0.335, 0.21, 0.58], 0.03, '#17191c', 9),
        ...doors(p, 0.25, '#dcdeda'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      bumper(p, 1, { low: -0.28, high: 0.065, out: 0.09, wrap: 0.32, round: 0.17, color: c.front }),
      bumper(p, -1, { low: -0.2, high: 0.07, out: 0.05, wrap: 0.28, round: 0.13, color: c.back }),
      ...intake(0, -0.045, nose + 0.088, 0.84, 0.085, 0, 3, '#2a3035'),
      ...intake(0, -0.17, nose + 0.09, 0.96, 0.06, 0, 1, '#2a3035'),
      ...both((s) => intake(s * 0.55, -0.045, nose + 0.084, 0.13, 0.05, 0, 0, c.paint)),
      block(1.3, 0.02, 0.16, 0, -0.285, nose + 0.04, c.stripe, 0.008),
      // Four body-coloured slats join the lamps.
      ...[0.045, 0.015, -0.015, -0.045].map((y) => block(0.66, 0.016, 0.03, 0, 0.152 + y, nose + 0.008 - y * 0.25, c.paint, 0.004)),
      block(0.075, 0.105, 0.03, 0, 0.152, nose + 0.012, '#15181b', 0.01),
      ...both((s) => [
        // Small planes on the corners press the nose down.
        fin([[nose + 0.2, -0.27], [nose + 0.16, -0.1], [nose - 0.02, 0.0], [nose - 0.12, -0.02], [nose - 0.12, -0.27]], 0.018, s * 0.79, c.front),
        ...[0.07, 0.03, -0.01, -0.05].map((y) => block(0.28, 0.012, 0.02, s * 0.35, 0.21 + y, tail - 0.004, '#30363b', 0.003)),
        // Lips of the openings behind the doors stand proud of the body.
        block(0.05, 0.27, 0.03, s * 0.845, 0.16, -0.83, c.second, 0.01),
        // Stays of the board over the rear window.
        fin([[-1.02, 0.82], [-1.06, 0.92], [-1.47, 0.985], [-1.48, 0.92], [-1.28, 0.76]], 0.022, s * 0.64, '#1b1e21'),
      ]),
      wing(1.36, 0.42, 0.045, 0.12, 0.93, -1.27, '#1b1e21'),
      ...mirrors(p, '#1b1e21'),
      block(0.32, 0.06, 0.26, 0, 0.862, -0.05, c.paint, 0.025),
      block(0.26, 0.036, 0.02, 0, 0.868, 0.084, '#0c0e10', 0.006),
      tube([0.3, 0.84, -0.3], [0.3, 1.14, -0.5], 0.004, DARK, 5),
      block(0.04, 0.04, 0.06, 0, 0.44, tail + 0.05, STEEL, 0.01),
    ];
  },
};

/** Broad bands that start at the lamps, run over the front wing and rise to the tail. */
const SWEEP: P2[] = ((): P2[] => {
  const y = smooth([[-2.2, 0.26], [-1.4, 0.23], [-0.4, 0.17], [0.4, 0.15], [1.1, 0.19], [1.6, 0.13], [2.2, 0.03]]);
  return Array.from({ length: 48 }, (_, i): P2 => [2.2 - (i / 47) * 4.4, y(2.2 - (i / 47) * 4.4)]);
})();

/**
 * Low coupe, engine in the middle: four round lamps and four more in a hump over the grille,
 * a glass house set far forward, a tail that rises into one wide board.
 */
export const berlinetta: Design = {
  plan: {
    axle: 1.22, track: 0.77, nose: 2.02, tail: -1.95, archR: 0.4, flare: 0.105, swell: 1.5,
    wide: smooth([[-1.95, 0.05], [-1.7, 0.09], [-1.22, 0.125], [-0.75, 0.08], [-0.4, 0], [0.62, 0], [0.88, 0.07], [1.22, 0.105], [1.65, 0.06], [2.02, 0]]),
    top: curve([[-1.95, 0.355], [-1.9, 0.38], [-1.3, 0.4], [-0.9, 0.4], [0.9, 0.335], [1.0, 0.328], [1.35, 0.295], [1.78, 0.228], [1.95, 0.19], [2.02, 0.155]]),
    belt: curve([[-1.95, 0.27], [-1.0, 0.29], [0.8, 0.26], [1.35, 0.225], [2.02, 0.1]]),
    half: curve([[-1.95, 0.775], [-1.85, 0.805], [-1, 0.812], [0.4, 0.8], [1.2, 0.795], [1.75, 0.765], [1.96, 0.72], [2.02, 0.67]]),
    sill: curve([[-1.95, -0.1], [-1.6, -0.18], [-1.22, -0.25], [1.22, -0.25], [1.7, -0.21], [2.02, -0.16]]),
    cab: {
      front: 1.02, roofFront: 0.34, roofBack: -0.36, back: -1.3,
      roof: curve([[-1.3, 0.405], [-0.44, 0.645], [-0.34, 0.664], [0, 0.674], [0.27, 0.665], [0.36, 0.642], [1.02, 0.318]]),
      low: curve([[-1.3, 0.6], [-0.4, 0.7], [0.3, 0.72], [1.02, 0.665]]),
      high: curve([[-1.3, 0.55], [-0.35, 0.545], [0, 0.555], [0.34, 0.545], [1.02, 0.61]]),
    },
  },
  art: {
    number: '4', door: [0.22, 0.045, 0.135],
    panes: [[0.84, -0.16], [-0.25, -0.76]],
    side(f, c) {
      f.fill(c.third, ribbon(SWEEP, 0.075, 0.022));
      f.fill(c.stripe, ribbon(SWEEP, 0.02, 0.085));
      f.fill(c.second, ribbon(SWEEP, -0.038, 0.026));
      f.fill(c.third, ribbon(SWEEP, -0.07, 0.022));
      f.fill(c.second, ribbon(SWEEP, -0.1, 0.022));
    },
    roof(f, c) {
      const line: P2[] = [[2.2, 0.34], [1.6, 0.52], [1.02, 0.7], [0.6, 0.8]];
      for (const s of [1, -1]) {
        const l = line.map(([a, b]): P2 => [a, b * s]);
        f.fill(c.third, ribbon(l, -0.075 * s, 0.022));
        f.fill(c.stripe, ribbon(l, 0.02 * s, 0.1));
        f.fill(c.second, ribbon(l, -0.046 * s, 0.026));
      }
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.82, -0.22);
        groove(f, [[0.88, belt(0.88) + 0.05], [1.95, belt(1.95) + 0.05]], 2);
        // The whole tail opens as one lid.
        groove(f, [[-0.4, belt(-0.4) + 0.05], [-0.4, 0.0], [-0.72, 0.0]], 2);
        handle(f, -0.13, 0.235);
        f.fill('#0b0d0f', [[-0.42, 0.24], [-0.74, 0.27], [-0.7, 0.12], [-0.46, 0.08]]);
        for (let i = 0; i < 3; i++) f.line([[-0.84 - i * 0.05, 0.415], [-0.9 - i * 0.05, 0.5 - i * 0.012]], 5, '#0d1013');
      },
      top(f) {
        groove(f, [[1.05, 0.7], [1.6, 0.66], [1.92, 0.36], [1.92, -0.36], [1.6, -0.66], [1.05, -0.7]], 2.5);
        for (const s of [1, -1]) slats(f, 1.3, s * 0.3, 0.42, 5);
        slats(f, -1.72, 0, 0.9, 5);
      },
      front(f) {
        f.rect('#0b0d0f', -0.34, 0.115, 0.68, 0.11);
      },
      back(f) {
        f.rect('#0d1013', -0.74, 0.285, 1.48, 0.2);
      },
    },
  },
  lights: (p) => gather(
    ...[0.44, 0.6].map((x) => roundLamp(x, 0.075, 2.035, 0.072)),
    ...[0.11, 0.315].map((x) => roundLamp(x, 0.192, 2.0, 0.088, { rim: '#2a2f33' })),
    tailLamp(new Spot(p, -1, [0.545, 0.185, -1.95], 0, 0), shape([[-0.145, -0.05], [0.14, -0.05], [0.14, 0.05], [-0.145, 0.05]], 0.01), { fields: [[0.36, 'amber'], [0.76, 'red'], [1, 'clear']], stop: [1], ribs: 4 }),
  ),
  exhaust: [0.3, -0.2, -2.04],
  rim: { kind: 'spokes', color: '#c9ced0' },
  looks: [
    { name: 'Белая с лентами', paint: 0xf4f2ec, stripe: 0xd32a2a, second: 0x1b2a63, third: 0x5fbbe4, rim: '#c9ced0', number: '4' },
    {
      name: 'Синяя с белым', paint: 0x1d56b8, stripe: 0xf3f1eb, second: 0xf3f1eb, third: 0xc22a25, rim: '#d8dbdb', number: '11',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, 0.12], [1.2, 0.24], [-0.3, 0.235], [-2.2, 0.3], [-2.2, 0.2], [-0.3, 0.17], [1.1, 0.17], [2.2, 0.06]]);
          f.fill(c.third, [[2.2, 0.05], [1.1, 0.155], [-0.3, 0.155], [-2.2, 0.185], [-2.2, 0.155], [-0.3, 0.125], [1.1, 0.125], [2.2, 0.03]]);
        },
        roof(f, c) {
          twice(f, c.stripe, [[2.2, 0.62], [1.02, 0.78], [1.02, 0.7], [2.2, 0.54]]);
        },
      },
    },
    {
      name: 'Чёрно-жёлтая', paint: 0x24262a, stripe: 0xf0b81c, second: 0xf0b81c, third: 0x4d7f8a, front: 0xf0b81c, back: 0xf0b81c, rim: '#d6b25a', number: '1',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, 0.03], [1.62, 0.05], [0.7, -0.03], [-0.3, 0.03], [-2.2, 0.16], [-2.2, -0.5], [2.2, -0.5]]);
          f.line([[2.2, 0.17], [1.2, 0.265], [-0.4, 0.265], [-2.2, 0.31]], 5, c.stripe);
        },
        roof(f, c) {
          twice(f, c.third, [[1.9, 0.1], [1.1, 0.42], [1.1, 0.24], [1.9, 0.02]]);
          f.fill(c.stripe, [[0.36, 1], [0.12, 1], [0.12, -1], [0.36, -1]]);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.33, eye: [0.47, -0.08], hoop: -0.42, engine: true,
    trim: '#868d91', seat: '#2b2f33', belts: '#c22a25', suit: '#b3211f', helmet: '#f1efe8', cage: '#3a4045',
    wheel: { y: 0.155, z: 0.35, tilt: 0.42, r: 0.168, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#17181a', metal: '#24272a', hub: '#0f1113', mark: '#d9d6cc' },
    panels: [
      {
        at: [0.35, 0.228, 0.575], size: [0.42, 0.125], tilt: 0.26, back: '#2b2f33', face: '#0d0c0c', ink: '#ff5a34', needle: '#ffd24a',
        dials: [dial('speed', 0.135, 0, 0.054, 260, 65), dial('rpm', 0.012, 0, 0.056, 10, 2, { red: 8 }), dial('boost', -0.095, 0.026, 0.028, 2, 1), dial('still', -0.095, -0.034, 0.026, 4, 2, { rest: 0.55 }), dial('still', -0.162, 0.026, 0.028, 4, 2, { rest: 0.4 }), dial('still', -0.162, -0.034, 0.026, 4, 2, { rest: 0.66 })],
      },
      {
        at: [0.03, 0.2, 0.58], size: [0.16, 0.09], tilt: 0.26, back: '#1a1d20', face: '#0d0c0c', ink: '#ff5a34', needle: '#ffd24a',
        dials: [],
        lamps: Array.from({ length: 10 }, (_, i): [number, number, number, string] => [0.056 - (i % 5) * 0.028, i < 5 ? 0.018 : -0.02, 0.013, ['#d9d6cc', '#d0302a', '#d9d6cc', '#e8a42a', '#2f9a55'][(i * 3) % 5]]),
      },
    ],
    gear: { at: [0.05, -0.18, 0.3], long: 0.3, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.03, -0.18, 0.22], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#3a3f43', '#4a5054'];
      return [
        // Grey felt on top, bare metal everywhere else.
        ...board(p, { face: 0.6, high: 0.285, deep: 0.15, hard, soft }),
        ...hood([0.35, 0.228, 0.575], [0.42, 0.125], soft, 0.12),
        block(0.2, 0.12, 0.04, 0.03, 0.2, 0.612, hard, 0.01),
        block(0.2, 0.2, 0.12, 0.02, 0.03, 0.62, '#7d8488', 0.02),
        ...switches(0.03, 0.085, 0.555, 5, 0.034, ['#c23a30', '#d9d6cc'], 0.024),
        ...tripmeter(-0.33, 0.275, 0.63, 1),
        block(0.44, 0.09, 0.02, -0.33, 0.12, 0.6, '#7d8488', 0.008),
        ...[-0.2, -0.33, -0.46].map((x) => block(0.05, 0.05, 0.012, x, 0.12, 0.59, '#23272a', 0.02)),
        tube([0.33, 0.155, 0.36], [0.33, 0.08, 0.64], 0.03, '#17191c', 9),
        ...doors(p, 0.32, '#8a9195'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      apron(p, 1, { wrap: 0.36, round: 0.2, color: c.front }, [[-0.05, 0.0], [0.02, -0.002], [0.05, -0.03], [0.06, -0.13], [0.055, -0.2], [0.14, -0.27], [0.14, -0.295], [0.0, -0.3], [-0.06, -0.3]]),
      bumper(p, -1, { low: -0.24, high: 0.04, out: 0.06, wrap: 0.3, round: 0.1, color: c.back }),
      ...intake(0, -0.075, nose + 0.05, 0.94, 0.09, 0, 4, '#2a3035'),
      block(0.68, 0.1, 0.02, 0, 0.06, nose + 0.006, '#0c0e10', 0.006),
      ...[-0.03, 0, 0.03].map((y) => block(0.66, 0.005, 0.01, 0, 0.06 + y, nose + 0.018, '#4a5358', 0.002)),
      // Hump over the grille with the four big lamps.
      block(0.92, 0.19, 0.2, 0, 0.18, nose - 0.14, c.front, 0.06),
      ...both((s) => [
        block(0.36, 0.17, 0.09, s * 0.53, 0.07, nose - 0.035, '#0c0e10', 0.03),
        ...podShell(s * 0.11, 0.192, nose - 0.022, 0.088),
        ...podShell(s * 0.315, 0.192, nose - 0.022, 0.088),
        block(0.12, 0.04, 0.04, s * 0.62, -0.05, nose - 0.006, '#e8842a', 0.01),
        ...[-0.06, -0.02, 0.02, 0.06].map((y) => block(0.38, 0.01, 0.02, s * 0.195, 0.185 + y, tail - 0.004, '#343a3f', 0.003)),
        // Flanks of the board rise from the shoulders.
        fin([[-1.12, 0.385], [-1.5, 0.45], [-1.94, 0.66], [-2.05, 0.665], [-2.03, 0.36], [-1.9, 0.28]], 0.05, s * 0.79, c.paint),
        block(0.06, 0.07, 1.3, s * 0.8, -0.24, 0, c.front, 0.02),
      ]),
      block(1.6, 0.26, 0.03, 0, 0, 0, c.paint, 0.01).rotateX(-0.28).translate(0, 0.53, -2.0),
      block(1.62, 0.02, 0.09, 0, 0.665, -2.0, c.stripe, 0.006),
      ...mirrors(p, RUBBER),
      block(0.3, 0.045, 0.24, 0, 0.69, -0.02, c.paint, 0.02),
      block(0.24, 0.028, 0.02, 0, 0.694, 0.104, '#0c0e10', 0.006),
      tube([0.25, 0.67, -0.25], [0.25, 0.96, -0.42], 0.004, DARK, 5),
      block(0.14, 0.05, 0.05, 0, 0.02, tail - 0.075, '#f4f2ea', 0.006),
    ];
  },
};

/**
 * Upright little car on boxes as wide as itself: a white lower half and a coloured upper one, a shelf in front
 * of the nose, holes behind the doors, a tall wing on the roof. The wheel is on the right.
 */
export const cub: Design = {
  plan: {
    axle: 1.205, track: 0.8, nose: 1.66, tail: -1.62, archR: 0.4, flare: 0.155, swell: 1.2, box: true,
    wide: curve([[-1.62, 0.1], [-1.5, 0.15], [-1.205, 0.16], [-0.4, 0.16], [-0.375, 0], [0.36, 0], [0.62, 0.14], [0.8, 0.155], [1.205, 0.155], [1.5, 0.14], [1.66, 0.09]]),
    cuts: [-0.4, -0.375],
    top: curve([[-1.62, 0.46], [-1.57, 0.5], [-1.2, 0.515], [0.8, 0.485], [0.92, 0.48], [1.2, 0.44], [1.5, 0.375], [1.62, 0.33], [1.66, 0.285]]),
    bulge: smooth([[0.95, 0], [1.08, 0.028], [1.4, 0.03], [1.58, 0]]),
    belt: curve([[-1.62, 0.37], [-0.8, 0.38], [0.8, 0.365], [1.4, 0.3], [1.66, 0.235]]),
    half: curve([[-1.62, 0.705], [-1.54, 0.76], [-0.8, 0.78], [0.5, 0.78], [1.2, 0.765], [1.55, 0.74], [1.63, 0.715], [1.66, 0.685]]),
    sill: curve([[-1.62, -0.06], [-1.45, -0.15], [-1.205, -0.25], [1.205, -0.25], [1.5, -0.2], [1.66, -0.14]]),
    cab: {
      front: 0.93, roofFront: 0.42, roofBack: -1.12, back: -1.53,
      roof: curve([[-1.53, 0.525], [-1.2, 0.84], [-1.1, 0.872], [-0.3, 0.9], [0.34, 0.89], [0.44, 0.86], [0.93, 0.475]]),
      low: curve([[-1.53, 0.655], [-1.1, 0.71], [0.4, 0.715], [0.93, 0.66]]),
      high: curve([[-1.53, 0.615], [-1.07, 0.585], [-0.3, 0.602], [0.42, 0.587], [0.93, 0.612]]),
    },
  },
  art: {
    number: '6', door: [0.16, 0.13, 0.135],
    panes: [[0.76, -0.24], [-0.35, -1.0]],
    side(f, c) {
      // The upper half in colour; its edge falls from the tail to the nose.
      f.fill(c.second, [[2.2, 0.25], [1.1, 0.27], [0.5, 0.2], [-0.35, 0.29], [-2.2, 0.33], [-2.2, 1.2], [2.2, 1.2]]);
      f.line([[2.2, 0.22], [1.1, 0.24], [0.5, 0.17], [-0.35, 0.26], [-2.2, 0.3]], 5, c.stripe);
      f.fill(c.second, [[-0.72, 0.18], [-0.95, 0.18], [-1.12, -0.12], [-0.86, -0.12]]);
      f.fill(c.stripe, [[-0.62, 0.18], [-0.68, 0.18], [-0.82, -0.12], [-0.76, -0.12]]);
    },
    roof(f, c) {
      f.fill(c.second, [[-2.2, 1], [2.2, 1], [2.2, -1], [-2.2, -1]]);
      twice(f, c.paint, [[1.62, 0.16], [0.98, 0.42], [0.98, 0.3], [1.62, 0.06]]);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.7, 2, 0.32);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.72, -0.27);
        groove(f, [[0.78, belt(0.78) + 0.06], [1.6, belt(1.6) + 0.05]], 2);
        handle(f, -0.2, 0.31);
        // Air for the engine goes in behind the door.
        f.fill('#0b0d0f', [[-0.41, 0.26], [-0.66, 0.24], [-0.6, -0.06], [-0.41, -0.1]]);
        f.line([[-0.41, 0.26], [-0.66, 0.24], [-0.6, -0.06], [-0.41, -0.1]], 3, 'rgba(255,255,255,0.3)');
      },
      top(f) {
        groove(f, [[1.58, 0.6], [0.97, 0.66]], 2.5);
        groove(f, [[1.58, -0.6], [0.97, -0.66]], 2.5);
        groove(f, [[0.96, 0.66], [0.96, -0.66]], 3);
        slats(f, 1.16, 0, 0.5, 3);
      },
      front(f) {
        f.rect('#0b0d0f', -0.7, 0.275, 1.4, 0.125);
      },
      back(f, _c, number) {
        f.rect('#0d1013', -0.44, 0.33, 0.88, 0.13);
        f.rect('#f7c92b', -0.2, 0.17, 0.4, 0.1);
        f.digits(number, 0, 0.12, 0.07, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.555, 0.212, 1.66], 0, 0), shape([[-0.12, -0.054], [0.12, -0.054], [0.12, 0.054], [-0.12, 0.054]], 0.014), { bulbs: [[-0.045, 0, 0.042], [0.058, 0, 0.038]], ribs: 8 }),
    ...[0.12, 0.35].map((x) => roundLamp(x, 0.2, 1.862, 0.098, { rim: '#2a2f33' })),
    tailLamp(new Spot(p, -1, [0.6, 0.265, -1.62], 0, 0), shape([[-0.1, -0.075], [0.1, -0.075], [0.1, 0.07], [-0.1, 0.07]], 0.012), { along: [0, 1], fields: [[0.66, 'red'], [1, 'amber']], stop: [0], ribs: 6 }),
  ),
  exhaust: [0.2, -0.18, -1.74],
  rim: { kind: 'six', color: '#f2f0ea' },
  looks: [
    { name: 'Бело-синяя', paint: 0xf3f0e6, stripe: 0xf3f0e6, second: 0x2470bd, third: 0xf0b01c, front: 0xf3f0e6, rim: '#f2f0ea', number: '14' },
    { name: 'Бело-красная', paint: 0xf3f0e6, stripe: 0xf3f0e6, second: 0xc4231f, third: 0xc4231f, front: 0xf3f0e6, rim: '#f2f0ea', number: '6' },
    {
      name: 'Чёрная', paint: 0x23252a, stripe: 0xf2c61c, second: 0x23252a, third: 0xf2c61c, rim: '#f2c61c', number: '9',
      draw: {
        side(f, c) {
          f.line([[2.2, 0.22], [1.1, 0.24], [0.5, 0.17], [-0.35, 0.26], [-2.2, 0.3]], 6, c.stripe);
          f.line([[0.44, -0.12], [-0.3, -0.12]], 6, c.stripe);
        },
        roof(f, c) {
          twice(f, c.stripe, [[1.62, 0.3], [0.98, 0.46], [0.98, 0.43], [1.62, 0.27]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: -1, apart: 0.34, eye: [0.625, -0.1], hoop: -0.44, engine: true,
    trim: '#4c6f9c', seat: '#25282c', belts: '#2f8a4c', suit: '#2a57a0', helmet: '#f3f0e6', cage: '#dfe2e0',
    wheel: { y: 0.315, z: 0.33, tilt: 0.34, r: 0.165, spokes: [Math.PI / 2, -Math.PI / 2], rim: '#17181a', metal: '#b9bfc2', hub: '#c22a25', mark: '#d0302a' },
    panels: [
      {
        at: [-0.335, 0.415, 0.53], size: [0.42, 0.135], tilt: 0.14, back: '#a9b0b4', face: '#f1efe6', ink: '#16181a', needle: '#d0302a',
        dials: [dial('rpm', 0, 0, 0.061, 10, 2, { red: 8.5 }), dial('speed', 0.128, 0.0, 0.046, 200, 50), dial('still', -0.112, 0.03, 0.03, 4, 2, { rest: 0.5 }), dial('still', -0.112, -0.035, 0.026, 4, 2, { rest: 0.62 }), dial('still', -0.176, 0.03, 0.026, 4, 2, { rest: 0.38 })],
        lamps: [[-0.163, -0.035, 0.013, '#d0302a'], [-0.186, -0.035, 0.013, '#e8a42a'], [0.066, 0.053, 0.012, '#2f9a55'], [0.066, -0.053, 0.012, '#3f7fd0']],
      },
    ],
    gear: { at: [-0.05, -0.04, 0.26], long: 0.3, lean: -0.12, color: '#17191c' },
    brake: { at: [0.03, -0.04, 0.18], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#8f979c', '#2a2d31'];
      return [
        // A flat sheet of aluminium from door to door, bolted on.
        ...board(p, { face: 0.6, high: 0.42, deep: 0.12, hard, soft }),
        block(1.24, 0.16, 0.02, 0, 0.4, 0.565, '#a9b0b4', 0.006),
        ...hood([-0.335, 0.415, 0.53], [0.42, 0.135], soft, 0.1),
        ...[0.55, 0.3, 0.05, -0.08].flatMap((x) => [0.465, 0.335].map((y) => block(0.014, 0.014, 0.01, x, y, 0.552, '#5c6367', 0.004))),
        ...switches(-0.005, 0.445, 0.55, 4, 0.036, ['#d0302a', '#2f9a55', '#e8a42a', '#3f7fd0'], 0.03),
        ...switches(-0.005, 0.375, 0.55, 4, 0.036, ['#23272a'], 0.03),
        ...tripmeter(0.33, 0.43, 0.535, -1, '#23272a'),
        block(0.3, 0.1, 0.02, 0.33, 0.275, 0.565, '#23272a', 0.008),
        tube([-0.34, 0.315, 0.34], [-0.34, 0.24, 0.6], 0.03, '#17191c', 9),
        ...doors(p, 0.25, '#5b7fae'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      bumper(p, 1, { low: -0.24, high: 0.12, out: 0.07, wrap: 0.3, round: 0.1, color: c.front }),
      bumper(p, -1, { low: -0.2, high: 0.18, out: 0.06, wrap: 0.26, round: 0.09, color: c.paint }),
      ...[0.036, 0.012, -0.012, -0.036].map((y) => block(0.8, 0.013, 0.02, 0, 0.212 + y, nose + 0.006, c.paint, 0.003)),
      ...intake(0, 0.075, nose + 0.066, 0.9, 0.045, 0, 1, '#2a3035'),
      // The shelf in front: a tilted board between two plates, with a lip below.
      block(1.5, 0.26, 0.03, 0, 0, 0, c.second, 0.01).rotateX(-0.75).translate(0, -0.1, nose + 0.19),
      block(1.62, 0.025, 0.24, 0, -0.245, nose + 0.2, c.third, 0.008),
      block(0.94, 0.19, 0.12, 0, 0.2, nose + 0.075, c.paint, 0.05),
      ...both((s) => [
        ...podShell(s * 0.12, 0.2, nose + 0.195, 0.098, c.paint),
        ...podShell(s * 0.35, 0.2, nose + 0.195, 0.098, c.paint),
        fin([[nose + 0.33, -0.26], [nose + 0.31, -0.18], [nose + 0.02, 0.1], [nose - 0.06, 0.1], [nose - 0.06, -0.26]], 0.022, s * 0.78, c.paint),
        block(0.05, 0.05, 0.09, s * 0.86, 0.13, nose - 0.13, '#e8842a', 0.012),
        // Mouth of the intake in the front face of the rear box, and the sill box between the wheels.
        block(0.12, 0.34, 0.02, s * 0.865, 0.1, -0.366, '#0a0c0e', 0.004),
        block(0.13, 0.11, 0.98, s * 0.845, -0.2, -0.02, c.paint, 0.03),
        fin([[-1.05, 0.88], [-1.1, 1.12], [-1.2, 1.17], [-1.62, 1.2], [-1.66, 1.02], [-1.5, 0.78], [-1.42, 0.7]], 0.022, s * 0.74, c.second),
        fin([[-1.34, 0.6], [-1.42, 1.08], [-1.54, 1.08], [-1.52, 0.52]], 0.028, s * 0.4, '#1b1e21'),
      ]),
      ...intake(0, 0.265, tail - 0.004, 0.84, 0.1, 0, 3, '#343a3f'),
      wing(1.5, 0.42, 0.05, 0.14, 1.07, -1.42, c.second),
      block(1.48, 0.05, 0.02, 0, 1.125, -1.63, c.second, 0.006),
      ...mirrors(p, c.second),
      block(0.36, 0.09, 0.3, 0, 0.935, 0.08, c.second, 0.03),
      block(0.3, 0.05, 0.02, 0, 0.94, 0.234, '#0c0e10', 0.008),
      tube([-0.3, 0.89, -0.2], [-0.3, 1.2, -0.42], 0.004, DARK, 5),
    ];
  },
};
