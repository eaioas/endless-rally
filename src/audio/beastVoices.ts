import { TAU, glide, knock, lay, puff, sing, throat, type Note, type Rng } from './throat';

/** Voices of the animals one can see beside the road: each sounds from where its owner stands. */
export type BeastVoice =
  | 'grunt' | 'squeal' | 'snuffle' | 'chatter' | 'clatter' | 'saiga' | 'whistle' | 'neigh' | 'hooves' | 'swan' | 'quack' | 'honk' | 'heron' | 'slap'
  | 'moose' | 'growl' | 'wolf' | 'lynx' | 'grouse' | 'bison' | 'coyote'
  | 'peep' | 'yip' | 'hiss' | 'tiger' | 'bellow' | 'boom' | 'hippo' | 'snort' | 'mew' | 'gabble' | 'puma' | 'walrus' | 'yap' | 'snowowl' | 'meow' | 'woo' | 'cluck' | 'cheep' | 'gander' | 'flutter'
  | 'eagle' | 'bats' | 'beepbird' | 'raccoon' | 'jerboa';

/** Soft in, soft out: x runs from 0 to 1. */
const hill = (rise: number, fall: number) => (x: number) => Math.min(1, x * rise) * Math.min(1, (1 - x) * fall);

export const beastVoices: Record<BeastVoice, (rate: number, rng: Rng) => Float32Array> = {
  // Talks to herself while she digs.
  grunt(rate, rng) {
    const n = 3 + Math.floor(rng() * 4);
    const f = 0.9 + rng() * 0.25;
    const out = new Float32Array(Math.ceil(rate * (n * 0.42 + 0.3)));
    for (let i = 0, at = 0.02; i < n; i++, at += 0.26 + rng() * 0.18) lay(out, throat(0.15 + rng() * 0.12, rate, glide(82 * f, 104 * f, 74 * f), [[290 * f, 3, 1], [720 * f, 4, 0.7], [1500, 5, 0.25]], hill(9, 4), 0.4, rng, 0.6), at * rate, 0.6 + rng() * 0.4);
    return out;
  },
  // Four of them, and all want to be first.
  squeal(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.7));
    for (let i = 0; i < 7; i++) {
      const high = 520 + rng() * 420;
      const loud = rng() < 0.3;
      lay(out, throat(loud ? 0.26 : 0.1, rate, loud ? glide(high, high * 1.9, high * 1.5) : glide(high * 0.6, high * 0.75, high * 0.5), [[1100, 3, 1], [2300, 4, 0.7], [3600, 5, 0.3]], hill(9, 4), 0.22, rng, 0.2), (0.02 + rng() * 1.35) * rate, loud ? 0.8 : 0.5);
    }
    return out;
  },
  // Sniff, sniff, sniff: somebody small in the grass.
  snuffle(rate, rng) {
    const n = 6 + Math.floor(rng() * 5);
    const out = new Float32Array(Math.ceil(rate * (n * 0.19 + 0.2)));
    for (let i = 0, at = 0.02; i < n; i++, at += 0.15 + rng() * 0.06) puff(out, rate, at, i % 2 ? 0.07 : 0.1, i % 2 ? 0.6 : 1, (i % 2 ? 2300 : 1700) + rng() * 300, 900, rng);
    return out;
  },
  // Scolds from its trunk: hard clicks that hurry, and a whine behind them.
  chatter(rate, rng) {
    const n = 7 + Math.floor(rng() * 6);
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < n; i++) {
      const f = 3300 + rng() * 500;
      notes.push({ at, length: 0.032, pitch: glide(f * 1.25, f * 0.8), level: 0.55, second: 0.4, hoarse: 0.5, rise: 0.002, fall: 0.02 });
      at += 0.13 - 0.04 * (i / n) + rng() * 0.02;
    }
    for (let i = 0; i < 2; i++, at += 0.36) notes.push({ at: at + 0.06, length: 0.26, pitch: glide(3000, 3300, 2100), level: 0.3, second: 0.3, hoarse: 0.2, beat: 0.5, beatRate: 42, rise: 0.02, fall: 0.1 });
    return sing(at + 0.15, rate, notes, rng);
  },
  // Storks have no voice. They clap with their beaks.
  clatter(rate, rng) {
    const long = 2.4 + rng() * 0.9;
    const out = new Float32Array(Math.ceil(rate * (long + 0.2)));
    const wood = 1050 + rng() * 250;
    for (let at = 0.02, i = 0; at < long; i++) {
      const x = at / long;
      knock(out, rate, at, (0.35 + 0.65 * Math.sin(Math.min(1, x * 1.25) * Math.PI) ** 0.6 || 0.35) * (i % 2 ? 0.7 : 1), wood * (1 + 0.28 * Math.sin(x * Math.PI)), 210, 0.9, 0.7, rng);
      at += 0.098 - 0.034 * Math.sin(x * Math.PI) + rng() * 0.006;
    }
    return out;
  },
  // Through that nose everything sounds like a question.
  saiga(rate, rng) {
    const f = 0.88 + rng() * 0.28;
    return throat(0.62, rate, glide(150 * f, 205 * f, 188 * f, 160 * f), [[340 * f, 3, 1], [880 * f, 5, 0.45], [2100, 6, 0.18]], hill(8, 4), 0.14, rng, 0.35);
  },
  // Sharp enough for the whole steppe: everybody into their holes.
  whistle(rate, rng) {
    const n = 3 + Math.floor(rng() * 5);
    const f = 2750 + rng() * 350;
    return sing(n * 0.29 + 0.25, rate, Array.from({ length: n }, (_, i): Note => ({ at: 0.02 + i * 0.29, length: 0.15, pitch: glide(f * 0.84, f * 1.1, f, f * 0.86), level: 0.7 - i * 0.05, second: 0.16, rise: 0.008, fall: 0.05 })), rng);
  },
  // High and trembling, then down, then a snort.
  neigh(rate, rng) {
    const f = 0.9 + rng() * 0.22;
    const line = glide(620 * f, 1180 * f, 1120 * f, 940 * f, 700 * f, 430 * f, 260 * f);
    const long = 1.9;
    const out = new Float32Array(Math.ceil(rate * 2.75));
    const cry = throat(long, rate, (x) => line(x) * (1 + 0.075 * Math.min(1, x * 3) * Math.sin(x * long * TAU * (11.5 - 3 * x))), [[1150 * f, 3, 1], [2300 * f, 4, 0.75], [3500, 5, 0.35]], (x) => hill(9, 3)(x) * (1 - 0.45 * Math.min(1, x * 3) * (0.5 + 0.5 * Math.sin(x * long * TAU * (11.5 - 3 * x) + 1))), 0.16, rng, 0.12);
    lay(out, cry, 0.02 * rate, 1);
    for (const at of [2.08, 2.32]) lay(out, throat(0.19, rate, glide(70, 58), [[420, 2, 1], [1300, 3, 0.6]], hill(10, 3), 0.9, rng, 0.9), at * rate, 0.4);
    return out;
  },
  // A herd at a gallop: three beats and a pause, and no two horses in step.
  hooves(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 2.2));
    for (let horse = 0; horse < 5; horse++) {
      const [stride, start, near] = [0.44 + rng() * 0.05, rng() * 0.4, 0.4 + rng() * 0.6];
      for (let at = 0.03 + start; at < 2.0; at += stride) for (const [d, level] of [[0, 0.7], [0.09, 0.85], [0.18, 1]]) knock(out, rate, at + d + rng() * 0.012, level * near, 72 + rng() * 26, 30, 1.6, 0.09, rng);
    }
    // One picks up where the last one ended.
    for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, i / (rate * 0.35)) * Math.min(1, (out.length - i) / (rate * 0.5));
    return out;
  },
  // Two calls, the second one higher.
  swan(rate, rng) {
    const f = 0.92 + rng() * 0.16;
    const out = new Float32Array(Math.ceil(rate * 2.2));
    for (let i = 0, at = 0.02; i < 2 + Math.floor(rng() * 2); i++, at += 0.66) {
      const low = i % 2 === 0;
      lay(out, throat(0.34, rate, low ? glide(400 * f, 470 * f, 440 * f) : glide(520 * f, 640 * f, 590 * f), [[720 * f, 4, 1], [1450 * f, 5, 0.6], [2300, 6, 0.2]], hill(7, 4), 0.06, rng, 0.15), at * rate, low ? 0.7 : 1);
    }
    return out;
  },
  // The first one is the loudest, the others only agree with it.
  quack(rate, rng) {
    const n = 4 + Math.floor(rng() * 5);
    const f = 0.9 + rng() * 0.2;
    const out = new Float32Array(Math.ceil(rate * (n * 0.24 + 0.2)));
    for (let i = 0; i < n; i++) lay(out, throat(0.17, rate, glide(225 * f, 275 * f, 215 * f), [[1050 * f, 4, 1], [1900 * f, 5, 0.9], [2900, 6, 0.4]], hill(12, 4), 0.3, rng, 0.12), (0.02 + i * 0.235) * rate, 1 - (0.62 * i) / n);
    return out;
  },
  // Of a goose, until the recording is there.
  honk(rate, rng) {
    const n = 2 + Math.floor(rng() * 3);
    const f = 0.9 + rng() * 0.22;
    const out = new Float32Array(Math.ceil(rate * (n * 0.38 + 0.25)));
    for (let i = 0; i < n; i++) lay(out, throat(0.24, rate, (x) => (x < 0.42 ? 330 : 520) * f * (1 + 0.05 * Math.sin(x * 9)), [[900 * f, 4, 1], [1700 * f, 5, 0.8], [2700, 6, 0.3]], hill(10, 4), 0.14, rng, 0.2), (0.02 + i * 0.36) * rate, 1 - i * 0.12);
    return out;
  },
  // Everybody who hears it for the first time looks for a monster.
  heron(rate, rng) {
    const n = 1 + Math.floor(rng() * 2);
    const out = new Float32Array(Math.ceil(rate * (n * 0.72 + 0.2)));
    for (let i = 0; i < n; i++) lay(out, throat(0.46, rate, glide(250, 290, 190), [[820, 3, 1], [1650, 4, 0.9], [2900, 5, 0.4]], hill(12, 3), 0.75, rng, 0.75), (0.02 + i * 0.7) * rate, 1 - i * 0.2);
    return out;
  },
  // A beaver's tail on the water, and drops that come down again.
  slap(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.3));
    knock(out, rate, 0.01, 1, 130, 26, 2.6, 0.22, rng);
    let [low, high] = [0, 0];
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const white = rng() * 2 - 1;
      low += (white - low) * 0.5;
      high += (low - high) * 0.12;
      out[i] += (low - high) * 0.55 * Math.min(1, t / 0.03) * Math.exp(-t * 6) * Math.min(1, (1.3 - t) * 5);
    }
    for (let i = 0; i < 9; i++) knock(out, rate, 0.25 + rng() * 0.8, 0.12 * rng(), 700 + rng() * 900, 80, 0.1, 0.5, rng);
    return out;
  },
  // She calls long and through the nose, he answers short and deep.
  moose(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 3.6));
    if (rng() < 0.5) lay(out, throat(2.5, rate, glide(190, 265, 330, 310, 285, 210), [[520, 4, 1], [980, 5, 0.7], [2100, 6, 0.2]], hill(5, 3), 0.1, rng, 0.25), 0.02 * rate, 1);
    else for (let i = 0; i < 3; i++) lay(out, throat(0.42, rate, glide(118, 150, 96), [[330, 3, 1], [760, 4, 0.6], [1700, 5, 0.2]], hill(9, 4), 0.25, rng, 0.45), (0.02 + i * 1.1) * rate, 1);
    return out;
  },
  growl(rate, rng) {
    const f = 0.95 + rng() * 0.25;
    return throat(1.5, rate, glide(92 * f, 118 * f, 104 * f, 70 * f), [[300 * f, 3, 1], [690 * f, 4, 0.7], [1600, 5, 0.25]], hill(6, 3), 0.45, rng, 0.9);
  },
  // One begins, and the others will not have him sing alone. Each looks for a note of its own.
  wolf(rate, rng) {
    const notes: Note[] = [];
    const n = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const f = (400 + rng() * 70) * [1, 1.19, 0.86][i];
      notes.push({ at: 0.05 + i * (0.8 + rng() * 0.4), length: 3.7 - i * 0.4, pitch: glide(f * 0.62, f * 1.02, f * 1.08, f * 1.05, f, f * 0.96, f * 0.7), level: 0.6 - i * 0.12, second: 0.32, third: 0.12, shake: 4, rate: 5.2, hoarse: 0.015, rise: 0.35, fall: 0.9 });
    }
    return sing(5.4, rate, notes, rng);
  },
  // A cat that weighs as much as a big dog.
  lynx(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    return throat(1.35, rate, glide(290 * f, 520 * f, 610 * f, 540 * f, 300 * f), [[860 * f, 3, 1], [1650 * f, 4, 0.8], [3000, 5, 0.3]], (x) => hill(7, 3)(x) * (0.8 + 0.2 * Math.sin(x * 60)), 0.3, rng, 0.35);
  },
  // Tek... tek... tek-tek-tek, a cork out of a bottle, and a scythe on a whetstone.
  grouse(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 4.3));
    let at = 0.03;
    for (let i = 0; i < 15; i++) {
      knock(out, rate, at, 0.55, 1500 + rng() * 120, 160, 0.4, 0.6, rng);
      knock(out, rate, at + 0.035, 0.4, 1150, 170, 0.4, 0.6, rng);
      at += 0.34 * 0.86 ** i + 0.055;
    }
    knock(out, rate, at + 0.05, 1, 420, 60, 0.15, 0.5, rng);
    for (let i = 0; i < 5; i++) puff(out, rate, at + 0.22 + i * 0.19, 0.15, 1.3, 3300 + 500 * (i % 2), 1800, rng);
    return out;
  },
  // More felt than heard.
  bison(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    return throat(1.9, rate, glide(62 * f, 84 * f, 78 * f, 52 * f), [[165 * f, 3, 1], [390 * f, 4, 0.7], [900, 5, 0.2]], hill(5, 3), 0.3, rng, 0.8);
  },
  // Two of them sound like twenty.
  coyote(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < 5 + Math.floor(rng() * 5); i++) {
      const f = 640 + rng() * 380;
      notes.push({ at, length: 0.1 + rng() * 0.06, pitch: glide(f, f * 1.7, f * 1.1), level: 0.5, second: 0.4, third: 0.2, hoarse: 0.08, rise: 0.008, fall: 0.04 });
      at += 0.16 + rng() * 0.12;
    }
    for (let i = 0; i < 2; i++) {
      const f = 820 + rng() * 300;
      notes.push({ at: at + i * 0.35, length: 1.7, pitch: glide(f * 0.7, f * 1.35, f * 1.2, f * 1.45, f), level: 0.45, second: 0.25, third: 0.08, shake: 42, rate: 7.5, rise: 0.08, fall: 0.5 });
    }
    return sing(at + 2.3, rate, notes, rng);
  },
  // Meerkats never stop telling each other that everything is all right.
  peep(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < 5 + Math.floor(rng() * 5); i++) {
      const f = 900 + rng() * 500;
      notes.push({ at, length: 0.07 + rng() * 0.05, pitch: glide(f, f * 1.45, f * 1.1), level: 0.45, second: 0.4, third: 0.15, hoarse: 0.05, rise: 0.008, fall: 0.03 });
      at += 0.13 + rng() * 0.16;
    }
    return sing(at + 0.12, rate, notes, rng);
  },
  // A small fox with a high opinion of itself.
  yip(rate, rng) {
    const n = 2 + Math.floor(rng() * 3);
    const f = 850 + rng() * 250;
    return sing(n * 0.27 + 0.25, rate, Array.from({ length: n }, (_, i): Note => ({ at: 0.02 + i * 0.27, length: 0.15, pitch: glide(f, f * 2.1, f * 1.5), level: 0.55, second: 0.45, third: 0.2, hoarse: 0.12, rise: 0.008, fall: 0.05 })), rng);
  },
  hiss(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.7));
    puff(out, rate, 0.02, 0.65, 1, 4200, 3600, rng);
    puff(out, rate, 0.8, 0.8, 0.8, 3700, 3400, rng);
    return out;
  },
  // Not the roar of a lion: one long call that rises, breaks off and leaves the wood silent.
  tiger(rate, rng) {
    const f = 0.9 + rng() * 0.2;
    const out = new Float32Array(Math.ceil(rate * 3.3));
    lay(out, throat(1.75, rate, glide(96 * f, 150 * f, 196 * f, 178 * f, 104 * f), [[330 * f, 3, 1], [760 * f, 4, 0.85], [1500, 5, 0.35]], hill(4, 3), 0.38, rng, 0.65), 0.02 * rate, 1);
    lay(out, throat(0.95, rate, glide(82 * f, 96 * f, 64 * f), [[270 * f, 3, 1], [620 * f, 4, 0.7], [1300, 5, 0.2]], hill(6, 3), 0.45, rng, 0.85), 2.1 * rate, 0.55);
    return out;
  },
  // The water around it dances.
  bellow(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    return throat(2.1, rate, glide(44 * f, 58 * f, 52 * f, 38 * f), [[130 * f, 3, 1], [310 * f, 4, 0.7], [820, 5, 0.25]], hill(4, 3), 0.42, rng, 0.9);
  },
  // An ostrich: from far away one takes it for a lion, from near for a drum.
  boom(rate, rng) {
    const f = 92 + rng() * 16;
    return sing(3, rate, [
      { at: 0.03, length: 0.32, pitch: glide(f * 0.9, f), level: 0.5, second: 0.5, third: 0.18, rise: 0.06, fall: 0.12 },
      { at: 0.5, length: 0.32, pitch: glide(f * 0.92, f * 1.02), level: 0.6, second: 0.5, third: 0.18, rise: 0.06, fall: 0.12 },
      { at: 1.0, length: 1.75, pitch: glide(f * 0.95, f * 1.12, f * 1.08, f * 0.8), level: 0.8, second: 0.55, third: 0.2, hoarse: 0.02, rise: 0.12, fall: 0.6 },
    ], rng);
  },
  // Somebody very fat has heard a good joke.
  hippo(rate, rng) {
    const n = 4 + Math.floor(rng() * 4);
    const f = 0.9 + rng() * 0.2;
    const out = new Float32Array(Math.ceil(rate * (1.0 + n * 0.36)));
    lay(out, throat(0.75, rate, glide(150 * f, 190 * f, 120 * f), [[360 * f, 3, 1], [800 * f, 4, 0.6], [1700, 5, 0.2]], hill(6, 3), 0.3, rng, 0.4), 0.02 * rate, 0.85);
    for (let i = 0; i < n; i++) lay(out, throat(0.24, rate, glide(88 * f, 102 * f, 70 * f), [[230 * f, 3, 1], [540 * f, 4, 0.7], [1200, 5, 0.2]], hill(9, 4), 0.3, rng, 0.55), (0.86 + i * 0.34) * rate, 1 - (0.5 * i) / n);
    return out;
  },
  snort(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.4));
    for (const [at, level] of [[0.02, 1], [0.55, 0.75]]) {
      puff(out, rate, at, 0.34, level * 1.4, 620, 700, rng);
      lay(out, throat(0.3, rate, glide(64, 52), [[300, 2, 1], [900, 3, 0.5]], hill(10, 3), 0.8, rng, 0.9), at * rate, level * 0.5);
    }
    return out;
  },
  // A lion who is not one yet.
  mew(rate, rng) {
    const f = 0.9 + rng() * 0.25;
    const out = new Float32Array(Math.ceil(rate * 1.3));
    for (let i = 0; i < 2; i++) lay(out, throat(0.42, rate, glide(420 * f, 720 * f, 560 * f, 380 * f), [[1000 * f, 4, 1], [2100 * f, 5, 0.7], [3300, 6, 0.25]], hill(7, 3), 0.2, rng, 0.15), (0.02 + i * 0.62) * rate, 1 - i * 0.25);
    return out;
  },
  // A pink cloud, and all of it talks.
  gabble(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 2.8));
    for (let i = 0; i < 26; i++) {
      const f = 270 + rng() * 210;
      lay(out, throat(0.1 + rng() * 0.12, rate, glide(f, f * 1.18, f * 0.95), [[760, 4, 1], [1500, 5, 0.8], [2500, 6, 0.3]], hill(9, 4), 0.2, rng, 0.35), (0.02 + rng() * 2.45) * rate, 0.35 + rng() * 0.55);
    }
    return out;
  },
  // Said to have made whole expeditions turn back.
  puma(rate, rng) {
    const f = 0.9 + rng() * 0.22;
    return throat(1.5, rate, glide(420 * f, 760 * f, 980 * f, 900 * f, 520 * f), [[1150 * f, 3, 1], [2050 * f, 4, 0.9], [3200, 5, 0.4]], (x) => hill(7, 3)(x) * (0.82 + 0.18 * Math.sin(x * 48)), 0.4, rng, 0.45);
  },
  // A heap of old uncles after dinner.
  walrus(rate, rng) {
    const n = 4 + Math.floor(rng() * 4);
    const f = 0.85 + rng() * 0.3;
    const out = new Float32Array(Math.ceil(rate * (n * 0.62 + 0.6)));
    for (let i = 0, at = 0.02; i < n; i++, at += 0.5 + rng() * 0.18) lay(out, throat(0.3 + rng() * 0.22, rate, glide(86 * f, 122 * f, 72 * f), [[260 * f, 3, 1], [590 * f, 4, 0.8], [1400, 5, 0.25]], hill(7, 3), 0.4, rng, 0.75), at * rate, 0.6 + rng() * 0.4);
    return out;
  },
  // Hoarse from the cold.
  yap(rate, rng) {
    const n = 3 + Math.floor(rng() * 3);
    const f = 0.9 + rng() * 0.25;
    const out = new Float32Array(Math.ceil(rate * (n * 0.27 + 0.2)));
    for (let i = 0; i < n; i++) lay(out, throat(0.13, rate, glide(430 * f, 640 * f, 360 * f), [[980 * f, 3, 1], [1900 * f, 4, 0.8], [3000, 5, 0.3]], hill(14, 3), 0.45, rng, 0.25), (0.02 + i * 0.26) * rate, 1 - i * 0.1);
    return out;
  },
  // Two gruff syllables over the ice.
  snowowl(rate, rng) {
    const n = 2 + Math.floor(rng() * 3);
    const f = 285 + rng() * 50;
    return sing(n * 0.72 + 0.3, rate, Array.from({ length: n }, (_, i): Note => ({ at: 0.03 + i * 0.72, length: 0.4, pitch: glide(f * 0.92, f, f * 0.86), level: 0.65, second: 0.3, third: 0.1, hoarse: 0.05, beat: 0.25, beatRate: 34, rise: 0.05, fall: 0.14 })), rng);
  },
  meow(rate, rng) {
    const f = 0.9 + rng() * 0.3;
    return throat(0.85, rate, glide(430 * f, 640 * f, 700 * f, 600 * f, 400 * f), [[960 * f, 4, 1], [1750 * f, 5, 0.75], [3300, 6, 0.3]], (x) => Math.min(1, x * 7) * Math.min(1, (1 - x) * 2.4), 0.07, rng, 0.06);
  },
  // Huskies do not bark. They complain.
  woo(rate, rng) {
    const f = 0.9 + rng() * 0.2;
    const line = glide(330 * f, 520 * f, 440 * f, 610 * f, 560 * f, 380 * f);
    const out = new Float32Array(Math.ceil(rate * 2.5));
    lay(out, throat(2.1, rate, (x) => line(x) * (1 + 0.03 * Math.sin(x * 38)), [[700 * f, 3, 1], [1350 * f, 4, 0.7], [2600, 5, 0.25]], hill(6, 3), 0.12, rng, 0.15), 0.02 * rate, 1);
    return out;
  },
  // Ko, ko, ko, ko, and then the news about the egg.
  cluck(rate, rng) {
    const n = 4 + Math.floor(rng() * 5);
    const f = 0.9 + rng() * 0.25;
    const egg = rng() < 0.45;
    const out = new Float32Array(Math.ceil(rate * (n * 0.24 + 0.8)));
    let at = 0.02;
    for (let i = 0; i < n; i++, at += 0.17 + rng() * 0.09) lay(out, throat(0.075, rate, glide(330 * f, 430 * f, 300 * f), [[900 * f, 4, 1], [1750 * f, 5, 0.7], [2800, 6, 0.25]], hill(14, 4), 0.2, rng, 0.1), at * rate, 0.55 + rng() * 0.2);
    if (egg) lay(out, throat(0.42, rate, glide(480 * f, 860 * f, 800 * f, 560 * f), [[1250 * f, 4, 1], [2300 * f, 5, 0.8], [3400, 6, 0.3]], hill(10, 3), 0.25, rng, 0.15), at * rate, 1);
    return out;
  },
  cheep(rate, rng) {
    const notes: Note[] = [];
    for (let at = 0.02; at < 1.3; at += 0.07 + rng() * 0.13) {
      const f = 3300 + rng() * 1000;
      notes.push({ at, length: 0.05 + rng() * 0.03, pitch: glide(f * 1.2, f, f * 1.08), level: 0.25 + rng() * 0.25, second: 0.12, rise: 0.005, fall: 0.02 });
    }
    return sing(1.5, rate, notes, rng);
  },
  // First words, then a hiss: the road belongs to the geese.
  gander(rate, rng) {
    const n = 2 + Math.floor(rng() * 3);
    const f = 0.9 + rng() * 0.2;
    const out = new Float32Array(Math.ceil(rate * (n * 0.3 + 1.1)));
    for (let i = 0; i < n; i++) lay(out, throat(0.2, rate, (x) => (x < 0.35 ? 410 : 590) * f, [[1000 * f, 4, 1], [1850 * f, 5, 0.9], [2900, 6, 0.4]], hill(12, 4), 0.25, rng, 0.25), (0.02 + i * 0.29) * rate, 1 - i * 0.1);
    puff(out, rate, n * 0.29 + 0.1, 0.75, 0.75, 3400, 3000, rng);
    return out;
  },
  // Heavy wings that leave in a hurry.
  flutter(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.5));
    for (let at = 0.02, i = 0; at < 1.15; at += 0.062 + i * 0.0022, i++) {
      puff(out, rate, at, 0.055, 1.1 * (1 - at / 1.6), 780 - i * 14, 900, rng);
      knock(out, rate, at, 0.3 * (1 - at / 1.6), 120, 70, 0.5, 0.25, rng);
    }
    return out;
  },
  // For so big a bird a very thin voice: it falls, and falls again.
  eagle(rate, rng) {
    const f = 2500 + rng() * 300;
    return sing(1.9, rate, [
      { at: 0.03, length: 0.8, pitch: glide(f * 1.18, f * 1.22, f, f * 0.7), level: 0.6, second: 0.22, third: 0.06, shake: 24, rate: 19, hoarse: 0.06, rise: 0.03, fall: 0.3 },
      { at: 1.05, length: 0.55, pitch: glide(f * 1.02, f * 0.9, f * 0.66), level: 0.4, second: 0.2, shake: 20, rate: 19, hoarse: 0.08, rise: 0.03, fall: 0.25 },
    ], rng);
  },
  // Most of it is too high for us; what is left ticks like a tiny watch.
  bats(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.2));
    for (let at = 0.02; at < 1.05; at += 0.025 + rng() * 0.07) knock(out, rate, at, 0.16 + rng() * 0.2, 5200 + rng() * 2600, 620, 0.3, 0.8, rng);
    return out;
  },
  // It claps its beak: soft wood on wood, slower and slower.
  beepbird(rate, rng) {
    const out = new Float32Array(Math.ceil(rate * 1.5));
    const wood = 820 + rng() * 140;
    for (let i = 0, at = 0.02; i < 11; i++) {
      knock(out, rate, at, 0.7 - i * 0.03, wood * (1 - i * 0.012), 150, 0.5, 0.4, rng);
      at += 0.055 + i * 0.008 + rng() * 0.008;
    }
    return out;
  },
  // Quick rolling chatter, something between a purr and a complaint.
  raccoon(rate, rng) {
    const notes: Note[] = [];
    let at = 0.02;
    for (let i = 0; i < 6 + Math.floor(rng() * 5); i++) {
      const f = 620 + rng() * 260;
      notes.push({ at, length: 0.07 + rng() * 0.07, pitch: glide(f, f * 1.25, f * 0.85), level: 0.4, second: 0.45, third: 0.25, hoarse: 0.25, beat: 0.6, beatRate: 46, rise: 0.008, fall: 0.03 });
      at += 0.1 + rng() * 0.09;
    }
    return sing(at + 0.2, rate, notes, rng);
  },
  // One, and very small.
  jerboa(rate, rng) {
    const f = 3900 + rng() * 700;
    return sing(0.3, rate, [{ at: 0.02, length: 0.11, pitch: glide(f, f * 1.3, f * 1.12), level: 0.45, second: 0.1, rise: 0.006, fall: 0.05 }], rng);
  },
};
