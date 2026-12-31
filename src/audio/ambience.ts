import { clamp, lerp, mulberry32 } from '../core/rng';
import type { SeasonMix } from '../world/climate';
import NatureWorker from './nature.worker?worker';
import type { VoiceOrder, VoiceReady } from './nature.worker';
import { natureVoice, type NatureVoice } from './natureVoices';
import type { RecordingName, Recordings } from './recordings';

/** What there is to hear around the car. Shares are 0..1. */
export interface Surroundings {
  season: SeasonMix;
  /** 0 = day, 1 = night. */
  dark: number;
  /** 1 while the sun is eclipsed: the birds fall silent, crickets think it is evening. */
  hush: number;
  /** Early morning, when all birds sing at once. */
  early: number;
  rain: number;
  wind: number;
  forest: number;
  field: number;
  /** Any water nearby, for frogs and water birds; `stream` only where it runs. */
  water: number;
  stream: number;
  village: number;
  /** How much of a desert or a jungle this is: other creatures live there. */
  desert: number;
  jungle: number;
  savanna: number;
  /** The frozen sea, 0..1; how much of it is clear ice; how near its ship lies, and whether that is made of steel; seals around. */
  sea: number;
  glass: number;
  wreck: number;
  steel: boolean;
  seals: number;
  /** An empty town, 0..1, and whether it is a works; how near its big wheel stands. */
  town: number;
  works: boolean;
  ferris: number;
  /** Summer on the frozen sea. */
  melt: number;
  pasture: number;
  /** How near a waterfall is, 0..1, and on which side: 1 = left. A gorge with a river; a bridge of ropes, one of steel. */
  fall: number;
  fallSide: number;
  gorge: number;
  rope: number;
  girder: number;
  /** Speed of the car, m/s: sounds slide past, and the wind in the ears hides the quiet ones. */
  speed: number;
}

interface Caller {
  /** Drawn voice; without one the caller waits for its recording. */
  voice?: NatureVoice;
  /** Real voices that take its place once they are loaded. */
  real?: RecordingName[];
  /** Calls in a minute at this place and hour. */
  often: (p: Surroundings) => number;
  /** Nearest and furthest distance, metres. */
  from: number;
  to: number;
  level: number;
  /** Lives in hot countries too. All others stay at home. */
  anywhere?: boolean;
}

/** Who still calls when the sun goes out in the middle of the day. */
const NIGHTLY: NatureVoice[] = ['cricket', 'frog', 'owl'];
const day = (p: Surroundings) => (1 - p.dark) * (1 - p.rain * 0.85);
const warm = (p: Surroundings) => p.season.summer + p.season.spring;

