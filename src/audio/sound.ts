import { clamp, lerp } from '../core/rng';
import { Ambience, type Surroundings } from './ambience';
import type { NatureVoice } from './natureVoices';
import type { Clip } from '../modes/codriver';
import type { VoiceName } from '../core/save';
import { CoDriverVoice } from './coDriverVoice';
import { Echo } from './echo';
import { EngineSound } from './engineSound';
import type { EngineSeat } from './engineVoice';
import { Recordings } from './recordings';

export interface SoundFrame {
  rpm: number;
  /** The engine turns as fast as it can. */
  redline: boolean;
  throttle: number;
  speed: number;
  /** 0..1, how much the tyres are sliding. */
  slide: number;
  grounded: boolean;
  /** 0 = loose stones, 1 = snow or mud: softer and duller. */
  soft: number;
  /** 1 = bare ice of the sea: no stones, a thin hiss, and a scraping sound in a slide. */
  ice: number;
  /** 1 = asphalt: a low hum instead of stones, and tyres that scream in a slide. */
  tar: number;
  /** 1 = planks: every one of them knocks. */
  wood: number;
  rain: number;
  wind: number;
  boost: number;
  /** Turns of the gearbox output a second. */
  shaft: number;
  /** Cheering spectators nearby, 0..1. */
  crowd: number;
  /** How much rock stands around, 0..1: walls on both sides, and a roof as well. */
  canyon: number;
  tunnel: number;
}

interface Voice {
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** Engine, road, weather and the country around. Nothing plays until the first click or key, as browsers require. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private around!: GainNode;
  private coDriver!: CoDriverVoice;
  private noise!: AudioBuffer;
  private engine!: EngineSound;
  private nature!: Ambience;
  private echo!: Echo;
  private recordings!: Recordings;
  private road!: Voice;
  private stones!: Voice;
  private planks!: Voice;
  /** Beats the planks: one turn is two of them. */
  private beat!: OscillatorNode;
  private knock!: GainNode;
  private skid!: Voice;
  private squeal!: Voice;
  private squeal2!: Voice;
  private air!: Voice;
  private rain!: Voice;
  private crowd!: Voice;
  private steam!: Voice;
  private rumble!: Voice;
  private volume = 0.7;
  private voice: VoiceName = 'commander';
  private talks = true;
  private car = 'spark';
  private seat: EngineSeat = 'behind';

  /** Every car has an engine of its own, see ENGINE_TONES. */
  setEngine(car: string) {
    this.car = car;
    if (this.ctx) this.engine.change(car);
  }

  /** Where the camera is: behind the car or on its bonnet. */
  sit(seat: EngineSeat) {
    this.seat = seat;
    if (this.ctx) this.engine.sit(seat);
  }

  unlock() {
    if (!this.ctx) this.build();
    void this.ctx?.resume();
  }

