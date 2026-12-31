import { lerp } from '../core/rng';
import { TAU, glide, knock, lay, puff, sing, swell, throat, type Note, type Rng } from './throat';

/** Voices of the things worth finding and of what villages are proud of: each sounds from where its thing stands. */
export type FindVoice =
  | 'hutCreak' | 'hutCluck' | 'fieldHum' | 'plop' | 'sizzle' | 'cartRoll' | 'ribWind' | 'stoneGrind' | 'drums' | 'sonar'
  | 'soda' | 'termites' | 'phoneRing' | 'chessKnock' | 'servo' | 'projector' | 'waltz' | 'beep' | 'strike' | 'baton'
  | 'eggCrack' | 'purr' | 'blade' | 'tinyStorm' | 'bubbles' | 'tvClick' | 'tvTune' | 'bellows' | 'hiss';

/** To the same loudness, with soft ends so that nothing clicks. */
function even(out: Float32Array, rate: number, peak = 0.8): Float32Array {
  let top = 0;
  for (const v of out) top = Math.max(top, Math.abs(v));
  const k = peak / (top || 1);
  for (let i = 0; i < out.length; i++) out[i] *= k * swell(i / rate, (out.length - 1) / rate, 0.005, 0.06);
  return out;
}

/** Dry wood that gives way: a rope of tiny knocks that come quicker and slower, and a groan under them. */
function creak(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.7 * rate));
  for (const [from, long, tone] of [[0.02, 0.75, 520], [0.9, 0.6, 410]]) {
    for (let t = 0; t < long; ) {
      const x = t / long;
      knock(out, rate, from + t, 0.25 + 0.6 * Math.sin(Math.PI * x), tone * (0.9 + 0.3 * x + rng() * 0.08), 170, 0.5, 0.45, rng);
      t += 1 / (22 + 55 * Math.sin(Math.PI * x) + rng() * 8);
    }
    lay(out, throat(long, rate, glide(62, 78, 66), [[260, 5, 1], [640, 6, 0.5]], (x) => Math.sin(Math.PI * x), 0.1, rng), from * rate, 0.5);
  }
  return even(out, rate, 0.75);
}

/** A broody hen the size of a house: a few short clucks and one long question. */
function cluck(rate: number, rng: Rng) {
  const n = 2 + Math.floor(rng() * 3);
  const low = 0.9 + rng() * 0.2;
  const out = new Float32Array(Math.ceil((n * 0.24 + 0.75) * rate));
  const mouth: [number, number, number][] = [[620, 6, 1], [1250, 7, 0.6], [2500, 8, 0.2]];
  for (let i = 0; i < n; i++) {
    lay(out, throat(0.12, rate, glide(240 * low, 330 * low, 210 * low), mouth, (x) => Math.sin(Math.PI * x) ** 0.6, 0.08, rng), (0.02 + i * 0.24 + rng() * 0.04) * rate, 0.8);
  }
  lay(out, throat(0.5, rate, glide(230 * low, 250 * low, 420 * low, 370 * low), mouth, (x) => Math.min(1, x * 5, (1 - x) * 3), 0.06, rng), (0.05 + n * 0.24) * rate, 1);
  return even(out, rate, 0.75);
}

/** The field hums to itself: a low chord that beats slowly, and something very high and thin. */
function hum(rate: number, rng: Rng) {
  const seconds = 4.5 + rng();
  const out = new Float32Array(Math.ceil(seconds * rate));
  const base = 108 + rng() * 6;
  const chord: [f: number, level: number, wobble: number][] = [[base, 0.5, 0.31], [base * 1.5, 0.35, 0.47], [base * 2.01, 0.3, 0.73], [base * 3.02, 0.14, 1.1], [base * 12, 0.03, 0.9], [base * 15.1, 0.02, 1.4]];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    for (const [f, level, wobble] of chord) v += level * (0.65 + 0.35 * Math.sin(TAU * wobble * t + f)) * Math.sin(TAU * f * t + 1.5 * Math.sin(TAU * 0.4 * t));
    out[i] = v * swell(t, seconds, 1.6, 2);
  }
  return even(out, rate, 0.6);
}

