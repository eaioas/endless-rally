import type { Face } from '../carPaint';
import { DARK, groove, ribbon } from '../carPaint';
import { block, curve, smooth, solid, tube, wing } from '../carShell';
import { CylinderGeometry } from 'three';
import { Spot, gather, roundLamp, shape, tailLamp } from './lamps';
import { CHROME, RUBBER, STEEL, both, bumper, handle, intake, slats, type Design, type P2 } from './parts';

/** Three lines that run along the shoulder and climb the rear pillar. */
const FLOW: P2[] = ((): P2[] => {
  const y = smooth([[-1.62, 0.8], [-1.42, 0.52], [-1.18, 0.33], [-0.8, 0.255], [-0.2, 0.235], [0.5, 0.265], [1.2, 0.295], [1.75, 0.26], [2.2, 0.23]]);
  return Array.from({ length: 48 }, (_, i): P2 => [2.2 - (i / 47) * 3.82, y(2.2 - (i / 47) * 3.82)]);
})();
/** The same three over the bonnet, from the grille out to the pillars. */
const OVER: P2[] = ((): P2[] => {
  const x = smooth([[0.3, 0.72], [0.8, 0.66], [1.3, 0.53], [1.8, 0.42], [2.2, 0.4]]);
  return Array.from({ length: 20 }, (_, i): P2 => [2.2 - (i / 19) * 1.9, x(2.2 - (i / 19) * 1.9)]);
})();
const mirrored = (line: P2[], side: number): P2[] => line.map(([a, b]) => [a, b * side]);

function flow(f: Face, colors: [string, string, string]) {
  const [a, b, c] = colors;
  f.fill(a, ribbon(FLOW, 0.052, 0.034));
  f.fill(b, ribbon(FLOW, 0.012, 0.046));
  f.fill(c, ribbon(FLOW, -0.034, 0.046));
}
function over(f: Face, colors: [string, string, string]) {
  const [a, b, c] = colors;
  for (const s of [1, -1]) {
    f.fill(a, ribbon(mirrored(OVER, s), 0.052 * s, 0.034));
    f.fill(b, ribbon(mirrored(OVER, s), 0.012 * s, 0.046));
    f.fill(c, ribbon(mirrored(OVER, s), -0.034 * s, 0.046));
  }
}

/**
 * Square five-door hatchback: four round lamps beside a framed grille, humped bonnet with slats,
 * swollen wings, slatted rear pillar, a board standing on the edge of the roof.
 */
