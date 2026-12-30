import { describe, expect, it } from 'vitest';
import { ENGINE_SEATS, ENGINE_TONES, EngineVoice, type EngineState } from '../src/audio/engineVoice';
import { natureVoice, type NatureVoice } from '../src/audio/natureVoices';
import { CARS } from '../src/physics/cars';

const RATE = 24_000;
function play(car: string, state: Partial<EngineState>, seconds = 0.5): Float32Array {
  const voice = new EngineVoice(ENGINE_TONES[car], ENGINE_SEATS.behind, RATE);
  const [l, r] = [new Float32Array(RATE * seconds), new Float32Array(RATE * seconds)];
  const full = { rpm: 5000, load: 1, boost: 0, shaft: 0, ...state };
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