/** Something heavy goes into the pond: a deep plop, a splash and late drops. */
function plop(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.3 * rate));
  lay(out, sing(0.3, rate, [{ at: 0.01, length: 0.24, pitch: (x) => 130 + 260 * x * x, level: 0.9, rise: 0.008, fall: 0.1 }], rng), 0, 1);
  puff(out, rate, 0.04, 0.45, 3.5, 1100 + rng() * 300, 900, rng);
  for (let i = 0; i < 7; i++) {
    const f = 700 + rng() * 900;
    lay(out, sing(0.07, rate, [{ at: 0, length: 0.05, pitch: glide(f, f * 1.7), level: 0.16 * (1 - i / 9), rise: 0.004, fall: 0.02 }], rng), (0.35 + i * 0.1 + rng() * 0.06) * rate, 1);
  }
  return even(out, rate, 0.75);
}

/** Water on a hot stone: a thin hiss that sinks away, with spits and small cracks. */
function sizzle(rate: number, rng: Rng) {
  const seconds = 2 + rng();
  const out = new Float32Array(Math.ceil(seconds * rate));
  let [slow, soft] = [0, 0];
  let spit = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = rng() * 2 - 1;
    // Only what changes quickly is left, and then the sharpest of it is taken off.
    slow += (white - slow) * 0.35;
    soft += (white - slow - soft) * 0.7;
    if (rng() < 14 / rate) spit = 1;
    spit *= 0.996;
    out[i] = soft * (0.3 + 0.9 * spit) * swell(t, seconds, 0.15, seconds * 0.7);
  }
  for (let i = 0; i < 5; i++) knock(out, rate, 0.2 + rng() * (seconds - 0.6), 0.12 + rng() * 0.15, 1400 + rng() * 900, 260, 0.6, 0.8, rng);
  return even(out, rate, 0.6);
}

/** Iron wheels on old rails: they gather speed over the joints, squeal, and bump into the block. */
function cart(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(2.6 * rate));
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    low += (rng() * 2 - 1 - low) * 0.04;
    out[i] = low * 1.1 * Math.min(1, t / 0.9) * swell(t, 2.2, 0.2, 0.25);
  }
  for (let t = 0.15, gap = 0.4; t < 2.05; t += gap, gap = Math.max(0.13, gap * 0.82)) {
    knock(out, rate, t, 0.3 + t * 0.12, 190 + rng() * 40, 45, 0.5, 0.3, rng);
    knock(out, rate, t + 0.05, 0.2 + t * 0.08, 240 + rng() * 40, 55, 0.5, 0.3, rng);
  }
  const squeal: Note[] = [0.3, 0.95, 1.5].map((at) => ({ at, length: 0.28, pitch: glide(1750 + rng() * 150, 2100, 1900), level: 0.09, shake: 60, rate: 24, second: 0.3, rise: 0.05, fall: 0.1 }));
  lay(out, sing(2, rate, squeal, rng), 0, 1);
  knock(out, rate, 2.12, 1.3, 120, 16, 0.7, 0.25, rng);
  knock(out, rate, 2.14, 0.4, 870, 22, 0.1, 0.3, rng);
  return even(out, rate);
}

