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
  /** Teeth that pass in one turn of the gearbox output: the pitch of the gears. */
  teeth: number;
  /** What `blower` sings with: beats in one turn of the crank, or of the gearbox output if it hangs on the wheels. */
  belt: number;
  electric?: boolean;
  /** Fuel burning in the exhaust to keep the turbo awake: bangs with the throttle shut, 0..1. */
  antilag: number;
  /** Revs at rest. The game idles every engine alike, the ear does not have to. */
  idle: number;
  /** Resonances of the body: frequency, strength in dB. */
  body: [number, number][];
  /** Makes all cars about equally loud, whatever their resonances add. */
  level: number;
}

export interface EngineState {
  rpm: number;
  /** 0..1 */
  load: number;
  boost: number;
  /** Turns of the gearbox output, 1/s: gear whine follows the road, not the engine. */
  shaft: number;
  /** The revs have hit the ceiling with the throttle open: the ignition stutters. */
  limit: boolean;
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
/** The rev limiter: how often it cuts the spark, 1/s, and for what part of that time. */
const CUTS = 12;
const CUT_SHARE = 0.4;
const LEVEL = 0.95;
/** What the game shows on the dial when an engine idles. */
const IDLE = 950;

/** An angle brought back into one full cycle of the engine. */
const turn = (a: number) => (a < 0 ? a + 720 : a >= 720 ? a - 720 : a);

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
  /** How far each firing strays from its place, degrees. */
  private readonly late: number[];
  private readonly runner: Pipe[];
  private readonly runnerTime: number[];
  private readonly tail: Pipe;
  private readonly tailTime: number;
  private readonly silencer: Pipe;
  private readonly body: Biquad[];
  private readonly throat: Biquad;
  private readonly horn: Biquad;
  private readonly hiss: Biquad;
  private readonly valve: Biquad;
  private readonly rooms: Pipe[];
  private blade = 0; private belt = 0; private tooth = 0;
  private wall = 0; private wall2 = 0; private flow = 0; private roar = 0; private roar2 = 0; private tilt = 0; private blast = 0; private blastAge = 0; private dcIn = 0; private dcOut = 0; private sharp = 0; private earL = 0; private earR = 0; private dampL = 0; private dampR = 0;
  private volume = 0.3; private tap = 0; private beat = 0; private held = 0; private spark = 1; private cuts = 0; private wait = 0; private shut = 0;

  private readonly mix: EngineMix;

