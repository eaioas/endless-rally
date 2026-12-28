import { mulberry32 } from '../core/rng';

/** Metres a second. */
const SOUND = 343;
/** There and back between car and wall, left and right: never the same way. */
const WALLS = [(2 * 26) / SOUND, (2 * 41) / SOUND];

/** Answer of a narrow stone pipe to one click: close reflections that follow one another ever faster and fade within a second. */
export function pipe(rate: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const out = new Float32Array(Math.ceil(rate * 1.2));
  let soft = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    // Stone swallows the highs first.
    soft += (rng() * 2 - 1 - soft) * (0.08 + 0.5 * Math.exp(-t * 7));
    out[i] = soft * Math.exp(-t * 4.6) * Math.min(1, t / 0.004) * 0.6;
  }
  // The first few come back from the walls and the ceiling one by one.
  for (const at of [0.017, 0.024, 0.041, 0.058]) out[Math.floor(at * rate)] += 0.5 * Math.exp(-at * 12);
  return out;
}

/** What rock does with every sound: late dull answers between the walls of a canyon, a booming hall inside a tunnel. */
export class Echo {
  readonly in: GainNode;
  private readonly walls: GainNode;
  private readonly hall: GainNode;

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode) {
    this.in = ctx.createGain();
    this.walls = ctx.createGain();
    this.hall = ctx.createGain();
    this.walls.gain.value = this.hall.gain.value = 0;

    this.in.connect(this.walls);
    const sides = WALLS.map((seconds, i) => {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = seconds;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1700 - i * 500;
      const side = ctx.createStereoPanner();
      side.pan.value = i ? 0.75 : -0.75;
      this.walls.connect(delay).connect(dull);
      dull.connect(side).connect(target);
      return { delay, dull };
    });
    // Each wall sends a part of it over to the other one.
    sides.forEach(({ dull }, i) => {
      const again = ctx.createGain();
      again.gain.value = 0.42;
      dull.connect(again).connect(sides[1 - i].delay);
    });

    const room = ctx.createConvolver();
    const sound = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.2), ctx.sampleRate);
    for (const c of [0, 1]) sound.getChannelData(c).set(pipe(ctx.sampleRate, 5 + c));
    room.buffer = sound;
    const boom = ctx.createBiquadFilter();
    boom.type = 'peaking';
    boom.frequency.value = 125;
    boom.Q.value = 1.1;
    boom.gain.value = 7;
    this.in.connect(this.hall).connect(room).connect(boom).connect(target);
  }

  /** Both 0..1: how much of a canyon this is, and how deep in a tunnel. */
  set(canyon: number, tunnel: number) {
    const t = this.ctx.currentTime;
    this.walls.gain.setTargetAtTime(0.4 * canyon * (1 - tunnel), t, 0.12);
    this.hall.gain.setTargetAtTime(0.85 * tunnel, t, 0.08);
  }
}