/** The wind blows through the ribs as through a row of bottles: two or three slow notes and a breath. */
function ribs(rate: number, rng: Rng) {
  const seconds = 6 + rng() * 1.5;
  const out = new Float32Array(Math.ceil(seconds * rate));
  const notes: [f: number, at: number, long: number, level: number][] = [
    [294 * (0.97 + rng() * 0.06), 0, seconds, 1],
    [392 * (0.97 + rng() * 0.06), 0.8 + rng(), 3.4, 0.7],
    [523 * (0.97 + rng() * 0.06), 2.4 + rng() * 1.4, 2.4, 0.4],
  ];
  for (const [f, at, long, level] of notes) {
    // A very narrow resonance in noise whistles by itself.
    const r = Math.exp((-Math.PI * 7) / rate);
    let [a, b] = [0, 0];
    for (let k = 0; k < long * rate; k++) {
      const i = Math.floor(at * rate) + k;
      if (i >= out.length) break;
      const t = k / rate;
      const w = (TAU * f * (1 + 0.025 * Math.sin(TAU * 0.23 * t + f) + 0.008 * Math.sin(TAU * 0.71 * t))) / rate;
      const y = (rng() * 2 - 1) * (1 - r) + 2 * r * Math.cos(w) * a - r * r * b;
      [b, a] = [a, y];
      out[i] += y * level * 9 * swell(t, long, long * 0.35, long * 0.45);
    }
  }
  puff(out, rate, 0.2, seconds - 0.5, 0.9, 700, 500, rng);
  return even(out, rate, 0.65);
}

/** Stone on stone: a low rumble that stutters, grit, and a dull stop. */
function stoneGrind(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(2.6 * rate));
  let [low, grit, catches] = [0, 0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = rng() * 2 - 1;
    low += (white - low) * 0.05;
    grit += (white - grit) * 0.22;
    // It catches and slips.
    catches += (rng() * 2 - 1 - catches) * 0.004;
    const slip = 0.55 + 0.45 * Math.sin(TAU * (9 * t + catches * 5));
    out[i] = (low * 1.4 + grit * 0.18 * slip * slip + 0.13 * Math.sin(TAU * 62 * t) * slip) * swell(t, 2.35, 0.35, 0.6);
  }
  knock(out, rate, 2.2, 0.45, 70, 16, 1.2, 0.08, rng);
  return out;
}

/** Hands on skins, far off: two deep strokes and light ones between, with one return of the rock. */
function drums(rate: number, rng: Rng) {
  const dry = new Float32Array(Math.ceil(3.7 * rate));
  const beat = 0.21;
  const tune: [number, number, number][] = [[0, 96, 1], [2, 190, 0.45], [3, 190, 0.35], [4, 96, 0.8], [6, 190, 0.5], [7, 150, 0.3], [8, 96, 1], [10, 190, 0.45], [11, 190, 0.4], [12, 96, 0.7], [13, 96, 0.55], [14, 190, 0.55]];
  for (const [at, tone, level] of tune) knock(dry, rate, 0.05 + at * beat + rng() * 0.012, level * 0.72, tone * (1 + rng() * 0.03), tone < 120 ? 13 : 24, tone < 120 ? 0.5 : 1.1, 0.12, rng);
  const out = dry.slice();
  lay(out, dry, 0.16 * rate, 0.28);
  return out;
}

/** One ping under the ice and its echoes, each duller and weaker. */
function sonar(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(2.8 * rate));
  const pitch = 1180 + rng() * 40;
  for (const [at, level] of [[0.02, 0.7], [0.62, 0.2], [1.3, 0.09], [1.9, 0.04]]) {
    const from = Math.floor(at * rate);
    for (let i = 0; i < 0.8 * rate && from + i < out.length; i++) {
      const t = i / rate;
      out[from + i] += level * Math.exp(-t * 5.5) * swell(t, 0.8, 0.008, 0.15) * (Math.sin(TAU * pitch * t) + 0.18 * Math.sin(TAU * pitch * 1.503 * t));
    }
  }
  return out;
}

