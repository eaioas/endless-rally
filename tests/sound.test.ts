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

describe('голоса природы', () => {
  it('все звучат, не перегружены и не щёлкают на концах', () => {
    const names: NatureVoice[] = ['chiffchaff', 'tit', 'blackbird', 'cuckoo', 'woodpecker', 'lark', 'nightingale', 'swallow', 'crow', 'owl', 'cranes', 'cricket', 'grasshopper', 'frog', 'rooster', 'dog', 'cow', 'sheep', 'bell', 'cowbell', 'chickadee', 'parrot', 'monkey', 'cicada', 'toucan', 'camel', 'elephant', 'iceSong', 'iceCrack', 'iceGroan', 'gull', 'seal', 'bear', 'timber', 'iron', 'pigeon', 'sheet', 'casement', 'swingset', 'lion', 'zebra', 'hyena', 'dove', 'weaver'];
    for (const name of names) {
      const x = natureVoice(name, RATE, 3);
      expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.0001)).toBe(true);
      expect(loudness(x)).toBeGreaterThan(0.01);
      expect(Math.abs(x[0])).toBeLessThan(0.05);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.05);
    }
  });
});