export const delta: Design = {
  plan: {
    axle: 1.28, track: 0.77, nose: 1.965, tail: -1.9, archR: 0.4, flare: 0.115, swell: 1.62,
    top: curve([[-1.9, 0.385], [-1.86, 0.415], [-1.2, 0.44], [0.6, 0.425], [0.74, 0.42], [1.3, 0.38], [1.84, 0.315], [1.93, 0.292], [1.965, 0.25]]),
    bulge: smooth([[0.8, 0], [0.98, 0.03], [1.5, 0.034], [1.84, 0.012], [1.92, 0]]),
    belt: curve([[-1.9, 0.33], [-1, 0.345], [0.6, 0.33], [1.3, 0.305], [1.965, 0.21]]),
    half: curve([[-1.9, 0.76], [-1.82, 0.795], [-1, 0.805], [0.6, 0.805], [1.3, 0.795], [1.85, 0.765], [1.94, 0.745], [1.965, 0.72]]),
    sill: curve([[-1.9, -0.1], [-1.7, -0.17], [-1.3, -0.25], [1.3, -0.25], [1.7, -0.2], [1.965, -0.14]]),
    cab: {
      front: 0.76, roofFront: 0.12, roofBack: -1.22, back: -1.83,
      roof: curve([[-1.83, 0.425], [-1.28, 0.775], [-1.18, 0.805], [-0.55, 0.832], [0.04, 0.822], [0.14, 0.797], [0.76, 0.405]]),
      low: curve([[-1.83, 0.665], [-1.2, 0.73], [0.1, 0.735], [0.76, 0.69]]),
      high: curve([[-1.83, 0.615], [-1.18, 0.575], [-0.5, 0.592], [0.12, 0.578], [0.76, 0.63]]),
    },
  },
  art: {
    number: '8', door: [0.17, 0.045, 0.145],
    panes: [[0.58, -0.27], [-0.36, -0.79], [-0.84, -1.02]],
    side(f, c) {
      flow(f, [c.third, c.second, c.stripe]);
    },
    roof(f, c) {
      over(f, [c.third, c.second, c.stripe]);
    },
    ends() {},
    own: {
      side(f, belt) {
        const seam = (z: number, to: number, foot: number): P2[] => [[z + 0.03, belt(z) + 0.1], [z + 0.03, 0.1], [z, foot], [to, foot]];
        // Front door, then the rear one whose edge follows the wheel arch.
        groove(f, [...seam(0.62, -0.31, -0.19), [-0.31, belt(-0.31) + 0.1]]);
        groove(f, [[-0.31, -0.19], [-0.84, -0.19], [-0.88, -0.02], [-1.02, 0.17], [-1.05, belt(-1.05) + 0.08]]);
        groove(f, [[0.66, belt(0.66) + 0.045], [1.9, belt(1.9) + 0.04]], 2);
        for (const z of [-0.2, -0.93]) handle(f, z, 0.255);
        // Dark slats on the pillar behind the last pane.
        const slat = (z: number) => f.line([[z + 0.012, 0.44], [z - 0.045, 0.72]], 6, '#0d1013');
        for (let i = 0; i < 4; i++) slat(-1.085 - i * 0.032);
        // A moulding along the doors and a lamp behind the front wheel.
        f.line([[0.8, 0.02], [-0.82, 0.02]], 3, 'rgba(10,14,18,0.4)');
        f.rect('#f08a24', 0.72, 0.22, 0.05, 0.03);
      },
      top(f) {
        groove(f, [[1.93, 0.72], [0.8, 0.735]], 2.5);
        groove(f, [[1.93, -0.72], [0.8, -0.735]], 2.5);
        groove(f, [[0.79, 0.72], [0.79, -0.72]], 3);
        // Across the hump and at its foot.
        slats(f, 1.46, 0, 0.7, 4);
        slats(f, 0.92, 0, 0.56, 2);
        // Air for the crew.
        f.rect('#0e1114', -0.28, 0.17, 0.12, 0.34);
      },
      front(f) {
        f.rect('#0b0d0f', -0.7, 0.232, 1.4, 0.2);
      },
      back(f, _c, number) {
        // Lid with the plate sunk into it between the lamps.
        f.rect('#0d1013', -0.33, 0.315, 0.66, 0.205);
        f.rect('#f4f2ea', -0.235, 0.28, 0.47, 0.13);
        f.digits(number, 0, 0.215, 0.09, '#14181c');
        groove(f, [[-0.5, 0.37], [0.5, 0.37]], 2);
        f.rect('#15181b', -0.05, 0.09, 0.1, 0.035);
      },
    },
  },
  lights: (p) => gather(
    ...[0.62, 0.45].map((x) => roundLamp(x, 0.14, 1.99, 0.074)),
    tailLamp(new Spot(p, -1, [0.643, 0.2, -1.9], 0.1, 0), shape([[-0.088, -0.122], [0.105, -0.122], [0.1, 0.12], [-0.074, 0.122]], 0.016), { along: [0, 1], fields: [[0.24, 'clear'], [0.64, 'red'], [1, 'amber']], stop: [1], ribs: 9 }),
  ),
  exhaust: [0.5, -0.2, -2.03],
  rim: { kind: 'slots', color: '#f0efe9' },
  looks: [
    { name: 'Белая с лентами', paint: 0xf3f1ea, stripe: 0xcf2a2c, second: 0x1d2f6e, third: 0x62bfe6, rim: '#f3f2ec', number: '8' },
    { name: 'Красная с лентами', paint: 0xc4231f, stripe: 0x62bfe6, second: 0x17255c, third: 0xf3f1ea, rim: '#f3f2ec', number: '3' },
    {
      name: 'Белая с оранжевым хвостом', paint: 0xf3f1ea, stripe: 0xef6a1f, second: 0x1f3a86, third: 0xd8301f, back: 0xd8301f, rim: '#e9e7e0', number: '1',
      draw: {
        side(f, c) {
          f.fill(c.stripe, [[-0.62, 1], [-1.02, -0.5], [-2.2, -0.5], [-2.2, 1]]);
          f.fill(c.third, [[-1.2, 1], [-1.6, -0.5], [-2.2, -0.5], [-2.2, 1]]);
          f.fill(c.second, [[-0.42, 1], [-0.82, -0.5], [-1.02, -0.5], [-0.62, 1]]);
          f.fill(c.second, [[2.2, -0.02], [2.2, -0.5], [-0.82, -0.5], [-0.7, -0.06], [0.7, -0.06], [1.4, -0.02]]);
        },
        roof(f, c) {
          f.fill(c.stripe, [[-2.2, 1], [-0.62, 1], [-0.95, 0], [-0.62, -1], [-2.2, -1]]);
          f.fill(c.second, [[-0.42, 1], [-0.62, 1], [-0.95, 0], [-0.62, -1], [-0.42, -1], [-0.75, 0]]);
          f.fill(c.second, [[2.2, 0.3], [1.0, 0.12], [1.0, -0.12], [2.2, -0.3]]);
        },
        ends(f, c, back) {
          if (back) f.rect(c.third, -1, 0.6, 2, 1.2);
        },
      },
    },
  ],
  cabin: {
    side: 1, apart: 0.345, eye: [0.58, -0.3], hoop: -0.62,
    trim: '#454b51', seat: '#4a525a', belts: '#c22a25', suit: '#25386f', helmet: '#f1efe8', cage: '#c9ced1',
    wheel: { y: 0.275, z: 0.13, tilt: 0.4, r: 0.172, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], rim: '#191b1e', metal: '#2c3136', hub: '#c79a3a', mark: '#e8c62f' },
    panels: [
      {
        at: [0.345, 0.372, 0.338], size: [0.44, 0.135], tilt: 0.2, back: '#c3c8ca', face: '#121417', ink: '#e85a3a', needle: '#ffb14a',
        dials: [
          { shows: 'speed', x: 0.125, y: 0.002, r: 0.052, max: 220, step: 40 },
          { shows: 'rpm', x: 0, y: 0.004, r: 0.056, max: 10, step: 2, red: 7.5 },
          { shows: 'boost', x: -0.128, y: 0.002, r: 0.042, max: 3, step: 1 },
        ],
        lamps: [[0.065, 0.05, 0.012, '#2f9a55'], [0.065, -0.05, 0.012, '#d0302a'], [-0.068, 0.05, 0.012, '#2f9a55'], [-0.068, -0.05, 0.012, '#e8a42a']],
      },
      {
        at: [0.0, 0.352, 0.342], size: [0.22, 0.12], tilt: 0.2, back: '#22262a', face: '#121417', ink: '#e85a3a', needle: '#ffb14a',
        dials: [
          { shows: 'still', x: 0.052, y: 0.012, r: 0.036, max: 4, step: 1, rest: 0.46 },
          { shows: 'still', x: -0.052, y: 0.012, r: 0.036, max: 4, step: 1, rest: 0.62 },
        ],
        lamps: [[0.08, -0.043, 0.014, '#c23a30'], [0.045, -0.043, 0.014, '#d9d6cc'], [0.01, -0.043, 0.014, '#d9d6cc'], [-0.025, -0.043, 0.014, '#2f9a55'], [-0.06, -0.043, 0.014, '#e8a42a']],
      },
    ],
    gear: { at: [0.06, -0.06, 0.06], long: 0.3, lean: -0.12, color: '#17191c' },
    brake: { at: [-0.02, -0.06, -0.02], long: 0.27, lean: 0.12, color: '#c22a25' },
    fit(p) {
      const dash = '#3c4248';
      const soft = '#2c3136';
      return [
        // The long flat shelf under the windscreen and the square front of the board.
        block(1.34, 0.05, 0.42, 0, 0.352, 0.56, soft, 0.02),
        block(1.34, 0.2, 0.09, 0, 0.235, 0.41, dash, 0.02),
        // Hood over the instruments, cheeks beside them.
        block(0.5, 0.022, 0.16, 0.345, 0.452, 0.4, soft, 0.01),
        block(0.022, 0.15, 0.15, 0.585, 0.38, 0.4, soft, 0.008),
        block(0.022, 0.15, 0.15, 0.108, 0.38, 0.4, soft, 0.008),
        block(0.47, 0.15, 0.02, 0.345, 0.375, 0.375, soft, 0.006),
        block(0.23, 0.13, 0.03, 0, 0.352, 0.375, dash, 0.008),
        // Fuses and cables below, a radio, the box between the seats.
        block(0.23, 0.13, 0.05, 0, 0.215, 0.35, '#1a1d20', 0.01),
        ...[0.07, 0.035, 0, -0.035, -0.07].map((x) => block(0.018, 0.03, 0.016, x, 0.24, 0.32, x > 0.05 ? '#c23a30' : '#8d969b', 0.004)),
        block(0.19, 0.045, 0.02, 0, 0.185, 0.323, '#0d1013', 0.004),
        // The distance meter and the lamp of the one who reads the notes.
        block(0.24, 0.1, 0.07, -0.33, 0.385, 0.4, '#b9bfc2', 0.01),
        block(0.09, 0.03, 0.01, -0.28, 0.4, 0.362, '#5a120e', 0.003),
        block(0.09, 0.03, 0.01, -0.385, 0.4, 0.362, '#5a120e', 0.003),
        ...[-0.26, -0.3, -0.36, -0.4].map((x) => block(0.014, 0.014, 0.014, x, 0.36, 0.362, '#22262a', 0.004)),
        tube([-0.52, 0.3, 0.36], [-0.5, 0.45, 0.26], 0.006, '#22262a'),
        tube([0.345, 0.275, 0.14], [0.345, 0.2, 0.4], 0.03, '#17191c', 9),
        ...[1, -1].map((s) => block(0.03, 0.3, 0.95, s * (p.cab.low(0) - 0.05), 0.2, 0.1, '#30353a', 0.01)),
        // Mirror and visors under the roof.
        block(0.19, 0.045, 0.02, -0.02, 0.715, 0.22, '#0e1114', 0.01),
      ];
    },
  },
  extras(c, p) {
    const { nose } = p;
    return [
      bumper(p, 1, { low: -0.27, high: 0.045, out: 0.075, wrap: 0.3, round: 0.1, color: c.paint }),
      bumper(p, -1, { low: -0.24, high: 0.055, out: 0.075, wrap: 0.3, round: 0.12, color: c.back }),
      ...intake(0, -0.045, nose + 0.072, 1.0, 0.075, 7, 0, c.paint),
      ...intake(0, -0.155, nose + 0.074, 1.06, 0.075, 3, 1, c.paint),
      block(1.36, 0.02, 0.12, 0, -0.275, nose + 0.01, RUBBER, 0.008),
      // Grille: dark net in a bright frame with a plain shield in the middle.
      block(0.62, 0.142, 0.03, 0, 0.142, nose + 0.012, CHROME, 0.012),
      block(0.592, 0.114, 0.03, 0, 0.142, nose + 0.016, '#0c0e10', 0.008),
      ...[-0.036, -0.018, 0, 0.018, 0.036].map((y) => block(0.585, 0.004, 0.008, 0, 0.142 + y, nose + 0.032, '#4d565c', 0.002)),
      solid(new CylinderGeometry(0.03, 0.008, 0.012, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(0, 0.162, nose + 0.035), CHROME),
      block(0.012, 0.1, 0.012, 0, 0.139, nose + 0.033, CHROME, 0.003),
      ...both((s) => [
        block(0.17, 0.048, 0.05, s * 0.655, -0.02, nose + 0.045, '#e8842a', 0.01),
        // Mirrors at the foot of the pillar.
        block(0.15, 0.1, 0.09, s * 0.83, 0.475, 0.5, c.paint, 0.03),
        block(0.13, 0.08, 0.01, s * 0.83, 0.475, 0.452, '#39444c', 0.004),
        block(0.08, 0.03, 0.05, s * 0.74, 0.45, 0.51, RUBBER, 0.01),
        // Posts of the board on the roof.
        block(0.02, 0.09, 0.13, s * 0.545, 0.835, -1.2, c.paint, 0.008),
        block(0.07, 0.07, 1.62, s * 0.79, -0.24, 0, c.paint, 0.025),
      ]),
      // The board leans back and carries the colours of the car.
      block(1.14, 0.15, 0.024, 0, 0, 0, c.paint, 0.01).rotateX(-0.62).translate(0, 0.895, -1.27),
      block(1.14, 0.03, 0.028, 0, 0.045, 0, c.stripe, 0.006).rotateX(-0.62).translate(0, 0.895, -1.27),
      wing(1.1, 0.12, 0.016, 0.05, 0.815, -1.2, c.paint),
      block(0.3, 0.05, 0.2, 0, 0.852, -0.22, c.paint, 0.02),
      block(0.24, 0.03, 0.02, 0, 0.857, -0.118, '#0c0e10', 0.006),
      tube([0.3, 0.83, -0.05], [0.3, 1.16, -0.26], 0.004, DARK, 5),
      // Wiper of the rear window.
      tube([0, 0.45, -1.815], [0.28, 0.52, -1.72], 0.007, RUBBER, 5),
      block(0.05, 0.04, 0.08, 0, 0.43, -1.83, STEEL, 0.01),
    ];
  },
};
