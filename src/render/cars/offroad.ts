import { DARK, groove, ribbon } from '../carPaint';
import { barrel, block, curve, fin, smooth, tube, wing } from '../carShell';
import { board, dial, doors, hood, mirror, switches, tripmeter } from './cabin';
import { Spot, gather, glassLamp, roundLamp, shape, smallPane, tailLamp } from './lamps';
import { CHROME, RUBBER, STEEL, apron, both, bumper, door, handle, intake, lips, mirrors, podShell, slats, twice, type Design, type P2 } from './parts';

/**
 * A saloon drawn with a ruler: four doors, large square lamps with the indicators in their outer ends,
 * a flat grille, blown-out arches, a board that wraps around the end of the boot.
 */
export const brick: Design = {
  plan: {
    axle: 1.212, track: 0.75, nose: 1.87, tail: -2.13, archR: 0.395, flare: 0.114, swell: 1.24, crown: 0.01,
    top: curve([[-2.13, 0.37], [-2.1, 0.418], [-1.48, 0.43], [0.6, 0.412], [0.72, 0.405], [1.3, 0.376], [1.76, 0.342], [1.84, 0.326], [1.87, 0.285]]),
    belt: curve([[-2.13, 0.315], [-1, 0.35], [0.62, 0.34], [1.3, 0.316], [1.87, 0.24]]),
    half: curve([[-2.13, 0.715], [-2.06, 0.75], [-1.0, 0.768], [0.6, 0.768], [1.3, 0.763], [1.8, 0.748], [1.86, 0.728], [1.87, 0.715]]),
    sill: curve([[-2.13, -0.06], [-1.75, -0.16], [-1.212, -0.25], [1.212, -0.25], [1.65, -0.2], [1.87, -0.13]]),
    cab: {
      front: 0.68, roofFront: 0.2, roofBack: -0.98, back: -1.5,
      roof: curve([[-1.5, 0.405], [-1.09, 0.745], [-0.97, 0.788], [-0.4, 0.816], [0.1, 0.808], [0.22, 0.778], [0.68, 0.393]]),
      low: curve([[-1.5, 0.625], [-1.0, 0.7], [0.15, 0.706], [0.68, 0.662]]),
      high: curve([[-1.5, 0.58], [-0.98, 0.566], [-0.4, 0.58], [0.2, 0.568], [0.68, 0.612]]),
    },
  },
  art: {
    number: '8', door: [0.16, 0.1, 0.135],
    panes: [[0.52, -0.2], [-0.27, -0.76], [-0.82, -1.06]],
    side(f, c) {
      // A white band along the shoulder that opens out over the rear wing.
      f.fill(c.stripe, [[2.2, 0.235], [0.5, 0.245], [-0.8, 0.26], [-2.2, 0.35], [-2.2, 0.03], [-1.5, 0.08], [-0.6, 0.14], [0.6, 0.165], [2.2, 0.175]]);
      f.fill(c.second, [[2.2, 0.15], [0.6, 0.14], [-0.6, 0.115], [-1.5, 0.055], [-2.2, 0.005], [-2.2, -0.03], [-1.5, 0.02], [-0.6, 0.08], [0.6, 0.11], [2.2, 0.125]]);
    },
    roof(f, c) {
      f.fill(c.stripe, [[2.2, 0.3], [0.72, 0.2], [0.72, -0.2], [2.2, -0.3]]);
      f.fill(c.stripe, [[0.23, 1], [-1.0, 1], [-1.0, -1], [0.23, -1]]);
      twice(f, c.second, [[2.2, 0.36], [0.72, 0.26], [0.72, 0.225], [2.2, 0.325]]);
    },
    ends(f, c, back) {
      if (!back) return;
      f.rect(c.stripe, -1, 0.35, 2, 0.31);
      f.rect(c.second, -1, 0.01, 2, 0.036);
    },
    own: {
      side(f, belt) {
        const seam = (z: number, to: number, foot: number): P2[] => [[z + 0.03, belt(z) + 0.09], [z + 0.03, 0.1], [z, foot], [to, foot]];
        groove(f, [...seam(0.6, -0.235, -0.19), [-0.235, belt(-0.235) + 0.09]]);
        groove(f, [[-0.235, -0.19], [-0.78, -0.19], [-0.83, -0.02], [-0.98, 0.17], [-1.0, belt(-1.0) + 0.08]]);
        groove(f, [[0.64, belt(0.64) + 0.04], [1.84, belt(1.84) + 0.055]], 2);
        groove(f, [[-1.42, belt(-1.42) + 0.05], [-2.06, belt(-2.06) + 0.065]], 2);
        for (const z of [-0.13, -0.86]) handle(f, z, 0.285);
        // One straight crease from lamp to lamp, a moulding below it.
        f.line([[1.84, 0.275], [0.7, 0.305], [-1.0, 0.31], [-2.08, 0.285]], 3, 'rgba(10,14,18,0.3)');
        f.line([[0.76, -0.01], [-0.78, -0.01]], 4, 'rgba(10,14,18,0.45)');
        // Black slots in the rear pillar.
        for (let i = 0; i < 4; i++) f.line([[-1.15 - i * 0.012, 0.62 - i * 0.045], [-1.22 - i * 0.02, 0.62 - i * 0.045]], 6, '#0d1013');
        f.rect('#f08a24', 1.66, 0.255, 0.07, 0.03);
      },
      top(f) {
        groove(f, [[1.84, 0.69], [0.76, 0.7]], 2.5);
        groove(f, [[1.84, -0.69], [0.76, -0.7]], 2.5);
        groove(f, [[0.75, 0.7], [0.75, -0.7]], 3);
        slats(f, 0.8, 0, 0.7, 1);
        groove(f, [[-1.55, 0.64], [-2.07, 0.64], [-2.07, -0.64], [-1.55, -0.64], [-1.55, 0.64]], 2.5);
        for (const s of [1, -1]) f.disc('#cfd6d9', 1.68, s * 0.54, 0.02);
      },
      front(f) {
        f.rect('#0b0d0f', -0.72, 0.268, 1.44, 0.185);
      },
      back(f, _c, number) {
        groove(f, [[-0.62, 0.345], [0.62, 0.345]], 2.5);
        f.rect('#15181b', -0.235, 0.285, 0.47, 0.135);
        f.rect('#f4f2ea', -0.215, 0.27, 0.43, 0.105);
        f.digits(number, 0, 0.217, 0.07, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    glassLamp(new Spot(p, 1, [0.53, 0.178, 1.87], 0, 0), shape([[-0.135, -0.072], [0.175, -0.072], [0.175, 0.072], [-0.135, 0.072]], 0.01), { bulbs: [[-0.015, 0, 0.06]], amber: 0.108, ribs: 9 }),
    ...[[0.115, 0.235, 2.03], [0.335, 0.085, 2.05]].map(([x, y, z]) => roundLamp(x, y, z, 0.088, { rim: '#c9d0d3' })),
    tailLamp(new Spot(p, -1, [0.49, 0.215, -2.13], 0, 0), shape([[-0.2, -0.07], [0.2, -0.07], [0.2, 0.07], [-0.2, 0.07]], 0.01), { fields: [[0.2, 'clear'], [0.72, 'red'], [1, 'amber']], stop: [1], ribs: 7 }),
  ),
  exhaust: [0.4, -0.2, -2.24],
  rim: { kind: 'six', color: '#f1f0ea' },
  looks: [
    { name: 'Красная с белым', paint: 0xc22620, stripe: 0xf3f0e6, second: 0x1f3f86, third: 0xf3f0e6, rim: '#f1f0ea', number: '8' },
    {
      name: 'Бело-синяя', paint: 0xf3f1ea, stripe: 0x2a6cc0, second: 0x74b7e6, third: 0x2a6cc0, front: 0x2a6cc0, back: 0xf3f1ea, rim: '#f1f0ea', number: '3',
      draw: {
        side(f, c) {
          // Blue wells up around both wheels and runs out along the sill.
          f.fill(c.stripe, [[2.2, 0.06], [1.72, 0.12], [1.5, 0.23], [0.96, 0.23], [0.72, 0.02], [0.5, -0.1], [-0.6, -0.1], [-0.75, 0.05], [-0.95, 0.235], [-1.5, 0.235], [-1.66, 0.1], [-2.2, 0.04], [-2.2, -0.5], [2.2, -0.5]]);
          f.fill(c.second, [[0.5, -0.045], [-0.58, -0.045], [-0.6, -0.08], [0.52, -0.08]]);
          f.fill(c.stripe, [[-1.16, 0.88], [-1.02, 0.88], [-1.3, 0.42], [-1.6, 0.42]]);
        },
        roof(f, c) {
          for (let i = 0; i < 5; i++) twice(f, c.stripe, [[1.8 - i * 0.2, 0.66], [1.7 - i * 0.2, 0.66], [1.62 - i * 0.2, 0.16 + i * 0.04], [1.72 - i * 0.2, 0.16 + i * 0.04]]);
          f.rect(c.stripe, 0.0, 1, 0.2, 2);
          f.rect(c.second, -0.09, 1, 0.05, 2);
          f.fill(c.stripe, [[-1.55, 1], [-1.75, 1], [-1.75, -1], [-1.55, -1]]);
        },
        ends() {},
      },
    },
    {
      name: 'Синяя с жёлтым', paint: 0x20489f, stripe: 0xf2b81e, second: 0xf3f0e6, third: 0xf2b81e, front: 0xf2b81e, rim: '#e9e7e0', number: '19',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[2.2, -0.03], [1.5, 0.0], [-1.5, 0.0], [-2.2, 0.03], [-2.2, -0.5], [2.2, -0.5]]);
          f.fill(c.second, [[2.2, 0.0], [1.5, 0.03], [-1.5, 0.03], [-2.2, 0.06], [-2.2, 0.03], [-1.5, 0.0], [1.5, 0.0], [2.2, -0.03]]);
        },
        roof(f, c) {
          twice(f, c.stripe, [[2.2, 0.5], [-2.2, 0.5], [-2.2, 0.28], [2.2, 0.28]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.575, -0.3], hoop: -0.66,
    trim: '#4a4d50', seat: '#26292d', belts: '#c22a25', suit: '#b3261f', helmet: '#f1efe8', cage: '#dcdcd4',
    wheel: { y: 0.275, z: 0.12, tilt: 0.42, r: 0.18, spokes: [Math.PI / 2, -Math.PI / 2], rim: '#17181a', metal: '#23262a', hub: '#c22a25', mark: '#f1efe8' },
    panels: [
      {
        // A sheet of metal with holes drilled for whatever dials were to be had.
        at: [0.32, 0.375, 0.33], size: [0.5, 0.135], tilt: 0.12, back: '#8f979b', face: '#0d0f11', ink: '#eef0ea', needle: '#e8402a',
        dials: [
          dial('rpm', 0.02, 0, 0.059, 10, 2, { red: 7.8 }), dial('speed', 0.158, 0, 0.05, 200, 50),
          dial('still', -0.09, 0.03, 0.029, 4, 2, { rest: 0.52 }), dial('still', -0.09, -0.034, 0.029, 4, 2, { rest: 0.4 }),
          dial('still', -0.158, 0.03, 0.029, 4, 2, { rest: 0.62 }), dial('still', -0.158, -0.034, 0.029, 4, 2, { rest: 0.47 }),
        ],
        lamps: [[0.09, 0.05, 0.012, '#2f9a55'], [0.09, -0.05, 0.012, '#d0302a'], [-0.212, 0.03, 0.014, '#e8a42a'], [-0.212, 0, 0.014, '#d0302a'], [-0.212, -0.03, 0.014, '#2f9a55']],
      },
    ],
    gear: { at: [0.03, -0.06, 0.04], long: 0.34, lean: -0.14, color: '#17191c' },
    brake: { at: [-0.05, -0.06, -0.04], long: 0.3, lean: 0.1, color: '#c22a25' },
    fit(p) {
      const [hard, soft] = ['#2c2f32', '#1d2022'];
      return [
        // The straight board of the road car, stripped of everything that shone.
        ...board(p, { face: 0.36, high: 0.395, deep: 0.2, hard, soft }),
        ...hood([0.32, 0.375, 0.33], [0.5, 0.135], soft, 0.09),
        block(0.52, 0.12, 0.05, -0.32, 0.29, 0.37, '#8f979b', 0.01),
        ...[-0.14, -0.26, -0.38, -0.5].map((x) => block(0.05, 0.05, 0.012, x, 0.29, 0.34, '#23272a', 0.02)),
        ...switches(0.02, 0.255, 0.33, 6, 0.034, ['#17191c', '#17191c', '#c23a30'], 0.034),
        block(0.24, 0.055, 0.03, 0.02, 0.255, 0.35, '#8f979b', 0.006),
        ...tripmeter(-0.33, 0.44, 0.4, 1, '#22262a'),
        // Fire extinguisher at the feet of the co-driver.
        tube([-0.5, -0.08, 0.3], [-0.2, -0.08, 0.3], 0.05, '#c22a25', 10),
        tube([0.345, 0.275, 0.13], [0.345, 0.2, 0.4], 0.03, '#17191c', 9),
        ...doors(p, 0.08, '#5c6063'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      apron(p, 1, { wrap: 0.32, round: 0.1, color: c.front }, [[-0.03, 0.07], [0.03, 0.068], [0.05, 0.045], [0.055, -0.17], [0.09, -0.25], [0.085, -0.28], [-0.05, -0.285]]),
      bumper(p, -1, { low: -0.21, high: 0.07, out: 0.03, wrap: 0.3, round: 0.09, color: c.back }),
      // Grille between the lamps: dark, with upright bars like a comb.
      block(0.8, 0.15, 0.02, 0, 0.178, nose + 0.004, '#0c0e10', 0.006),
      ...Array.from({ length: 13 }, (_, i) => block(0.012, 0.138, 0.014, -0.36 + i * 0.06, 0.178, nose + 0.018, '#4d575d', 0.003)),
      block(0.8, 0.012, 0.018, 0, 0.178, nose + 0.02, '#6b757b', 0.003),
      ...intake(0, -0.075, nose + 0.05, 0.86, 0.065, 5, 0, c.front),
      ...both((s) => [
        ...podShell(s * 0.115, 0.235, nose + 0.138, 0.088),
        ...podShell(s * 0.335, 0.085, nose + 0.158, 0.088),
        barrel(0.045, 0.02, s * 0.58, -0.09, nose + 0.05, '#0c0e10'),
        block(0.05, 0.06, 1.5, s * 0.77, -0.245, 0, c.front, 0.02),
        // The board on the boot runs around its corners.
        fin([[-1.8, 0.41], [-2.02, 0.455], [-2.165, 0.505], [-2.18, 0.48], [-2.13, 0.35], [-1.83, 0.37]], 0.028, s * 0.715, c.third),
        block(0.02, 0.05, 0.09, s * 0.46, 0.83, -0.93, c.third, 0.004),
      ]),
      ...lips(p, 0.014, c.third),
      block(1.42, 0.1, 0.028, 0, 0, 0, c.third, 0.01).rotateX(-0.42).translate(0, 0.458, -2.13),
      wing(1.04, 0.12, 0.018, 0.12, 0.862, -0.96, c.third),
      ...mirrors(p, '#17191c'),
      block(0.32, 0.055, 0.22, 0, 0.838, -0.08, c.stripe, 0.02),
      block(0.26, 0.032, 0.02, 0, 0.842, 0.032, '#0c0e10', 0.006),
      tube([0.3, 0.81, -0.4], [0.3, 1.13, -0.6], 0.004, DARK, 5),
      tube([-0.3, -0.05, tail - 0.045], [-0.24, -0.05, tail - 0.045], 0.024, '#c22a25', 8),
    ];
  },
};

/** Waves along the flank of the white one. */
const SURF: P2[] = [[2.2, 0.3], [1.5, 0.21], [0.9, 0.16], [0.3, 0.02], [-0.3, 0.04], [-0.9, 0.17], [-1.4, 0.2], [-2.2, 0.34]];

/**
 * Tall three-door on big wheels: round lamps with flat ones above them like eyebrows, a grille of bright bars,
 * a large glass house with slots behind it, a snorkel up the pillar. Everything about it stands high off the ground.
 */
export const climber: Design = {
  plan: {
    axle: 1.1, track: 0.725, nose: 1.72, tail: -1.98, archR: 0.435, flare: 0.074, swell: 1.12, crown: 0.014,
    wheel: { r: 0.36, w: 0.215 },
    top: curve([[-1.98, 0.42], [-1.94, 0.475], [-1.8, 0.5], [0, 0.49], [0.56, 0.482], [0.7, 0.472], [1.2, 0.442], [1.58, 0.405], [1.685, 0.38], [1.72, 0.335]]),
    belt: curve([[-1.98, 0.365], [-1, 0.42], [0.6, 0.405], [1.2, 0.375], [1.72, 0.285]]),
    half: curve([[-1.98, 0.7], [-1.9, 0.745], [-1.1, 0.765], [0.6, 0.765], [1.1, 0.762], [1.6, 0.742], [1.69, 0.715], [1.72, 0.69]]),
    sill: curve([[-1.98, 0.0], [-1.6, -0.11], [-1.1, -0.2], [1.1, -0.2], [1.5, -0.11], [1.72, -0.02]]),
    cab: {
      front: 0.66, roofFront: 0.24, roofBack: -1.36, back: -1.9,
      roof: curve([[-1.9, 0.47], [-1.5, 0.8], [-1.38, 0.872], [-1.2, 0.902], [-0.4, 0.924], [0.12, 0.914], [0.26, 0.882], [0.66, 0.462]]),
      low: curve([[-1.9, 0.645], [-1.3, 0.702], [0.2, 0.708], [0.66, 0.667]]),
      high: curve([[-1.9, 0.605], [-1.36, 0.592], [-0.4, 0.606], [0.24, 0.594], [0.66, 0.627]]),
    },
  },
  art: {
    number: '21', door: [0.1, 0.14, 0.145],
    panes: [[0.48, -0.31], [-0.41, -1.17]],
    side(f, c) {
      // Bands of evening light over the sand, falling towards the nose.
      f.fill(c.stripe, [[2.2, 0.1], [0.4, 0.02], [-0.7, 0.2], [-1.3, 0.43], [-2.2, 0.62], [-2.2, 0.36], [-1.4, 0.2], [-0.7, 0.02], [0.4, -0.12], [2.2, 0.02]]);
      f.fill(c.second, [[2.2, 0.0], [0.4, -0.14], [-0.7, 0.0], [-1.4, 0.18], [-2.2, 0.34], [-2.2, 0.22], [-1.4, 0.08], [-0.7, -0.09], [0.4, -0.22], [2.2, -0.05]]);
    },
    roof(f, c) {
      f.fill(c.stripe, [[2.2, 0.62], [0.7, 0.28], [0.7, -0.05], [2.2, 0.2]]);
      f.fill(c.second, [[2.2, 0.17], [0.7, -0.08], [0.7, -0.22], [2.2, 0.0]]);
    },
    ends(f, c, back) {
      if (!back) return;
      f.rect(c.stripe, -1, 0.57, 2, 0.254);
      f.rect(c.second, -1, 0.296, 2, 0.116);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.58, -0.36, -0.14);
        groove(f, [[0.62, belt(0.62) + 0.045], [1.68, belt(1.68) + 0.07]], 2);
        // The bonnet folds down over the wings; its edge is seen from the side.
        groove(f, [[0.66, belt(0.66) - 0.02], [1.68, belt(1.68) - 0.01]], 2);
        handle(f, -0.26, 0.33);
        // Slots behind the last pane.
        f.fill('#0d1013', [[-1.25, 0.83], [-1.32, 0.825], [-1.36, 0.6], [-1.27, 0.6]]);
        for (let i = 0; i < 4; i++) f.line([[-1.24, 0.79 - i * 0.052], [-1.37, 0.79 - i * 0.052]], 3, '#59636a');
        f.rect('#f08a24', 1.5, 0.3, 0.07, 0.03);
      },
      top(f) {
        groove(f, [[0.73, 0.71], [0.73, -0.71]], 3);
        groove(f, [[1.66, 0.66], [0.73, 0.7]], 2);
        groove(f, [[1.66, -0.66], [0.73, -0.7]], 2);
        slats(f, 0.78, 0, 0.8, 1);
        // Two ribs along the roof.
        for (const s of [1, -1]) groove(f, [[0.1, s * 0.4], [-1.25, s * 0.4]], 2);
      },
      front(f) {
        f.rect('#0b0d0f', -0.45, 0.245, 0.9, 0.19);
      },
      back(f, _c, number) {
        groove(f, [[-0.5, 0.4], [-0.5, 0.1], [0.5, 0.1], [0.5, 0.4]], 2.5);
        f.rect('#15181b', -0.24, 0.31, 0.48, 0.13);
        f.rect('#f4f2ea', -0.215, 0.293, 0.43, 0.1);
        f.digits(number, 0, 0.243, 0.07, '#14181c');
      },
    },
  },
  lights: (p) => gather(
    roundLamp(0.57, 0.128, 1.735, 0.088),
    tailLamp(new Spot(p, 1, [0.555, 0.28, 1.72], 0, 0), shape([[-0.12, -0.034], [0.125, -0.034], [0.125, 0.034], [-0.12, 0.034]], 0.008, 16), { fields: [[0.5, 'clear'], [1, 'amber']], stop: [], ribs: 2 }),
    ...[0.13, 0.375].map((x) => roundLamp(x, 0.09, 1.935, 0.092, { rim: '#c9d0d3' })),
    tailLamp(new Spot(p, -1, [0.6, 0.225, -1.98], 0.08, 0), shape([[-0.066, -0.125], [0.075, -0.125], [0.075, 0.125], [-0.066, 0.125]], 0.012, 22), { along: [0, 1], fields: [[0.26, 'clear'], [0.5, 'amber'], [1, 'red']], stop: [2], ribs: 9 }),
  ),
  exhaust: [0.45, -0.17, -2.1],
  rim: { kind: 'dish', color: '#efece2' },
  looks: [
    { name: 'Песочная с оранжевым', paint: 0xe2cfa2, stripe: 0xe2701e, second: 0x8a3a1c, third: 0x1b1e21, rim: '#efece2', number: '21' },
    {
      name: 'Бело-синяя', paint: 0xf2f1ec, stripe: 0x1f4fae, second: 0x55b0e4, third: 0x1b1e21, rim: '#f2f1ec', number: '16',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [...SURF, [-2.2, 0.1], [-1.4, 0.02], [-0.8, -0.08], [-0.2, -0.14], [0.3, -0.12], [0.9, 0.0], [1.5, 0.04], [2.2, 0.06]]);
          f.fill(c.second, ribbon(SURF, 0.045, 0.05));
          f.fill(c.second, [[0.9, 0.0], [0.3, -0.12], [-0.2, -0.14], [0.35, -0.2], [0.8, -0.12]]);
        },
        roof(f, c) {
          f.fill(c.stripe, [[2.2, 1], [1.5, 1], [1.12, 0.45], [1.3, 0], [1.12, -0.45], [1.5, -1], [2.2, -1]]);
          f.fill(c.second, [[1.44, 1], [1.05, 0.45], [1.23, 0], [1.05, -0.45], [1.44, -1], [1.5, -1], [1.12, -0.45], [1.3, 0], [1.12, 0.45], [1.5, 1]]);
        },
        ends(f, c, back) {
          if (!back) return;
          f.rect(c.second, -1, 0.37, 2, 0.05);
          f.rect(c.stripe, -1, 0.302, 2, 0.22);
        },
      },
    },
    {
      name: 'Красная с чёрным', paint: 0xb92a24, stripe: 0x1f2226, second: 0xf1efe8, third: 0x1b1e21, rim: '#dcdfdf', number: '7',
      draw: {
        side(f, c) {
          // A dark stripe cut off at a slant, white where it breaks.
          f.fill(c.stripe, [[0.62, 0.2], [-2.2, 0.22], [-2.2, 0.06], [0.42, 0.04]]);
          f.fill(c.second, [[0.68, 0.2], [2.2, 0.18], [2.2, 0.12], [0.6, 0.13]]);
          f.fill(c.second, [[0.4, 0.02], [-2.2, 0.04], [-2.2, 0.01], [0.36, -0.01]]);
        },
        roof(f, c) {
          f.fill(c.stripe, [[1.66, 0.5], [0.72, 0.5], [0.72, -0.5], [1.66, -0.5]]);
          f.fill(c.stripe, [[-1.3, 1], [-1.45, 1], [-1.45, -1], [-1.3, -1]]);
        },
        ends(f, c, back) {
          if (back) f.rect(c.stripe, -1, 0.22, 2, 0.16);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.35, eye: [0.665, -0.26], hoop: -0.62,
    trim: '#8b7a5c', seat: '#3b3a36', belts: '#e2701e', suit: '#c0612a', helmet: '#efece2', cage: '#3a4045',
    wheel: { y: 0.36, z: 0.17, tilt: 0.5, r: 0.19, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#17181a', metal: '#1d2022', hub: '#2c2f32' },
    panels: [
      {
        // The square box of instruments: two clocks and four little ones between them.
        at: [0.35, 0.468, 0.4], size: [0.42, 0.13], tilt: 0.14, back: '#17191b', face: '#0c0e10', ink: '#d9ead0', needle: '#ff6a2a',
        dials: [
          dial('speed', 0.142, 0, 0.055, 180, 60), dial('rpm', -0.142, 0, 0.055, 8, 2, { red: 6.6 }),
          dial('still', 0.034, 0.031, 0.026, 4, 2, { rest: 0.55 }), dial('still', -0.034, 0.031, 0.026, 4, 2, { rest: 0.46 }),
          dial('still', 0.034, -0.032, 0.026, 4, 2, { rest: 0.62 }), dial('still', -0.034, -0.032, 0.026, 4, 2, { rest: 0.38 }),
        ],
      },
    ],
    gear: { at: [0.04, -0.02, 0.1], long: 0.36, lean: -0.16, color: '#17191c' },
    brake: { at: [-0.05, -0.02, -0.02], long: 0.27, lean: 0.12, color: '#17191c' },
    fit(p) {
      const [hard, soft] = ['#a3906c', '#23262a'];
      const lever = (x: number, z: number, long: number, color: string) => [tube([x, -0.04, z], [x, -0.04 + long, z + 0.03], 0.008, '#aab2b6'), block(0.036, 0.04, 0.036, x, -0.03 + long, z + 0.03, color, 0.014)];
      return [
        ...board(p, { face: 0.42, high: 0.47, deep: 0.17, hard, soft }),
        ...hood([0.35, 0.468, 0.4], [0.42, 0.13], soft, 0.12),
        // Heater in the middle, a shelf and a bar to hold on to before the co-driver.
        block(0.26, 0.24, 0.08, -0.02, 0.32, 0.41, soft, 0.02),
        ...[0.05, 0.01, -0.03, -0.07].map((x) => block(0.026, 0.07, 0.012, x - 0.01, 0.38, 0.366, '#0c0e10', 0.004)),
        ...switches(-0.02, 0.3, 0.364, 5, 0.04, ['#d9d6cc', '#e2701e'], 0.03),
        tube([-0.2, 0.43, 0.36], [-0.52, 0.43, 0.36], 0.014, '#17191c', 9),
        ...tripmeter(-0.36, 0.53, 0.47, 1, '#22262a'),
        block(0.36, 0.09, 0.02, -0.36, 0.33, 0.415, soft, 0.008),
        // Two short levers for the transfer box, one for the lock.
        ...lever(0.1, 0.2, 0.21, '#17191c'),
        ...lever(-0.02, 0.22, 0.19, '#e2701e'),
        tube([0.35, 0.36, 0.18], [0.35, 0.28, 0.46], 0.032, '#17191c', 9),
        ...doors(p, 0.12, '#a3906c'),
        mirror(p, 0.05),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    const steel = '#1b1e21';
    return [
      // Straight steel bumpers with a pale strip on them, an apron of the body below.
      bumper(p, 1, { low: -0.075, high: 0.02, out: 0.085, wrap: 0.22, round: 0.05, color: steel }),
      block(1.36, 0.032, 0.012, 0, -0.028, nose + 0.088, '#aeb6ba', 0.004),
      bumper(p, -1, { low: -0.04, high: 0.055, out: 0.085, wrap: 0.22, round: 0.05, color: steel }),
      block(1.36, 0.032, 0.012, 0, 0.006, tail - 0.088, '#aeb6ba', 0.004),
      // Grille: dark, with five bright bars between the lamps.
      block(0.86, 0.185, 0.02, 0, 0.15, nose + 0.002, '#0c0e10', 0.006),
      ...[-0.068, -0.034, 0, 0.034, 0.068].map((y) => block(0.84, 0.014, 0.016, 0, 0.15 + y, nose + 0.016, CHROME, 0.004)),
      // A plate that slides over stones, and the bar that carries the lamps.
      block(0.92, 0.018, 0.42, 0, 0, 0, '#aeb6ba', 0.006).rotateX(-0.5).translate(0, -0.17, nose - 0.06),
      tube([-0.56, 0.0, nose + 0.13], [0.56, 0.0, nose + 0.13], 0.016, steel, 8),
      ...both((s) => [
        tube([s * 0.56, 0.0, nose + 0.13], [s * 0.56, 0.21, nose + 0.1], 0.016, steel, 8),
        tube([s * 0.56, 0.21, nose + 0.1], [s * 0.3, 0.225, nose + 0.11], 0.016, steel, 8),
        ...podShell(s * 0.13, 0.09, nose + 0.193, 0.092),
        ...podShell(s * 0.375, 0.09, nose + 0.193, 0.092),
        barrel(0.105, 0.03, s * 0.57, 0.128, nose + 0.002, steel),
        // Steps between the wheels, eyes to tie a rope to.
        tube([s * 0.76, -0.23, 0.56], [s * 0.76, -0.23, -0.56], 0.024, steel, 8),
        block(0.05, 0.05, 0.03, s * 0.42, -0.1, nose + 0.08, '#c22a25', 0.012),
        block(0.05, 0.05, 0.03, s * 0.42, -0.08, tail - 0.07, '#c22a25', 0.012),
        // Gutter that runs along the roof.
        tube([s * 0.6, 0.878, 0.2], [s * 0.6, 0.868, -1.3], 0.008, steel, 5),
      ]),
      ...lips(p, 0.013, c.third),
      // Snorkel: out of the wing, up the pillar, a hood that looks forward.
      block(0.07, 0.07, 0.16, -0.73, 0.45, 0.8, steel, 0.025),
      tube([-0.735, 0.47, 0.76], [-0.665, 0.9, 0.28], 0.03, steel, 9),
      block(0.085, 0.12, 0.1, -0.665, 0.95, 0.28, steel, 0.025),
      block(0.065, 0.08, 0.012, -0.665, 0.955, 0.332, '#4a5358', 0.004),
      ...mirrors(p, steel),
      // Lid over the vent, a dark peak above the rear window with its wiper.
      block(0.36, 0.05, 0.3, 0, 0.945, -0.1, c.paint, 0.02),
      block(0.3, 0.03, 0.02, 0, 0.948, 0.054, '#0c0e10', 0.006),
      block(1.14, 0.03, 0.14, 0, 0, 0, steel, 0.012).rotateX(-0.16).translate(0, 0.885, -1.41),
      tube([0, 0.51, -1.88], [0.3, 0.59, -1.785], 0.008, RUBBER, 5),
      tube([0.58, 0.46, 0.7], [0.62, 1.12, 0.52], 0.004, DARK, 5),
    ];
  },
};

/** The line between the white upper half and the blue lower one. */
const TIDE: P2[] = [[2.2, -0.06], [1.85, -0.02], [1.6, 0.13], [1.36, 0.215], [1.0, 0.222], [0.6, 0.185], [0, 0.165], [-0.6, 0.18], [-0.95, 0.24], [-1.4, 0.262], [-1.8, 0.19], [-2.2, 0.085]];

/**
 * Round lamps at the ends of long round wings, a bonnet that falls away between them, one bow from the windscreen to the tail,
 * wide hips over the rear wheels, a red band of light and a flat shelf over the engine behind them.
 */
export const torpedo: Design = {
  plan: {
    axle: 1.136, track: 0.765, nose: 2.07, tail: -2.17, archR: 0.395, flare: 0.1, swell: 1.4, crown: 0.04,
    wide: smooth([[-2.17, 0], [-1.85, 0.03], [-1.5, 0.085], [-1.136, 0.112], [-0.74, 0.075], [-0.36, 0.01], [-0.1, 0], [0.55, 0], [0.78, 0.055], [1.136, 0.098], [1.5, 0.06], [1.9, 0.012], [2.07, 0]]),
    wings: smooth([[0.72, 0], [0.9, 0.012], [1.2, 0.056], [1.5, 0.112], [1.7, 0.146], [1.8, 0.152], [1.85, 0.13], [1.9, 0.07], [1.94, 0.018], [1.98, 0]]),
    cuts: [1.75, 1.8, 1.84, 1.88, 1.92, 1.96],
    top: smooth([[-2.17, 0.12], [-2.13, 0.165], [-1.98, 0.215], [-1.75, 0.29], [-1.5, 0.352], [-1.2, 0.385], [0, 0.385], [0.6, 0.392], [0.74, 0.388], [0.95, 0.35], [1.2, 0.29], [1.5, 0.206], [1.8, 0.104], [1.95, 0.045], [2.03, 0.01], [2.07, -0.02]]),
    belt: smooth([[-2.17, 0.07], [-1.95, 0.15], [-1.5, 0.262], [-1.136, 0.312], [-0.5, 0.3], [0.6, 0.288], [1.136, 0.262], [1.6, 0.2], [1.8, 0.13], [1.92, 0.03], [2.07, -0.06]]),
    half: smooth([[-2.17, 0.64], [-2.1, 0.7], [-1.9, 0.755], [-1.5, 0.785], [-1.136, 0.79], [-0.4, 0.772], [0.5, 0.772], [1.136, 0.775], [1.6, 0.752], [1.85, 0.706], [2.0, 0.63], [2.07, 0.55]]),
    sill: curve([[-2.17, -0.1], [-1.7, -0.18], [-1.136, -0.25], [1.136, -0.25], [1.7, -0.22], [2.07, -0.16]]),
    cab: {
      front: 0.72, roofFront: 0.13, roofBack: -0.52, back: -1.5,
      roof: smooth([[-1.5, 0.355], [-1.2, 0.482], [-0.9, 0.598], [-0.6, 0.694], [-0.35, 0.748], [-0.05, 0.774], [0.06, 0.77], [0.15, 0.744], [0.4, 0.588], [0.72, 0.378]]),
      low: smooth([[-1.5, 0.5], [-0.9, 0.64], [-0.3, 0.69], [0.2, 0.69], [0.72, 0.628]]),
      high: smooth([[-1.5, 0.46], [-0.9, 0.49], [-0.5, 0.512], [0, 0.528], [0.13, 0.522], [0.72, 0.578]]),
    },
  },
  art: {
    number: '1', door: [0.14, 0.06, 0.14],
    panes: [[0.56, -0.3], [-0.38, -1.08]],
    side(f, c) {
      f.fill(c.second, [...TIDE, [-2.2, -0.5], [2.2, -0.5]]);
      f.fill(c.third, ribbon(TIDE, 0.012, 0.022));
      f.fill(c.stripe, ribbon(TIDE, 0.042, 0.03));
    },
    roof(f, c) {
      // Narrow twin lines along the middle; the rest of the top stays plain.
      f.rect(c.second, -2.2, 0.125, 4.4, 0.05);
      f.rect(c.stripe, -2.2, 0.055, 4.4, 0.022);
      f.rect(c.stripe, -2.2, -0.033, 4.4, 0.022);
      f.rect(c.second, -2.2, -0.075, 4.4, 0.05);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.092, 2, 0.6);
    },
    own: {
      side(f, belt) {
        door(f, belt, 0.6, -0.36);
        handle(f, -0.24, 0.235);
        groove(f, [[0.68, belt(0.68) + 0.045], [1.3, belt(1.3) + 0.055], [1.72, belt(1.72) + 0.06]], 2);
        // Bright frames around the panes, a dark gutter above them.
        f.line([[0.62, 0.36], [0.2, 0.7], [-0.05, 0.735], [-0.5, 0.692], [-1.0, 0.52]], 2.5, 'rgba(10,14,18,0.5)');
      },
      top(f) {
        groove(f, [[0.8, 0.47], [1.4, 0.37], [1.92, 0.3], [1.92, -0.3], [1.4, -0.37], [0.8, -0.47], [0.8, 0.47]], 2.5);
        slats(f, 0.81, 0, 0.5, 1);
        groove(f, [[-1.56, 0.46], [-2.08, 0.5], [-2.08, -0.5], [-1.56, -0.46], [-1.56, 0.46]], 2.5);
        slats(f, -1.8, 0, 0.6, 4);
      },
      front() {},
      back() {},
    },
  },
  lights: (p) => gather(
    roundLamp(0.552, 0.152, 1.898, 0.1, { turn: 0.08, lean: 0.44, rim: '#e8e9e4' }),
    roundLamp(0.19, 0.12, 2.03, 0.082, { rim: '#c9d0d3' }),
    tailLamp(new Spot(p, -1, [0.485, 0.045, -2.17], 0.34, 0), shape([[-0.16, -0.045], [0.2, -0.042], [0.235, -0.01], [0.2, 0.04], [-0.16, 0.045]], 0.014), { fields: [[0.56, 'red'], [1, 'amber']], stop: [0], ribs: 4 }),
    smallPane(new Spot(p, -1, [0.16, 0.045, -2.17], 0, 0), shape([[-0.157, -0.04], [0.157, -0.04], [0.157, 0.04], [-0.157, 0.04]], 0.004), '#c0261d', '#5e0b09'),
  ),
  exhaust: [0.46, -0.2, -2.3],
  rim: { kind: 'five', color: '#eceae3' },
  looks: [
    { name: 'Бело-синяя', paint: 0xf4f2ec, stripe: 0xc9282a, second: 0x1c3a80, third: 0xd6b060, front: 0x1c3a80, back: 0x1c3a80, rim: '#f1f0ea', number: '1' },
    {
      name: 'Красная с белым', paint: 0xc8262a, stripe: 0xf3f0e6, second: 0xf3f0e6, third: 0x1b1e21, front: 0xc8262a, back: 0xf3f0e6, rim: '#f1f0ea', number: '14',
      draw: {
        side(f, c) {
          // Five white blades that rise over the rear wheel.
          for (let i = 0; i < 5; i++) f.fill(c.stripe, [[-0.42 - i * 0.16, -0.5], [-0.5 - i * 0.16, -0.5], [-1.04 - i * 0.2, 0.62], [-0.92 - i * 0.2, 0.62]]);
          f.fill(c.stripe, [[2.2, 0.0], [1.5, 0.0], [0.62, -0.13], [-0.36, -0.13], [-0.3, -0.19], [0.66, -0.19], [1.5, -0.08], [2.2, -0.08]]);
        },
        roof(f, c) {
          f.fill(c.stripe, [[2.2, 0.34], [0.74, 0.44], [0.74, -0.44], [2.2, -0.34]]);
          f.fill(c.stripe, [[0.12, 1], [-0.6, 1], [-0.6, -1], [0.12, -1]]);
        },
        ends() {},
      },
    },
    {
      name: 'Зелёная с чёрным', paint: 0x6fae22, stripe: 0x1f2226, second: 0x1f2226, third: 0x1f2226, front: 0x6fae22, back: 0x6fae22, rim: '#25282c', number: '9',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[1.0, -0.09], [-0.8, -0.09], [-0.8, -0.18], [1.0, -0.18]]);
          f.line([[0.76, -0.06], [-0.74, -0.06]], 4, c.stripe);
        },
        roof(f, c) {
          f.fill(c.stripe, [[2.0, 0.24], [0.8, 0.36], [0.8, -0.36], [2.0, -0.24]]);
        },
        ends() {},
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.33, eye: [0.545, -0.2], hoop: -0.6,
    trim: '#24272a', seat: '#1f2a4a', belts: '#c9282a', suit: '#1c3a80', helmet: '#f4f2ec', cage: '#d5d7d4',
    wheel: { y: 0.245, z: 0.21, tilt: 0.36, r: 0.18, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#151618', metal: '#1b1e21', hub: '#d6b060', mark: '#c9282a' },
    panels: [
      {
        // Five round clocks in a row, the largest in the middle: it counts the revs.
        at: [0.292, 0.352, 0.45], size: [0.47, 0.125], tilt: 0.16, back: '#121416', face: '#0b0d0f', ink: '#eef0ea', needle: '#ff7a2a',
        dials: [
          dial('rpm', 0, 0, 0.055, 8, 2, { red: 7 }), dial('speed', -0.103, -0.004, 0.044, 240, 80), dial('still', 0.103, -0.004, 0.044, 4, 1, { rest: 0.56 }),
          dial('still', 0.189, -0.008, 0.037, 4, 2, { rest: 0.42 }), dial('still', -0.189, -0.008, 0.037, 12, 3, { rest: 0.83 }),
        ],
      },
    ],
    gear: { at: [0.03, -0.14, 0.2], long: 0.42, lean: -0.26, color: '#17191c' },
    brake: { at: [-0.04, -0.14, 0.06], long: 0.3, lean: 0.08, color: '#c9282a' },
    fit(p) {
      const [hard, soft] = ['#1b1e20', '#151719'];
      return [
        ...board(p, { face: 0.48, high: 0.375, deep: 0.13, hard, soft }),
        // The brow over the clocks is a flat arch.
        block(0.45, 0.02, 0.12, 0.292, 0.426, 0.49, soft, 0.01),
        ...[1, -1].map((s) => block(0.07, 0.02, 0.12, 0, 0, 0, soft, 0.01).rotateZ(s * -0.8).translate(0.292 + s * 0.243, 0.402, 0.49)),
        block(0.5, 0.13, 0.02, 0.292, 0.352, 0.484, soft, 0.006),
        // A band of brushed metal across the board, knobs under it.
        block(1.2, 0.03, 0.02, 0, 0.268, 0.482, '#9aa3a8', 0.006),
        ...[0.05, -0.02, -0.09].map((x) => block(0.03, 0.03, 0.02, x, 0.225, 0.476, '#0c0e10', 0.012)),
        ...switches(-0.34, 0.225, 0.476, 6, 0.04, ['#d9d6cc', '#c9282a'], 0.026),
        ...tripmeter(-0.33, 0.398, 0.53, 1, '#22262a'),
        tube([0.33, 0.245, 0.22], [0.33, 0.19, 0.5], 0.03, '#17191c', 9),
        // Pedals stand on the floor here.
        ...[0.42, 0.33, 0.24].map((x) => block(0.05, 0.09, 0.012, x, -0.12, 0.72, '#aab2b6', 0.006)),
        ...doors(p, 0.12, '#2c3034'),
        mirror(p),
      ];
    },
  },
  extras(c, p) {
    const { nose, tail } = p;
    return [
      // Rounded bumpers in the colour below the line, a black strip on their edge, a lip under the nose.
      apron(p, 1, { wrap: 0.42, round: 0.26, color: c.front }, [[-0.08, 0.02], [0.0, 0.016], [0.038, 0.0], [0.05, -0.04], [0.045, -0.1], [0.012, -0.13], [0.008, -0.19], [0.028, -0.245], [0.01, -0.262], [-0.05, -0.262]]),
      apron(p, 1, { wrap: 0.42, round: 0.26, color: '#17191c' }, [[0.036, 0.002], [0.062, -0.012], [0.064, -0.034], [0.046, -0.046]]),
      apron(p, -1, { wrap: 0.44, round: 0.2, color: c.back }, [[-0.05, -0.02], [0.03, -0.022], [0.07, -0.04], [0.078, -0.09], [0.06, -0.15], [0.02, -0.2], [-0.05, -0.21]]),
      apron(p, -1, { wrap: 0.44, round: 0.2, color: '#17191c' }, [[0.066, -0.036], [0.092, -0.05], [0.094, -0.072], [0.076, -0.084]]),
      ...intake(0, -0.16, nose + 0.014, 0.8, 0.045, 0, 1, '#2a3035'),
      block(0.4, 0.1, 0.014, 0, -0.095, tail - 0.088, '#f4f2ea', 0.004),
      ...both((s) => [
        // The wing ends in a tube, and the lamp closes it.
        barrel(0.112, 0.2, 0, 0, -0.108, c.paint, 0.12).rotateX(-0.44).rotateY(s * 0.08).translate(s * 0.552, 0.152, 1.898),
        ...podShell(s * 0.19, 0.12, 2.01, 0.082, '#17191c'),
        block(0.17, 0.05, 0.05, 0, 0, 0, '#e8842a', 0.014).rotateY(s * 0.42).translate(s * 0.49, -0.072, nose - 0.03),
        block(0.05, 0.06, 1.24, s * 0.785, -0.245, 0, c.back, 0.02),
        // Sides of the shelf over the engine.
        fin([[-1.62, 0.3], [-1.78, 0.335], [-2.16, 0.375], [-2.16, 0.34], [-1.98, 0.2]], 0.05, s * 0.585, c.paint),
        // Oval mirrors on the doors.
        block(0.12, 0.09, 0.08, s * 0.8, 0.45, 0.46, c.paint, 0.035),
        block(0.1, 0.07, 0.01, s * 0.8, 0.45, 0.418, '#39444c', 0.004),
        block(0.06, 0.03, 0.04, s * 0.73, 0.42, 0.48, RUBBER, 0.01),
      ]),
      // Shelf with a rubber lip that turns up, and the net the engine breathes through.
      block(1.2, 0.035, 0.42, 0, 0, 0, c.paint, 0.014).rotateX(0.1).translate(0, 0.346, -1.97),
      block(1.26, 0.055, 0.05, 0, 0.394, -2.172, '#17191c', 0.018),
      block(0.6, 0.012, 0.22, 0, 0, 0, '#17191c', 0.004).rotateX(0.1).translate(0, 0.363, -1.94),
      ...[-0.06, 0, 0.06].map((z) => block(0.58, 0.012, 0.012, 0, 0.372 - z * 0.1, -1.94 + z, '#59636a', 0.003)),
      block(1.1, 0.12, 0.3, 0, 0.265, -1.9, c.paint, 0.04),
      block(0.26, 0.05, 0.2, 0, 0.79, -0.1, c.paint, 0.02),
      block(0.2, 0.028, 0.02, 0, 0.794, 0.004, '#0c0e10', 0.006),
      tube([0.26, 0.76, -0.2], [0.26, 1.06, -0.38], 0.004, DARK, 5),
      barrel(0.05, 0.16, -0.46, -0.2, tail - 0.05, STEEL),
    ];
  },
};
