import { clamp } from '../core/rng';
import { SHEET, cabinBase, type Plan } from './carShell';

export interface Livery {
  name: string;
  paint: number;
  stripe: number;
  second: number;
}

export const LIVERIES: Livery[] = [
  { name: 'Белый', paint: 0xf2eee2, stripe: 0xe8622a, second: 0x1d6f7c },
  { name: 'Синий', paint: 0x2f5fb0, stripe: 0xf5d04a, second: 0xf1eee4 },
  { name: 'Красный', paint: 0xc93a2c, stripe: 0xf4f0e4, second: 0x25282d },
  { name: 'Зелёный', paint: 0x2f8059, stripe: 0xf5d04a, second: 0xeee8d6 },
  { name: 'Чёрный', paint: 0x32363d, stripe: 0xe8622a, second: 0xd9c08a },
];

export const DARK = '#1b2024';
const LINE = 'rgba(12,16,20,0.72)';
type P2 = [number, number];
export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

/** Drawing tools for one face of the car, in metres. */
export interface Face {
  fill(color: string, pts: P2[]): void;
  line(pts: P2[], width?: number, color?: string): void;
  rect(color: string, a: number, b: number, w: number, h: number): void;
  disc(color: string, a: number, b: number, r: number): void;
  digits(text: string, a: number, b: number, h: number, color: string): void;
}

/** A seam between two panels: a dark line, and light on the edge behind it. */
const groove = (f: Face, pts: P2[], width = 2.5) => {
  f.line(pts.map(([a, b]) => [a + 0.008, b - 0.008]), 1.6, 'rgba(255,255,255,0.2)');
  f.line(pts, width);
};

export interface Colors {
  paint: string;
  stripe: string;
  second: string;
}

/** What makes one car's paintwork its own. */
export interface Graphics {
  number: string;
  /** Position and size of the number disc on the door: z, y, radius. */
  door: [number, number, number];
  /** Shut lines of the door, front and back, and the pillar behind it. */
  doorLines: [number, number];
  pillar: number;
  /** Rear end of the side glass. */
  glassEnd: number;
  /** Lamps on the tail: inner edge, outer edge, top, height. */
  tail: [number, number, number, number];
  /** Headlamps built into the nose; null when the car only has round lamps. */
  head: [number, number, number, number] | null;
  grille: [half: number, top: number, height: number];
  side(f: Face, c: Colors): void;
  roof(f: Face, c: Colors): void;
  ends(f: Face, c: Colors, back: boolean): void;
}

/** 3 by 5 digits: drawn by hand, so they never wait for a font to load. */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001011010010', '8': '111101111101111', '9': '111101111001111',
};

