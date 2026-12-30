import { clamp, lerp, smoothstep } from '../core/rng';
import { carById } from '../physics/cars';
import { designOf, shiftOf } from './carBodies';
import { WHEEL_Y, cabinBase } from './carShell';

/** Red, green, blue as the lighting works with them. */
interface Tone {
  r: number;
  g: number;
  b: number;
}

/** What the wheels can throw at the car. */
export type Stuff = 'dust' | 'sand' | 'mud' | 'slurry' | 'snow' | 'grass';

interface Habit {
  /** Drops per metre rolled by one wheel, their size in metres and how thick they stick. */
  drops: number;
  small: number;
  large: number;
  thick: number;
  /** The thin film that settles everywhere: per metre, and where it stops growing. */
  film: number;
  most: number;
  /** The same for the wheels themselves. */
  wheel: number;
}
const HABITS: Record<Stuff, Habit> = {
  dust: { drops: 0.006, small: 0.025, large: 0.05, thick: 0.72, film: 0.0026, most: 0.44, wheel: 0.5 },
  sand: { drops: 0.005, small: 0.03, large: 0.05, thick: 0.66, film: 0.005, most: 0.48, wheel: 0.6 },
  mud: { drops: 1.5, small: 0.02, large: 0.1, thick: 1, film: 0.003, most: 0.36, wheel: 1 },
  slurry: { drops: 0.4, small: 0.02, large: 0.05, thick: 0.74, film: 0.0036, most: 0.36, wheel: 0.7 },
  snow: { drops: 0.34, small: 0.05, large: 0.13, thick: 0.95, film: 0.0036, most: 0.42, wheel: 0.75 },
  grass: { drops: 0.24, small: 0.02, large: 0.055, thick: 0.8, film: 0.0016, most: 0.3, wheel: 0.6 },
};

/** Side of one point of the sheet in metres, and the piece of space every face covers. */
export const CELL = 0.03;
const LONG = 160;
const WIDE = 70;
const TALL = 54;
export const BACK = -2.4;
export const FLOOR = -0.55;
export const LEFT = 1.05;
/** The sheet: left and right flank, the view from above, and tail and nose beside each other. Two empty rows between them. */
export const DIRT = { w: 164, h: TALL * 3 + WIDE + 6, right: TALL + 2, top: TALL * 2 + 4, ends: TALL * 2 + WIDE + 6, nose: 82 };

/** What is left after water has dried: this thin, and paler than the dirt was. */
const TRACE = 0.1;
/** Thicker than this the dirt covers the paint completely, see GRIME in carModel.ts. */
export const CAKE = 0.5;

type Face = 'left' | 'right' | 'top' | 'tail' | 'nose';
const FACES: Record<Face, { col: number; row: number; w: number; h: number }> = {
  left: { col: 0, row: 0, w: LONG, h: TALL },
  right: { col: 0, row: DIRT.right, w: LONG, h: TALL },
  top: { col: 0, row: DIRT.top, w: LONG, h: WIDE },
  tail: { col: 0, row: DIRT.ends, w: WIDE, h: TALL },
  nose: { col: DIRT.nose, row: DIRT.ends, w: WIDE, h: TALL },
};

/** The lines of a car that matter for dirt, in car space. */
export interface DirtShape {
  front: number;
  rear: number;
  track: number;
  arch: number;
  nose: number;
  tail: number;
  sill: number;
  /** Where the windscreen begins at its foot. */
  screen: number;
  /** 0 = paint, 1 = glass, 2 = glass that the wipers reach. a, b = place on the face in metres. */
  glass(face: Face, a: number, b: number): 0 | 1 | 2;
}