  /** Silence while the page is in the background; phones may also interrupt the sound by themselves. */
  rest(on: boolean) {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  setVolume(v: number) {
    this.volume = v;
    this.level(0.05);
  }

  private level(time: number) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.volume ** 2, this.ctx.currentTime, time);
    this.coDriver.out.gain.setTargetAtTime(this.volume ** 1.4 * 1.15, this.ctx.currentTime, time);
  }

  /** Who sits beside the driver. */
  setCoDriver(name: VoiceName, on: boolean) {
    this.voice = name;
    this.talks = on;
    if (this.ctx && on) this.coDriver.choose(name);
  }

  /** For the settings: a word from the chosen one. */
  tryCoDriver() {
    if (this.ctx) this.coDriver.sample(['L3', 'R5+']);
  }

  /** An animal beside the road says something. far = metres, pan = -1 left to 1 right. */
  cry(voice: NatureVoice, far: number, pan: number, level: number, speed: number) {
    if (this.ctx) this.nature.cry(voice, far, pan, level, speed);
  }

  /** The co-driver speaks; everything else steps back meanwhile. */
  call(clips: readonly Clip[]) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const seconds = this.coDriver.say(clips);
    if (!seconds) return;
    const { gain } = this.around;
    const t = this.ctx.currentTime;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0.4, t, 0.05);
    gain.setTargetAtTime(1, t + seconds, 0.22);
  }

  /** Breaks off in the middle of a word: a pause, the menu. */
  hush() {
    if (!this.ctx) return;
    this.coDriver.stop();
    this.around.gain.cancelScheduledValues(this.ctx.currentTime);
    this.around.gain.setTargetAtTime(1, this.ctx.currentTime, 0.1);
  }

  private build() {
    const ctx = (this.ctx = new AudioContext());
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume ** 2;
    // The world goes through `around`, the co-driver past it: only the world becomes quieter when he speaks.
    this.around = ctx.createGain();
    this.master.connect(this.around).connect(squash).connect(ctx.destination);
    this.echo = new Echo(ctx, this.around);
    this.master.connect(this.echo.in);
    this.coDriver = new CoDriverVoice(ctx, squash);
    this.coDriver.out.gain.value = this.volume ** 1.4 * 1.15;
    this.coDriver.onReady = (clips) => this.call(clips);
    if (this.talks) this.coDriver.choose(this.voice);

    // Two different channels make the road and the rain wide.
    this.noise = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
    for (const c of [0, 1]) {
      const data = this.noise.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    this.engine = new EngineSound(ctx, this.car, this.seat);
    this.engine.out.connect(this.master);
    this.recordings = new Recordings(ctx);
    this.nature = new Ambience(ctx, this.master, this.recordings);

    this.road = this.hiss('lowpass', 260, 0.7);
    this.stones = this.hiss('bandpass', 1900, 0.9);
    this.planks = this.hiss('bandpass', 340, 1.3);
    this.beat = ctx.createOscillator();
    this.beat.type = 'sawtooth';
    this.knock = ctx.createGain();
    this.knock.gain.value = 0;
    this.beat.connect(this.knock).connect(this.planks.gain.gain);
    this.beat.start();
    this.skid = this.hiss('bandpass', 800, 0.8);
    this.squeal = this.hiss('bandpass', 1150, 26);
    this.squeal2 = this.hiss('bandpass', 1720, 30);
    this.air = this.hiss('lowpass', 500, 0.5);
    this.rain = this.hiss('highpass', 2600, 0.4);
    this.crowd = this.hiss('bandpass', 950, 1.6);
    this.steam = this.hiss('bandpass', 600, 0.8);
    this.rumble = this.hiss('lowpass', 170, 0.6);
  }

  private hiss(type: BiquadFilterType, frequency: number, q: number): Voice {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return { filter, gain };
  }

  /** Pass null to fade the driving sounds out (menu, pause). */
  update(f: SoundFrame | null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, v: number, time = 0.04) => p.setTargetAtTime(v, t, time);
    if (!f) {
      set(this.engine.out.gain, 0, 0.12);
      set(this.knock.gain, 0, 0.12);
      for (const v of [this.road, this.stones, this.planks, this.skid, this.squeal, this.squeal2, this.air, this.rain, this.crowd]) set(v.gain.gain, 0, 0.12);
      this.echo.set(0, 0);
      return;
    }
    this.engine.set(f.rpm, f.throttle, f.boost, f.shaft, f.redline && f.throttle > 0.5);
    set(this.engine.out.gain, 0.62);
    this.echo.set(f.canyon, f.tunnel);
    const open = 1 - f.tunnel;

    const v = clamp(f.speed / 45, 0, 1);
    const touch = f.grounded ? 1 : 0;
    set(this.road.gain.gain, touch * v * 0.5);
    set(this.road.filter.frequency, 150 + v * 420);
    set(this.stones.gain.gain, touch * v * (0.16 * (1 - f.soft * 0.85) * (1 - f.ice) * (1 - 0.88 * f.tar) * (1 - 0.9 * f.wood) + 0.05 * f.ice));
    // A falling saw: each stroke is loud at once and dies away. Slow wheels knock, fast ones roll like a drum.
    const roll = touch * f.wood * clamp(f.speed / 3, 0, 1) * (0.58 + 0.6 * v);
    set(this.planks.gain.gain, roll);
    set(this.knock.gain, -roll);
    set(this.beat.frequency, clamp(f.speed / 0.74, 1.5, 70));
    set(this.planks.filter.frequency, 300 + 260 * v);
    set(this.stones.filter.frequency, lerp(1900, 4300, f.ice), 0.2);
    set(this.skid.gain.gain, touch * f.slide * clamp(f.speed / 8, 0, 1) * lerp(lerp(lerp(0.3, 0.2, f.soft), 0.24, f.ice), 0.12, f.tar));
    // Rubber on asphalt sings: two tones that climb with the slide and tremble. Water makes it slip in silence.
    const sing = touch * f.tar * f.slide ** 1.4 * clamp(f.speed / 7, 0, 1) * (1 - 0.8 * Math.min(1, f.rain * 1.6));
    const waver = 1 + 0.03 * Math.sin(t * 31) + 0.05 * Math.sin(t * 7.3);
    set(this.squeal.gain.gain, sing * 1.5, 0.05);
    set(this.squeal2.gain.gain, sing * 0.8, 0.05);
    set(this.squeal.filter.frequency, (980 + 260 * f.slide + 180 * v) * waver, 0.05);
    set(this.squeal2.filter.frequency, (1480 + 380 * f.slide + 260 * v) * waver, 0.05);
    set(this.skid.filter.frequency, lerp(lerp(950, 480, f.soft), 1750, f.ice) + v * lerp(300, 900, f.ice));
    set(this.air.gain.gain, v * v * 0.22 + f.wind * 0.12 * open, 0.2);
    set(this.air.filter.frequency, 300 + v * 900 + f.wind * 200, 0.2);
    set(this.rain.gain.gain, f.rain * 0.12 * open, 0.3);
    // Voices rise and fall together.
    set(this.crowd.gain.gain, f.crowd * (0.2 + 0.08 * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 13.1)), 0.1);
    set(this.crowd.filter.frequency, 850 + 220 * Math.sin(t * 2.1), 0.1);
  }

  /** The country around, a few times a second; it goes on in the menu too. */
  listen(dt: number, around: Surroundings) {
    if (this.ctx?.state === 'running') this.nature.update(dt, around);
  }

  private burst(length: number, level: number, type: BiquadFilterType, from: number, to: number, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + length);
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, level: number, delay = 0) {
    if (!this.ctx || level < 0.002) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(gain).connect(this.master);
    o.start(t);
    o.stop(t + length);
  }

  hit(speed: number) {
    const k = clamp(speed / 12, 0.15, 1);
    this.burst(0.28, 0.9 * k, 'lowpass', 2400, 200);
    this.tone('sine', 120, 38, 0.25, 0.8 * k);
  }

  crack() {
    this.burst(0.12, 0.5, 'bandpass', 2600, 700);
  }

  land(speed: number) {
    const k = clamp((speed - 1) / 6, 0.02, 1);
    this.tone('sine', 85, 34, 0.22, 0.7 * k);
    this.burst(0.18, 0.35 * k, 'lowpass', 900, 150);
  }

  /** Gear change: a short puff from the turbo. */
  shift() {
    this.burst(0.16, 0.09, 'highpass', 3200, 5200);
  }

  /** Unburnt fuel banging in the exhaust. */
  pop() {
    if (this.ctx) this.engine.bang(0.45 + Math.random() * 0.4);
  }

  /** Under a waterfall: a blow on the roof, then drumming that runs off. */
  drench() {
    this.burst(0.8, 2, 'lowpass', 1900, 420);
    this.burst(1.5, 1.1, 'bandpass', 3400, 1200, 0.03);
    this.tone('sine', 96, 48, 0.3, 0.8);
    for (let i = 0; i < 9; i++) this.burst(0.05, 0.5 * (1 - i / 10), 'bandpass', 1700, 900, 0.45 + i * 0.11 + Math.random() * 0.06);
  }

  /** An axle over the joint of a steel bridge. */
  joint(speed: number) {
    const k = clamp(speed / 25, 0.12, 1);
    this.burst(0.09, k, 'lowpass', 900, 180);
    this.tone('sine', 96, 58, 0.14, 0.5 * k);
  }

  /** Water thrown up at a ford. */
  splash() {
    this.burst(0.7, 0.55, 'bandpass', 1500, 500);
  }

  beep(high: boolean) {
    this.tone('square', high ? 880 : 440, high ? 880 : 440, high ? 0.5 : 0.16, 0.16);
  }

  chime() {
    this.tone('square', 660, 660, 0.09, 0.12);
    this.tone('square', 990, 990, 0.16, 0.12, 0.09);
  }

  thunder(delay: number) {
    const real = this.recordings?.get('thunder');
    if (this.ctx && real) {
      const src = this.ctx.createBufferSource();
      src.buffer = real;
      src.playbackRate.value = 0.82 + Math.random() * 0.3;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.5 + Math.random() * 0.4;
      src.connect(gain).connect(this.master);
      src.start(this.ctx.currentTime + delay);
      return;
    }
    this.burst(2.6, 0.7, 'lowpass', 420, 50, delay);
    this.burst(0.5, 0.35, 'lowpass', 1500, 200, delay);
  }

  /** The car in front has seen us and makes room. */
  horn(tone = 1) {
    // A lorry is deeper, and holds the second blast.
    for (const [at, long] of tone < 0.9 ? [[0, 0.18], [0.26, 0.42]] : [[0, 0.16], [0.22, 0.16]]) {
      this.tone('square', 392 * tone, 388 * tone, long, 0.05, at);
      this.tone('square', 494 * tone, 490 * tone, long, 0.05, at);
    }
  }

  /** Steam whistle: three pipes at once, two calls. near = 0..1. */
  whistle(near: number) {
    for (const [at, long] of [[0, 0.7], [0.85, 1.5]]) {
      for (const f of [587, 740, 880]) this.tone('triangle', f * 0.97, f, long, 0.16 * near, at);
      this.burst(long, 0.07 * near, 'bandpass', 1900, 1500, at);
    }
  }

  /** Steam strokes and the rumble of the wagons. Called every frame with the distance as 0..1. */
  train(near: number, speed: number) {
    if (!this.ctx || !this.steam) return;
    const t = this.ctx.currentTime;
    const level = near > 0 ? near ** 1.6 : 0;
    const stroke = Math.max(0, Math.sin(t * speed * 1.15)) ** 3;
    this.steam.gain.gain.setTargetAtTime(level * (0.04 + 0.34 * stroke), t, 0.015);
    this.steam.filter.frequency.setTargetAtTime(520 + 260 * stroke, t, 0.02);
    // Wheels over the joints: ta-dam, ta-dam.
    const joint = Math.max(0, Math.sin(t * speed * 0.55)) ** 12 + 0.7 * Math.max(0, Math.sin(t * speed * 0.55 - 0.7)) ** 12;
    this.rumble.gain.gain.setTargetAtTime(level * (0.3 + 0.5 * joint), t, 0.02);
  }

  /** A rocket bursts over the village. far = metres. */
  bang(far: number) {
    const k = clamp(70 / (far + 40), 0.08, 0.9);
    const late = far / 340;
    this.burst(0.5, 0.8 * k, 'lowpass', 500, 60, late);
    for (let i = 0; i < 7; i++) this.burst(0.05, 0.16 * k * Math.random(), 'highpass', 3000, 2400, late + 0.35 + Math.random() * 0.9);
  }

  /** The shutter of the album. */
  shutter() {
    this.burst(0.04, 0.3, 'highpass', 2600, 1800);
    this.burst(0.05, 0.26, 'bandpass', 1500, 900, 0.09);
  }

  click() {
    this.tone('square', 520, 360, 0.04, 0.07);
  }
}