/** A coin, then water running into a glass, higher as it fills, and the fizz dying away. */
function soda(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(3.9 * rate));
  for (const [at, tone, level] of [[0.02, 3100, 0.3], [0.09, 4200, 0.18], [0.5, 2500, 0.24]]) {
    knock(out, rate, at, level, tone, 38, 0.15, 0.7, rng);
    knock(out, rate, at, level * 0.5, tone * 1.37, 45, 0, 0.7, rng);
  }
  knock(out, rate, 0.55, 0.3, 190, 40, 0.8, 0.2, rng);
  let [a, b] = [0, 0];
  for (let i = Math.floor(0.7 * rate); i < out.length; i++) {
    const t = i / rate - 0.7;
    const white = rng() * 2 - 1;
    a += (white - a) * 0.45;
    b += (white - b) * 0.09;
    const pour = swell(t, 2.2, 0.12, 0.25);
    // Fine crackle of bubbles that outlives the stream.
    const fizz = rng() < 0.012 ? rng() * 2 - 1 : 0;
    out[i] += (a - b) * 0.3 * pour + fizz * 0.45 * Math.min(1, t) * Math.max(0, 1 - t / 3.1);
  }
  for (let k = 0; k < 34; k++) {
    const t = rng() * 2.1;
    const note = sing(0.06, rate, [{ at: 0, length: 0.055, pitch: glide(320 + t * 260 + rng() * 120, 520 + t * 380 + rng() * 160), level: 0.2, rise: 0.008, fall: 0.03 }], rng);
    lay(out, note, (0.75 + t) * rate, 1);
  }
  for (let i = 0; i < 0.05 * rate; i++) out[out.length - 1 - i] *= i / (0.05 * rate);
  return out;
}

/** Thousands of dry little feet: clicks that come in a rush and thin out. */
function termites(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.9 * rate));
  for (let k = 0; k < 150; k++) {
    const x = rng();
    const busy = Math.sin(Math.min(1, x * 1.15) * Math.PI) ** 0.7;
    knock(out, rate, 0.03 + x * 1.75, (0.08 + rng() * 0.2) * (0.3 + busy), 1500 + rng() * 1700, 320, 1.4, 0.55, rng);
  }
  return out;
}

/** Two warm strokes of an old bell, each a quick roll of the clapper. */
function phoneRing(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.9 * rate));
  for (const stroke of [0.02, 0.72]) {
    for (let k = 0; k < 10; k++) {
      const at = Math.floor((stroke + k * 0.043) * rate);
      const level = 0.18 * (0.85 + rng() * 0.2) * (k === 0 ? 0.7 : 1);
      // Two gongs a little apart, and what rings over them.
      const gong = k % 2 ? 1046 : 932;
      for (let i = 0; i < 0.6 * rate && at + i < out.length; i++) {
        const t = i / rate;
        out[at + i] += level * swell(t, 0.6, 0.002, 0.1) * (Math.sin(TAU * gong * t) * Math.exp(-t * 9) + 0.35 * Math.sin(TAU * gong * 2.76 * t) * Math.exp(-t * 22) + 0.5 * Math.sin(TAU * gong * 0.5 * t) * Math.exp(-t * 11));
      }
    }
  }
  return out;
}

/** Air let out under pressure, falling. */
function hiss(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.3 * rate));
  let [a, b] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = rng() * 2 - 1;
    a += (white - a) * lerp(0.7, 0.22, t / 1.3);
    b += (white - b) * 0.06;
    out[i] = (a - b) * 0.65 * swell(t, 1.25, 0.05, 0.75);
  }
  return out;
}

/** A stone man is slid a little and set down: a short grinding and two wooden knocks. */
function chessKnock(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(0.9 * rate));
  let rough = 0;
  for (let i = 0; i < 0.34 * rate; i++) {
    const t = i / rate;
    rough += (rng() * 2 - 1 - rough) * 0.07;
    out[i] = rough * 0.8 * swell(t, 0.34, 0.08, 0.1) * (0.7 + 0.3 * Math.sin(TAU * 23 * t));
  }
  knock(out, rate, 0.36, 0.5, 196, 22, 0.5, 0.25, rng);
  knock(out, rate, 0.36, 0.22, 470, 40, 0.2, 0.6, rng);
  knock(out, rate, 0.49, 0.18, 210, 30, 0.4, 0.3, rng);
  return out;
}