/** Who calls, when and from how far. */
const CALLERS: Caller[] = [
  { voice: 'chiffchaff', often: (p) => 4 * day(p) * p.forest * (p.season.spring * 1.4 + p.season.summer * 0.6), from: 30, to: 140, level: 0.5 },
  { voice: 'tit', often: (p) => 4 * day(p) * (0.3 + p.forest) * (p.season.spring * 1.5 + p.season.summer * 0.6 + p.season.autumn * 0.3), from: 25, to: 120, level: 0.5 },
  { voice: 'blackbird', real: ['thrush', 'thrush2'], often: (p) => 9 * (1 - p.rain * 0.5) * (1 - Math.abs(p.dark - 0.25)) * (0.4 + p.forest) * (p.season.spring * 1.2 + p.season.summer), from: 40, to: 180, level: 0.55 },
  { voice: 'cuckoo', often: (p) => 2.6 * day(p) * p.forest * (p.season.spring + p.season.summer * 0.6), from: 120, to: 320, level: 0.75 },
  { voice: 'woodpecker', often: (p) => 3 * day(p) * p.forest * (p.season.spring * 1.3 + p.season.summer * 0.4 + p.season.winter * 0.7), from: 120, to: 440, level: 0.7 },
  { real: ['flicker'], often: (p) => 2.2 * day(p) * p.forest * warm(p), from: 50, to: 170, level: 0.6 },
  { real: ['osprey'], often: (p) => 3 * day(p) * p.water * warm(p), from: 60, to: 200, level: 0.65 },
  { voice: 'lark', often: (p) => 7 * day(p) * p.field * warm(p), from: 80, to: 220, level: 0.42 },
  { voice: 'swallow', often: (p) => 9 * day(p) * Math.max(p.village, 0.8 * p.gorge, 0.6 * p.fall) * warm(p), from: 15, to: 80, level: 0.4 },
  { voice: 'nightingale', often: (p) => 9 * p.dark * (0.3 + p.forest) * (p.season.spring + p.season.summer * 0.35), from: 50, to: 220, level: 0.6 },
  { voice: 'owl', real: ['owl'], often: (p) => 2.4 * p.dark * p.forest * (0.5 + p.season.autumn + p.season.winter * 0.8), from: 90, to: 260, level: 0.7 },
  { voice: 'crow', often: (p) => 5 * day(p) * Math.max(p.season.autumn * 1.1 + p.season.winter + p.village * 0.3, p.town * 0.9), from: 80, to: 400, level: 0.55 },
  { voice: 'chickadee', often: (p) => 7 * day(p) * p.forest * (p.season.winter + p.season.autumn * 0.7), from: 20, to: 90, level: 0.42 },
  { voice: 'cranes', real: ['cranes'], often: (p) => 1.6 * day(p) * p.season.autumn * (1 - p.forest * 0.5), from: 150, to: 300, level: 0.8 },
  { real: ['goose', 'goose2'], often: (p) => 5 * day(p) * (p.season.autumn * 0.7 + p.water * (p.season.spring + p.season.autumn)), from: 70, to: 240, level: 0.65 },
  { anywhere: true, voice: 'cricket', often: (p) => 34 * p.dark * (1 - p.rain) * (p.season.summer + p.season.autumn * 0.25), from: 6, to: 35, level: 0.2 },
  { voice: 'grasshopper', often: (p) => 30 * day(p) * p.season.summer * (0.3 + p.field), from: 5, to: 25, level: 0.16 },
  { anywhere: true, voice: 'frog', often: (p) => 40 * p.water * (0.25 + 0.75 * p.dark) * warm(p), from: 40, to: 160, level: 0.4 },
  { anywhere: true, voice: 'rooster', often: (p) => 5 * p.village * (1 - p.dark * 0.8) * (1 - p.sea), from: 100, to: 320, level: 0.6 },
  { anywhere: true, voice: 'dog', often: (p) => 7 * p.village, from: 80, to: 360, level: 0.6 },
  { voice: 'cow', often: (p) => 5 * p.pasture * (1 - p.dark) * (1 - p.season.winter), from: 60, to: 240, level: 0.7 },
  { voice: 'cowbell', often: (p) => 14 * p.pasture * (1 - p.dark) * (1 - p.season.winter), from: 50, to: 180, level: 0.3 },
  { voice: 'sheep', often: (p) => 6 * p.pasture * (1 - p.dark) * (1 - p.season.winter), from: 50, to: 200, level: 0.5 },
  { anywhere: true, voice: 'parrot', often: (p) => 11 * day(p) * p.jungle, from: 20, to: 150, level: 0.5 },
  { anywhere: true, voice: 'toucan', often: (p) => 6 * day(p) * p.jungle, from: 50, to: 220, level: 0.5 },
  { anywhere: true, voice: 'monkey', often: (p) => 4.5 * (1 - p.dark * 0.7) * (1 - p.rain * 0.7) * p.jungle, from: 70, to: 320, level: 0.75 },
  { anywhere: true, voice: 'elephant', often: (p) => p.jungle + 0.8 * p.savanna, from: 150, to: 420, level: 0.85 },
  { anywhere: true, voice: 'cicada', often: (p) => (1 - p.rain) * (22 * p.jungle + (7 * p.desert + 12 * p.savanna) * (1 - p.dark)), from: 8, to: 45, level: 0.17 },
  { anywhere: true, voice: 'lion', often: (p) => p.savanna * (0.45 + 1.7 * p.dark), from: 130, to: 480, level: 0.95 },
  { anywhere: true, voice: 'hyena', often: (p) => 2.4 * p.savanna * p.dark, from: 120, to: 420, level: 0.7 },
  { anywhere: true, voice: 'zebra', often: (p) => 3.4 * p.savanna * (1 - 0.6 * p.dark), from: 50, to: 240, level: 0.5 },
  { anywhere: true, voice: 'dove', often: (p) => 7 * p.savanna * day(p), from: 25, to: 150, level: 0.4 },
  { anywhere: true, voice: 'weaver', often: (p) => 8 * p.savanna * day(p), from: 12, to: 80, level: 0.34 },
  { anywhere: true, voice: 'camel', often: (p) => 1.8 * p.desert * (1 - p.dark), from: 60, to: 260, level: 0.7 },
  { anywhere: true, voice: 'iceSong', often: (p) => 7 * p.sea * p.glass, from: 60, to: 420, level: 0.6 },
  { anywhere: true, voice: 'iceCrack', often: (p) => p.sea * (2.2 + 2.4 * p.melt), from: 60, to: 380, level: 0.7 },
  { anywhere: true, voice: 'iceGroan', often: (p) => 3 * p.sea * (1 - 0.75 * p.glass), from: 90, to: 360, level: 0.8 },
  { anywhere: true, voice: 'gull', often: (p) => day(p) * p.sea * (6 * p.melt + 7 * p.wreck + 3 * p.village), from: 30, to: 170, level: 0.5 },
  { anywhere: true, voice: 'seal', often: (p) => 9 * p.seals, from: 25, to: 110, level: 0.6 },
  { anywhere: true, voice: 'bear', often: (p) => 0.35 * p.sea * (1 - p.village), from: 90, to: 300, level: 0.7 },
  { anywhere: true, voice: 'timber', often: (p) => (p.steel ? 0 : 15 * p.wreck) + 22 * p.rope, from: 15, to: 60, level: 0.5 },
  { anywhere: true, voice: 'iron', often: (p) => (p.steel ? 12 * p.wreck : 0) + 7 * p.girder, from: 15, to: 70, level: 0.6 },
  { voice: 'pigeon', often: (p) => (p.works ? 3 : 7) * p.town * day(p), from: 12, to: 90, level: 0.36 },
  { voice: 'sheet', often: (p) => (p.works ? 5 : 1.4) * p.town * (0.4 + p.wind), from: 40, to: 220, level: 0.6 },
  { voice: 'casement', often: (p) => (p.works ? 0.8 : 4) * p.town * (0.4 + p.wind), from: 20, to: 120, level: 0.5 },
  { voice: 'swingset', often: (p) => (p.works ? 0 : 2.2 * p.town), from: 20, to: 110, level: 0.4 },
  { voice: 'iron', often: (p) => 11 * p.ferris + (p.works ? 1.8 * p.town : 0), from: 30, to: 140, level: 0.55 },
  { voice: 'bell', often: (p) => 1.6 * p.village * day(p), from: 300, to: 600, level: 0.9 },
];
/** Different individuals of each kind. */
const SINGERS = 4;

