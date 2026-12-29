import { mulberry32 } from '../core/rng';

/** Voices of the countryside, drawn sample by sample. Pure arithmetic: the browser only plays the result. */
const TAU = Math.PI * 2;
type Rng = () => number;

/** Soft start and end, so nothing clicks. */
const swell = (t: number, length: number, rise: number, fall: number) => Math.min(1, t / rise) * Math.min(1, Math.max(0, length - t) / fall);

interface Note {
  at: number;
  length: number;
  /** Pitch along the note, 0..1 in time to Hz. */
  pitch: (x: number) => number;
  level: number;
  /** Shares of the second and third harmonic. */
  second?: number;
  third?: number;
  /** Pitch trembling: depth in Hz and speed. */
  shake?: number;
  rate?: number;
  /** Loudness trembling, 0..1, and speed. */
  beat?: number;
  beatRate?: number;
  rise?: number;
  fall?: number;
  /** Share of hoarseness. */
  hoarse?: number;
}

function sing(seconds: number, rate: number, notes: Note[], rng: Rng): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * rate));
  for (const n of notes) {
    const from = Math.floor(n.at * rate);
    const count = Math.floor(n.length * rate);
    let phase = 0;
    let rough = 0;
    for (let i = 0; i < count && from + i < out.length; i++) {
      const t = i / rate;
      const f = n.pitch(t / n.length) + (n.shake ?? 0) * Math.sin(TAU * (n.rate ?? 30) * t);
      phase += (TAU * f) / rate;
      rough += (rng() * 2 - 1 - rough) * 0.3;
      let v = Math.sin(phase) + (n.second ?? 0.05) * Math.sin(phase * 2) + (n.third ?? 0) * Math.sin(phase * 3);
      v *= 1 - (n.beat ?? 0) * (0.5 + 0.5 * Math.sin(TAU * (n.beatRate ?? 20) * t));
      v += (n.hoarse ?? 0) * rough * 3 * (0.4 + 0.6 * Math.abs(Math.sin(phase * 0.5)));
      out[from + i] += v * n.level * swell(t, n.length, n.rise ?? 0.006, n.fall ?? 0.02);
    }
  }
  return out;
}

const glide = (...points: number[]) => (x: number) => {
  const p = Math.min(0.9999, Math.max(0, x)) * (points.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const s = f * f * (3 - 2 * f);
  return points[i] + (points[i + 1] - points[i]) * s;
};

/** Throat of a big animal: a buzzing source shaped by two or three resonances. */
function throat(seconds: number, rate: number, pitch: (x: number) => number, formants: [number, number, number][], shape: (x: number) => number, hoarse: number, rng: Rng, growl = 0): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * rate));
  const state = formants.map(() => [0, 0]);
  let phase = 0;
  let drift = 0;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const x = i / out.length;
    drift += (rng() * 2 - 1 - drift) * 0.002;
    phase = (phase + (pitch(x) * (1 + drift * 1.5)) / rate) % 1;
    // A short push of air in every cycle.
    const pulse = phase < 0.28 ? Math.sin((phase / 0.28) * Math.PI) ** 2 : 0;
    const source = (pulse - 0.14) * (1 - growl * (0.5 + 0.5 * Math.sin(TAU * 38 * (i / rate)))) + (rng() * 2 - 1) * hoarse * (0.3 + pulse);
    // Sound leaves a mouth the easier the higher it is.
    const lit = source - 0.92 * last;
    last = source;
    let v = 0;
    formants.forEach(([f, q, level], k) => {
      const w = (TAU * f) / rate;
      const r = Math.exp(-w / (2 * q));
      const y = lit + 2 * r * Math.cos(w) * state[k][0] - r * r * state[k][1];
      state[k][1] = state[k][0];
      state[k][0] = y;
      v += y * (1 - r) * level * 2;
    });
    out[i] = v * shape(x);
  }
  return out;
}

export type NatureVoice =
  | 'chiffchaff' | 'tit' | 'blackbird' | 'cuckoo' | 'woodpecker' | 'lark' | 'nightingale' | 'swallow' | 'crow' | 'owl' | 'cranes'
  | 'cricket' | 'grasshopper' | 'frog' | 'rooster' | 'dog' | 'cow' | 'sheep' | 'bell' | 'cowbell' | 'chickadee'
  | 'parrot' | 'monkey' | 'cicada' | 'toucan' | 'camel' | 'elephant'
  | 'iceSong' | 'iceCrack' | 'iceGroan' | 'gull' | 'seal' | 'bear' | 'timber' | 'iron'
  | 'pigeon' | 'sheet' | 'casement' | 'swingset'
  | 'lion' | 'zebra' | 'hyena' | 'dove' | 'weaver';

