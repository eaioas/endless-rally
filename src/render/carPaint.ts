import { clamp } from '../core/rng';
import { SHEET, cabinBase, type Plan } from './carShell';

export interface Livery {
  name: string;
  paint: number;
  stripe: number;
  second: number;
  /** Paint schemes that belong to one car: a fourth colour, wheels, number and drawings of their own. */
  third?: number;
  /** Colours of the front and the rear bumper where they are not those of the car. */
  front?: number;
  back?: number;
  rim?: string;
  number?: string;
  draw?: Partial<Pick<Graphics, 'side' | 'roof' | 'ends'>>;
}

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
export const groove = (f: Face, pts: P2[], width = 2.5) => {
  f.line(pts.map(([a, b]) => [a + 0.008, b - 0.008]), 1.6, 'rgba(255,255,255,0.2)');
  f.line(pts, width);
};

export interface Colors {
  paint: string;
  stripe: string;
  second: string;
  third: string;
  front: string;
  back: string;
}

export const colorsOf = (l: Livery): Colors => ({ paint: css(l.paint), stripe: css(l.stripe), second: css(l.second), third: css(l.third ?? l.second), front: css(l.front ?? l.paint), back: css(l.back ?? l.paint) });

/** What makes one car's paintwork its own. */
export interface Graphics {
  number: string;
  /** Position and size of the number disc on the door: z, y, radius. */
  door: [number, number, number];
  /** Panes of the side glass, front and rear edge of each. */
  panes: [number, number][];
  side(f: Face, c: Colors): void;
  roof(f: Face, c: Colors): void;
  ends(f: Face, c: Colors, back: boolean): void;
  /** What is drawn over the colours: shut lines and handles, bonnet and boot, nose, tail. */
  own: { side(f: Face, belt: (z: number) => number): void; top(f: Face): void; front(f: Face, c: Colors): void; back(f: Face, c: Colors, number: string): void };
}

/** A band of paint along a line, `off` metres beside it. */
export function ribbon(line: P2[], off: number, width: number): P2[] {
  const side = (d: number) =>
    line.map(([a, b], i): P2 => {
      const [pa, pb] = line[Math.max(0, i - 1)];
      const [na, nb] = line[Math.min(line.length - 1, i + 1)];
      const long = Math.hypot(na - pa, nb - pb) || 1;
      return [a - ((nb - pb) / long) * d, b + ((na - pa) / long) * d];
    });
  return [...side(off + width / 2), ...side(off - width / 2).reverse()];
}

/** 3 by 5 digits: drawn by hand, so they never wait for a font to load. */
export const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001011010010', '8': '111101111101111', '9': '111101111001111', R: '110101110101101',
};

/** Draws the whole skin of the car: colour blocks first, then glass, shut lines and lamps on top. clear = the windows are holes in it. */
export function paintSheet(p: Plan, livery: Livery, drawn: Graphics, clear = false): HTMLCanvasElement {
  const art: Graphics = { ...drawn, ...livery.draw, number: livery.number ?? drawn.number };
  const S = SHEET;
  const cv = document.createElement('canvas');
  cv.width = S.w;
  cv.height = S.h;
  const g = cv.getContext('2d')!;
  const c = colorsOf(livery);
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
    if (!clear) return;
    // Nothing is left of the paint, and the edge of the hole is soft: close to the eye a sharp one shows the points it is made of.
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fill();
    g.restore();
    g.save();
    g.globalAlpha = 0.34;
    for (const wide of [10, 8, 6, 4, 2]) {
      g.lineWidth = wide;
      g.stroke();
    }
    g.restore();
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
    for (const [from, to] of art.panes) pane(from, to);
    // A ghost has dark glass with a gleam on it instead of holes.
    if (!clear) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const [from] of art.panes) {
        const z = from - 0.08;
        const [lo, hi] = [cabinBase(p, z) + 0.06, cab.roof(z - 0.2) - 0.075];
        f.fill('rgba(150,190,215,0.17)', [[z, lo], [z - 0.2, hi], [z - 0.3, hi], [z - 0.12, lo]]);
      }
      g.restore();
    }
    art.own.side(f, (z) => p.belt(z));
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
    art.own.top(f);
  }

  for (const [ox, back] of [[0, true], [S.front, false]] as const) {
    const f = face((x) => ox + (x + S.x0) * S.scale, (y) => S.ends + (0.55 - y) * S.scale + 10);
    art.ends(f, c, back);
    if (back) art.own.back(f, c, art.number);
    else art.own.front(f, c);
  }
  return cv;
}