interface Bed {
  filter: BiquadFilterNode;
  gain: GainNode;
  side: StereoPannerNode;
}

/** The living background: wind, leaves and water without end, and voices that come from somewhere. */
export class Ambience {
  readonly out: GainNode;
  private readonly send: GainNode;
  private readonly bank = new Map<string, AudioBuffer>();
  /** Draws new voices beside the game. Null where that is not possible: then they are drawn on the spot. */
  private painter: Worker | null = null;
  /** Voices that are being drawn, and what to do with them. */
  private readonly asked = new Map<string, (sound: AudioBuffer) => void>();
  private readonly rng = mulberry32(77);
  private readonly next = new Map<Caller, number>();
  /** Recordings that sound all the time, each with its own loudness. */
  private readonly circles = new Map<RecordingName, GainNode>();
  private readonly beds: { low: Bed; gustL: Bed; gustR: Bed; leavesL: Bed; leavesR: Bed; whistle: Bed; whistle2: Bed; brook: Bed; ripple: Bed; roar: Bed; veil: Bed; spray: Bed };
  private time = 0;
  /** Real crickets are chirping, the drawn ones may rest. */
  private taped = false;

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode, private readonly recordings?: Recordings) {
    this.out = ctx.createGain();
    this.out.connect(target);
    this.send = ctx.createGain();
    this.send.gain.value = 0.8;
    // A check that renders sound faster than it plays cannot wait for anybody.
    if (typeof Worker !== 'undefined' && ctx instanceof AudioContext) this.hire();
    const valley = ctx.createConvolver();
    valley.buffer = this.valley();
    this.send.connect(valley).connect(this.out);
    const noise = this.hiss();
    const bed = (type: BiquadFilterType, f: number, q: number, pan: number, speed = 1): Bed => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = speed;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = f;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      src.connect(filter).connect(gain).connect(side).connect(this.out);
      src.start(0, this.rng() * 3);
      return { filter, gain, side };
    };
    this.beds = {
      low: bed('lowpass', 180, 0.3, 0, 0.7),
      gustL: bed('bandpass', 420, 0.5, -0.75, 0.9),
      gustR: bed('bandpass', 480, 0.5, 0.75, 1.1),
      leavesL: bed('bandpass', 3400, 0.45, -0.8, 1),
      leavesR: bed('bandpass', 3900, 0.45, 0.8, 1.15),
      whistle: bed('bandpass', 640, 16, -0.4),
      whistle2: bed('bandpass', 930, 20, 0.5),
      brook: bed('bandpass', 1100, 0.7, 0.3, 1.2),
      ripple: bed('bandpass', 2400, 2.2, -0.2, 0.8),
      roar: bed('lowpass', 240, 0.5, 0, 0.8),
      veil: bed('bandpass', 850, 0.4, 0, 1),
      spray: bed('highpass', 3600, 0.3, 0, 1.1),
    };
  }

  private hiss(): AudioBuffer {
    const { ctx } = this;
    const b = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = this.rng() * 2 - 1;
    return b;
  }

  /** Echo of open country: a few hills and the edge of a wood, no walls. */
  private valley(): AudioBuffer {
    const { ctx } = this;
    const b = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 2.4), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate;
        soft += (this.rng() * 2 - 1 - soft) * lerp(0.5, 0.06, Math.min(1, t / 1.4));
        d[i] = soft * Math.exp(-t * 3) * Math.min(1, t / 0.03) * 0.5;
      }
      for (const at of [0.09, 0.19, 0.34]) d[Math.floor((at + c * 0.013) * ctx.sampleRate)] += 0.35 * Math.exp(-at * 3);
    }
    return b;
  }

  private hire() {
    try {
      const painter = (this.painter = new NatureWorker());
      painter.onmessage = (e: MessageEvent<VoiceReady>) => {
        const { key, data } = e.data;
        const play = this.asked.get(key);
        this.asked.delete(key);
        play?.(this.keep(key, data));
      };
      painter.onerror = () => {
        this.painter = null;
        this.asked.clear();
      };
    } catch {
      this.painter = null;
    }
  }

  private keep(key: string, data: Float32Array<ArrayBuffer>): AudioBuffer {
    const sound = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
    sound.copyToChannel(data, 0);
    this.bank.set(key, sound);
    return sound;
  }

  /** Plays one of the singers. The first time his voice has to be drawn: he starts a moment later, and the picture does not wait for him. */
  private drawn(voice: NatureVoice, play: (sound: AudioBuffer) => void) {
    const who = Math.floor(this.rng() * SINGERS);
    const key = voice + who;
    const known = this.bank.get(key);
    if (known) return play(known);
    const order: VoiceOrder = { key, voice, rate: this.ctx.sampleRate, seed: 11 + who * 97 };
    if (!this.painter) return play(this.keep(key, natureVoice(voice, order.rate, order.seed) as Float32Array<ArrayBuffer>));
    if (this.asked.has(key)) return;
    this.asked.set(key, play);
    this.painter.postMessage(order);
  }

  /** Starts a recorded background as soon as it is there. Returns false while the drawn one has to do. */
  private circle(name: RecordingName, level: number): boolean {
    let gain = this.circles.get(name);
    if (!gain) {
      const sound = this.recordings?.get(name);
      if (!sound) return false;
      const { ctx } = this;
      const src = ctx.createBufferSource();
      src.buffer = sound;
      src.loop = true;
      gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.out);
      src.start(0, this.rng() * sound.duration);
      this.circles.set(name, gain);
    }
    gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.8);
    return true;
  }

  private call(c: Caller, speed: number) {
    const taped = c.real?.map((name) => this.recordings?.get(name)).filter((b) => b !== undefined) ?? [];
    if (taped.length) this.place(c, taped[Math.floor(this.rng() * taped.length)], speed);
    else if (c.voice) this.drawn(c.voice, (sound) => this.place(c, sound, speed));
  }

  /** Somebody one can see: far = metres, pan = -1 left to 1 right. */
  cry(voice: NatureVoice, far: number, pan: number, level: number, speed: number) {
    const taped = voice === 'honk' ? (['goose', 'goose2'] as const).map((name) => this.recordings?.get(name)).filter((b) => b !== undefined) : [];
    const from = { level };
    if (taped.length) this.place(from, taped[Math.floor(this.rng() * taped.length)], speed, far, pan);
    else this.drawn(voice, (sound) => this.place(from, sound, speed, far, pan));
  }

  /** Lets a voice sound from somewhere around the car. */
  private place(c: { level: number; from?: number; to?: number }, sound: AudioBuffer, speed: number, far?: number, pan?: number) {
    const { ctx, rng } = this;
    const at = ctx.currentTime + 0.05;
    far = Math.max(4, far ?? lerp(c.from ?? 30, c.to ?? 200, rng()));
    const src = ctx.createBufferSource();
    src.buffer = sound;
    src.playbackRate.value = 0.96 + rng() * 0.08;
    // Air swallows highs on the way and the valley answers louder than the bird itself.
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = clamp(16000 / (1 + far / 70), 1100, 14000);
    const gain = ctx.createGain();
    gain.gain.value = c.level * clamp(26 / (far + 26), 0.05, 1) * 1.1;
    const echo = ctx.createGain();
    echo.gain.value = clamp(far / 90, 0.25, 2.2);
    const side = ctx.createStereoPanner();
    pan ??= rng() * 1.8 - 0.9;
    side.pan.setValueAtTime(pan, at);
    // The car drives past: near voices slide behind.
    side.pan.linearRampToValueAtTime(clamp(pan * (1 + (speed / far) * sound.duration), -1, 1), at + sound.duration);
    src.connect(air).connect(gain);
    gain.connect(side).connect(this.out);
    gain.connect(echo).connect(this.send);
    src.start(at);
  }

  /** dt = seconds since the last call. A few times a second is enough. */
  update(dt: number, p: Surroundings) {
    this.time += dt;
    const home = 1 - Math.min(1, p.desert + p.jungle + p.savanna + p.sea);
    const t = this.ctx.currentTime;
    const set = (param: AudioParam, v: number, time = 0.5) => param.setTargetAtTime(v, t, time);
    const s = this.time;
    // Gusts: slow waves that never line up.
    const gust = clamp(0.5 + 0.3 * Math.sin(s * 0.43) + 0.24 * Math.sin(s * 0.97 + 1.7) + 0.16 * Math.sin(s * 2.3 + 0.4), 0, 1.2);
    const other = clamp(0.5 + 0.3 * Math.sin(s * 0.39 + 2) + 0.24 * Math.sin(s * 1.13) + 0.16 * Math.sin(s * 2.1 + 3), 0, 1.2);
    // Nothing stops the wind between the dunes, and still less over the ice.
    const w = Math.min(1, 0.18 + p.wind * 0.82 + 0.22 * p.desert + 0.16 * p.sea);
    const green = p.season.summer + p.season.spring * 0.6 + p.season.autumn * 0.8;
    const b = this.beds;
    set(b.low.gain.gain, 0.16 * w * (0.5 + 0.5 * gust));
    set(b.gustL.gain.gain, 0.2 * w * gust ** 1.5);
    set(b.gustR.gain.gain, 0.2 * w * other ** 1.5);
    set(b.gustL.filter.frequency, 300 + 260 * gust * w);
    set(b.gustR.filter.frequency, 330 + 280 * other * w);
    // Dry autumn leaves rattle higher and louder than green ones.
    // High dry grass rustles like leaves.
    const rustle = Math.max(p.forest, 0.75 * p.savanna);
    set(b.leavesL.gain.gain, 0.055 * w * green * (0.25 + rustle) * gust ** 2 * (1 + p.season.autumn * 0.7));
    set(b.leavesR.gain.gain, 0.055 * w * green * (0.25 + rustle) * other ** 2 * (1 + p.season.autumn * 0.7));
    set(b.leavesL.filter.frequency, lerp(3000, 4800, p.season.autumn));
    // Winter wind sings in bare branches and wires.
    const howl = p.season.winter * clamp(p.wind * 1.3, 0.12, 1) * (1 - 0.45 * p.sea) + p.town * (1 - p.season.winter) * clamp(0.1 + p.wind * 0.7, 0, 0.6);
    set(b.whistle.gain.gain, 0.5 * howl * gust ** 2);
    set(b.whistle2.gain.gain, 0.32 * howl * other ** 2);
    set(b.whistle.filter.frequency, 480 + 330 * gust, 0.7);
    set(b.whistle2.filter.frequency, 760 + 420 * other, 0.7);
    const flow = p.stream * (1 - p.season.winter);
    const drawnBrook = this.circle('brook', 0.2 * flow) ? 0 : flow;
    // The chorus starts before the sun is up and thins out by noon.
    this.circle('dawn', home * (1 - p.hush) * warm(p) * (1 - p.rain * 0.85) * (0.35 + 0.65 * p.forest) * Math.max(0.28 * (1 - p.dark), 0.95 * p.early));
    this.taped = this.circle('crickets', 0.42 * p.dark * (1 - p.rain) * (p.season.summer + p.season.autumn * 0.25));
    set(b.brook.gain.gain, 0.09 * drawnBrook, 0.8);
    set(b.ripple.gain.gain, 0.13 * drawnBrook * (0.55 + 0.45 * Math.sin(s * 7.1) * Math.sin(s * 3.3)), 0.06);
    set(b.brook.filter.frequency, 950 + 280 * Math.sin(s * 1.9), 0.1);
    // A waterfall: thunder below, a broad rush, and hissing drops only from close by. The drive does not hide it as it hides the birds.
    const loud = 1 + 1.2 * clamp(p.speed / 40, 0, 1);
    const surge = 1 + 0.12 * Math.sin(s * 2.7) + 0.08 * Math.sin(s * 6.1 + 1);
    set(b.roar.gain.gain, 1.5 * p.fall ** 1.6 * loud * surge, 0.15);
    set(b.veil.gain.gain, 0.62 * p.fall ** 2 * loud, 0.15);
    set(b.spray.gain.gain, 0.2 * p.fall ** 4 * loud * surge, 0.15);
    for (const bed of [b.veil, b.spray]) set(bed.side.pan, -0.6 * p.fallSide, 0.2);
    // At speed only the loud and the near can be heard.
    set(this.out.gain, lerp(1, 0.42, clamp(p.speed / 40, 0, 1)), 0.4);

    for (const c of CALLERS) {
      if (c.voice === 'cricket' && this.taped) continue;
      const rate = (c.often(p) * (c.anywhere ? 1 : home) * (c.voice && NIGHTLY.includes(c.voice) ? 1 : 1 - p.hush)) / 60;
      const due = this.next.get(c);
      if (rate <= 0.002) this.next.delete(c);
      else if (due === undefined) this.next.set(c, s + this.rng() / rate);
      else if (s >= due) {
        this.call(c, p.speed);
        this.next.set(c, s + (0.35 + 1.3 * this.rng()) / rate);
      }
    }
  }
}