const VOICES: Record<NatureVoice, (rate: number, rng: Rng) => Float32Array> = {
  // Two notes in an order that never settles.
  chiffchaff(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    const n = 7 + Math.floor(rng() * 7);
    for (let i = 0; i < n; i++) {
      const high = rng() < 0.5;
      const f = high ? 4700 + rng() * 150 : 3700 + rng() * 130;
      notes.push({ at, length: 0.1, pitch: glide(f * 1.32, f, f * 0.96), level: 0.5 + rng() * 0.15, fall: 0.05 });
      at += 0.2 + rng() * 0.05;
    }
    return sing(at + 0.1, rate, notes, rng);
  },
  // A small pump: high, low, high, low.
  tit(rate, rng) {
    const notes: Note[] = [];
    const base = 3900 + rng() * 500;
    const n = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      notes.push({ at: 0.02 + i * 0.36, length: 0.11, pitch: glide(base * 1.45, base * 1.42), level: 0.5, fall: 0.03 });
      notes.push({ at: 0.16 + i * 0.36, length: 0.16, pitch: glide(base, base * 0.98), level: 0.55, fall: 0.05, second: 0.12 });
    }
    return sing(0.1 + n * 0.36, rate, notes, rng);
  },
  // Slow flute notes, and a careless twitter at the end.
  blackbird(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    const n = 4 + Math.floor(rng() * 3);
    let f = 2100 + rng() * 300;
    for (let i = 0; i < n; i++) {
      const next = 1700 + rng() * 1200;
      const length = 0.13 + rng() * 0.2;
      notes.push({ at, length, pitch: glide(f, next, next * (0.94 + rng() * 0.12)), level: 0.6, shake: 18 + rng() * 40, rate: 18 + rng() * 14, second: 0.08, rise: 0.015, fall: 0.05 });
      f = next;
      at += length + 0.03 + rng() * 0.09;
    }
    for (let i = 0; i < 5; i++) {
      const g = 4200 + rng() * 2600;
      notes.push({ at, length: 0.05 + rng() * 0.04, pitch: glide(g, g * (0.7 + rng() * 0.7)), level: 0.2, shake: 260, rate: 70 });
      at += 0.07 + rng() * 0.03;
    }
    return sing(at + 0.1, rate, notes, rng);
  },
  cuckoo(rate, rng) {
    const notes: Note[] = [];
    const n = 3 + Math.floor(rng() * 5);
    for (let i = 0; i < n; i++) {
      const at = 0.05 + i * 1.28;
      notes.push({ at, length: 0.17, pitch: glide(655, 668, 650), level: 0.7, second: 0.1, third: 0.05, rise: 0.025, fall: 0.06 });
      notes.push({ at: at + 0.34, length: 0.3, pitch: glide(530, 538, 520), level: 0.62, second: 0.1, third: 0.04, rise: 0.03, fall: 0.12 });
    }
    return sing(n * 1.28, rate, notes, rng);
  },
  // Blows on a dry trunk, faster and faster.
  woodpecker(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.0));
    const wood = [980 + rng() * 250, 1650 + rng() * 300, 2700];
    let at = 0.02;
    for (let i = 0; i < 15; i++) {
      const from = Math.floor(at * rate);
      const level = 0.75 * Math.sin(((i + 2) / 18) * Math.PI) + 0.12;
      for (let k = 0; k < rate * 0.04 && from + k < out.length; k++) {
        const t = k / rate;
        out[from + k] += level * (Math.sin(TAU * wood[0] * t) * 0.6 + Math.sin(TAU * wood[1] * t) * 0.35 + Math.sin(TAU * wood[2] * t) * 0.2 + (rng() - 0.5) * 0.8) * Math.exp(-t * 170);
      }
      at += 0.058 - i * 0.0013;
    }
    return out;
  },
  // Hangs over the field and does not stop for breath.
  lark(rate, rng) {
    const notes: Note[] = [];
    let at = 0.05;
    while (at < 5.6) {
      const f = 2600 + rng() * 2600;
      const times = 2 + Math.floor(rng() * 6);
      const length = 0.03 + rng() * 0.07;
      const bend = 0.75 + rng() * 0.6;
      for (let i = 0; i < times && at < 5.8; i++) {
        notes.push({ at, length, pitch: glide(f, f * bend, f * (0.9 + rng() * 0.05)), level: 0.3 + rng() * 0.2, shake: rng() < 0.3 ? 300 : 0, rate: 60 });
        at += length + 0.018 + rng() * 0.012;
      }
    }
    return sing(6, rate, notes, rng);
  },
  // Whistles that swell, a deep rattle, a flourish. For spring nights.
  nightingale(rate, rng) {
    const notes: Note[] = [];
    let at = 0.05;
    const f = 2300 + rng() * 900;
    for (let i = 0; i < 4 + rng() * 4; i++) {
      notes.push({ at, length: 0.26, pitch: glide(f * 0.97, f), level: 0.18 + i * 0.09, second: 0.05, rise: 0.05, fall: 0.06 });
      at += 0.33;
    }
    const g = 1500 + rng() * 1300;
    const speed = 0.055 + rng() * 0.05;
    for (let i = 0; i < 9 + rng() * 9; i++) {
      notes.push({ at, length: speed * 0.7, pitch: glide(g * 1.9, g), level: 0.55, second: 0.2 });
      at += speed;
    }
    notes.push({ at: at + 0.03, length: 0.09, pitch: glide(3200, 5600, 4100), level: 0.45 });
    return sing(at + 0.25, rate, notes, rng);
  },
  swallow(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < 16; i++) {
      const f = 3300 + rng() * 2700;
      notes.push({ at, length: 0.035 + rng() * 0.05, pitch: glide(f, f * (0.7 + rng() * 0.6), f), level: 0.25 + rng() * 0.15, second: 0.15 });
      at += 0.05 + rng() * 0.05;
    }
    notes.push({ at, length: 0.28, pitch: glide(3400, 3100), level: 0.25, beat: 0.9, beatRate: 75, third: 0.2 });
    return sing(at + 0.35, rate, notes, rng);
  },
  // In winter: a thin whistle and a scolding.
  chickadee(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < 2; i++, at += 0.09) notes.push({ at, length: 0.07, pitch: glide(7000, 6200), level: 0.3 });
    for (let i = 0; i < 3 + rng() * 2; i++, at += 0.19) notes.push({ at, length: 0.16, pitch: glide(3300, 3100), level: 0.3, beat: 0.8, beatRate: 130, second: 0.5, hoarse: 0.25 });
    return sing(at + 0.1, rate, notes, rng);
  },
  crow(rate, rng) {
    const times = 2 + Math.floor(rng() * 3);
    const out = new Float32Array(Math.ceil(rate * (times * 0.52 + 0.1)));
    for (let i = 0; i < times; i++) {
      const caw = throat(0.36 + rng() * 0.06, rate, glide(430, 520, 400), [[1150, 5, 1], [1750, 6, 0.8], [2900, 6, 0.4]], (x) => Math.min(1, x * 9) * Math.min(1, (1 - x) * 5), 0.35, rng, 0.65);
      const from = Math.floor(i * 0.52 * rate);
      for (let k = 0; k < caw.length; k++) out[from + k] += caw[k] * 0.9;
    }
    return out;
  },
  owl(rate, rng) {
    const f = 760 + rng() * 60;
    return sing(3.6, rate, [
      { at: 0.1, length: 0.7, pitch: glide(f * 0.95, f, f * 0.93), level: 0.6, second: 0.06, rise: 0.08, fall: 0.25 },
      { at: 1.9, length: 0.14, pitch: glide(f * 0.9, f * 0.92), level: 0.35, rise: 0.03, fall: 0.06 },
      { at: 2.15, length: 1.25, pitch: glide(f * 0.94, f, f * 0.98, f * 0.86), level: 0.6, beat: 0.45, beatRate: 13, second: 0.06, rise: 0.06, fall: 0.5 },
    ], rng);
  },
  // A wedge flying south.
  cranes(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 5));
    for (let i = 0; i < 13; i++) {
      const base = 560 + rng() * 260;
      const cry = throat(0.32 + rng() * 0.25, rate, glide(base, base * 1.35, base * 1.2), [[1000, 6, 1], [1900, 7, 0.7]], (x) => Math.min(1, x * 8) * Math.min(1, (1 - x) * 3), 0.08, rng, 0.5);
      const from = Math.floor(rng() * 4.4 * rate);
      const level = 0.25 + rng() * 0.5;
      for (let k = 0; k < cry.length && from + k < out.length; k++) out[from + k] += cry[k] * level;
    }
    return out;
  },
  cricket(rate, rng) {
    const notes: Note[] = [];
    const f = 4300 + rng() * 500;
    let at = 0.02;
    for (let i = 0; i < 7; i++) {
      for (let k = 0; k < 3; k++) notes.push({ at: at + k * 0.034, length: 0.024, pitch: () => f, level: 0.4, rise: 0.006, fall: 0.01 });
      at += 0.42 + rng() * 0.04;
    }
    return sing(at, rate, notes, rng);
  },
  // Dry buzzing from the grass on a hot day.
  grasshopper(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 2.4));
    let smooth = 0;
    const speed = 17 + rng() * 9;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const white = rng() * 2 - 1;
      smooth += (white - smooth) * 0.45;
      const tick = Math.max(0, Math.sin(TAU * speed * t)) ** 3;
      out[i] = (white - smooth) * tick * 0.3 * swell(t, 2.4, 0.5, 0.25);
    }
    return out;
  },
  frog(rate, rng) {
    const times = 2 + Math.floor(rng() * 4);
    const out = new Float32Array(Math.ceil(rate * (times * 0.34 + 0.2)));
    const base = 82 + rng() * 30;
    for (let i = 0; i < times; i++) {
      const croak = throat(0.24, rate, glide(base, base * 1.15, base), [[620, 5, 1], [1450, 7, 0.9]], (x) => Math.sin(Math.min(1, x * 1.1) * Math.PI) ** 0.6 || 0, 0.05, rng);
      const from = Math.floor(i * 0.34 * rate);
      for (let k = 0; k < croak.length; k++) out[from + k] += (croak[k] || 0) * 0.9;
    }
    return out;
  },
  rooster(rate, rng) {
    const f = 1 + (rng() - 0.5) * 0.12;
    return throat(2.0, rate, glide(420 * f, 640 * f, 520 * f, 760 * f, 980 * f, 930 * f, 900 * f, 620 * f, 460 * f), [[1100, 5, 1], [2100, 6, 0.9], [3300, 7, 0.4]],
      (x) => (x < 0.1 ? 0.7 * Math.sin((x / 0.1) * Math.PI) : x < 0.22 ? 0.6 * Math.sin(((x - 0.1) / 0.12) * Math.PI) : Math.min(1, (x - 0.22) * 14) * Math.min(1, (1 - x) * 4)), 0.1, rng, 0.15);
  },
  dog(rate, rng) {
    const times = 2 + Math.floor(rng() * 4);
    const size = 0.85 + rng() * 0.4;
    const out = new Float32Array(Math.ceil(rate * (times * 0.42 + 0.2)));
    let at = 0.02;
    for (let i = 0; i < times; i++) {
      const bark = throat(0.17, rate, glide(260 * size, 430 * size, 210 * size), [[640 * size, 3, 1], [1250 * size, 4, 0.9], [2500, 5, 0.35]], (x) => Math.min(1, x * 16) * (1 - x) ** 1.4, 0.4, rng, 0.2);
      const from = Math.floor(at * rate);
      for (let k = 0; k < bark.length && from + k < out.length; k++) out[from + k] += bark[k];
      at += 0.3 + rng() * 0.14;
    }
    return out;
  },
  cow(rate, rng) {
    const f = 1 + (rng() - 0.5) * 0.2;
    return throat(1.9, rate, glide(105 * f, 150 * f, 165 * f, 150 * f, 110 * f), [[310, 4, 1], [720, 5, 0.6], [1900, 6, 0.15]], (x) => Math.min(1, x * 5) * Math.min(1, (1 - x) * 4), 0.05, rng, 0.1);
  },
  sheep(rate, rng) {
    const f = 1 + (rng() - 0.5) * 0.3;
    const bleat = throat(0.85, rate, glide(330 * f, 360 * f, 310 * f), [[750, 5, 1], [1500, 6, 0.8], [2700, 6, 0.3]], (x) => Math.min(1, x * 12) * Math.min(1, (1 - x) * 5), 0.08, rng);
    for (let i = 0; i < bleat.length; i++) bleat[i] *= 0.62 + 0.38 * Math.sin(TAU * 8.5 * (i / rate));
    return bleat;
  },
  // Harsh and cheerful, two to five times.
  parrot(rate, rng) {
    const times = 2 + Math.floor(rng() * 4);
    const size = 0.9 + rng() * 0.35;
    const out = new Float32Array(Math.ceil(rate * (times * 0.34 + 0.25)));
    let at = 0.02;
    for (let i = 0; i < times; i++) {
      const cry = throat(0.2 + rng() * 0.08, rate, glide(780 * size, 1350 * size, 1150 * size, 640 * size), [[1700 * size, 4, 1], [3100 * size, 5, 0.9], [4600, 6, 0.4]], (x) => Math.min(1, x * 14) * (1 - x) ** 0.8, 0.45, rng, 0.35);
      const from = Math.floor(at * rate);
      for (let k = 0; k < cry.length && from + k < out.length; k++) out[from + k] += cry[k];
      at += 0.26 + rng() * 0.1;
    }
    return out;
  },
  // Hoots that climb and grow faster until they tumble over each other.
  monkey(rate, rng) {
    const notes: Note[] = [];
    const base = 420 + rng() * 130;
    const n = 8 + Math.floor(rng() * 5);
    let at = 0.02;
    for (let i = 0; i < n; i++) {
      const f = base * (1 + (i / n) * 0.85);
      notes.push({ at, length: 0.15, pitch: glide(f * 0.82, f * 1.25, f), level: 0.35 + 0.35 * (i / n), second: 0.35, third: 0.16, hoarse: 0.12, rise: 0.02, fall: 0.06 });
      at += 0.36 - 0.2 * (i / n);
    }
    return sing(at + 0.2, rate, notes, rng);
  },
  // One long dry buzz that swells and dies away.
  cicada(rate, rng) {
    const f = 4300 + rng() * 900;
    return sing(3.4, rate, [{ at: 0.02, length: 3.3, pitch: glide(f * 0.96, f, f, f * 0.95), level: 0.5, second: 0.3, beat: 0.85, beatRate: 74 + rng() * 26, shake: 90, rate: 140, rise: 1.1, fall: 1.2, hoarse: 0.05 }], rng);
  },
  // A wooden croak in even time.
  toucan(rate, rng) {
    const n = 5 + Math.floor(rng() * 5);
    const f = 900 + rng() * 260;
    return sing(0.1 + n * 0.3, rate, Array.from({ length: n }, (_, i): Note => ({ at: 0.02 + i * 0.3, length: 0.12, pitch: glide(f * 1.1, f * 1.2, f * 0.9), level: 0.5, second: 0.5, third: 0.3, beat: 0.6, beatRate: 60, hoarse: 0.14, rise: 0.01, fall: 0.05 })), rng);
  },
  camel(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    return throat(1.7, rate, glide(150 * f, 175 * f, 130 * f, 165 * f, 105 * f), [[420, 4, 1], [950, 5, 0.7], [2100, 6, 0.2]], (x) => Math.min(1, x * 7) * Math.min(1, (1 - x) * 4) * (0.7 + 0.3 * Math.sin(x * 40)), 0.2, rng, 0.5);
  },
  elephant(rate, rng) {
    const f = 0.9 + rng() * 0.2;
    return throat(1.5, rate, glide(310 * f, 520 * f, 610 * f, 560 * f, 380 * f), [[900, 3, 1], [1700, 4, 0.9], [2900, 5, 0.5]], (x) => Math.min(1, x * 9) * Math.min(1, (1 - x) * 5), 0.28, rng, 0.25);
  },
  // Clear ice sings: a crack far away reaches the ear high notes first, low ones last. That is why it whistles downwards like a toy ray gun.
  iceSong(rate, rng) {
    const top = 3600 + rng() * 2600;
    const low = 170 + rng() * 130;
    const notes: Note[] = [];
    for (let i = 0, at = 0.02; i < 1 + Math.floor(rng() * 3); i++, at += 0.28 + rng() * 0.5) {
      const level = 0.6 * 0.7 ** i;
      const fall = (x: number) => low + (top * (1 - 0.18 * i) - low) / (1 + 26 * x) ** 1.05;
      notes.push({ at, length: 1.1 + rng() * 0.6, pitch: fall, level, second: 0.12, rise: 0.003, fall: 0.8 });
      notes.push({ at: at + 0.012, length: 0.9, pitch: (x) => fall(x) * 1.51, level: level * 0.22, rise: 0.003, fall: 0.6 });
    }
    return sing(3.2, rate, notes, rng);
  },
  // A dry crack that runs away over the ice, and a dull boom behind it.
  iceCrack(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.9));
    let at = 0.01;
    for (let n = 0; n < 9 + Math.floor(rng() * 7); n++) {
      const from = Math.floor(at * rate);
      const level = 0.9 * 0.84 ** n * (0.5 + rng() * 0.5);
      let soft = 0;
      for (let k = 0; k < rate * 0.05 && from + k < out.length; k++) {
        const t = k / rate;
        soft += (rng() * 2 - 1 - soft) * 0.55;
        out[from + k] += level * (soft * Math.exp(-t * 130) + 0.5 * Math.sin(TAU * (900 + 260 * n) * t) * Math.exp(-t * 90)) * Math.min(1, t / 0.0008);
      }
      at += 0.012 + rng() * 0.06 * (1 + n * 0.25);
    }
    for (let k = 0; k < out.length; k++) {
      const t = k / rate;
      out[k] += 0.5 * Math.sin(TAU * (74 * t - 9 * t * t)) * Math.exp(-t * 3.4) * Math.min(1, t / 0.02) * Math.min(1, (1.9 - t) * 8);
    }
    return out;
  },
  // Floes push against each other.
  iceGroan(rate, rng) {
    const f = 0.85 + rng() * 0.4;
    return throat(3.2, rate, glide(62 * f, 88 * f, 71 * f, 96 * f, 54 * f), [[170 * f, 6, 1], [340 * f, 7, 0.6], [810 * f, 9, 0.22]], (x) => Math.min(1, x * 5) * Math.min(1, (1 - x) * 3) * (0.55 + 0.45 * Math.sin(x * 23 + rng() * 0.02)), 0.3, rng, 0.75);
  },
  // Two or three long cries and then a laugh that hurries down.
  gull(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    const long = 1 + Math.floor(rng() * 3);
    const short = 3 + Math.floor(rng() * 5);
    const out = new Float32Array(Math.ceil(rate * (long * 0.55 + short * 0.2 + 0.3)));
    const put = (at: number, seconds: number, high: number) => {
      const cry = throat(seconds, rate, glide(640 * high, 1060 * high, 980 * high, 700 * high), [[1250 * f, 4, 1], [2500 * f, 5, 0.8], [3900, 6, 0.3]], (x) => Math.min(1, x * 12) * Math.min(1, (1 - x) * 5), 0.12, rng, 0.12);
      const from = Math.floor(at * rate);
      for (let k = 0; k < cry.length && from + k < out.length; k++) out[from + k] += cry[k];
    };
    for (let i = 0; i < long; i++) put(0.02 + i * 0.55, 0.42, f);
    for (let i = 0; i < short; i++) put(0.02 + long * 0.55 + i * 0.2, 0.15, f * (1.06 - i * 0.03));
    return out;
  },
  // Half a bark, half a yawn.
  seal(rate, rng) {
    const f = 0.85 + rng() * 0.35;
    return throat(1.1, rate, glide(190 * f, 260 * f, 235 * f, 150 * f), [[480 * f, 4, 1], [1050 * f, 5, 0.6], [2300, 6, 0.15]], (x) => Math.min(1, x * 14) * Math.min(1, (1 - x) * 4) * (0.65 + 0.35 * Math.cos(x * 19)), 0.16, rng, 0.45);
  },
  bear(rate, rng) {
    const f = 0.85 + rng() * 0.3;
    return throat(1.8, rate, glide(78 * f, 96 * f, 88 * f, 60 * f), [[260 * f, 4, 1], [620 * f, 5, 0.6], [1500, 6, 0.2]], (x) => Math.min(1, x * 6) * Math.min(1, (1 - x) * 3), 0.35, rng, 0.85);
  },
  // Two or three long roars that sink, then short breaths, each a little weaker: he is only saying that he lives here.
  lion(rate, rng) {
    const f = 0.88 + rng() * 0.22;
    const long = 2 + Math.floor(rng() * 2);
    const all = long + 4 + Math.floor(rng() * 3);
    const out = new Float32Array(Math.ceil(rate * (long * 1.75 + (all - long) * 0.72 + 0.4)));
    for (let i = 0, at = 0.02; i < all; i++) {
      const roar = i < long;
      const power = roar ? 0.75 + 0.25 * Math.min(1, i) : 0.72 * (1 - (i - long) / (all - long + 2));
      const part = throat(roar ? 1.45 : 0.46, rate, roar ? glide(118 * f, 172 * f, 150 * f, 92 * f) : glide(112 * f, 128 * f, 80 * f), [[250 * f, 3, 1], [560 * f, 4, 0.8], [1150 * f, 5, 0.35]], (x) => Math.min(1, x * (roar ? 5 : 9)) * Math.min(1, (1 - x) * 3), 0.42, rng, 0.75);
      const from = Math.floor(at * rate);
      for (let k = 0; k < part.length && from + k < out.length; k++) out[from + k] += part[k] * power;
      at += roar ? 1.75 : 0.72;
    }
    return out;
  },
  // Not a neigh at all: a bark that breaks into a squeal, again and again.
  zebra(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    const notes: Note[] = [];
    const n = 4 + Math.floor(rng() * 4);
    for (let i = 0, at = 0.02; i < n; i++, at += 0.34) {
      notes.push({ at, length: 0.13, pitch: glide(520 * f, 900 * f, 760 * f), level: 0.5, second: 0.5, third: 0.3, hoarse: 0.18, rise: 0.01, fall: 0.03 });
      notes.push({ at: at + 0.13, length: 0.16, pitch: glide(1250 * f, 1050 * f, 620 * f), level: 0.4, second: 0.4, third: 0.2, hoarse: 0.12, rise: 0.012, fall: 0.06 });
    }
    return sing(n * 0.34 + 0.2, rate, notes, rng);
  },
  // Low, then suddenly an octave up: whooo-up.
  hyena(rate, rng) {
    const f = 330 + rng() * 80;
    const n = 2 + Math.floor(rng() * 3);
    return sing(n * 1.5 + 0.3, rate, Array.from({ length: n }, (_, i): Note => ({ at: 0.03 + i * 1.5, length: 1.05, pitch: glide(f, f * 1.05, f * 1.3, f * 2.6, f * 2.9), level: 0.55 - i * 0.07, second: 0.28, third: 0.1, hoarse: 0.03, rise: 0.12, fall: 0.12 })), rng);
  },
  // «Work harder, work harder»: three soft notes all day long.
  dove(rate, rng) {
    const f = 560 + rng() * 60;
    const n = 4 + Math.floor(rng() * 4);
    return sing(n * 0.92 + 0.2, rate, Array.from({ length: n }, (_, i): Note[] => {
      const at = 0.03 + i * 0.92;
      return [
        { at, length: 0.17, pitch: glide(f * 0.95, f), level: 0.4, second: 0.08, beat: 0.35, beatRate: 28, rise: 0.03, fall: 0.05 },
        { at: at + 0.2, length: 0.27, pitch: glide(f * 1.08, f * 1.16, f * 1.05), level: 0.55, second: 0.08, beat: 0.4, beatRate: 28, rise: 0.03, fall: 0.07 },
        { at: at + 0.52, length: 0.2, pitch: glide(f, f * 0.92), level: 0.4, second: 0.08, beat: 0.35, beatRate: 28, rise: 0.03, fall: 0.07 },
      ];
    }).flat(), rng);
  },
  // A whole tree full of them, all talking at once.
  weaver(rate, rng) {
    const notes: Note[] = [];
    for (let at = 0.02; at < 1.9; at += 0.045 + rng() * 0.09) {
      const f = 2600 + rng() * 2400;
      const up = rng() < 0.5 ? 1.25 : 0.78;
      notes.push({ at, length: 0.04 + rng() * 0.07, pitch: glide(f, f * up), level: 0.16 + rng() * 0.24, second: 0.2, hoarse: 0.04, rise: 0.005, fall: 0.02 });
    }
    return sing(2.2, rate, notes, rng);
  },
  // The old ship: wood that has not moved for a hundred years, almost.
  timber(rate, rng) {
    const f = 0.8 + rng() * 0.5;
    const turn = 0.3 + rng() * 0.4;
    return creak(1.9, rate, (x) => 26 + 46 * Math.sin(Math.min(1, x / turn) * 1.57) - 34 * Math.max(0, x - turn), [[310 * f, 14, 1], [540 * f, 16, 0.8], [1180 * f, 18, 0.5]], rng);
  },
  // The icebreaker: plates of steel that groan in the frost.
  iron(rate, rng) {
    const f = 0.8 + rng() * 0.45;
    return creak(2.8, rate, (x) => 58 + 40 * Math.sin(x * 5) + 22 * Math.sin(x * 13), [[142 * f, 40, 1], [231 * f, 46, 0.8], [517 * f, 60, 0.45], [905 * f, 60, 0.2]], rng);
  },
  // Three rolling notes from a ledge, the middle one the longest.
  pigeon(rate, rng) {
    const f = 330 + rng() * 70;
    const notes: Note[] = [];
    for (let i = 0, at = 0.02; i < 2 + Math.floor(rng() * 3); i++, at += 1.05) {
      notes.push({ at, length: 0.2, pitch: glide(f * 0.9, f), level: 0.35, second: 0.2, beat: 0.5, beatRate: 26, rise: 0.05, fall: 0.06 });
      notes.push({ at: at + 0.24, length: 0.42, pitch: glide(f, f * 1.22, f * 1.05), level: 0.6, second: 0.25, beat: 0.6, beatRate: 28, rise: 0.06, fall: 0.12, hoarse: 0.03 });
      notes.push({ at: at + 0.7, length: 0.2, pitch: glide(f, f * 0.86), level: 0.4, second: 0.2, rise: 0.04, fall: 0.08 });
    }
    return sing(4.4, rate, notes, rng);
  },
  // A sheet of iron on a roof that the wind lifts and drops: a clang with many tones that do not fit together, then a rattle.
  sheet(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 2.8));
    const base = 128 + rng() * 60;
    const tones = [1, 1.63, 2.41, 3.17, 4.3, 5.61, 7.2].map((k) => [base * k * (0.97 + rng() * 0.06), rng() * 6] as const);
    const hits = [0.04, 0.5 + rng() * 0.3, 0.98 + rng() * 0.3, 1.22 + rng() * 0.3];
    hits.forEach((at, n) => {
      const from = Math.floor(at * rate);
      const level = [0.9, 0.55, 0.4, 0.22][n];
      let soft = 0;
      for (let k = 0; k < rate * 1.4 && from + k < out.length; k++) {
        const t = k / rate;
        let v = 0;
        for (let i = 0; i < tones.length; i++) v += (Math.sin(TAU * tones[i][0] * (1 + 0.012 * Math.exp(-t * 9)) * t + tones[i][1]) * Math.exp(-t * (3 + i * 1.9))) / (1 + i * 0.45);
        soft += (rng() * 2 - 1 - soft) * 0.4;
        out[from + k] += level * (v * 0.35 + soft * 0.9 * Math.exp(-t * 34)) * Math.min(1, t / 0.0015);
      }
    });
    for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, (out.length - i) / (rate * 0.4));
    return out;
  },
  // A window that nobody has closed: hinges, and the frame against the wall.
  casement(rate, rng) {
    const f = 0.85 + rng() * 0.4;
    const out = new Float32Array(Math.ceil(rate * 2.1));
    out.set(creak(1.35, rate, (x) => 40 + 120 * Math.sin(x * 3.1), [[720 * f, 18, 1], [1340 * f, 22, 0.8], [2450 * f, 24, 0.4]], rng));
    let top = 1e-6;
    for (let i = 0; i < rate * 1.35; i++) top = Math.max(top, Math.abs(out[i]));
    for (let i = 0; i < rate * 1.35; i++) out[i] *= 0.35 / top;
    let soft = 0;
    for (let k = 0, from = Math.floor(rate * 1.42); from + k < out.length; k++) {
      const t = k / rate;
      soft += (rng() * 2 - 1 - soft) * 0.3;
      out[from + k] += (soft * Math.exp(-t * 60) + 0.5 * Math.sin(TAU * 168 * f * t) * Math.exp(-t * 22) + 0.25 * Math.sin(TAU * 410 * f * t) * Math.exp(-t * 34)) * Math.min(1, t / 0.001) * Math.min(1, (0.68 - t) * 6);
    }
    return out;
  },
  // An empty swing, there and back.
  swingset(rate, rng) {
    const f = 0.9 + rng() * 0.3;
    const out = new Float32Array(Math.ceil(rate * 5));
    for (let n = 0; n < 4; n++) {
      const up = n % 2 === 0;
      const part = creak(0.72, rate, (x) => 90 + 170 * Math.sin(x * 3.1) * (up ? 1 : 0.8), [[(up ? 1180 : 960) * f, 34, 1], [(up ? 2390 : 1930) * f, 38, 0.6]], rng);
      const from = Math.floor((0.02 + n * 1.18) * rate);
      for (let k = 0; k < part.length && from + k < out.length; k++) out[from + k] += part[k] * (1 - n * 0.16);
    }
    return out;
  },
  // The church beyond the hill.
  bell(rate) {
    const out = new Float32Array(Math.ceil(rate * 5));
    const base = 262;
    for (const [ratio, level, decay] of [[0.5, 0.35, 0.6], [1, 0.5, 0.9], [1.19, 0.3, 1.3], [1.5, 0.2, 1.7], [2, 0.32, 1.8], [2.74, 0.14, 3], [3.76, 0.08, 4.5]]) {
      for (let i = 0; i < out.length; i++) {
        const t = i / rate;
        out[i] += level * Math.sin(TAU * base * ratio * t) * Math.exp(-t * decay) * Math.min(1, t / 0.004);
      }
    }
    return out;
  },
  cowbell(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.6));
    const f = 720 + rng() * 300;
    for (let n = 0, at = 0.02; n < 4; n++, at += 0.22 + rng() * 0.25) {
      const from = Math.floor(at * rate);
      const level = 0.3 + rng() * 0.4;
      for (let k = 0; k < rate * 0.35 && from + k < out.length; k++) {
        const t = k / rate;
        out[from + k] += level * (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.52 * t) + 0.4 * Math.sin(TAU * f * 2.63 * t)) * Math.exp(-t * 16);
      }
    }
    return out;
  },
};