/** A small old motor with a worn gear, and the clunk when it gets there. */
function servo(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(1.2 * rate));
  const pitch = glide(170, 390, 430, 410, 300);
  let phase = 0;
  for (let i = 0; i < 0.95 * rate; i++) {
    const t = i / rate;
    phase += (TAU * (pitch(t / 0.95) + 6 * Math.sin(TAU * 13 * t))) / rate;
    const v = Math.sin(phase) + 0.45 * Math.sin(phase * 2) + 0.2 * Math.sin(phase * 3) + 0.12 * Math.sin(phase * 5);
    const teeth = 0.72 + 0.28 * Math.sin(TAU * 34 * t);
    out[i] = v * teeth * 0.56 * swell(t, 0.95, 0.09, 0.12);
  }
  knock(out, rate, 0.93, 0.3, 320, 45, 0.6, 0.5, rng);
  return out;
}

/** The soft rattle of a film projector: sixteen little clicks a second over the hum of its motor. */
function projector(rate: number, rng: Rng) {
  const long = 3.9;
  const out = new Float32Array(Math.ceil(long * rate));
  for (let at = 0.03; at < long - 0.12; at += 0.0625) {
    knock(out, rate, at + rng() * 0.006, 0.19 + rng() * 0.07, 1250 + rng() * 200, 260, 1.2, 0.5, rng);
    knock(out, rate, at + 0.028, 0.09, 520, 190, 0.8, 0.3, rng);
  }
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = (out[i] + 0.09 * Math.sin(TAU * 96 * t) + 0.05 * Math.sin(TAU * 192 * t)) * 1.7 * swell(t, long, 0.3, 0.35);
  }
  return out;
}

/** A note of the scale as Hz: semitones from the A of 440. */
const hz = (n: number) => 440 * 2 ** (n / 12);
/** The waltz of the carousel, bar by bar: the melody as [semitones, beats], then the bass and the chord of the bar. */
const WALTZ: [tune: [number, number][], bass: number, chord: [number, number]][] = [
  [[[5, 2], [2, 1]], -26, [-10, -7]],
  [[[10, 2], [9, 1]], -26, [-10, -7]],
  [[[7, 2], [3, 1]], -21, [-9, -5]],
  [[[0, 3]], -19, [-7, -3]],
  [[[3, 2], [0, 1]], -19, [-9, -3]],
  [[[9, 2], [7, 1]], -19, [-9, -3]],
  [[[5, 1], [7, 1], [5, 1]], -14, [-10, -7]],
  [[[2, 3]], -26, [-10, -7]],
  [[[7, 1], [3, 1], [0, 1]], -24, [-9, -5]],
  [[[-3, 1], [0, 1], [3, 1]], -19, [-9, -3]],
  [[[-2, 3]], -26, [-10, -7]],
];

/** A wheezy little barrel organ: two reeds a hair apart, breathing bellows. */
function waltz(rate: number, rng: Rng) {
  const BEAT = 0.32;
  const long = WALTZ.length * BEAT * 3 + 0.7;
  const out = new Float32Array(Math.ceil(long * rate));
  const pipe = (at: number, length: number, f: number, level: number, bright: number) => {
    const from = Math.floor(at * rate);
    for (let i = 0; i < length * rate && from + i < out.length; i++) {
      const t = i / rate;
      const a = TAU * f * t;
      const v = Math.sin(a) + 0.7 * Math.sin(a * 1.006) + bright * (0.5 * Math.sin(a * 2) + 0.28 * Math.sin(a * 3) + 0.12 * Math.sin(a * 4.01));
      out[from + i] += v * level * swell(t, length, 0.025, 0.07);
    }
  };
  let at = 0.04;
  WALTZ.forEach(([tune, bass, chord], bar) => {
    let note = at;
    for (const [n, beats] of tune) {
      // The last one is held.
      pipe(note, beats * BEAT * (bar === WALTZ.length - 1 ? 1.5 : 0.93), hz(n), 0.11, 1);
      note += beats * BEAT;
    }
    pipe(at, BEAT * 0.8, hz(bass), 0.1, 0.6);
    for (let k = 1; k < 3 && bar < WALTZ.length - 1; k++) for (const n of chord) pipe(at + k * BEAT, BEAT * 0.45, hz(n), 0.04, 0.4);
    at += BEAT * 3;
  });
  let wind = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    wind += (rng() * 2 - 1 - wind) * 0.12;
    out[i] = (out[i] * (0.92 + 0.08 * Math.sin(TAU * 5.3 * t)) + wind * 0.035 * (0.6 + 0.4 * Math.sin((TAU * t) / (BEAT * 3)))) * 2 * swell(t, long, 0.04, 0.3);
  }
  return out;
}