  constructor(private readonly tone: EngineTone, private seat: EngineMix, private readonly rate: number) {
    this.mix = { ...seat };
    const n = tone.fire.length;
    this.strength = tone.fire.map((_, i) => 1 + tone.rough * 0.42 * Math.sin(i * 2.4 + 1));
    this.shake = new Array(n).fill(1);
    this.late = new Array(n).fill(0);
    this.runner = tone.fire.map(() => new Pipe(1024));
    this.runnerTime = tone.runners.map((m) => (m / SPEED_OF_SOUND) * rate);
    this.tail = new Pipe(4096);
    this.tailTime = ((2 * tone.pipe) / SPEED_OF_SOUND) * rate;
    this.silencer = new Pipe(2048);
    this.body = tone.body.map(([f, db]) => new Biquad().peak(rate, f, db, 1.3));
    this.throat = new Biquad().band(rate, 310, 1.1);
    this.horn = new Biquad().band(rate, 780, 1.6);
    this.hiss = new Biquad().band(rate, 5200, 0.7);
    this.valve = new Biquad().band(rate, 3300, 1.6);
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

  /** Share of the spark the rev limiter leaves, 0..1. Hard at first; held at top speed it only trembles. */
  private limiter(on: boolean): number {
    const dt = 1 / this.rate;
    this.held = Math.max(0, Math.min(6, this.held + (on ? dt : -dt / 2)));
    if (!on) {
      this.beat = 0;
      return 1;
    }
    const force = 0.15 + 0.85 * Math.exp(-Math.max(0, this.held - 1) / 0.5);
    this.beat += CUTS * dt;
    if (this.beat >= 1) {
      this.beat -= 1;
      if (++this.cuts % 3 === 0 && force > 0.6) this.bang(0.25 * force);
    }
    return this.beat < CUT_SHARE ? 1 - force : 1;
  }

  /** Bangs of the anti-lag, uneven in time and strength. They die down within a second or two, so a long descent stays calm. */
  private crackle(rpm: number, load: number) {
    const dt = 1 / this.rate;
    this.shut = load > 0.15 ? 0 : this.shut + dt;
    this.wait -= dt;
    if (this.wait > 0 || !this.shut || rpm < 3200) return;
    const left = Math.exp(-Math.max(0, this.shut - 0.5) / 0.6);
    this.wait = (0.075 + 0.055 * this.noise()) / Math.max(0.3, left);
    if (left > 0.03) this.bang(this.tone.antilag * left * (0.2 + 0.16 * this.noise()) * Math.min(1, (rpm - 2700) / 2500));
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
    const quick = 1 - Math.exp(-1 / (rate * 0.004));
    const swell = 1 - Math.exp(-1 / (rate * 0.09));
    const fade = 1 - 1 / (rate * 0.0016);
    for (let k = 0; k < left.length; k++) {
      const lift = (tone.idle - IDLE) * Math.max(0, 1 - Math.max(0, to.rpm - IDLE) / 2000);
      this.rpm += (to.rpm + lift - this.rpm) * ease;
      this.load += (to.load - this.load) * slow;
      this.boost += (to.boost - this.boost) * slow;
      this.shaft += (to.shaft - this.shaft) * slow;
      this.spark += (this.limiter(to.limit) - this.spark) * quick;
      const load = this.load * this.spark;
      const rpm = this.rpm * (0.98 + 0.02 * this.spark);
      const revs = Math.min(1, rpm / 8000);
      if (tone.antilag) this.crackle(rpm, load);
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
        const since = turn(this.angle - tone.fire[c] - this.late[c]);
        const past = turn(before - tone.fire[c] - this.late[c]);
        // No two explosions are alike, at idle least of all.
        const calm = (1 - load) * (1 - revs);
        if (since < past) {
          this.shake[c] = 1 + this.noise() * (0.05 + 0.16 * calm + 0.03 * tone.rough);
          this.tap = 0.7 + 0.3 * this.noise();
        }
        // While the cylinder is silent, the moment of its next firing is drawn.
        if (past < 600 && since >= 600) this.late[c] = this.noise() * (1.6 + 5 * calm + 1.6 * tone.rough);
        let puff = 0;
        if (since < 240) {
          const x = since / width;
          // The valve cracks open: a short hard burst, then the soft push of the piston.
          const crack = since / (12 - 5 * load);
          puff = 0.8 * x * Math.exp(1 - x) + 0.9 * (0.35 + 0.65 * load) * crack * Math.exp(1 - crack);
          // The valve closes against the returning wave.
          puff -= 0.34 * Math.exp(-(((since - 150) / 34) ** 2));
          // It ends softly: a step here is heard as a click at idle.
          const rest = Math.min(1, (240 - since) / 70);
          puff *= rest * rest * (3 - 2 * rest);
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
      // A slow hand on the volume, not a squeeze of every pulse: squashed flat, they hum instead of beating.
      this.volume += (Math.abs(out) - this.volume) * swell;
      out *= 0.62 / (0.42 + this.volume);
      out = Math.tanh(out * 0.55) / 0.55;
      for (const b of this.body) out = b.run(out);

      // --- Intake: a deep bark in the throat and the horn of the trumpets, only with an open throttle.
      const breath = suck * (0.25 + 0.75 * load) + noise * suck * 0.12 * load;
      const gulp = this.throat.run(breath) * 2.6 + this.horn.run(breath) * (0.8 + 2 * revs);

      // --- Turbo, blower, gears: the fine high voices.
      this.blade += (TAU * (2100 + 6900 * this.boost)) / rate;
      const spool = Math.sin(this.blade) * 0.6 + Math.sin(this.blade * 1.503) * 0.25;
      const air = this.hiss.run(this.noise()) * this.boost;
      this.belt += (TAU * (tone.electric ? this.shaft : rpm / 60) * tone.belt) / rate;
      const whine = Math.sin(this.belt) + 0.55 * Math.sin(this.belt * 2.01) + 0.3 * Math.sin(this.belt * 3.02);
      this.tooth += (TAU * this.shaft * tone.teeth) / rate;
      const sing = Math.sin(this.tooth) + 0.5 * Math.sin(this.tooth * 2 + 0.6) + 0.28 * Math.sin(this.tooth * 3 + 1.1) + 0.2 * Math.sin(this.tooth * 1.37);
      this.tap *= fade;
      const clatter = this.valve.run(this.noise() * this.tap);
      const fine =
        clatter * mix.gears * 0.07 * (1 - 0.5 * revs) +
        tone.turbo * this.boost ** 2 * (spool * 0.022 + air * 0.05) +
        tone.blower * whine * 0.035 * (tone.electric ? Math.min(1, this.shaft / 25) : revs) * (0.35 + 0.65 * load) +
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
      const level = LEVEL * tone.level * (0.62 + 0.3 * revs + 0.12 * load);
      left[k] = Math.tanh(this.earL * level);
      right[k] = Math.tanh(this.earR * level);
    }
  }
}

/**
 * Every engine after the one in the real car: firing order, lengths of the pipes, what feeds it and what whines beside it.
 * Where no figure is published, lengths follow from where the engine stands and where its exhaust ends.
 */
export const ENGINE_TONES: Record<string, EngineTone> = {
  // Two litres, sixteen valves and a turbo in the nose: a rude rasp under load, bangs when the throttle shuts.
  spark: {
    fire: [0, 180, 360, 540], runners: [0.37, 0.45, 0.39, 0.47], pipe: 3.02, echo: 0.36, open: 0.57, rough: 0.85,
    intake: 0.2, turbo: 0.8, blower: 0, belt: 0, gears: 0.5, teeth: 21, antilag: 0.55, idle: 1400, body: [[80, 8], [370, 9], [750, 9], [1310, 9]], level: 0.39,
  },
  // Five in line with a big turbo: every firing leans on the next one, the famous warble.
  granite: {
    fire: [0, 144, 288, 432, 576], runners: [0.29, 0.45, 0.36, 0.49, 0.31], pipe: 2.72, echo: 0.53, open: 0.88, rough: 0.77,
    intake: 0.25, turbo: 1, blower: 0, belt: 0, gears: 0.45, teeth: 19, antilag: 0.8, idle: 1400, body: [[200, 9], [380, 7], [730, 8], [2410, 5]], level: 0.63,
  },
  // A small four behind the seats, a very short pipe and a huge turbo: raw and nervous.
  swift: {
    fire: [0, 180, 360, 540], runners: [0.34, 0.42, 0.36, 0.44], pipe: 1.31, echo: 0.42, open: 0.89, rough: 0.84,
    intake: 0.98, turbo: 1, blower: 0, belt: 0, gears: 0.6, teeth: 24, antilag: 0.65, idle: 1500, body: [[350, 7], [980, 9], [1750, -1], [4600, 4]], level: 0.72,
  },
  // Four cylinders and a belt-driven blower, no turbo: it answers at once, and the whine climbs with the revs.
  arrow: {
    fire: [0, 180, 360, 540], runners: [0.46, 0.5, 0.52, 0.56], pipe: 1.6, echo: 0.6, open: 0.66, rough: 0.5,
    intake: 0.7, turbo: 0, blower: 1, belt: 8.4, gears: 0.4, teeth: 20, antilag: 0, idle: 1200, body: [[100, 5], [460, 7], [1300, 4]], level: 0.8,
  },
  // A square vee of six on three shared crankpins: two shots close together, a gap, two shots. Harsh, buzzing, howling.
  hedgehog: {
    fire: [0, 90, 240, 330, 480, 570], runners: [0.54, 0.58, 0.53, 0.59, 0.55, 0.57], pipe: 1.6, echo: 0.5, open: 0.9, rough: 0.4,
    intake: 1, turbo: 0, blower: 0, belt: 0, gears: 0.8, teeth: 25, antilag: 0, idle: 1500, body: [[140, 5], [540, 7], [1100, 5], [2600, 5]], level: 0.8,
  },
  // Four lying flat. Two neighbours in the order share the short pipe, the next two the long one: that is the burble.
  impreza: {
    fire: [0, 180, 360, 540], runners: [0.44, 0.52, 1, 1.08], pipe: 2.98, echo: 0.58, open: 0.66, rough: 0.56,
    intake: 0.88, turbo: 0.8, blower: 0, belt: 0, gears: 0.45, teeth: 22, antilag: 0.6, idle: 1300, body: [[80, 9], [140, 9], [2470, -4]], level: 1.27,
  },
  // An iron four, all its power low in the revs: hard, metallic, anti-lag bangs and straight-cut gears on top.
  evo: {
    fire: [0, 180, 360, 540], runners: [0.34, 0.37, 0.35, 0.38], pipe: 2.9, echo: 0.3, open: 0.62, rough: 0.83,
    intake: 0.2, turbo: 0.95, blower: 0, belt: 0, gears: 0.75, teeth: 26, antilag: 0.75, idle: 1500, body: [[80, 7], [420, 9], [710, 6], [2210, -6]], level: 0.75,
  },
  // A big four with a deep body under it: rounder and calmer than its two rivals.
  celica: {
    fire: [0, 180, 360, 540], runners: [0.4, 0.44, 0.42, 0.46], pipe: 3.26, echo: 0.37, open: 0.84, rough: 0.63,
    intake: 0.8, turbo: 0.8, blower: 0, belt: 0, gears: 0.5, teeth: 20, antilag: 0.7, idle: 1300, body: [[100, -6], [250, 8], [490, 7], [1110, 7], [2440, -1]], level: 0.57,
  },
  // Three in line: a gap where the fourth would fire, so it thrums and growls.
  yaris: {
    fire: [0, 240, 480], runners: [0.25, 0.29, 0.26], pipe: 3.16, echo: 0.3, open: 0.74, rough: 0.19,
    intake: 0.2, turbo: 0.8, blower: 0, belt: 0, gears: 0.75, teeth: 25, antilag: 0.6, idle: 1500, body: [[120, 3], [430, 9], [1210, -6], [2620, -3]], level: 1.65,
  },
  // A small four kept high in the revs, hardly any silencer: a sharp tearing note over loud gears.
  i20: {
    fire: [0, 180, 360, 540], runners: [0.29, 0.33, 0.3, 0.34], pipe: 2.96, echo: 0.64, open: 0.94, rough: 0.74,
    intake: 0.2, turbo: 0.9, blower: 0, belt: 0, gears: 1, teeth: 27, antilag: 0.8, idle: 1900, body: [[490, 9], [1610, -2], [4120, -1]], level: 0.67,
  },
  // The same kind of four, and an electric motor on the shaft to the wheels that sings higher and higher.
  puma: {
    fire: [0, 180, 360, 540], runners: [0.26, 0.36, 0.28, 0.37], pipe: 2.6, echo: 0.45, open: 0.74, rough: 0.63,
    intake: 0.33, turbo: 0.9, blower: 0.7, belt: 38, electric: true, gears: 0.9, teeth: 23, antilag: 0.9, idle: 1900, body: [[130, -3], [390, 9], [1620, -6], [4600, 9]], level: 0.99,
  },
  // Six in a vee standing right behind the seats, three twin carburettors: even beats that melt into a howl.
  stratos: {
    fire: [0, 120, 240, 360, 480, 600], runners: [0.58, 0.62, 0.59, 0.63, 0.6, 0.64], pipe: 1.4, echo: 0.48, open: 0.88, rough: 0.28,
    intake: 1, turbo: 0, blower: 0, belt: 0, gears: 0.4, teeth: 19, antilag: 0, idle: 1200, body: [[150, 5], [390, 6], [820, 6], [2400, 4]], level: 0.79,
  },
  // A tiny iron four: the middle cylinders share one port and one pipe. The gears live in its oil and whine all day.
  mini: {
    fire: [0, 180, 360, 540], runners: [0.32, 0.63, 0.32, 0.63], pipe: 2.39, echo: 0.46, open: 1, rough: 0.7,
    intake: 0.59, turbo: 0, blower: 0, belt: 0, gears: 1.2, teeth: 17, antilag: 0, idle: 1050, body: [[80, 2], [650, 5], [2560, 3], [4200, 3]], level: 0.96,
  },
  // Twin cams, open trumpets and a long pipe: dry, ringing, it wants to be revved.
  escort: {
    fire: [0, 180, 360, 540], runners: [0.79, 0.83, 0.81, 0.85], pipe: 2.78, echo: 0.48, open: 0.88, rough: 0.8,
    intake: 0.8, turbo: 0, blower: 0, belt: 0, gears: 1, teeth: 21, antilag: 0, idle: 1200, body: [[210, -3], [430, 8], [1010, 3], [4200, 8]], level: 0.93,
  },
  // An honest four on two big carburettors with next to no silencer: a coarse bark that ends in a rattle.
  vfts: {
    fire: [0, 180, 360, 540], runners: [0.46, 0.62, 0.62, 0.46], pipe: 3.2, echo: 0.54, open: 0.84, rough: 0.8,
    intake: 0.85, turbo: 0, blower: 0, belt: 0, gears: 0.75, teeth: 18, antilag: 0, idle: 1150, body: [[110, 5], [400, 7], [900, 5], [1700, 5]], level: 0.66,
  },
  // Nearly a road car: a small carburettor, two silencers, and a transfer box that drones louder than the engine.
  niva: {
    fire: [0, 180, 360, 540], runners: [0.36, 0.42, 0.42, 0.36], pipe: 3.3, echo: 0.5, open: 0.32, rough: 0.6,
    intake: 0.35, turbo: 0, blower: 0, belt: 0, gears: 1.1, teeth: 13, antilag: 0, idle: 900, body: [[90, 5], [300, 6], [1100, 2]], level: 0.68,
  },
  // Six lying flat, each side with a pipe of its own, cooled by air: a hollow rasp, and eleven blades of the fan above it.
  p911: {
    fire: [0, 120, 240, 360, 480, 600], runners: [0.64, 0.73, 0.66, 0.75, 0.65, 0.74], pipe: 1.36, echo: 0.31, open: 0.74, rough: 0.84,
    intake: 0.5, turbo: 0, blower: 0.35, belt: 18.4, gears: 0.45, teeth: 20, antilag: 0, idle: 1100, body: [[130, 7], [360, 9], [2150, -1], [3670, -1]], level: 1.07,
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
