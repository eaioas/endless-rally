import { describe, expect, it } from 'vitest';
import { ENGINE_SEATS, ENGINE_TONES, EngineVoice, type EngineState } from '../src/audio/engineVoice';
import { natureVoice, type NatureVoice } from '../src/audio/natureVoices';
import { CARS } from '../src/physics/cars';

const RATE = 24_000;
function play(car: string, state: Partial<EngineState>, seconds = 0.5): Float32Array {
  const voice = new EngineVoice(ENGINE_TONES[car], ENGINE_SEATS.behind, RATE);
  const [l, r] = [new Float32Array(RATE * seconds), new Float32Array(RATE * seconds)];
  const full = { rpm: 5000, load: 1, boost: 0, shaft: 0, limit: false, ...state };
  voice.render(l, r, full);
  voice.render(l, r, full);
  return l;
}
const loudness = (x: Float32Array) => Math.sqrt(x.reduce((n, v) => n + v * v, 0) / x.length);

describe('мотор', () => {
  it('у каждой машины свой голос, и он не срывается', () => {
    const heard = CARS.map((c) => {
      expect(ENGINE_TONES[c.id]).toBeDefined();
      const x = play(c.id, {});
      expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
      return x;
    });
    for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toEqual(heard[0]);
  });

  it('под газом громче, без газа тише, но не молчит', () => {
    for (const { id } of CARS) {
      const [pull, coast] = [loudness(play(id, {})), loudness(play(id, { load: 0 }))];
      expect(pull).toBeGreaterThan(coast * 1.6);
      expect(coast).toBeGreaterThan(0.01);
    }
  });

  it('удары цилиндров не сплющены в ровный гул', () => {
    for (const { id } of CARS) {
      const x = play(id, {});
      expect(Math.max(...x.map(Math.abs)) / loudness(x), id).toBeGreaterThan(1.5);
    }
  });

  it('ни одну пару машин не спутать', () => {
    /** Loudness in dB of each third of an octave from 80 Hz up. */
    const colour = (x: Float32Array) => {
      const parts = Array.from({ length: 18 }, (_, i) => {
        const from = 80 * 2 ** (i / 3);
        let power = 0;
        for (let k = 0; k < 6; k++) {
          const c = 2 * Math.cos((2 * Math.PI * from * 2 ** (k / 18)) / RATE);
          for (let start = 0; start + 1200 <= x.length; start += 1200) {
            let [a, b] = [0, 0];
            for (let n = start; n < start + 1200; n++) [a, b] = [x[n] + c * a - b, a];
            power += a * a + b * b - c * a * b;
          }
        }
        return power;
      });
      const all = parts.reduce((n, v) => n + v, 0);
      return parts.map((v) => Math.max(-35, 10 * Math.log10(v / all)));
    };
    const heard = CARS.map(({ id }) => [3000, 6000].flatMap((rpm) => colour(play(id, { rpm, boost: 0.8, shaft: rpm / 200 }, 0.4))));
    for (let i = 0; i < CARS.length; i++) {
      for (let k = i + 1; k < CARS.length; k++) {
        const apart = heard[i].reduce((n, v, b) => n + Math.abs(v - heard[k][b]), 0) / heard[i].length;
        expect(apart, `${CARS[i].id} и ${CARS[k].id}`).toBeGreaterThan(1.5);
      }
    }
  });

  it('анти-лаг хлопает после сброса газа и скоро стихает', () => {
    const voice = new EngineVoice(ENGINE_TONES.evo, ENGINE_SEATS.behind, RATE);
    const state: EngineState = { rpm: 6000, load: 1, boost: 1, shaft: 0, limit: false };
    const second = () => {
      const x = new Float32Array(RATE);
      voice.render(x, new Float32Array(RATE), state);
      return loudness(x);
    };
    second();
    state.load = 0;
    const early = second();
    for (let i = 0; i < 3; i++) second();
    expect(early).toBeGreaterThan(second() * 1.3);
  });

  it('на максимуме оборотов отсекает зажигание, а если держать долго, только подрагивает', () => {
    const voice = new EngineVoice(ENGINE_TONES.evo, ENGINE_SEATS.behind, RATE);
    const state: EngineState = { rpm: 7600, load: 1, boost: 1, shaft: 0, limit: false };
    /** How much the loudness jumps within a second, 0 = even. */
    const flutter = () => {
      const x = new Float32Array(RATE);
      voice.render(x, new Float32Array(RATE), state);
      const step = RATE / 50;
      const parts = Array.from({ length: 50 }, (_, i) => loudness(x.subarray(i * step, (i + 1) * step)));
      const mean = parts.reduce((n, v) => n + v, 0) / parts.length;
      return Math.sqrt(parts.reduce((n, v) => n + (v - mean) ** 2, 0) / parts.length) / mean;
    };
    flutter();
    const even = flutter();
    state.limit = true;
    const hard = flutter();
    for (let i = 0; i < 3; i++) flutter();
    const soft = flutter();
    expect(hard).toBeGreaterThan(even * 2);
    expect(soft).toBeLessThan(hard / 2);
  });
});