/** Three soft pips of an old radio out of a little hiss. */
function beep(rate: number, rng: Rng) {
  const out = sing(1.15, rate, [0.08, 0.38, 0.68].map((at, i) => ({ at, length: 0.13, pitch: glide(1046 - i * 4, 1040 - i * 4), level: 0.6 - i * 0.08, second: 0.08, rise: 0.012, fall: 0.05 })), rng);
  let hiss = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const n = rng() * 2 - 1;
    hiss += (n - hiss) * 0.35;
    out[i] += (n - hiss) * 0.035 * swell(t, 1.15, 0.05, 0.3);
  }
  return out;
}

/** One stroke of a deep warm bell. */
function strike(rate: number, rng: Rng) {
  const long = 4.6;
  const out = new Float32Array(Math.ceil(long * rate));
  // Hum, prime, the minor third that makes a bell, fifth, octave and two that die at once.
  const partials: [number, number, number][] = [[0.5, 0.22, 0.7], [1, 0.3, 1.0], [1.19, 0.17, 1.3], [1.5, 0.08, 1.9], [2, 0.16, 1.6], [2.74, 0.07, 3.2], [4.07, 0.05, 5]];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    for (const [k, level, decay] of partials) v += level * Math.sin(TAU * 220 * k * t) * (1 + 0.6 * Math.sin(TAU * 220 * k * 0.0021 * t)) * Math.exp(-t * decay);
    out[i] = v * 0.85 * swell(t, long, 0.004, 1.2);
  }
  knock(out, rate, 0, 0.12, 900, 90, 0.8, 0.5, rng);
  return out;
}

/** Loudest point of the finished sound at `peak`, and nothing at its very ends. */
function level(out: Float32Array, rate: number, peak = 0.8): Float32Array {
  let most = 1e-6;
  for (const v of out) most = Math.max(most, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= (peak / most) * Math.min(1, i / (rate * 0.003), (out.length - 1 - i) / (rate * 0.02));
  return out;
}

/** Three sharp taps of a stick on a music stand, and a fourth that says: now. */
function baton(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(rate * 1.1));
  [0.03, 0.27, 0.5, 0.86].forEach((at, i) => {
    const l = i === 3 ? 1 : 0.6 + i * 0.1;
    knock(out, rate, at, l, 1250 + rng() * 60, 95, 0.8, 0.6, rng);
    knock(out, rate, at, l * 0.45, 2900, 160, 0.3, 0.9, rng);
  });
  return level(out, rate);
}

/** A thick shell gives way: dry crackles that run, and one deep knock from inside. */
function eggCrack(rate: number, rng: Rng) {
  const out = new Float32Array(Math.ceil(rate * 1.6));
  knock(out, rate, 0.04, 0.9, 170, 22, 0.5, 0.25, rng);
  let at = 0.22;
  for (let i = 0; i < 16 + rng() * 6; i++) {
    knock(out, rate, at, (0.3 + rng() * 0.7) * (1 - i / 34), 900 + rng() * 2200, 130 + rng() * 150, 2.2, 0.75, rng);
    at += i < 5 ? 0.02 + rng() * 0.03 : 0.03 + rng() * 0.08;
    if (at > 1.45) break;
  }
  return level(out, rate);
}

