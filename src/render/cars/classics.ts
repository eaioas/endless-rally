import { DARK, groove, ribbon } from '../carPaint';
import { barrel, block, curve, fin, smooth, tube, wing } from '../carShell';
import { board, dial, doors, hood, mirror, switches, tripmeter } from './cabin';
import { Spot, egg, gather, roundLamp, shape, smallPane, tailLamp } from './lamps';
import { CHROME, RUBBER, STEEL, apron, both, bumper, door, handle, intake, lips, mirrors, plate, podShell, reach, slats, twice, type Design, type P2 } from './parts';

/** The upper edge of the stripe that climbs from the door to the tail. */
const CLIMB: P2[] = [[0.75, -0.13], [0.3, -0.06], [-0.3, 0.09], [-0.9, 0.27], [-1.4, 0.38], [-2.2, 0.48]];

/**
 * Short wedge with the engine behind the seats: a nose like a blade, round wings that stand above it,
 * a windscreen like a visor, black slats over the engine, two round lamps in a high square tail.
 */
export const wedge: Design = {
  plan: {
    axle: 1.09, track: 0.76, nose: 1.95, tail: -1.79, archR: 0.395, flare: 0.11, swell: 1.4, crown: 0.02,
    wide: smooth([[-1.79, 0.03], [-1.55, 0.085], [-1.09, 0.108], [-0.66, 0.07], [-0.32, 0], [0.52, 0], [0.74, 0.07], [1.09, 0.115], [1.5, 0.075], [1.95, 0]]),
    wings: smooth([[-1.79, 0.0], [-1.4, 0.02], [-1.05, 0.034], [-0.7, 0], [0.72, 0], [0.92, 0.05], [1.12, 0.085], [1.36, 0.066], [1.62, 0.018], [1.8, 0]]),
    top: curve([[-1.79, 0.44], [-1.72, 0.428], [-1.55, 0.405], [-1.2, 0.4], [-0.6, 0.365], [0.6, 0.31], [0.78, 0.3], [1.1, 0.24], [1.5, 0.155], [1.8, 0.078], [1.9, 0.045], [1.95, 0.015]]),
    belt: curve([[-1.79, 0.36], [-1.3, 0.325], [-0.9, 0.31], [-0.4, 0.27], [0.6, 0.235], [1.1, 0.215], [1.5, 0.115], [1.95, -0.03]]),
    half: curve([[-1.79, 0.77], [-1.6, 0.79], [-1.09, 0.788], [-0.3, 0.745], [0.5, 0.748], [1.1, 0.775], [1.55, 0.765], [1.8, 0.735], [1.9, 0.7], [1.95, 0.66]]),
    sill: curve([[-1.79, -0.02], [-1.6, -0.14], [-1.09, -0.25], [1.09, -0.25], [1.55, -0.22], [1.95, -0.15]]),
    cab: {
      front: 0.8, roofFront: 0.16, roofBack: -0.38, back: -1.24,
      roof: curve([[-1.24, 0.41], [-0.44, 0.578], [-0.36, 0.596], [0, 0.614], [0.1, 0.608], [0.18, 0.588], [0.5, 0.443], [0.8, 0.285]]),
      low: curve([[-1.24, 0.54], [-0.4, 0.655], [0.2, 0.69], [0.5, 0.665], [0.8, 0.56]]),
      high: curve([[-1.24, 0.5], [-0.36, 0.505], [0, 0.515], [0.16, 0.505], [0.5, 0.55], [0.8, 0.52]]),
    },
  },
  art: {
    number: '10', door: [0.12, 0.05, 0.135],
    panes: [[0.6, -0.3]],
    side(f, c) {
      // A fan that opens towards the tail: green, a thin line of the paint, red below.
      f.fill(c.second, [...CLIMB, [-2.2, 0.19], [-1.3, 0.12], [-0.6, -0.01], [0.3, -0.115]]);
      f.fill(c.stripe, [[0.5, -0.15], [-0.5, -0.04], [-1.3, 0.085], [-2.2, 0.145], [-2.2, -0.02], [-1.3, -0.04], [-0.4, -0.13]]);
      f.fill(c.second, [[2.2, -0.19], [0.75, -0.19], [0.5, -0.215], [-2.2, -0.215], [-2.2, -0.5], [2.2, -0.5]]);
      // Pillar behind the door.
      f.fill(c.second, [[-0.34, 0.62], [-0.62, 0.62], [-1.0, 0.36], [-0.72, 0.36]]);
      f.fill(c.stripe, [[-0.66, 0.62], [-0.76, 0.62], [-1.12, 0.36], [-1.03, 0.36]]);
    },
    roof(f, c) {
      // Blades of colour that start under the windscreen and run out before the nose.
      f.fill(c.second, [[0.7, 0.24], [1.62, 0.05], [1.62, -0.05], [0.7, -0.24]]);
      twice(f, c.stripe, [[0.7, 0.29], [1.4, 0.13], [0.7, 0.44]]);
      twice(f, c.second, [[0.7, 0.49], [1.16, 0.3], [0.7, 0.56]]);
      f.fill(c.second, [[0.3, 1], [-0.46, 1], [-0.46, -1], [0.3, -1]]);
      twice(f, c.stripe, [[0.3, 0.62], [0.3, 0.42], [-0.46, 0.5], [-0.46, 0.62]]);
      f.fill(c.second, [[-1.3, 1], [-1.62, 1], [-1.62, -1], [-1.3, -1]]);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.1, 2, 0.5);
    },
    own: {
      side(f, belt) {
        groove(f, [[0.66, belt(0.66) + 0.04], [0.56, 0.02], [0.44, -0.19], [-0.3, -0.19], [-0.4, 0.0], [-0.4, belt(-0.4) + 0.06]]);
        groove(f, [[0.7, belt(0.7) + 0.03], [1.88, belt(1.88) + 0.03]], 2);
        // The whole tail lifts up as one piece.
        groove(f, [[-0.46, belt(-0.46) + 0.06], [-0.5, 0.02], [-0.66, -0.05]], 2);
        handle(f, -0.28, 0.215);
        f.fill('#0b0d0f', [[-0.42, 0.33], [-0.62, 0.32], [-0.6, 0.24], [-0.46, 0.22]]);
      },
      top(f) {
        groove(f, [[0.84, 0.58], [1.62, 0.55], [1.78, 0.4], [1.78, -0.4], [1.62, -0.55], [0.84, -0.58]], 2.5);
        for (const s of [1, -1]) slats(f, 1.18, s * 0.33, 0.2, 5);
        // Bare engine under the slats: nobody looks in there.
        f.fill('#0c0e10', [[-1.2, 0.46], [-0.46, 0.45], [-0.46, -0.45], [-1.2, -0.46]]);
        groove(f, [[-1.3, 0.7], [-1.3, -0.7]], 2.5);
      },
      front(f) {
        f.rect('#0b0d0f', -0.56, -0.015, 1.12, 0.12);
      },
      back(f, _c, number) {
        f.rect('#15181b', -0.21, 0.2, 0.42, 0.11);
        f.digits(number, 0, 0.145, 0.07, '#f1efe8');
        groove(f, [[-0.7, 0.05], [0.7, 0.05]], 2);
      },
    },
  },
  lights: (p) => gather(
    roundLamp(0.6, 0.232, 1.592, 0.082, { rim: '#c9d0d3' }),
    ...[0.14, 0.385].map((x) => roundLamp(x, 0.13, 1.915, 0.09, { rim: '#c9d0d3' })),
    tailLamp(new Spot(p, -1, [0.565, 0.255, -1.79], 0, 0), egg(0.088, 0.088), { along: [0, 1], fields: [[0.42, 'amber'], [1, 'red']], stop: [1], ribs: 6 }),
    smallPane(new Spot(p, -1, [0.36, 0.3, -1.79], 0, 0), shape([[-0.055, -0.026], [0.055, -0.026], [0.055, 0.026], [-0.055, 0.026]], 0.008), '#aab2b6', '#f2f4f2'),
  ),
  exhaust: [0.2, -0.17, -1.93],
  rim: { kind: 'five', color: '#e9b22c' },
  looks: [
    { name: 'Бело-зелёная', paint: 0xf4f2ec, stripe: 0xd2282b, second: 0x12573a, third: 0x12573a, rim: '#edb92f', number: '10' },
    {
      name: 'Красно-белая', paint: 0xf4f2ec, stripe: 0xd0282a, second: 0xd0282a, third: 0x26282c, rim: '#e2b04a', number: '5',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, 0.045], [1.5, 0.12], [0.7, 0.16], [-0.4, 0.17], [-2.2, 0.21], [-2.2, 1], [2.2, 1]]);
          f.line([[2.2, 0.015], [1.5, 0.09], [0.7, 0.13], [-0.4, 0.14], [-2.2, 0.18]], 4, c.stripe);
        },
        roof(f, c) {
          f.fill(c.stripe, [[2.2, 1], [-2.2, 1], [-2.2, -1], [2.2, -1]]);
          f.fill(c.paint, [[1.86, 0.5], [0.9, 0.12], [0.9, -0.12], [1.86, -0.5]]);
        },
        ends(f, c, back) {
          if (back) f.rect(c.stripe, -1, 0.7, 2, 0.5);
        },
      },
    },
    {
      name: 'Чёрная с красным', paint: 0x25272b, stripe: 0xd8322a, second: 0xf1efe8, third: 0xf1efe8, front: 0xf1efe8, rim: '#d8322a', number: '4',
      draw: {
        side(f, c) {
          f.fill(c.second, [[2.2, 1], [1.62, 1], [1.2, -0.5], [2.2, -0.5]]);
          f.fill(c.stripe, [[1.62, 1], [1.42, 1], [1.0, -0.5], [1.2, -0.5]]);
          f.fill(c.second, [[-0.3, 0.62], [-0.5, 0.62], [-0.98, 0.3], [-1.2, -0.5], [-1.0, -0.5], [-0.76, 0.3]]);
          f.fill(c.stripe, [[-0.5, 0.62], [-0.64, 0.62], [-1.12, 0.3], [-1.34, -0.5], [-1.2, -0.5], [-0.98, 0.3]]);
        },
        roof(f, c) {
          f.fill(c.second, [[2.2, 1], [1.05, 1], [0.8, 0.5], [0.8, -0.5], [1.05, -1], [2.2, -1]]);
          twice(f, c.stripe, [[1.9, 0.62], [0.8, 0.5], [0.8, 0.3], [1.9, 0.52]]);
          f.fill(c.second, [[0.2, 1], [-0.4, 1], [-0.4, -1], [0.2, -1]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.32, eye: [0.458, -0.11], hoop: -0.44, engine: true,
    trim: '#2c2f33', seat: '#7c2a24', belts: '#d9d6cc', suit: '#1f6a49', helmet: '#f3f1ea', cage: '#3a4045',
    wheel: { y: 0.145, z: 0.37, tilt: 0.46, r: 0.166, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#1b1614', metal: '#b9bfc2', hub: '#17191c', mark: '#e8c62f' },
    panels: [
      {
        // One bright sheet with every dial the car has.
        at: [0.27, 0.222, 0.6], size: [0.56, 0.13], tilt: 0.24, back: '#b4babd', face: '#101214', ink: '#f1efe6', needle: '#ff6a2a',
        dials: [
          dial('speed', 0.142, 0, 0.055, 260, 65), dial('rpm', 0.016, 0, 0.055, 10, 2, { red: 8.5 }),
          dial('still', 0.232, 0.03, 0.027, 4, 2, { rest: 0.48 }), dial('still', 0.232, -0.032, 0.027, 4, 2, { rest: 0.6 }),
          dial('still', -0.078, 0.03, 0.027, 4, 2, { rest: 0.42 }), dial('still', -0.078, -0.032, 0.027, 4, 2, { rest: 0.68 }),
          dial('still', -0.142, 0.03, 0.027, 4, 2, { rest: 0.55 }), dial('still', -0.142, -0.032, 0.027, 4, 2, { rest: 0.36 }),
        ],
        lamps: [[0.078, 0.05, 0.012, '#2f9a55'], [0.078, -0.05, 0.012, '#d0302a'], [-0.205, 0.03, 0.013, '#d0302a'], [-0.24, 0.03, 0.013, '#e8a42a'], [-0.205, -0.03, 0.013, '#2f9a55'], [-0.24, -0.03, 0.013, '#d9d6cc']],
      },
    ],
    gear: { at: [0.02, -0.18, 0.32], long: 0.29, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.06, -0.18, 0.24], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#1d2023', '#25282b'];
      return [
        ...board(p, { face: 0.63, high: 0.29, deep: 0.16, hard, soft }),
        ...hood([0.27, 0.222, 0.6], [0.56, 0.13], soft, 0.08),
        ...switches(0.02, 0.115, 0.6, 8, 0.03, ['#d9d6cc', '#d9d6cc', '#c23a30'], 0.024),
        block(0.3, 0.05, 0.02, 0.02, 0.115, 0.615, '#8d969b', 0.006),
        ...tripmeter(-0.32, 0.262, 0.655, 1),
        block(0.36, 0.08, 0.02, -0.3, 0.13, 0.63, '#8d969b', 0.008),
        tube([0.32, 0.145, 0.38], [0.32, 0.06, 0.64], 0.028, '#17191c', 9),
        ...doors(p, 0.2, '#33373b'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail, cab } = p;
    return [
      // A blade above, the dark mouth under it, a chin that carries the colour again.
      apron(p, 1, { wrap: 0.42, round: 0.24, color: c.front }, [[-0.05, 0.03], [0.02, 0.02], [0.055, -0.005], [0.05, -0.035], [-0.03, -0.05]]),
      apron(p, 1, { wrap: 0.42, round: 0.24, color: '#0c0e10' }, [[-0.02, -0.03], [0.02, -0.04], [0.02, -0.19], [-0.02, -0.2]]),
      apron(p, 1, { wrap: 0.42, round: 0.24, color: c.third }, [[-0.02, -0.17], [0.03, -0.172], [0.042, -0.2], [0.05, -0.262], [0.03, -0.285], [-0.05, -0.29]]),
      ...[-0.075, -0.105, -0.135].map((y) => block(1.0, 0.006, 0.01, 0, y, nose + 0.024, '#4a5358', 0.002)),
      ...both((s) => [
        // Lamps that have come up out of the nose.
        block(0.225, 0.2, 0.3, s * 0.6, 0.2, 1.42, c.front, 0.045),
        block(0.2, 0.185, 0.02, s * 0.6, 0.23, 1.572, '#101316', 0.006),
        ...podShell(s * 0.14, 0.13, 1.893, 0.09, '#2a2f33'),
        ...podShell(s * 0.385, 0.13, 1.893, 0.09, '#2a2f33'),
        block(0.13, 0.04, 0.03, s * 0.6, -0.09, nose - 0.03, '#e8842a', 0.01),
        // Dark cups around the round tail lamps, open tail below.
        barrel(0.112, 0.02, s * 0.565, 0.255, tail + 0.004, '#0f1214'),
        fin([[-1.36, 0.42], [-1.62, 0.47], [-1.88, 0.545], [-1.9, 0.5], [-1.8, 0.38], [-1.5, 0.36]], 0.05, s * 0.755, c.paint),
        block(0.05, 0.07, 1.1, s * 0.76, -0.235, 0, c.third, 0.02),
      ]),
      ...intake(0, -0.02, tail - 0.006, 1.2, 0.15, 0, 3, '#343a3f'),
      block(1.3, 0.06, 0.06, 0, -0.13, tail - 0.01, '#1b1f22', 0.02),
      barrel(0.05, 0.2, -0.2, -0.17, tail - 0.04, STEEL),
      barrel(0.038, 0.02, -0.2, -0.17, tail - 0.14, '#0a0b0c'),
      // Slats step down from the roof to the tail.
      ...Array.from({ length: 7 }, (_, i) => {
        const z = -0.52 - i * 0.105;
        return block(1.78 * cab.high(z), 0.014, 0.085, 0, 0, 0, '#17191c', 0.004).rotateX(0.02).translate(0, cab.roof(z) + 0.028, z);
      }),
      // A thin hoop on the roof and a lip on the tail.
      wing(1.02, 0.13, 0.016, 0.1, 0.655, -0.4, c.stripe),
      ...both((s) => [block(0.016, 0.07, 0.1, s * 0.47, 0.622, -0.37, c.stripe, 0.004)]),
      wing(1.52, 0.17, 0.02, 0.24, 0.5, -1.82, c.paint),
      ...mirrors(p, RUBBER),
      block(0.2, 0.05, 0.05, 0, 0.605, 0.06, '#1b1f22', 0.01),
      tube([-0.2, 0.6, -0.2], [-0.2, 0.9, -0.36], 0.004, DARK, 5),
    ];
  },
};

/** The smile of a small car: outline of its grille, left half from the top down. */
const SMILE: P2[] = [[0.3, 0.148], [0.385, 0.135], [0.42, 0.1], [0.405, 0.02], [0.34, -0.052]];

/**
 * Tiny upright box on tiny wheels: round lamps in round wings, a wide smiling grille with chrome bars,
 * a roof in a colour of its own, seams standing out at all corners. The wheel is on the right.
 */
export const shoebox: Design = {
  plan: {
    axle: 1.018, track: 0.62, nose: 1.5, tail: -1.53, archR: 0.335, flare: 0.032, swell: 1.3, crown: 0.03,
    wheel: { r: 0.275, w: 0.175 },
    wings: smooth([[0.66, 0], [0.95, 0.018], [1.22, 0.04], [1.4, 0.052], [1.48, 0.045], [1.5, 0.035]]),
    top: smooth([[-1.53, 0.24], [-1.505, 0.32], [-1.45, 0.385], [-1.32, 0.42], [0, 0.42], [0.6, 0.42], [0.8, 0.405], [1.1, 0.38], [1.3, 0.342], [1.41, 0.292], [1.475, 0.23], [1.5, 0.185]]),
    belt: smooth([[-1.53, 0.17], [-1.46, 0.29], [-1.3, 0.35], [0, 0.362], [0.6, 0.355], [1.05, 0.315], [1.3, 0.255], [1.45, 0.17], [1.5, 0.12]]),
    half: smooth([[-1.53, 0.585], [-1.5, 0.63], [-1.4, 0.668], [-1.1, 0.688], [0, 0.692], [1.0, 0.69], [1.25, 0.677], [1.4, 0.645], [1.47, 0.605], [1.5, 0.565]]),
    sill: curve([[-1.53, -0.06], [-1.36, -0.16], [-1.018, -0.24], [1.018, -0.24], [1.32, -0.18], [1.5, -0.11]]),
    cab: {
      front: 0.64, roofFront: 0.35, roofBack: -1.18, back: -1.42,
      roof: smooth([[-1.42, 0.4], [-1.32, 0.6], [-1.235, 0.76], [-1.14, 0.822], [-0.95, 0.846], [-0.4, 0.866], [0.2, 0.856], [0.33, 0.83], [0.4, 0.77], [0.64, 0.4]]),
      low: curve([[-1.42, 0.58], [-1.15, 0.632], [0.2, 0.64], [0.64, 0.6]]),
      high: curve([[-1.42, 0.545], [-1.17, 0.525], [-0.4, 0.54], [0.3, 0.527], [0.64, 0.56]]),
    },
  },
  art: {
    number: '37', door: [0.1, 0.09, 0.145],
    panes: [[0.52, -0.27], [-0.36, -1.1]],
    side(f, c) {
      f.fill(c.second, [[0.42, 0.81], [-1.12, 0.8], [-1.24, 0.755], [-1.6, 1], [0.7, 1]]);
    },
    roof(f, c) {
      f.fill(c.second, [[0.37, 1], [-1.2, 1], [-1.2, -1], [0.37, -1]]);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.5, -0.3, -0.17);
        handle(f, -0.2, 0.25);
        // Hinges on the outside, and the seam that stands out from the windscreen down to the wheel.
        for (const y of [0.2, -0.02]) f.rect('rgba(10,14,18,0.55)', 0.5, y + 0.02, 0.075, 0.04);
        f.line([[0.62, 0.43], [0.63, 0.2], [0.685, 0.07]], 4, 'rgba(255,255,255,0.3)');
        groove(f, [[0.61, 0.43], [0.62, 0.2], [0.675, 0.07]], 2.5);
        f.line([[-1.27, 0.43], [-1.33, 0.2], [-1.335, 0.06]], 4, 'rgba(255,255,255,0.3)');
        groove(f, [[-1.28, 0.43], [-1.34, 0.2], [-1.345, 0.06]], 2.5);
        // Gutter under the roof, a bright line along the sill.
        f.line([[0.4, 0.8], [0.2, 0.822], [-1.12, 0.805], [-1.24, 0.75]], 4, '#cfd6d9');
        f.line([[0.68, -0.205], [-0.68, -0.205]], 5, '#cfd6d9');
      },
      top(f) {
        groove(f, [[0.74, 0.46], [1.2, 0.44], [1.42, 0.36], [1.42, -0.36], [1.2, -0.44], [0.74, -0.46], [0.74, 0.46]], 2.5);
        f.rect('#0e1114', 0.66, 0.3, 0.035, 0.6);
        // Two straps hold the bonnet.
        for (const s of [1, -1]) f.rect('#3b2a1e', 1.3, s * 0.3 + 0.014, 0.17, 0.028);
      },
      front() {},
      back(f, _c, number) {
        groove(f, [[-0.4, 0.3], [-0.42, 0.0], [-0.36, -0.05], [0.36, -0.05], [0.42, 0.0], [0.4, 0.3]], 2.5);
        f.rect('#15181b', -0.23, 0.17, 0.46, 0.115);
        f.digits(number, 0, 0.112, 0.075, '#f1efe8');
        f.rect('#cfd6d9', -0.06, 0.215, 0.12, 0.025);
      },
    },
  },
  lights: (p) => gather(
    roundLamp(0.487, 0.135, 1.503, 0.088),
    roundLamp(0.14, 0.03, 1.612, 0.074),
    roundLamp(0.335, 0.03, 1.606, 0.074),
    smallPane(new Spot(p, 1, [0.52, -0.02, 1.5], 0.35, 0), egg(0.034, 0.034, 0, 0, 18), '#f3a33a', '#b8560f'),
    tailLamp(new Spot(p, -1, [0.555, 0.135, -1.53], 0.5, 0.12), egg(0.044, 0.082, 0, 0.08), { along: [0, 1], fields: [[0.62, 'red'], [1, 'amber']], stop: [0], ribs: 6 }),
  ),
  exhaust: [0.12, -0.2, -1.64],
  hood: [0.68, 0.6],
  rim: { kind: 'spokes', color: '#d3d8da' },
  looks: [
    { name: 'Красная с белой крышей', paint: 0xb81f25, stripe: 0x1b1e21, second: 0xf3efe2, third: 0xf3efe2, rim: '#d6dadb', number: '37' },
    {
      name: 'Зелёная с полосами', paint: 0x24603f, stripe: 0x1b1e21, second: 0xf3efe2, third: 0xf3efe2, rim: '#e6e3d8', number: '18',
      draw: {
        roof(f, c) {
          f.fill(c.second, [[0.37, 1], [-1.2, 1], [-1.2, -1], [0.37, -1]]);
          twice(f, c.second, [[1.5, 0.27], [0.72, 0.32], [0.72, 0.19], [1.5, 0.16]]);
        },
      },
    },
    {
      name: 'Жёлтая с чёрным', paint: 0xe9ab1f, stripe: 0x1b1e21, second: 0x202327, third: 0x202327, rim: '#2b2e32', number: '7',
      draw: {
        side(f, c) {
          f.fill(c.second, [[0.42, 0.81], [-1.12, 0.8], [-1.24, 0.755], [-1.6, 1], [0.7, 1]]);
          f.fill(c.second, [[1.6, -0.04], [-1.6, -0.04], [-1.6, -0.1], [1.6, -0.1]]);
          f.line([[1.6, -0.005], [-1.6, -0.005]], 4, c.second);
        },
        roof(f, c) {
          f.fill(c.second, [[0.37, 1], [-1.2, 1], [-1.2, -1], [0.37, -1]]);
          f.fill(c.second, [[1.5, 0.36], [0.72, 0.45], [0.72, -0.45], [1.5, -0.36]]);
        },
      },
    },
  ],
  cabin: {
    side: -1, apart: 0.29, eye: [0.615, -0.18], hoop: -0.5,
    trim: '#33373b', seat: '#8f2420', belts: '#23272b', suit: '#dcd8ca', helmet: '#f3efe2', cage: '#dfe2e0',
    wheel: { y: 0.345, z: 0.2, tilt: 0.62, r: 0.182, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#3a241a', metal: '#c3c9cc', hub: '#17191c' },
    panels: [
      {
        // The one big clock stands in the middle of the car, between two small ones.
        at: [0, 0.405, 0.462], size: [0.33, 0.17], tilt: 0.1, back: '#1c1f22', face: '#101214', ink: '#f1efe6', needle: '#f1efe6',
        dials: [dial('speed', 0, 0, 0.074, 200, 40), dial('still', 0.12, 0, 0.035, 4, 2, { rest: 0.52 }), dial('still', -0.12, 0, 0.035, 4, 2, { rest: 0.44 })],
      },
      {
        at: [-0.265, 0.428, 0.43], size: [0.125, 0.125], tilt: 0.12, back: '#1c1f22', face: '#101214', ink: '#f1efe6', needle: '#ff6a2a',
        dials: [dial('rpm', 0, 0, 0.053, 8, 2, { red: 7 })],
      },
    ],
    gear: { at: [0.0, -0.05, 0.16], long: 0.34, lean: -0.2, color: '#17191c' },
    brake: { at: [0.05, -0.08, 0.02], long: 0.26, lean: -0.2, color: '#17191c' },
    fit(p) {
      const [hard, soft] = ['#7e1f1f', '#26292d'];
      return [
        // A narrow rail under the screen; below it nothing but an open shelf from door to door.
        ...board(p, { face: 0.47, high: 0.43, deep: 0.06, hard, soft }),
        block(1.12, 0.025, 0.2, 0, 0.27, 0.5, '#2c3034', 0.008),
        block(1.12, 0.05, 0.02, 0, 0.29, 0.405, hard, 0.008),
        block(0.38, 0.2, 0.08, 0, 0.4, 0.51, '#1c1f22', 0.03),
        ...hood([0, 0.405, 0.462], [0.33, 0.17], '#17191c', 0.05),
        ...hood([-0.265, 0.428, 0.43], [0.125, 0.125], '#17191c', 0.06),
        // Toggles stand in a row under the clock.
        block(0.22, 0.05, 0.02, 0, 0.235, 0.42, '#b9bfc2', 0.006),
        ...switches(0, 0.235, 0.4, 6, 0.032, ['#17191c'], 0.032),
        ...tripmeter(0.3, 0.43, 0.45, -1, '#22262a'),
        block(0.2, 0.06, 0.1, 0.32, 0.31, 0.5, '#c9c2ae', 0.01),
        tube([-0.29, 0.345, 0.21], [-0.27, 0.12, 0.42], 0.022, '#17191c', 9),
        ...doors(p, 0.1, hard),
        mirror(p, 0.0),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      // Grille: dark, in a chrome frame, with bars that follow its outline.
      plate(SMILE.map(([x, y]): P2 => [x + 0.016, y + (y > 0.05 ? 0.014 : -0.014)]), nose - 0.012, 0.012, CHROME),
      plate(SMILE, nose + 0.001, 0.008, '#0c0e10'),
      ...[0.128, 0.102, 0.076, 0.05, 0.024, -0.002, -0.028].map((y) => block(2 * reach(SMILE, y) - 0.02, 0.011, 0.012, 0, y, nose + 0.018, CHROME, 0.003)),
      // Thin bumpers with uprights, and a bar for the lamps.
      bumper(p, 1, { low: -0.155, high: -0.095, out: 0.055, wrap: 0.2, round: 0.14, color: CHROME }),
      bumper(p, -1, { low: -0.155, high: -0.095, out: 0.055, wrap: 0.2, round: 0.14, color: CHROME }),
      bumper(p, 1, { low: -0.215, high: -0.15, out: 0.012, wrap: 0.18, round: 0.12, color: c.paint }),
      bumper(p, -1, { low: -0.215, high: -0.15, out: 0.012, wrap: 0.18, round: 0.12, color: c.paint }),
      tube([-0.4, -0.055, nose + 0.05], [0.4, -0.055, nose + 0.05], 0.01, STEEL),
      ...both((s) => [
        barrel(0.108, 0.1, s * 0.487, 0.135, nose - 0.056, c.paint, 0.1),
        ...podShell(s * 0.14, 0.03, 1.594, 0.074, '#c9d0d3'),
        ...podShell(s * 0.335, 0.03, 1.588, 0.074, '#c9d0d3'),
        block(0.03, 0.11, 0.035, s * 0.43, -0.12, nose + 0.05, CHROME, 0.012),
        block(0.03, 0.11, 0.035, s * 0.4, -0.12, tail - 0.05, CHROME, 0.012),
        // Fuel caps on both rear shoulders, a bright hinge line on the screen.
        barrel(0.038, 0.03, 0, 0, 0, CHROME).rotateY(s * 0.9).translate(s * 0.655, 0.285, -1.44),
        tube([s * 0.615, 0.42, 0.63], [s * 0.535, 0.83, 0.36], 0.008, CHROME, 5),
        // Small round mirrors far out on the wings.
        tube([s * 0.6, 0.37, 0.8], [s * 0.64, 0.45, 0.78], 0.006, CHROME, 5),
        barrel(0.045, 0.03, s * 0.645, 0.47, 0.775, CHROME, 0.03),
      ]),
      ...lips(p, 0.014, '#1b1e21'),
      // A lamp on the roof that turns by hand.
      barrel(0.05, 0.08, 0, 0.93, 0.2, CHROME, 0.058),
      barrel(0.05, 0.012, 0, 0.93, 0.245, '#e6ebe9'),
      tube([0, 0.86, 0.2], [0, 0.9, 0.2], 0.01, CHROME, 5),
      tube([-0.42, 0.42, 0.72], [-0.46, 0.95, 0.5], 0.003, DARK, 5),
      block(0.1, 0.03, 0.03, 0, 0.29, nose - 0.1, CHROME, 0.01),
    ];
  },
};

/**
 * Plain three-box saloon with two doors: a straight shoulder from lamp to lamp, a black grille with round lamps in its ends,
 * four big ones on a bar in front, arches blown out over wide wheels, a black lip on the boot. The wheel is on the right.
 */
export const saloon: Design = {
  plan: {
    axle: 1.203, track: 0.75, nose: 1.92, tail: -2.0, archR: 0.395, flare: 0.112, swell: 1.32, crown: 0.01,
    top: curve([[-2.0, 0.34], [-1.965, 0.405], [-1.42, 0.425], [0.62, 0.402], [0.74, 0.396], [1.3, 0.362], [1.78, 0.312], [1.885, 0.29], [1.92, 0.24]]),
    bulge: smooth([[0.78, 0], [0.95, 0.012], [1.7, 0.012], [1.86, 0]]),
    belt: curve([[-2.0, 0.3], [-1, 0.345], [0.62, 0.33], [1.3, 0.3], [1.92, 0.2]]),
    half: curve([[-2.0, 0.705], [-1.92, 0.745], [-1.0, 0.768], [0.6, 0.768], [1.3, 0.763], [1.84, 0.74], [1.9, 0.72], [1.92, 0.7]]),
    sill: curve([[-2.0, -0.06], [-1.75, -0.16], [-1.203, -0.25], [1.203, -0.25], [1.7, -0.2], [1.92, -0.13]]),
    cab: {
      front: 0.7, roofFront: 0.13, roofBack: -0.93, back: -1.5,
      roof: curve([[-1.5, 0.4], [-1.02, 0.728], [-0.91, 0.765], [-0.4, 0.8], [0.05, 0.792], [0.15, 0.764], [0.7, 0.385]]),
      low: curve([[-1.5, 0.61], [-0.95, 0.69], [0.1, 0.7], [0.7, 0.652]]),
      high: curve([[-1.5, 0.565], [-0.92, 0.54], [-0.4, 0.555], [0.13, 0.545], [0.7, 0.6]]),
    },
  },
  art: {
    number: '2', door: [0.1, 0.1, 0.14],
    panes: [[0.54, -0.37], [-0.46, -1.04]],
    side(f, c) {
      // A broad stripe along the foot of the doors with a thin one above it.
      f.fill(c.stripe, [[2.2, 0.075], [-2.2, 0.125], [-2.2, 0.03], [2.2, -0.02]]);
      f.fill(c.second, [[2.2, 0.11], [-2.2, 0.16], [-2.2, 0.142], [2.2, 0.092]]);
      f.fill(c.second, [[-0.62, 0.86], [-0.76, 0.86], [-1.2, 0.36], [-1.06, 0.36]]);
      f.fill(c.stripe, [[-0.8, 0.86], [-1.0, 0.86], [-1.44, 0.36], [-1.24, 0.36]]);
    },
    roof(f, c) {
      f.rect(c.stripe, -2.2, 0.4, 4.4, 0.17);
      f.rect(c.second, -2.2, 0.2, 4.4, 0.035);
      f.rect(c.stripe, -2.2, -0.23, 4.4, 0.17);
      f.rect(c.second, -2.2, -0.165, 4.4, 0.035);
    },
    ends() {},
    own: {
      side(f, belt) {
        door(f, belt, 0.6, -0.4);
        groove(f, [[0.66, belt(0.66) + 0.045], [1.86, belt(1.86) + 0.05]], 2);
        groove(f, [[-1.4, belt(-1.4) + 0.05], [-1.94, belt(-1.94) + 0.06]], 2);
        handle(f, -0.29, 0.265);
        // The crease of the shoulder.
        f.line([[1.9, 0.225], [0.7, 0.285], [-1.0, 0.3], [-1.95, 0.265]], 3, 'rgba(10,14,18,0.3)');
        // Air leaves the cabin through the pillar.
        for (let i = 0; i < 4; i++) f.line([[-1.13 - i * 0.03, 0.5], [-1.15 - i * 0.03, 0.56 - i * 0.012]], 5, '#0d1013');
        f.rect('#f08a24', 1.72, 0.2, 0.06, 0.03);
      },
      top(f) {
        groove(f, [[1.88, 0.68], [0.78, 0.7]], 2.5);
        groove(f, [[1.88, -0.68], [0.78, -0.7]], 2.5);
        groove(f, [[0.76, 0.7], [0.76, -0.7]], 3);
        slats(f, 0.83, 0, 0.8, 1);
        groove(f, [[-1.56, 0.62], [-1.93, 0.62], [-1.93, -0.62], [-1.56, -0.62], [-1.56, 0.62]], 2.5);
        // Pins that keep the bonnet shut.
        for (const s of [1, -1]) f.disc('#cfd6d9', 1.7, s * 0.52, 0.02);
      },
      front(f) {
        f.rect('#0b0d0f', -0.7, 0.245, 1.4, 0.19);
      },
      back(f, _c, number) {
        groove(f, [[-0.6, 0.335], [0.6, 0.335]], 2.5);
        f.rect('#f7c92b', -0.21, 0.27, 0.42, 0.105);
        f.digits(number, 0, 0.217, 0.07, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    roundLamp(0.575, 0.15, 1.938, 0.084),
    ...[[0.27, 0.165, 2.1], [0.4, -0.055, 2.135]].map(([x, y, z]) => roundLamp(x, y, z, 0.096, { rim: '#2a2f33' })),
    tailLamp(new Spot(p, -1, [0.505, 0.215, -2.0], 0, 0), shape([[-0.165, -0.062], [0.165, -0.062], [0.165, 0.062], [-0.165, 0.062]], 0.012), { fields: [[0.24, 'clear'], [0.7, 'red'], [1, 'amber']], stop: [1], ribs: 6 }),
  ),
  exhaust: [0.42, -0.2, -2.12],
  rim: { kind: 'spokes', color: '#d8b25c' },
  looks: [
    { name: 'Белая с синими полосами', paint: 0xf4f2ec, stripe: 0x1f3f94, second: 0x5fa8dc, third: 0x1b1e21, rim: '#d9b45e', number: '2' },
    {
      name: 'Красная с чёрным', paint: 0xc3231f, stripe: 0x1f2226, second: 0xf1efe8, third: 0x1b1e21, rim: '#d5dadc', number: '9',
      draw: {
        side(f, c) {
          // A black wave that rises over the rear wheel.
          const wave: P2[] = [[2.2, 0.0], [1.4, 0.03], [0.6, 0.02], [-0.2, 0.06], [-0.9, 0.17], [-1.5, 0.23], [-2.2, 0.25]];
          f.fill(c.stripe, [...wave, [-2.2, -0.5], [2.2, -0.5]]);
          f.fill(c.second, ribbon(wave, 0.018, 0.022));
        },
        roof(f, c) {
          f.fill(c.stripe, [[1.9, 0.5], [0.72, 0.28], [0.72, -0.28], [1.9, -0.5]]);
          twice(f, c.second, [[1.9, 0.54], [0.72, 0.32], [0.72, 0.28], [1.9, 0.5]]);
        },
      },
    },
    {
      name: 'Жёлтая с белым', paint: 0xf3f0e6, stripe: 0xf0a31c, second: 0x1f6d43, third: 0x1b1e21, front: 0xf3f0e6, rim: '#e9e7e0', number: '11',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, 1], [1.02, 1], [0.72, 0.4], [0.5, -0.5], [2.2, -0.5]]);
          f.fill(c.second, [[1.02, 1], [0.96, 1], [0.66, 0.4], [0.44, -0.5], [0.5, -0.5], [0.72, 0.4]]);
          f.fill(c.stripe, [[-0.9, 0.3], [-2.2, 0.3], [-2.2, 0.04], [-1.0, 0.04]]);
        },
        roof(f, c) {
          f.fill(c.stripe, [[2.2, 1], [0.7, 1], [0.7, -1], [2.2, -1]]);
          f.disc(c.paint, 1.34, 0, 0.25);
          f.fill(c.stripe, [[-1.5, 1], [-2.2, 1], [-2.2, -1], [-1.5, -1]]);
        },
        ends(f, c, back) {
          if (back) f.rect(c.stripe, -1, 0.6, 2, 0.4);
        },
      },
    },
  ],
  cabin: {
    side: -1, apart: 0.345, eye: [0.56, -0.34], hoop: -0.68,
    trim: '#d9d8d0', seat: '#22355e', belts: '#c22a25', suit: '#24407e', helmet: '#f1efe8', cage: '#e8e7e0',
    wheel: { y: 0.262, z: 0.08, tilt: 0.38, r: 0.172, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#17181a', metal: '#1c1f22', hub: '#5fa8dc', mark: '#f1efe8' },
    panels: [
      {
        at: [-0.345, 0.362, 0.29], size: [0.42, 0.135], tilt: 0.16, back: '#17191c', face: '#0c0e10', ink: '#eef0ea', needle: '#ff5a2a',
        dials: [dial('rpm', 0.066, 0, 0.057, 10, 2, { red: 8.8 }), dial('speed', -0.066, 0, 0.057, 220, 55), dial('still', 0.165, 0.028, 0.027, 4, 2, { rest: 0.5 }), dial('still', 0.165, -0.034, 0.027, 4, 2, { rest: 0.62 }), dial('still', -0.165, 0.028, 0.027, 4, 2, { rest: 0.44 }), dial('still', -0.165, -0.034, 0.027, 4, 2, { rest: 0.57 })],
      },
      {
        at: [0, 0.34, 0.292], size: [0.2, 0.12], tilt: 0.16, back: '#b4babd', face: '#0c0e10', ink: '#eef0ea', needle: '#ff5a2a',
        dials: [],
        // Fuses in the open, so that they can be changed on the move.
        lamps: Array.from({ length: 12 }, (_, i): [number, number, number, string] => [0.078 - (i % 6) * 0.031, i < 6 ? 0.024 : -0.024, 0.015, ['#d9d6cc', '#d0302a', '#3f7fd0', '#e8a42a', '#d9d6cc', '#2f9a55'][(i * 5) % 6]]),
      },
    ],
    gear: { at: [-0.03, -0.06, 0.0], long: 0.33, lean: -0.14, color: '#f1efe8' },
    brake: { at: [0.05, -0.06, -0.08], long: 0.29, lean: 0.1, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#1f2225', '#191b1e'];
      return [
        ...board(p, { face: 0.31, high: 0.372, deep: 0.17, hard, soft }),
        ...hood([-0.345, 0.362, 0.29], [0.42, 0.135], soft, 0.11),
        block(0.24, 0.15, 0.05, 0, 0.34, 0.33, hard, 0.01),
        ...switches(0, 0.245, 0.288, 6, 0.034, ['#d9d6cc', '#c23a30'], 0.028),
        ...tripmeter(0.36, 0.395, 0.34, -1, '#1e2225'),
        block(0.4, 0.1, 0.02, 0.36, 0.265, 0.302, '#b4babd', 0.008),
        ...[0.24, 0.36, 0.48].map((x) => block(0.05, 0.05, 0.012, x, 0.265, 0.29, '#23272a', 0.02)),
        tube([-0.345, 0.262, 0.09], [-0.345, 0.2, 0.36], 0.03, '#17191c', 9),
        // Painted metal all around: nothing in here that weighs.
        ...doors(p, 0.05, '#dddcd4'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      // Deep white chin, its lip turned forward.
      apron(p, 1, { wrap: 0.36, round: 0.12, color: c.front }, [[-0.03, 0.02], [0.02, 0.018], [0.045, -0.01], [0.075, -0.2], [0.13, -0.275], [0.125, -0.295], [-0.05, -0.3]]),
      bumper(p, -1, { low: -0.2, high: 0.06, out: 0.03, wrap: 0.3, round: 0.1, color: c.back }),
      // Grille from lamp to lamp: a dark box with fine bars.
      block(1.36, 0.17, 0.02, 0, 0.15, nose + 0.004, '#0c0e10', 0.006),
      ...[-0.06, -0.036, -0.012, 0.012, 0.036, 0.06].map((y) => block(0.94, 0.006, 0.012, 0, 0.15 + y, nose + 0.018, '#4d575d', 0.002)),
      ...both((s) => [
        // Corner bumpers, with the indicators under the front ones.
        block(0.3, 0.075, 0.09, s * 0.61, 0.032, nose + 0.03, '#17191c', 0.022),
        block(0.09, 0.075, 0.34, s * 0.735, 0.032, nose - 0.13, '#17191c', 0.022),
        block(0.17, 0.05, 0.03, s * 0.6, -0.048, nose + 0.05, '#e8842a', 0.01),
        block(0.32, 0.075, 0.09, s * 0.61, 0.075, tail - 0.03, '#17191c', 0.022),
        block(0.09, 0.075, 0.34, s * 0.735, 0.075, tail + 0.13, '#17191c', 0.022),
        ...podShell(s * 0.27, 0.165, nose + 0.158, 0.096),
        ...podShell(s * 0.4, -0.055, nose + 0.193, 0.096),
        // Buttons that hold the arches on.
        block(0.05, 0.06, 1.5, s * 0.77, -0.245, 0, c.paint, 0.02),
      ]),
      ...lips(p, 0.012, c.paint),
      tube([-0.5, 0.055, nose + 0.1], [0.5, 0.055, nose + 0.1], 0.014, '#1b1f22'),
      ...intake(0, -0.12, nose + 0.062, 0.5, 0.07, 0, 2, '#2a3035'),
      // Black lip along the edge of the boot.
      block(1.14, 0.04, 0.12, 0, 0, 0, '#17191c', 0.014).rotateX(0.22).translate(0, 0.41, -1.94),
      ...mirrors(p, '#17191c'),
      block(0.34, 0.05, 0.22, 0, 0.82, -0.1, c.paint, 0.02),
      block(0.28, 0.03, 0.02, 0, 0.824, 0.012, '#0c0e10', 0.006),
      tube([-0.3, 0.8, -0.45], [-0.3, 1.12, -0.64], 0.004, DARK, 5),
      block(0.36, 0.1, 0.012, 0, -0.03, nose + 0.072, '#f4f2ea', 0.004),
    ];
  },
};
