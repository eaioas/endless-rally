/**
 * An engine worked out from its parts, sample by sample: every cylinder fires, its pulse runs down its own
 * pipe into the exhaust, the intake breathes, the turbo spins, the straight-cut gears sing.
 * Nothing here knows about the browser, so the same code runs in the audio thread and in tests.
 */
export interface EngineTone {
  /** Crank angles at which the cylinders fire, degrees out of 720. */
  fire: number[];
  /** Length of each cylinder's own pipe, metres. Unequal pipes give a burble. */
  runners: number[];
  /** Length of the exhaust behind them, metres, and how much of the sound turns back at its open end, 0..1. */
  pipe: number;
  echo: number;
  /** How open the exhaust is: 0 = a road car's silencer, 1 = a straight pipe. */
  open: number;
  /** Uneven strength of the cylinders, 0..1. */
  rough: number;
  /** Loudness of the parts, 0..1. */
  intake: number;
  turbo: number;
  /** Belt-driven blower: whine that follows the revs. */
  blower: number;
  gears: number;
  /** Resonances of the body: frequency, strength in dB. */
  body: [number, number][];
}

export interface EngineState {
  rpm: number;
  /** 0..1 */
  load: number;
  boost: number;
  /** Turns of the gearbox output, 1/s: gear whine follows the road, not the engine. */
  shaft: number;
}

/** Where the listener sits: shares of the exhaust, intake, gears and the room around. */
export interface EngineMix {
  exhaust: number;
  intake: number;
  gears: number;
  space: number;
  /** Cut-off of the low-pass between the engine and the ear, Hz. */
  dull: number;
}

const SPEED_OF_SOUND = 500; // in hot exhaust gas, m/s
const TAU = Math.PI * 2;

