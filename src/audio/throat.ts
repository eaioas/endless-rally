/** What all drawn voices are made of: whistles and throats. */
export const TAU = Math.PI * 2;
export type Rng = () => number;

/** Soft start and end, so nothing clicks. */
export const swell = (t: number, length: number, rise: number, fall: number) => Math.min(1, t / rise) * Math.min(1, Math.max(0, length - t) / fall);

export interface Note {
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

export function sing(seconds: number, rate: number, notes: Note[], rng: Rng): Float32Array {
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

export const glide = (...points: number[]) => (x: number) => {
  const p = Math.min(0.9999, Math.max(0, x)) * (points.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const s = f * f * (3 - 2 * f);
  return points[i] + (points[i + 1] - points[i]) * s;
};

/** Throat of a big animal: a buzzing source shaped by two or three resonances. */
export function throat(seconds: number, rate: number, pitch: (x: number) => number, formants: [number, number, number][], shape: (x: number) => number, hoarse: number, rng: Rng, growl = 0): Float32Array {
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

/** Adds one sound to a longer one. */
export function lay(out: Float32Array, part: Float32Array, at: number, level: number) {
  const from = Math.floor(at);
  for (let k = 0; k < part.length && from + k < out.length; k++) out[from + k] += part[k] * level;
}
