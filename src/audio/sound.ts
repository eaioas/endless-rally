import { clamp, lerp } from '../core/rng';

export interface SoundFrame {
  rpm: number;
  throttle: number;
  speed: number;
  /** 0..1, how much the tyres are sliding. */
  slide: number;
  grounded: boolean;
  /** 0 = loose stones, 1 = snow or mud: softer and duller. */
  soft: number;
  rain: number;
  wind: number;
  boost: number;
  /** Cheering spectators nearby, 0..1. */
  crowd: number;
}

interface Voice {
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** All sound is synthesised. Nothing plays until the first click or key, as browsers require. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private engine!: { low: OscillatorNode; mid: OscillatorNode; high: OscillatorNode; filter: BiquadFilterNode; gain: GainNode };
  private road!: Voice;
  private stones!: Voice;
  private skid!: Voice;
  private air!: Voice;
  private rain!: Voice;
  private crowd!: Voice;
  private whistle!: { osc: OscillatorNode; gain: GainNode };
  private volume = 0.7;
  private voice = { fire: 2, grit: 0.5, whistle: 0.2 };

  /** Character of the engine: ignition pulses per turn, roughness, turbo whistle. */
  setEngine(voice: { fire: number; grit: number; whistle: number }) {
    this.voice = voice;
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
    if (this.ctx) this.master.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.05);
  }

  private build() {
    const ctx = (this.ctx = new AudioContext());
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume ** 2;
    this.master.connect(squash).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const rasp = ctx.createWaveShaper();
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * 2.6);
    rasp.curve = curve;
    const osc = (type: OscillatorType, level: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      g.gain.value = level;
      o.connect(g).connect(rasp);
      o.start();
      return o;
    };
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    this.engine = { low: osc('sawtooth', 0.5), mid: osc('square', 0.22), high: osc('sawtooth', 0.14), filter, gain };
    rasp.connect(filter).connect(gain).connect(this.master);

    const osc2 = ctx.createOscillator();
    const thin = ctx.createGain();
    thin.gain.value = 0;
    osc2.connect(thin).connect(this.master);
    osc2.start();
    this.whistle = { osc: osc2, gain: thin };

    this.road = this.hiss('lowpass', 260, 0.7);
    this.stones = this.hiss('bandpass', 1900, 0.9);
    this.skid = this.hiss('bandpass', 800, 0.8);
    this.air = this.hiss('lowpass', 500, 0.5);
    this.rain = this.hiss('highpass', 2600, 0.4);
    this.crowd = this.hiss('bandpass', 950, 1.6);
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
      for (const v of [this.engine, this.whistle, this.road, this.stones, this.skid, this.air, this.rain, this.crowd]) set(v.gain.gain, 0, 0.12);
      return;
    }
    // A four fires twice per turn of the crank, a five 2.5 times, a six three times.
    const fire = (f.rpm / 60) * this.voice.fire;
    set(this.whistle.osc.frequency, 1800 + f.boost * 4200, 0.08);
    set(this.whistle.gain.gain, f.boost * f.boost * 0.014 * this.voice.whistle, 0.08);
    set(this.engine.low.frequency, fire / 2, 0.02);
    set(this.engine.mid.frequency, fire, 0.02);
    set(this.engine.high.frequency, fire * (this.voice.fire === 2.5 ? 1.25 : 1.51), 0.02);
    set(this.engine.filter.frequency, 220 + f.rpm * 0.12 + f.throttle * (900 + this.voice.grit * 1200));
    set(this.engine.gain.gain, 0.09 + f.throttle * 0.13 + (f.rpm / 7000) * 0.05);

    const v = clamp(f.speed / 45, 0, 1);
    const touch = f.grounded ? 1 : 0;
    set(this.road.gain.gain, touch * v * 0.5);
    set(this.road.filter.frequency, 150 + v * 420);
    set(this.stones.gain.gain, touch * v * 0.16 * (1 - f.soft * 0.85));
    set(this.skid.gain.gain, touch * f.slide * clamp(f.speed / 8, 0, 1) * lerp(0.3, 0.2, f.soft));
    set(this.skid.filter.frequency, lerp(950, 480, f.soft) + v * 300);
    set(this.air.gain.gain, v * v * 0.22 + f.wind * 0.12, 0.2);
    set(this.air.filter.frequency, 300 + v * 900 + f.wind * 200, 0.2);
    set(this.rain.gain.gain, f.rain * 0.12, 0.3);
    // Voices rise and fall together.
    set(this.crowd.gain.gain, f.crowd * (0.2 + 0.08 * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 13.1)), 0.1);
    set(this.crowd.filter.frequency, 850 + 220 * Math.sin(t * 2.1), 0.1);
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
    this.burst(0.09, 0.5, 'lowpass', 1800, 300);
    this.tone('square', 150, 60, 0.07, 0.14);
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
    this.burst(2.6, 0.7, 'lowpass', 420, 50, delay);
    this.burst(0.5, 0.35, 'lowpass', 1500, 200, delay);
  }

  click() {
    this.tone('square', 520, 360, 0.04, 0.07);
  }
}