/** Somebody small and very warm purrs in two breaths. */
function purr(rate: number, rng: Rng) {
  const seconds = 3.2;
  const out = new Float32Array(Math.ceil(rate * seconds));
  const beat = 24 + rng() * 4;
  let phase = 0;
  let soft = 0;
  let softer = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const breath = t < 1.45 ? swell(t, 1.45, 0.4, 0.45) : swell(t - 1.55, 1.6, 0.35, 0.6) * 0.75;
    if (breath <= 0) continue;
    phase += (beat * (t < 1.5 ? 1 : 0.9)) / rate;
    const flutter = Math.max(0, Math.sin(TAU * phase)) ** 2;
    soft += (rng() * 2 - 1 - soft) * 0.09;
    softer += (soft - softer) * 0.09;
    out[i] = breath * (softer * 5 * flutter + Math.sin(TAU * 78 * t) * 0.34 * flutter + Math.sin(TAU * 156 * t) * 0.14 * flutter);
  }
  return level(out, rate, 0.7);
}

/** A blade that sings by itself: partials of a bar of steel, the higher ones gone first, and a slow shimmer. */
function blade(rate: number, rng: Rng) {
  const seconds = 4.5;
  const out = new Float32Array(Math.ceil(rate * seconds));
  const base = 690 + rng() * 40;
  const bars: [number, number, number][] = [[1, 0.7, 0.75], [1.503, 0.45, 0.9], [2.756, 0.4, 1.4], [4.07, 0.22, 2], [5.404, 0.16, 2.8]];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    for (const [k, a, fade] of bars) v += a * Math.exp(-t * fade) * (Math.sin(TAU * base * k * t) + 0.7 * Math.sin(TAU * (base * k + 2.3 + k) * t));
    out[i] = v * Math.min(1, t / 0.35) * Math.min(1, (seconds - t) / 0.8);
  }
  return level(out, rate, 0.6);
}

/** A storm the size of a jug: wind that whistles up, little thunder twice, drops on glass. */
function tinyStorm(rate: number, rng: Rng) {
  const seconds = 7.5;
  const out = new Float32Array(Math.ceil(rate * seconds));
  let [a, b, low] = [0, 0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const swellAll = swell(t, seconds, 2.4, 2.6);
    const f = 520 + 260 * Math.sin(t * 1.7) + 90 * Math.sin(t * 4.3);
    const w = (TAU * f) / rate;
    const r = Math.exp((-Math.PI * 130) / rate);
    const y = (rng() * 2 - 1) * (1 - r) + 2 * r * Math.cos(w) * a - r * r * b;
    [a, b] = [y, a];
    low += (rng() * 2 - 1 - low) * 0.012;
    out[i] = (y * 2.6 + low * 0.9) * swellAll;
  }
  for (const at of [2.4, 4.7]) {
    let rumble = 0;
    for (let k = 0; k < rate * 1.3 && at * rate + k < out.length; k++) {
      const t = k / rate;
      rumble += (rng() * 2 - 1 - rumble) * 0.025;
      out[Math.floor(at * rate) + k] += (rumble * 4 + 0.25 * Math.sin(TAU * (95 - 20 * t) * t)) * Math.exp(-t * 3) * Math.min(1, t / 0.015) * (at < 3 ? 1 : 0.7);
    }
  }
  for (let i = 0; i < 70; i++) {
    const at = 1.2 + rng() * 5;
    knock(out, rate, at, 0.05 + 0.1 * swell(at, seconds, 2.5, 2.5), 2400 + rng() * 2600, 320, 0.3, 0.8, rng);
  }
  return level(out, rate, 0.7);
}