/** Something large that rubs against something else: short grips that follow each other in an uneven rhythm, heard through a body with tones of its own. */
function creak(seconds: number, rate: number, grips: (x: number) => number, body: [number, number, number][], rng: Rng): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * rate));
  const state = body.map(() => [0, 0]);
  let due = 0;
  let kick = 0;
  for (let i = 0; i < out.length; i++) {
    const x = i / out.length;
    due -= grips(x) / rate;
    if (due <= 0) {
      due = 0.6 + rng() * 0.8;
      kick = 0.4 + rng() * 0.6;
    }
    kick *= 0.9;
    let v = 0;
    body.forEach(([f, q, level], k) => {
      const w = (TAU * f) / rate;
      const r = Math.exp(-w / (2 * q));
      const y = kick * (rng() * 1.2 + 0.2) + 2 * r * Math.cos(w) * state[k][0] - r * r * state[k][1];
      state[k][1] = state[k][0];
      state[k][0] = y;
      v += y * (1 - r) * level;
    });
    out[i] = v * Math.min(1, x * 6) * Math.min(1, (1 - x) * 4);
  }
  return out;
}

/** The same seed always gives the same call; different seeds give different birds of one kind. */
export function natureVoice(name: NatureVoice, rate: number, seed: number): Float32Array {
  const out = VOICES[name](rate, mulberry32(seed));
  let peak = 1e-6;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] /= peak;
  return out;
}