/** Draws the whole skin of the car: colour blocks first, then glass, shut lines and lamps on top. */
export function paintSheet(p: Plan, livery: Livery, art: Graphics): HTMLCanvasElement {
  const S = SHEET;
  const cv = document.createElement('canvas');
  cv.width = S.w;
  cv.height = S.h;
  const g = cv.getContext('2d')!;
  const c: Colors = { paint: css(livery.paint), stripe: css(livery.stripe), second: css(livery.second) };
  g.fillStyle = c.paint;
  g.fillRect(0, 0, cv.width, cv.height);
  g.lineJoin = 'round';

  const face = (X: (a: number) => number, Y: (b: number) => number): Face => {
    const path = (pts: P2[]) => {
      g.beginPath();
      pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))));
    };
    return {
      fill(color, pts) {
        g.fillStyle = color;
        path(pts);
        g.closePath();
        g.fill();
      },
      line(pts, width = 2.5, color = LINE) {
        g.strokeStyle = color;
        g.lineWidth = width;
        path(pts);
        g.stroke();
      },
      rect(color, a, b, w, h) {
        g.fillStyle = color;
        const x = Math.min(X(a), X(a + w));
        g.fillRect(x, Y(b), w * S.scale, h * S.scale);
      },
      disc(color, a, b, r) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(X(a), Y(b), r * S.scale, 0, 7);
        g.fill();
      },
      digits(text, a, b, h, color) {
        const cell = (h * S.scale) / 5;
        const width = (text.length * 4 - 1) * cell;
        g.fillStyle = color;
        [...text].forEach((ch, n) => {
          [...GLYPHS[ch]].forEach((bit, i) => {
            if (bit === '1') g.fillRect(X(a) - width / 2 + (n * 4 + (i % 3)) * cell, Y(b) - 2.5 * cell + Math.floor(i / 3) * cell, cell + 0.6, cell + 0.6);
          });
        });
      },
    };
  };
  const glass = (pts: P2[], X: (a: number) => number, Y: (b: number) => number, top: number, height: number) => {
    const shade = g.createLinearGradient(0, top, 0, top + height);
    shade.addColorStop(0, '#31485a');
    shade.addColorStop(0.45, '#16222c');
    shade.addColorStop(1, '#0d151b');
    g.fillStyle = shade;
    g.beginPath();
    pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))));
    g.closePath();
    g.fill();
    g.strokeStyle = '#0a0d10';
    g.lineWidth = 7;
    g.stroke();
  };

  const { cab } = p;
  for (const [oy, dir] of [[0, -1], [S.right, 1]] as const) {
    const X = (z: number) => (dir * z - S.z0) * S.scale;
    const Y = (y: number) => oy + (1.1 - (y - S.y0)) * S.scale + 60;
    const f = face(X, Y);
    art.side(f, c);
    // The flank turns away from the sky towards the ground.
    const fall = g.createLinearGradient(0, Y(0.36), 0, Y(-0.3));
    fall.addColorStop(0, 'rgba(255,255,255,0.16)');
    fall.addColorStop(0.3, 'rgba(255,255,255,0)');
    fall.addColorStop(0.55, 'rgba(8,12,20,0)');
    fall.addColorStop(1, 'rgba(8,12,20,0.34)');
    g.fillStyle = fall;
    g.fillRect(0, Y(0.62), S.w, 0.95 * S.scale);
    f.fill(DARK, [[2.2, -0.5], [2.2, -0.17], [-2.2, -0.17], [-2.2, -0.5]]);

    // Side glass follows the roof line; pillars are simply what is left between the panes.
    const pane = (from: number, to: number) => {
      const upper: P2[] = [];
      const lower: P2[] = [];
      for (let i = 0; i <= 16; i++) {
        const z = from + ((to - from) * i) / 16;
        const top = cab.roof(z) - 0.062;
        const base = cabinBase(p, z) + 0.05;
        if (top <= base + 0.01) continue;
        upper.push([z, top]);
        lower.unshift([z, base]);
      }
      if (upper.length > 2) glass([...upper, ...lower], X, Y, Y(cab.roof((from + to) / 2)), 0.36 * S.scale);
    };
    pane(cab.front - 0.16, art.pillar + 0.045);
    pane(art.pillar - 0.045, art.glassEnd);
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const z of [art.pillar + 0.42, art.pillar - 0.2]) {
      const [lo, hi] = [cabinBase(p, z) + 0.06, cab.roof(z - 0.2) - 0.075];
      f.fill('rgba(150,190,215,0.17)', [[z, lo], [z - 0.2, hi], [z - 0.3, hi], [z - 0.12, lo]]);
    }
    g.restore();

    // Shut lines, handle, filler cap, shoulder highlight.
    const [d1, d2] = art.doorLines;
    const belt = (z: number) => p.belt(z);
    groove(f, [[d1 + 0.05, belt(d1) + 0.09], [d1 + 0.05, 0.08], [d1, -0.18], [d2 + 0.08, -0.18], [d2, 0.08], [d2, belt(d2) + 0.09]]);
    groove(f, [[d1 + 0.05, belt(d1) + 0.02], [p.nose - 0.06, belt(p.nose - 0.06) + 0.01]], 2);
    groove(f, [[d2, belt(d2) + 0.02], [p.tail + 0.06, belt(p.tail + 0.06) + 0.01]], 2);
    f.rect('#14181c', d2 + 0.09, belt(d2) - 0.02, 0.12, 0.035);
    f.rect('rgba(255,255,255,0.45)', d2 + 0.09, belt(d2) - 0.02, 0.12, 0.009);
    // Slots that let the heat out behind the front wheel, and a lamp on the wing.
    const slot = p.axle - p.archR - 0.07;
    if (slot - 0.16 > d1 + 0.05) for (let i = 0; i < 3; i++) f.fill('#14181c', [[slot - i * 0.045, belt(slot) - 0.05], [slot - 0.022 - i * 0.045, belt(slot) - 0.05], [slot - 0.05 - i * 0.045, belt(slot) - 0.15], [slot - 0.028 - i * 0.045, belt(slot) - 0.15]]);
    f.rect('#f08a24', p.nose - 0.34, belt(p.nose - 0.34) - 0.05, 0.075, 0.032);
    f.line([[d1, belt(d1) - 0.035], [d2, belt(d2) - 0.035]], 2, 'rgba(255,255,255,0.3)');
    g.strokeStyle = LINE;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(X(p.tail + 0.42), Y(belt(p.tail + 0.42) - 0.03), 11, 0, 7);
    g.stroke();
    const [nz, ny, nr] = art.door;
    f.disc(DARK, nz, ny, nr + 0.018);
    f.disc('#f6f4ec', nz, ny, nr);
    f.digits(art.number, nz, ny, nr * 1.15, '#14181c');
  }

  {
    const X = (z: number) => (z - S.z0) * S.scale;
    const Y = (x: number) => S.top + (0.96 - x) * S.scale;
    const f = face(X, Y);
    art.roof(f, c);
    const screen = (z0: number, z1: number) => {
      const w0 = cab.low(z0) - 0.075;
      const w1 = clamp(cab.high(z1) - 0.045, 0, w0);
      glass([[z0, w0], [z1, w1], [z1, -w1], [z0, -w0]], X, Y, Y(0.55), 1.1 * S.scale);
    };
    screen(cab.front - 0.03, cab.roofFront + 0.06);
    screen(cab.back + 0.05, cab.roofBack - 0.06);
    // Behind the rear glass: two seats between the bars of the cage.
    {
      const [z0, z1] = [cab.back + 0.05, cab.roofBack - 0.06];
      const at = (t: number) => z0 + (z1 - z0) * t;
      f.line([[at(0.2), 0.46], [at(0.94), 0.3], [at(0.94), -0.3], [at(0.2), -0.46]], 5, 'rgba(120,142,158,0.5)');
      f.line([[at(0.24), 0.4], [at(0.9), -0.24]], 4, 'rgba(120,142,158,0.34)');
      for (const side of [1, -1]) f.fill('rgba(4,8,12,0.7)', [[at(0.1), side * 0.38], [at(0.55), side * 0.36], [at(0.72), side * 0.3], [at(0.72), side * 0.17], [at(0.55), side * 0.11], [at(0.1), side * 0.09]]);
    }
    // A strip against the sun along the top of the windscreen.
    {
      const [z0, z1] = [cab.front - 0.03, cab.roofFront + 0.06];
      const t = 0.76;
      const z = z0 + (z1 - z0) * t;
      const wide = (q: number) => (cab.low(z0) - 0.075) * (1 - q) + clamp(cab.high(z1) - 0.045, 0, cab.low(z0) - 0.075) * q;
      f.fill(c.stripe, [[z, wide(t) - 0.02], [z1 + 0.015, wide(1) - 0.02], [z1 + 0.015, -wide(1) + 0.02], [z, -wide(t) + 0.02]]);
    }
    const n = p.nose;
    const w = p.half(n - 0.15) * 0.8;
    groove(f, [[n - 0.1, w], [cab.front + 0.03, w + 0.06], [cab.front + 0.03, -w - 0.06], [n - 0.1, -w]], 3);
    // Vents in the bonnet, three slats each.
    for (const s of [1, -1]) {
      const z = (n + cab.front) / 2 + 0.06;
      f.rect('#14181c', z - 0.12, s * w * 0.4 + 0.1, 0.24, 0.2);
      for (let i = 0; i < 3; i++) f.rect('#39424a', z - 0.1 + i * 0.075, s * w * 0.4 + 0.085, 0.03, 0.17);
    }
    for (const s of [1, -1]) {
      f.disc('#cfd6da', n - 0.17, s * w * 0.72, 0.02);
      // Wipers.
      f.line([[cab.front - 0.03, s * 0.08], [cab.front - 0.2, s * 0.42]], 4, '#07090b');
    }
    for (let i = 1; i < 5; i++) {
      const z = cab.back + 0.05 + ((cab.roofBack - cab.back - 0.11) * i) / 5;
      f.line([[z, 0.46], [z, -0.46]], 1.5, 'rgba(190,120,90,0.35)');
    }
  }

  for (const [ox, back] of [[0, true], [S.front, false]] as const) {
    const f = face((x) => ox + (x + S.x0) * S.scale, (y) => S.ends + (0.55 - y) * S.scale + 10);
    art.ends(f, c, back);
    f.rect(DARK, -1, -0.02, 2, 0.6);
    if (back) {
      const [x0, x1, y, h] = art.tail;
      f.rect('#101418', -x1 - 0.02, y + 0.015, x1 * 2 + 0.04, h + 0.03);
      for (const s of [1, -1]) {
        const w = x1 - x0;
        const left = s > 0 ? x0 : -x1;
        f.rect('#c7201b', left, y, w, h);
        f.rect('#f08a24', s > 0 ? x1 - w * 0.26 : -x1, y, w * 0.26, h);
        f.rect('#f1ece0', s > 0 ? x0 : -x0 - w * 0.16, y, w * 0.16, h);
        // Ribs in the glass of the lamps, a bulb behind it, a dark rim around.
        for (let i = 1; i < 6; i++) f.rect('rgba(60,6,6,0.3)', left, y - (h * i) / 6, w, 0.006);
        f.disc('rgba(255,150,110,0.55)', left + w * 0.5, y - h * 0.3, h * 0.17);
        f.rect('rgba(255,255,255,0.3)', left, y, w, 0.02);
        f.rect('rgba(0,0,0,0.35)', left, y - h * 0.52, w, 0.01);
      }
      // The lid of the boot, its lock, and the frame of the plate.
      const lid = y + 0.035;
      groove(f, [[-x1 + 0.02, lid + 0.09], [-x1 + 0.04, lid], [x1 - 0.04, lid], [x1 - 0.02, lid + 0.09]]);
      f.disc('#cfd6da', 0, y + 0.06, 0.018);
      f.rect('#0a0d10', -0.165, y - h * 0.12 + 0.012, 0.33, 0.139);
      f.rect('#f7c92b', -0.15, y - h * 0.12, 0.3, 0.115);
      f.digits(art.number, 0, y - h * 0.12 - 0.057, 0.075, '#14181c');
    } else {
      const [half, y, h] = art.grille;
      f.rect('#101418', -half, y, half * 2, h);
      for (let i = 1; i < h / 0.03; i++) f.rect('#39424a', -half * 0.94, y - i * 0.03, half * 1.88, 0.009);
      for (let i = 1; i < 8; i++) f.rect('#0a0d10', -half + (half * 2 * i) / 8, y, 0.012, h);
      f.rect('rgba(255,255,255,0.35)', -half, y, half * 2, 0.008);
      if (art.head) {
        const [x0, x1, hy, hh] = art.head;
        for (const s of [1, -1]) {
          f.rect('#0c0f12', s > 0 ? x0 - 0.015 : -x1 - 0.015, hy + 0.012, x1 - x0 + 0.03, hh + 0.024);
          f.rect('#eef4f6', s > 0 ? x0 : -x1, hy, x1 - x0, hh);
          f.rect('rgba(110,140,165,0.5)', s > 0 ? x0 : -x1, hy - hh * 0.5, x1 - x0, 0.012);
          f.rect('#f08a24', s > 0 ? x1 : -x1 - 0.05, hy, 0.05, hh);
        }
      }
    }
  }
  return cv;
}