/** Pitch of the loudest tone between two frequencies, by trying them all. */
function tone(x: Float32Array, from: number, to: number, step: number): number {
  let [best, top] = [0, 0];
  for (let f = from; f <= to; f += step) {
    const c = 2 * Math.cos((2 * Math.PI * f) / RATE);
    let [a, b] = [0, 0];
    for (let i = 0; i < x.length; i++) [a, b] = [x[i] + c * a - b, a];
    const power = a * a + b * b - c * a * b;
    if (power > top) [best, top] = [f, power];
  }
  return best;
}

describe('голоса природы', () => {
  it('у зверей у дороги голоса своей высоты и длины', () => {
    // Loudest tone in Hz and length in seconds, as in life.
    const wild: Partial<Record<NatureVoice, [number, number, number, number]>> = {
      whistle: [2200, 3600, 0.8, 3], wolf: [300, 620, 4, 7], bison: [50, 480, 1, 3], grunt: [70, 900, 0.8, 4], neigh: [700, 2900, 2, 3.5], quack: [700, 2300, 0.8, 3], coyote: [500, 2000, 2, 6], moose: [90, 1100, 2, 5], swan: [350, 1300, 1.5, 3], clatter: [800, 1700, 2, 4],
      tiger: [90, 1000, 2.5, 4], hippo: [60, 900, 1.5, 4], boom: [70, 260, 2.5, 3.5], bellow: [35, 420, 1.5, 3], walrus: [70, 800, 2, 6], snowowl: [240, 720, 1, 4], meow: [380, 2100, 0.5, 1.5], cheep: [2900, 5000, 1, 2], cluck: [400, 2600, 1, 4], woo: [330, 1500, 2, 3], gabble: [250, 1700, 2, 4],
    };
    for (const [name, [low, high, short, long]] of Object.entries(wild)) {
      for (const seed of [3, 11, 108]) {
        const x = natureVoice(name as NatureVoice, RATE, seed);
        const pitch = tone(x, 40, 5000, name === 'bison' ? 6 : 12);
        expect(pitch, `${name} ${seed}`).toBeGreaterThanOrEqual(low);
        expect(pitch, `${name} ${seed}`).toBeLessThanOrEqual(high);
        expect(x.length / RATE, name).toBeGreaterThan(short);
        expect(x.length / RATE, name).toBeLessThan(long);
      }
    }
  });

  it('все звучат, не перегружены и не щёлкают на концах', () => {
    const names: NatureVoice[] = ['chiffchaff', 'tit', 'blackbird', 'cuckoo', 'woodpecker', 'lark', 'nightingale', 'swallow', 'crow', 'owl', 'cranes', 'cricket', 'grasshopper', 'frog', 'rooster', 'dog', 'cow', 'sheep', 'bell', 'cowbell', 'chickadee', 'parrot', 'monkey', 'cicada', 'toucan', 'camel', 'elephant', 'iceSong', 'iceCrack', 'iceGroan', 'gull', 'seal', 'bear', 'timber', 'iron', 'pigeon', 'sheet', 'casement', 'swingset', 'lion', 'zebra', 'hyena', 'dove', 'weaver', 'grunt', 'squeal', 'snuffle', 'chatter', 'clatter', 'saiga', 'whistle', 'neigh', 'hooves', 'swan', 'quack', 'honk', 'heron', 'slap', 'moose', 'growl', 'wolf', 'lynx', 'grouse', 'bison', 'coyote', 'peep', 'yip', 'hiss', 'tiger', 'bellow', 'boom', 'hippo', 'snort', 'mew', 'gabble', 'puma', 'walrus', 'yap', 'snowowl', 'meow', 'woo', 'cluck', 'cheep', 'gander', 'flutter'];
    for (const name of names) {
      const x = natureVoice(name, RATE, 3);
      expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.0001)).toBe(true);
      expect(loudness(x)).toBeGreaterThan(0.01);
      expect(Math.abs(x[0])).toBeLessThan(0.05);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.05);
    }
  });
});