export function dirtShape(id: string): DirtShape {
  const { config } = carById(id);
  const { plan: p, art } = designOf(id);
  const mid = shiftOf(id);
  const { cab } = p;
  const side = art.panes;
  const pane = (z: number, x: number, z0: number, z1: number) => {
    if (z < Math.min(z0, z1) || z > Math.max(z0, z1)) return false;
    return Math.abs(x) < lerp(cab.low(z0) - 0.075, cab.high(z1) - 0.045, (z - z0) / (z1 - z0));
  };
  const [foot, head] = [cab.front - 0.03, cab.roofFront + 0.06];
  const slope = Math.hypot(foot - head, cab.roof(head) - cab.roof(foot));
  return {
    front: config.frontAxle,
    rear: -config.rearAxle,
    track: p.track,
    arch: p.archR,
    nose: p.nose + mid,
    tail: p.tail + mid,
    sill: -0.26,
    screen: cab.front + mid,
    glass(face, a, b) {
      if (face === 'tail' || face === 'nose') return 0;
      const z = a - mid;
      if (face !== 'top') return side.some(([from, to]) => z < from && z > to) && b > cabinBase(p, z) + 0.04 && b < cab.roof(z) - 0.055 ? 1 : 0;
      if (pane(z, b, cab.back + 0.05, cab.roofBack - 0.06)) return 1;
      if (!pane(z, b, foot, head)) return 0;
      // Two blades that swing together, each around a point at the foot of the glass.
      const up = ((foot - z) / (foot - head)) * slope;
      return [0.3, -0.24].some((x) => {
        const r = Math.hypot(b - x, up);
        const turn = Math.atan2(up, x - b);
        return r > 0.1 && r < 0.56 && turn > 0.12 && turn < 2.75;
      })
        ? 2
        : 1;
    },
  };
}

interface Runner {
  face: Face;
  a: number;
  b: number;
  left: number;
}

/**
 * The dirt on one car, drawn on a small sheet: how thick it lies at every point, and of what colour.
 * Everything lands where it is thrown, so no two drives look the same. Knows nothing about the screen.
 */
export class CarDirt {
  /** Red, green and blue as square roots, so that dark tones keep their steps, and the thickness. For the graphics card. */
  readonly data = new Uint8Array(DIRT.w * DIRT.h * 4);
  /** True when the sheet has changed since it was printed last. */
  stale = true;
  /** For every wheel: red, green, blue, amount. */
  readonly wheels = [0, 1, 2, 3].map(() => ({ r: 0.2, g: 0.15, b: 0.1, a: 0 }));
  private readonly thick = new Float32Array(DIRT.w * DIRT.h);
  private readonly tone = new Float32Array(DIRT.w * DIRT.h * 3);
  private readonly kind = new Uint8Array(DIRT.w * DIRT.h);
  private readonly due = new Float32Array(8);
  private readonly runners: Runner[] = [];
  private wait = 0;
  private wiping = 0;
  private melting = 0;

  constructor(
    private readonly shape: DirtShape,
    private readonly rng: () => number = Math.random,
  ) {
    for (const [name, f] of Object.entries(FACES) as [Face, (typeof FACES)[Face]][]) {
      for (let r = 0; r < f.h; r++) for (let c = 0; c < f.w; c++) this.kind[(f.row + r) * DIRT.w + f.col + c] = shape.glass(name, ...this.place(name, c + 0.5, r + 0.5));
    }
  }

  clear() {
    this.thick.fill(0);
    for (const w of this.wheels) w.a = 0;
    this.due.fill(0);
    this.runners.length = 0;
    this.stale = true;
  }

  /** Metres on a face from its points: along the car and up, along and across, across and up. */
  private place(face: Face, c: number, r: number): [number, number] {
    if (face === 'top') return [BACK + c * CELL, r * CELL - LEFT];
    if (face === 'tail' || face === 'nose') return [c * CELL - LEFT, FLOOR + r * CELL];
    return [BACK + c * CELL, FLOOR + r * CELL];
  }

  private col(face: Face, a: number): number {
    return (a - (face === 'tail' || face === 'nose' ? -LEFT : BACK)) / CELL;
  }

  private row(face: Face, b: number): number {
    return (b - (face === 'top' ? -LEFT : FLOOR)) / CELL;
  }