/** Bubbles: round little plops, each rising in pitch, and a soft fizz. */
function bubbles(rate: number, rng: Rng) {
  const seconds = 2.6;
  const notes: Note[] = [];
  let at = 0.03;
  while (at < seconds - 0.25) {
    const f = 320 + rng() * 620;
    notes.push({ at, length: 0.05 + rng() * 0.07, pitch: glide(f, f * 1.25, f * 2.1), level: 0.2 + rng() * 0.45, rise: 0.008, fall: 0.03 });
    at += 0.05 + rng() * 0.22;
  }
  const out = sing(seconds, rate, notes, rng);
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const white = rng() * 2 - 1;
    out[i] += (white - last) * 0.012 * swell(i / rate, seconds, 0.6, 0.8);
    last = white;
  }
  return level(out, rate, 0.6);
}

/** The knob of an old set: a heavy click and the thin whine of the tube warming up. */
function tvClick(rate: number, rng: Rng) {
  const out = sing(0.8, rate, [{ at: 0.08, length: 0.68, pitch: glide(1800, 7200, 8400, 8400), level: 0.09, rise: 0.12, fall: 0.45 }], rng);
  knock(out, rate, 0.02, 1, 320, 90, 1.6, 0.5, rng);
  knock(out, rate, 0.075, 0.5, 900, 150, 1.2, 0.8, rng);
  return level(out, rate, 0.75);
}

/** The signal of a channel nobody else receives: five notes, the last one long. */
function tvTune(rate: number, rng: Rng) {
  const notes: Note[] = [[0.03, 587, 0.24], [0.29, 880, 0.24], [0.55, 740, 0.2], [0.77, 988, 0.3], [1.12, 1175, 0.8]].flatMap(([at, f, length]): Note[] => [
    { at, length, pitch: () => f, level: 0.5, second: 0.25, third: 0.18, rise: 0.012, fall: length * 0.6, shake: length > 0.5 ? 6 : 0, rate: 6 },
    { at, length: length * 0.7, pitch: () => f / 2, level: 0.18, rise: 0.012, fall: length * 0.4 },
  ]);
  return level(sing(2.05, rate, notes, rng), rate, 0.55);
}

/** One breath of a garmon: a chord while it is pulled and another while it is pushed, each note on two reeds a little apart. */
function bellows(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 4.05));
  const chords = [
    [130.8, 329.6, 392, 523.3],
    [174.6, 349.2, 440, 587.3],
  ];
  chords.forEach((notes, c) => {
    const from = Math.floor((0.02 + c * 2.02) * rate);
    const count = Math.floor(1.96 * rate);
    notes.forEach((f, n) => {
      // The bass is one dull reed, the others tremble against their pairs.
      for (const [apart, level] of n ? [[1, 0.5], [1.008 + rng() * 0.002, 0.34]] : [[1, 0.62]]) {
        const late = Math.floor((n ? 0.02 + rng() * 0.03 : 0) * rate);
        const start = rng();
        for (let i = 0; i < count - late; i++) {
          const t = i / rate;
          const a = TAU * (start + f * apart * t);
          let v = 0;
          for (let h = 1; h <= (n ? 6 : 4); h++) v += Math.sin(a * h) / h ** 1.5;
          // Air comes in, leans and lets go.
          out[from + late + i] += v * level * (0.8 + 0.2 * Math.sin((t / 1.96) * Math.PI)) * swell(t, (count - late) / rate, 0.14, 0.22);
        }
      }
    });
  });
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= 0.8 / peak;
  return out;
}

export const findVoices: Record<FindVoice, (rate: number, rng: Rng) => Float32Array> = {
  hutCreak: creak,
  hutCluck: cluck,
  fieldHum: hum,
  plop,
  sizzle,
  cartRoll: cart,
  ribWind: ribs,
  stoneGrind,
  drums,
  sonar,
  soda,
  termites,
  phoneRing,
  chessKnock,
  servo,
  projector,
  waltz,
  beep,
  strike,
  baton,
  eggCrack,
  purr,
  blade,
  tinyStorm,
  bubbles,
  tvClick,
  tvTune,
  bellows,
  hiss,
};