/** One resonance or shelf, the usual biquad. */
class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  peak(rate: number, f: number, db: number, q: number): this {
    const a = 10 ** (db / 40);
    const w = (TAU * f) / rate;
    const k = Math.sin(w) / (2 * q);
    const n = 1 + k / a;
    this.b0 = (1 + k * a) / n;
    this.b1 = this.a1 = (-2 * Math.cos(w)) / n;
    this.b2 = (1 - k * a) / n;
    this.a2 = (1 - k / a) / n;
    return this;
  }
  band(rate: number, f: number, q: number): this {
    const w = (TAU * f) / rate;
    const k = Math.sin(w) / (2 * q);
    const n = 1 + k;
    this.b0 = k / n;
    this.b1 = 0;
    this.b2 = -k / n;
    this.a1 = (-2 * Math.cos(w)) / n;
    this.a2 = (1 - k) / n;
    return this;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** A pipe: what goes in comes out later. Length may be a fraction of a sample. */
class Pipe {
  private readonly line: Float32Array;
  private at = 0;
  constructor(size: number) {
    this.line = new Float32Array(size);
  }
  read(delay: number): number {
    const n = this.line.length;
    const p = this.at - delay + n * 2;
    const i = Math.floor(p);
    const f = p - i;
    return this.line[i % n] * (1 - f) + this.line[(i + 1) % n] * f;
  }
  write(x: number) {
    this.line[this.at] = x;
    this.at = (this.at + 1) % this.line.length;
  }
}

export class EngineVoice {
  private angle = 0;
  private rpm = 900;
  private load = 0;
  private boost = 0;
  private shaft = 0;
  private seed = 12345;
  private readonly strength: number[];
  private readonly shake: number[];
  private readonly runner: Pipe[];
  private readonly runnerTime: number[];
  private readonly tail: Pipe;
  private readonly tailTime: number;
  private readonly silencer: Pipe;
  private readonly body: Biquad[];
  private readonly throat: Biquad;
  private readonly horn: Biquad;
  private readonly hiss: Biquad;
  private readonly rooms: Pipe[];
  private blade = 0; private belt = 0; private tooth = 0;
  private wall = 0; private wall2 = 0; private flow = 0; private roar = 0; private roar2 = 0; private tilt = 0; private blast = 0; private blastAge = 0; private dcIn = 0; private dcOut = 0; private sharp = 0; private earL = 0; private earR = 0; private dampL = 0; private dampR = 0;

  private readonly mix: EngineMix;

  constructor(private readonly tone: EngineTone, private seat: EngineMix, private readonly rate: number) {
    this.mix = { ...seat };
    const n = tone.fire.length;
    this.strength = tone.fire.map((_, i) => 1 + tone.rough * 0.42 * Math.sin(i * 2.4 + 1));
    this.shake = new Array(n).fill(1);
    this.runner = tone.fire.map(() => new Pipe(1024));
    this.runnerTime = tone.runners.map((m) => (m / SPEED_OF_SOUND) * rate);
    this.tail = new Pipe(4096);
    this.tailTime = ((2 * tone.pipe) / SPEED_OF_SOUND) * rate;
    this.silencer = new Pipe(2048);
    this.body = tone.body.map(([f, db]) => new Biquad().peak(rate, f, db, 1.3));
    this.throat = new Biquad().band(rate, 310, 1.1);
    this.horn = new Biquad().band(rate, 780, 1.6);
    this.hiss = new Biquad().band(rate, 5200, 0.7);
    this.rooms = [0, 1, 2, 3].map(() => new Pipe(8192));
  }

  /** The listener moves: another camera. The change takes a moment. */
  sit(seat: EngineMix) {
    this.seat = seat;
  }

  /** Unburnt fuel goes off in the pipe. strength 0..1 */
  bang(strength: number) {
    this.blast = Math.max(this.blast, strength);
    this.blastAge = 0;
  }

  private noise(): number {
    this.seed = (this.seed * 1664525 + 1013904223) | 0;
    return this.seed / 2147483648;
  }

  /** Fills both channels. The state is reached smoothly within the block. */
  render(left: Float32Array, right: Float32Array, to: EngineState) {
    const { tone, mix, rate, seat } = this;
    const move = 1 - Math.exp(-left.length / (rate * 0.12));
    for (const k in mix) mix[k as keyof EngineMix] += (seat[k as keyof EngineMix] - mix[k as keyof EngineMix]) * move;
    const n = tone.fire.length;
    const ease = 1 - Math.exp(-1 / (rate * 0.012));
    const slow = 1 - Math.exp(-1 / (rate * 0.03));
    const ear = 1 - Math.exp((-TAU * mix.dull) / rate);
    for (let k = 0; k < left.length; k++) {
      this.rpm += (to.rpm - this.rpm) * ease;
      this.load += (to.load - this.load) * slow;
      this.boost += (to.boost - this.boost) * slow;
      this.shaft += (to.shaft - this.shaft) * slow;
      const { rpm, load } = this;
      const revs = Math.min(1, rpm / 8000);
      const before = this.angle;
      this.angle += (rpm * 6) / rate;
      if (this.angle >= 720) this.angle -= 720;

      // --- Cylinders
      let exhaust = 0;
      let suck = 0;
      // Gas noise is a dull roar, not a hiss.
      this.roar += (this.noise() - this.roar) * 0.2;
      this.roar2 += (this.roar - this.roar2) * 0.45;
      const noise = this.roar2 * 3;
      // Hot gas under load leaves faster: the pulse is shorter and carries more hiss.
      const width = 46 - 18 * load + 10 * (1 - revs);
      // With the throttle shut the pistons still pump: quieter, softer, but never silent.
      const push = 0.3 + 0.12 * revs + (0.7 - 0.12 * revs) * load;
      for (let c = 0; c < n; c++) {
        let since = this.angle - tone.fire[c];
        if (since < 0) since += 720;
        let past = before - tone.fire[c];
        if (past < 0) past += 720;
        // No two explosions are alike, at idle least of all.
        if (since < past) this.shake[c] = 1 + this.noise() * (0.05 + 0.16 * (1 - load) * (1 - revs) + 0.03 * tone.rough);
        let puff = 0;
        if (since < 240) {
          const x = since / width;
          puff = x * Math.exp(1 - x);
          // The valve closes against the returning wave.
          puff -= 0.34 * Math.exp(-(((since - 150) / 34) ** 2));
          puff *= this.strength[c] * this.shake[c] * push;
          puff += puff * noise * (0.1 + 0.22 * load * revs);
        }
        const pipe = this.runner[c];
        exhaust += pipe.read(this.runnerTime[c]);
        pipe.write(puff);
        // Half a turn earlier the same cylinder breathed in.
        const inhale = since > 360 && since < 560 ? Math.sin(((since - 360) / 200) * Math.PI) : 0;
        suck += inhale * this.strength[c];
      }
      exhaust /= Math.sqrt(n);
      if (this.blast > 0.001) {
        // A crack and the thump behind it.
        const age = this.blastAge++ / rate;
        exhaust += this.blast * (Math.exp(-age * 420) * 3.2 * this.noise() + Math.exp(-age * 60) * 2.4 * Math.sin(TAU * 74 * age));
        if (age > 0.12) this.blast = 0;
      }
      suck /= Math.sqrt(n);

      // --- Exhaust pipe: the wave turns over at the open end and comes back, losing its highs on the way.
      const back = this.tail.read(this.tailTime);
      this.wall += (back - this.wall) * (0.24 + 0.4 * tone.open);
      const wave = exhaust - this.wall * tone.echo;
      this.tail.write(wave);
      // The silencer swallows highs; an open pipe lets them out.
      this.wall2 += (wave - this.wall2) * (0.1 + 0.62 * tone.open + 0.2 * load);
      let sound = this.wall2;
      const box = this.silencer.read(rate * 0.0031);
      this.silencer.write(sound + box * 0.32 * (1 - tone.open));
      sound += box * 0.5 * (1 - tone.open);
      // Only changes of pressure are heard.
      const ac = sound - this.dcIn + 0.9965 * this.dcOut;
      this.dcIn = sound;
      this.dcOut = ac;
      const edge = ac - this.sharp;
      this.sharp = ac;
      this.flow += (Math.abs(ac) - this.flow) * 0.002;
      // The edge of the pulse gives the bark; a slight tilt keeps it from being shrill.
      this.tilt += (edge - this.tilt) * 0.42;
      let out = ac * 0.9 + this.tilt * (1.6 + 2.4 * tone.open) * (0.3 + 0.7 * load);
      out += noise * this.flow * load * 0.16 * (0.4 + revs);
      const drive = 1.2 + 2.2 * load * (0.5 + 0.5 * tone.open);
      out = Math.tanh(out * drive) / Math.sqrt(drive);
      for (const b of this.body) out = b.run(out);

      // --- Intake: a deep bark in the throat and the horn of the trumpets, only with an open throttle.
      const breath = suck * (0.25 + 0.75 * load) + noise * suck * 0.12 * load;
      const gulp = this.throat.run(breath) * 2.6 + this.horn.run(breath) * (0.8 + 2 * revs);

      // --- Turbo, blower, gears: the fine high voices.
      this.blade += (TAU * (2100 + 6900 * this.boost)) / rate;
      const spool = Math.sin(this.blade) * 0.6 + Math.sin(this.blade * 1.503) * 0.25;
      const air = this.hiss.run(this.noise()) * this.boost;
      this.belt += (TAU * (rpm / 60) * 11.2) / rate;
      const whine = Math.sin(this.belt) + 0.55 * Math.sin(this.belt * 2.01) + 0.3 * Math.sin(this.belt * 3.02);
      this.tooth += (TAU * this.shaft * 23) / rate;
      const sing = Math.sin(this.tooth) + 0.5 * Math.sin(this.tooth * 2 + 0.6) + 0.28 * Math.sin(this.tooth * 3 + 1.1) + 0.2 * Math.sin(this.tooth * 1.37);
      const fine =
        tone.turbo * this.boost ** 2 * (spool * 0.022 + air * 0.05) +
        tone.blower * whine * 0.035 * revs * (0.35 + 0.65 * load) +
        tone.gears * mix.gears * sing * 0.014 * Math.min(1, this.shaft / 25) * (0.35 + 0.65 * load);

      const rear = out * mix.exhaust;
      const front = gulp * tone.intake * mix.intake;
      const dry = rear * 0.62 + front * 0.5 + fine;

      // --- The space around: a few early echoes, different for each ear, and a soft tail.
      const r = this.rooms;
      const e0 = r[0].read(rate * 0.0113);
      const e1 = r[1].read(rate * 0.0171);
      const e2 = r[2].read(rate * 0.0297);
      const e3 = r[3].read(rate * 0.0413);
      this.dampL += (e0 + e2 - this.dampL) * 0.22;
      this.dampR += (e1 + e3 - this.dampR) * 0.22;
      r[0].write(dry + this.dampR * 0.3);
      r[1].write(dry - this.dampL * 0.3);
      r[2].write(rear * 0.7 + this.dampR * 0.34);
      r[3].write(rear * 0.7 + this.dampL * 0.34);

      const l = dry + mix.space * this.dampL * 0.55 + front * 0.08;
      const g = dry + mix.space * this.dampR * 0.55 - front * 0.08;
      this.earL += (l - this.earL) * ear;
      this.earR += (g - this.earR) * ear;
      const level = 0.62 + 0.3 * revs + 0.12 * load;
      left[k] = Math.tanh(this.earL * level * 1.1);
      right[k] = Math.tanh(this.earR * level * 1.1);
    }
  }
}

/** Five engines, each after a kind of motor that rallied in the eighties. */
export const ENGINE_TONES: Record<string, EngineTone> = {
  // Four cylinders in line, free-breathing, side draught trumpets: a hard, even bark.
  spark: {
    fire: [0, 180, 360, 540], runners: [0.62, 0.7, 0.66, 0.74], pipe: 2.5, echo: 0.5, open: 0.55, rough: 0.35,
    intake: 0.9, turbo: 0, blower: 0, gears: 0.55, body: [[120, 5], [430, 4], [1900, 3]],
  },
  // Five in line with a big turbo: every firing leans on the next one, the famous warble.
  granite: {
    fire: [0, 144, 288, 432, 576], runners: [0.5, 0.86, 0.62, 0.98, 0.72], pipe: 2.1, echo: 0.56, open: 0.7, rough: 0.8,
    intake: 0.55, turbo: 1, blower: 0, gears: 0.6, body: [[95, 6], [330, 5], [1250, 4]],
  },
  // A small four behind the seats, tight pipes and a loud turbo: raspy and nervous.
  swift: {
    fire: [0, 180, 360, 540], runners: [0.34, 0.42, 0.36, 0.46], pipe: 1.3, echo: 0.44, open: 0.85, rough: 0.55,
    intake: 0.7, turbo: 0.85, blower: 0, gears: 0.8, body: [[170, 4], [620, 5], [2600, 5]],
  },
  // Four cylinders and a belt-driven blower: deep, with a whine that climbs with the revs.
  arrow: {
    fire: [0, 180, 360, 540], runners: [0.8, 0.8, 0.94, 0.94], pipe: 1.7, echo: 0.6, open: 0.75, rough: 0.6,
    intake: 0.8, turbo: 0, blower: 1, gears: 0.5, body: [[105, 6], [520, 4], [1500, 4]],
  },
  // A big six in a vee with uneven firing: a howl on top of a growl.
  hedgehog: {
    fire: [0, 108, 240, 348, 480, 588], runners: [0.48, 0.52, 0.46, 0.54, 0.5, 0.56], pipe: 1.5, echo: 0.5, open: 0.9, rough: 0.4,
    intake: 1, turbo: 0, blower: 0, gears: 0.7, body: [[140, 5], [700, 5], [2200, 4]],
  },
  // Four lying flat, two long pipes and two short ones: the pulses arrive in pairs and burble.
  impreza: {
    fire: [0, 180, 360, 540], runners: [0.42, 1.12, 0.48, 1.2], pipe: 2.3, echo: 0.6, open: 0.68, rough: 0.75,
    intake: 0.45, turbo: 0.8, blower: 0, gears: 0.6, body: [[88, 7], [260, 5], [1100, 3]],
  },
  // An iron four with a big turbo that never sleeps: hard, metallic, straight-cut gears on top.
  evo: {
    fire: [0, 180, 360, 540], runners: [0.4, 0.44, 0.41, 0.46], pipe: 1.9, echo: 0.5, open: 0.82, rough: 0.6,
    intake: 0.55, turbo: 1, blower: 0, gears: 0.95, body: [[125, 5], [480, 6], [2100, 5]],
  },
  // A smooth big four, deeper and better silenced than the other two.
  celica: {
    fire: [0, 180, 360, 540], runners: [0.66, 0.7, 0.68, 0.74], pipe: 2.7, echo: 0.55, open: 0.6, rough: 0.35,
    intake: 0.6, turbo: 0.7, blower: 0, gears: 0.5, body: [[100, 6], [360, 4], [1500, 3]],
  },
  // Three in line: a gap where the fourth would fire, so it thrums and growls.
  yaris: {
    fire: [0, 240, 480], runners: [0.44, 0.5, 0.46], pipe: 2.0, echo: 0.52, open: 0.72, rough: 0.55,
    intake: 0.6, turbo: 0.75, blower: 0, gears: 0.75, body: [[110, 6], [390, 6], [1600, 4]],
  },
  // A small four spun hard, hardly any silencer: a sharp tearing note over loud gears.
  i20: {
    fire: [0, 180, 360, 540], runners: [0.36, 0.4, 0.37, 0.41], pipe: 1.5, echo: 0.46, open: 0.9, rough: 0.5,
    intake: 0.5, turbo: 0.9, blower: 0, gears: 1, body: [[160, 4], [640, 6], [2700, 5]],
  },
  // The same kind of four, and an electric motor beside it that sings higher and higher.
  puma: {
    fire: [0, 180, 360, 540], runners: [0.38, 0.46, 0.4, 0.5], pipe: 1.6, echo: 0.5, open: 0.92, rough: 0.7,
    intake: 0.45, turbo: 0.8, blower: 0.6, gears: 0.9, body: [[130, 6], [540, 5], [2300, 5]],
  },
  // Six in a vee standing right behind the seats, free-breathing: even beats that melt into a howl.
  stratos: {
    fire: [0, 120, 240, 360, 480, 600], runners: [0.56, 0.6, 0.57, 0.62, 0.58, 0.63], pipe: 1.25, echo: 0.48, open: 0.88, rough: 0.28,
    intake: 1, turbo: 0, blower: 0, gears: 0.65, body: [[150, 5], [820, 6], [2400, 4]],
  },
  // A tiny iron four on two carburettors, and gears that share its oil and whine.
  mini: {
    fire: [0, 180, 360, 540], runners: [0.3, 0.33, 0.33, 0.3], pipe: 1.9, echo: 0.42, open: 0.62, rough: 0.7,
    intake: 0.75, turbo: 0, blower: 0, gears: 1, body: [[190, 5], [560, 5], [1700, 4]],
  },
  // Twin cams and a long side pipe: dry, ringing, it wants to be revved.
  escort: {
    fire: [0, 180, 360, 540], runners: [0.72, 0.76, 0.74, 0.78], pipe: 2.2, echo: 0.55, open: 0.9, rough: 0.42,
    intake: 1, turbo: 0, blower: 0, gears: 0.8, body: [[115, 5], [740, 6], [2900, 5]],
  },
  // An honest four on two big carburettors with next to no silencer: a coarse bark that ends in a rattle.
  vfts: {
    fire: [0, 180, 360, 540], runners: [0.48, 0.6, 0.52, 0.64], pipe: 2.4, echo: 0.52, open: 0.86, rough: 0.72,
    intake: 0.9, turbo: 0, blower: 0, gears: 0.7, body: [[108, 6], [500, 5], [2000, 5]],
  },
  // The same kind of four turning slowly behind a silencer, and a transfer box that hums louder than it.
  niva: {
    fire: [0, 180, 360, 540], runners: [0.6, 0.66, 0.62, 0.68], pipe: 2.9, echo: 0.5, open: 0.5, rough: 0.6,
    intake: 0.55, turbo: 0, blower: 0, gears: 1, body: [[92, 6], [340, 5], [1200, 3]],
  },
  // Six lying flat and cooled by air: a hollow rasp, and the fan that sings along.
  p911: {
    fire: [0, 120, 240, 360, 480, 600], runners: [0.5, 0.72, 0.52, 0.75, 0.54, 0.78], pipe: 1.1, echo: 0.55, open: 0.82, rough: 0.45,
    intake: 0.8, turbo: 0, blower: 0.3, gears: 0.6, body: [[125, 6], [430, 6], [1800, 5]],
  },
};

export type EngineSeat = 'inside' | 'cabin' | 'behind' | 'roadside';
export const ENGINE_SEATS: Record<EngineSeat, EngineMix> = {
  // Behind the windscreen: more gears and less of the exhaust than on the bonnet.
  inside: { exhaust: 0.52, intake: 0.95, gears: 1.7, space: 0.22, dull: 2300 },
  cabin: { exhaust: 0.6, intake: 1.25, gears: 1.5, space: 0.35, dull: 3400 },
  behind: { exhaust: 1, intake: 0.8, gears: 0.8, space: 0.75, dull: 8500 },
  roadside: { exhaust: 1.25, intake: 0.45, gears: 0.35, space: 1.35, dull: 11000 },
};