  /** Runs over the points of a tilted ellipse on a face; d = 0 in the middle, 1 at the rim. */
  private brush(face: Face, a: number, b: number, long: number, wide: number, turn: number, paint: (i: number, d: number) => void) {
    const f = FACES[face];
    const [cx, cy] = [this.col(face, a), this.row(face, b)];
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const [l, w] = [Math.max(long / CELL, 0.8), Math.max(wide / CELL, 0.8)];
    const reach = Math.max(l, w);
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(f.h - 1, Math.ceil(cy + reach)); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(f.w - 1, Math.ceil(cx + reach)); x++) {
        const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
        const d = Math.hypot((dx * c + dy * s) / l, (dy * c - dx * s) / w);
        if (d < 1) paint((f.row + y) * DIRT.w + f.col + x, d);
      }
    }
    this.stale = true;
  }

  private mix(i: number, tone: Tone, k: number, light = 1) {
    const t = this.tone;
    t[i * 3] += (tone.r * light - t[i * 3]) * k;
    t[i * 3 + 1] += (tone.g * light - t[i * 3 + 1]) * k;
    t[i * 3 + 2] += (tone.b * light - t[i * 3 + 2]) * k;
  }

  /** A drop that sticks: it covers what was there, and has a colour of its own. long = how far it is drawn out along its way. */
  private splat(face: Face, a: number, b: number, r: number, turn: number, thick: number, tone: Tone, long = 1.1 + 0.8 * this.rng()) {
    const { rng, thick: t, kind } = this;
    const f = FACES[face];
    const at = (f.row + clamp(Math.floor(this.row(face, b)), 0, f.h - 1)) * DIRT.w + f.col + clamp(Math.floor(this.col(face, a)), 0, f.w - 1);
    // Smooth glass keeps only every third drop.
    if (kind[at] && rng() > 0.33) return;
    const light = 0.86 + 0.28 * rng();
    this.brush(face, a, b, r * Math.min(long, 2.8), r, turn, (i, d) => {
      const v = thick * smoothstep(1, 0.35, d);
      if (v <= 0.03) return;
      this.mix(i, tone, t[i] < 0.02 ? 1 : clamp(v * 1.3, 0, 1), light);
      t[i] = Math.min(1, Math.max(t[i], v) + v * 0.05);
    });
  }

  /** A thin layer over a wide place. It also settles on older dirt and slowly takes its colour away. */
  private film(face: Face, a: number, b: number, r: number, add: number, most: number, tone: Tone) {
    const { thick: t, kind } = this;
    this.brush(face, a, b, r, r * 0.8, 0, (i, d) => {
      const glass = kind[i] ? 0.72 : 1;
      const v = add * (1 - d * d) * glass;
      this.mix(i, tone, t[i] < 0.004 ? 1 : clamp((v / (t[i] + v)) * 1.2, 0, 1));
      if (t[i] < most * glass) t[i] = Math.min(most * glass, t[i] + v);
    });
  }

  /**
   * One wheel rolls over something. wheel: 0, 1 = front, 2, 3 = rear, even = left. metres = rolled since the last call,
   * power = 0..1.5 how hard it is thrown, aside = speed to the left in m/s: in a slide the side in front catches most.
   */
  throwUp(wheel: number, stuff: Stuff, tone: Tone, metres: number, power: number, aside: number) {
    const { rng, shape: s, due } = this;
    const habit = HABITS[stuff];
    const side = wheel % 2 ? -1 : 1;
    const front = wheel < 2;
    const flank: Face = side > 0 ? 'left' : 'right';
    const lead = 1 + (aside * side > 0 ? 2.4 : 0.75) * clamp((aside * side) / 7, -1, 1);
    const w = this.wheels[wheel];
    const k = clamp(metres * 0.02, 0, 1);
    w.r += (tone.r - w.r) * k;
    w.g += (tone.g - w.g) * k;
    w.b += (tone.b - w.b) * k;
    if (w.a < habit.wheel) w.a = Math.min(habit.wheel, w.a + metres * 0.006 * habit.wheel);
    const axle = front ? s.front : s.rear;

    due[wheel] = Math.min(due[wheel] + metres * habit.drops * power * lead, 12);
    for (; due[wheel] >= 1; due[wheel]--) {
      const r = lerp(habit.small, habit.large, rng() ** 2.6);
      const thick = habit.thick * (0.75 + 0.3 * rng());
      const way = rng();
      if (way < 0.24) {
        // Around the edge of the wheel arch.
        const a = lerp(-0.35, 2.7, rng() ** 1.3);
        const out = s.arch + rng() ** 2 * 0.16;
        this.splat(flank, axle - Math.cos(a) * out, WHEEL_Y + Math.sin(a) * out, r, a + 1.57, thick, tone);
      } else if (front && way < 0.31 && power > 0.45) {
        // High over the wing: bonnet and windscreen.
        this.splat('top', lerp(s.screen - 0.45, s.nose - 0.15, rng()), side * lerp(0.25, 0.85, rng() ** 0.6), r * 0.8, 0, thick, tone);
      } else if (front || way < 0.42) {
        // A fan behind the wheel that rises towards the tail.
        const far = -Math.log(1 - rng() * 0.96) * (0.3 + 0.4 * power);
        const high = rng() ** 2.4 * (0.26 + 0.5 * far + 0.22 * power);
        const z = axle - s.arch - far;
        if (z > s.tail) this.splat(flank, z, s.sill + high, r, Math.PI - Math.atan2(high, far + 0.1), thick, tone, 1.4 + 2.2 * far * rng());
      } else {
        // The rear wheels paint the tail, most of it behind themselves.
        const x = rng() < 0.7 ? side * (s.track + (rng() + rng() - 1) * 0.42) : (rng() * 2 - 1) * 0.8;
        this.splat('tail', clamp(x, -0.9, 0.9), -0.34 + rng() ** 2 * (0.55 + 0.4 * power), r, 1.57, thick, tone);
      }
    }

    due[wheel + 4] = Math.min(due[wheel + 4] + metres * 0.5 * power * lead, 4);
    for (; due[wheel + 4] >= 1; due[wheel + 4]--) {
      const r = lerp(0.24, 0.5, rng());
      const add = habit.film * 2;
      const way = rng();
      if (way < 0.4) this.film(flank, axle - (front ? 0.2 + rng() * 1.7 : rng() * 0.8), s.sill + rng() ** 1.5 * 0.55, r, add, habit.most, tone);
      else if (way < 0.82) this.film('tail', side * rng() * 0.9, -0.3 + rng() * 0.85, r, add * 1.3, habit.most, tone);
      // Still air behind the car draws the finest of it onto the lid and the rear glass.
      else if (way < 0.93) this.film('top', lerp(s.tail, s.tail + 1.1, rng()), side * rng() * 0.85, r, add, habit.most * 0.9, tone);
      else this.film('nose', side * rng() * 0.8, -0.25 + rng() * 0.4, r, add, habit.most * 0.8, tone);
    }
  }

  /** Dust out of the air, in a storm: from above, on everything. */
  settle(dt: number, tone: Tone, amount: number) {
    for (let n = amount * dt * 26 + this.rng(); n >= 1; n--) this.film('top', lerp(this.shape.tail, this.shape.nose, this.rng()), (this.rng() * 2 - 1) * 0.9, 0.42, 0.02, 0.4, tone);
  }

  /** Water takes most of it away; a pale trace dries on. */
  private rinse(i: number, share: number) {
    const { thick: t, tone: c } = this;
    if (t[i] <= TRACE * 0.6) return;
    const before = t[i];
    t[i] = Math.max(t[i] * (1 - share), Math.min(t[i], this.kind[i] ? 0.03 : TRACE));
    if (before > CAKE && t[i] < CAKE) for (let k = 0; k < 3; k++) c[i * 3 + k] = Math.min(1, c[i * 3 + k] * 1.25 + 0.02);
  }

  /** Drops run down the car and leave clean lanes. rain = 0..1, speed in m/s: the wind of the drive bends their way. */
  rain(dt: number, rain: number, speed: number) {
    const { rng, runners, shape: s } = this;
    this.wait += dt * rain * 9;
    for (; this.wait >= 1; this.wait--) {
      const way = rng();
      const face: Face = way < 0.36 ? 'left' : way < 0.72 ? 'right' : way < 0.92 ? 'tail' : 'nose';
      if (runners.length < 60) runners.push({ face, a: face === 'tail' || face === 'nose' ? (rng() * 2 - 1) * 0.92 : lerp(s.tail, s.nose, rng()), b: lerp(-0.05, 0.75, rng()), left: 0.4 + rng() * 0.9 });
      // On what lies flat the drops wash small round places.
      this.brush('top', lerp(s.tail, s.nose, rng()), (rng() * 2 - 1) * 0.95, 0.09 + 0.1 * rng(), 0.08, 0, (i, d) => this.rinse(i, 0.42 * (1 - d)));
    }
    for (let n = runners.length - 1; n >= 0; n--) {
      const r = runners[n];
      const step = Math.min(r.left, dt * 0.8);
      r.b -= step;
      r.left -= step;
      if (r.face === 'left' || r.face === 'right') r.a -= step * Math.min(1.1, speed / 26);
      this.brush(r.face, r.a, r.b, 0.034, 0.05, 1.57, (i, d) => this.rinse(i, clamp(dt * 26, 0, 1) * (1 - 0.6 * d)));
      if (r.left <= 0 || r.b < FLOOR) runners.splice(n, 1);
    }
    for (const w of this.wheels) w.a = Math.max(0, w.a - dt * rain * 0.008);
  }

  /** A waterfall over the whole car. metres = driven under it since the last call. */
  shower(metres: number) {
    const gone = 1 - Math.exp(-metres * 0.5);
    for (let i = 0; i < this.thick.length; i++) if (this.thick[i] > 0) this.rinse(i, gone * (0.7 + 0.3 * this.rng()));
    for (const w of this.wheels) w.a *= 1 - gone * 0.8;
    this.stale = true;
  }

  /** The car stands in water up to `line`, metres in car space. Above it only the splashes wash. */
  ford(dt: number, line: number, speed: number) {
    const { rng, shape: s } = this;
    const gone = 1 - Math.exp(-dt * 5);
    for (const face of ['left', 'right', 'tail', 'nose'] as const) {
      const f = FACES[face];
      for (let c = 0; c < f.w; c++) {
        // The water is never as straight as a ruler.
        const top = this.row(face, line + 0.035 * Math.sin(c * 0.31) + 0.025 * Math.sin(c * 0.83 + 2));
        for (let r = 0; r < Math.min(f.h, top); r++) this.rinse((f.row + r) * DIRT.w + f.col + c, gone);
      }
    }
    for (let n = dt * clamp(speed, 0, 14) * 3 + rng(); n >= 1; n--) {
      const [side, z] = [rng() < 0.5 ? 'left' : 'right', lerp(s.tail, s.nose, rng())] as const;
      this.brush(side, z, line + rng() ** 2 * 0.4, 0.05 + 0.09 * rng(), 0.05, 1.2, (i, d) => this.rinse(i, 0.8 * (1 - d)));
    }
    for (const w of this.wheels) w.a = Math.max(0, w.a - dt * 0.9);
    this.stale = true;
  }

  /** Snow falls off in warm air. */
  melt(dt: number, warm: number) {
    this.melting += dt;
    if (warm <= 0 || this.melting < 0.25) return;
    const share = this.melting * warm * 0.09;
    this.melting = 0;
    const { thick: t, tone: c } = this;
    for (let i = 0; i < t.length; i++) if (t[i] > 0 && c[i * 3 + 2] > c[i * 3] * 0.98 && c[i * 3 + 1] > 0.35) t[i] = Math.max(0, t[i] - share);
    this.stale = true;
  }

  /** The wipers go when it rains or when they are needed, and clean what they reach. */
  wipe(dt: number, rain: number) {
    this.wiping += dt;
    if (this.wiping < (rain > 0.1 ? 0.8 : 2.5)) return;
    this.wiping = 0;
    const { thick: t, kind } = this;
    const f = FACES.top;
    let sum = 0;
    let n = 0;
    const each = (act: (i: number) => void) => {
      for (let r = 0; r < f.h; r++) for (let c = 0; c < f.w; c++) if (kind[(f.row + r) * DIRT.w + c] === 2) act((f.row + r) * DIRT.w + c);
    };
    each((i) => {
      sum += t[i];
      n++;
    });
    if (rain <= 0.1 && sum / Math.max(1, n) < 0.05) return;
    each((i) => (t[i] *= 0.12));
    this.stale = true;
  }

  /** Mean thickness on a face, 0..1; from and to = heights in metres, or metres across on the top. glass = only there, or only beside it. */
  mean(face: Face, from = -9, to = 9, glass?: boolean): number {
    const f = FACES[face];
    let sum = 0;
    let n = 0;
    for (let r = 0; r < f.h; r++) {
      for (let c = 0; c < f.w; c++) {
        const [a, b] = this.place(face, c + 0.5, r + 0.5);
        const i = (f.row + r) * DIRT.w + f.col + c;
        if (b < from || b > to || (glass !== undefined && glass !== this.kind[i] > 0)) continue;
        if (face !== 'tail' && face !== 'nose' && (a < this.shape.tail || a > this.shape.nose)) continue;
        sum += this.thick[i];
        n++;
      }
    }
    return n ? sum / n : 0;
  }

  /** All of it in one number, 0..1. */
  get level(): number {
    return (this.mean('left', -0.3, 0.4) + this.mean('right', -0.3, 0.4) + this.mean('tail', -0.3, 0.4)) / 3;
  }

  /** Writes the sheet down for the graphics card. */
  print() {
    const { data, thick, tone } = this;
    for (let i = 0; i < thick.length; i++) {
      for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(Math.sqrt(clamp(tone[i * 3 + k], 0, 1)) * 255);
      data[i * 4 + 3] = Math.round(thick[i] * 255);
    }
    this.stale = false;
  }
}
