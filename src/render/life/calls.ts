import type { NatureVoice } from '../../audio/natureVoices';
import type { Season } from '../../world/climate';
import type { Animal } from './animals';
import type { SpeciesName } from './species';

/** Somebody has raised its voice: heard from where it stands. */
export interface Cry {
  voice: NatureVoice;
  x: number;
  z: number;
  level: number;
}

export interface Hour {
  night: boolean;
  season: Season;
}

interface Call {
  voice: NatureVoice;
  /** Times in a minute for each one of them. */
  often: (h: Hour, a: Animal) => number;
  /** Metres at which it is still heard. */
  reach: number;
  level: number;
  /** Seconds for which it holds its head up meanwhile. */
  howl?: number;
}

/** What they say when nothing happens. Cries of alarm come from habits.ts. */
export const CALLS: Partial<Record<SpeciesName, Call>> = {
  boar: { voice: 'grunt', often: () => 7, reach: 90, level: 0.6 },
  piglet: { voice: 'squeal', often: () => 1.6, reach: 80, level: 0.45 },
  hedgehog: { voice: 'snuffle', often: () => 9, reach: 26, level: 0.4 },
  squirrel: { voice: 'chatter', often: () => 5, reach: 80, level: 0.45 },
  saiga: { voice: 'saiga', often: (h) => (h.night ? 0.2 : 1), reach: 130, level: 0.5 },
  horse: { voice: 'neigh', often: (h) => (h.night ? 0.15 : 0.6), reach: 260, level: 0.85 },
  swan: { voice: 'swan', often: (h, a) => (h.night || a.size < 0.7 ? 0 : 1.6), reach: 220, level: 0.7 },
  duck: { voice: 'quack', often: (h, a) => (h.night || a.size < 0.7 ? 0 : 2.4), reach: 130, level: 0.55 },
  goose: { voice: 'honk', often: (h, a) => (h.night || a.size < 0.7 ? 0 : 0.8), reach: 200, level: 0.6 },
  moose: { voice: 'moose', often: (h) => (h.season === 'autumn' ? 3 : 0.5), reach: 260, level: 0.8 },
  moosecow: { voice: 'moose', often: (h, a) => (a.size < 0.9 ? 0 : h.season === 'autumn' ? 2.4 : 0.4), reach: 260, level: 0.7 },
  brownbear: { voice: 'growl', often: (_h, a) => (a.size < 0.8 ? 0 : 1.6), reach: 140, level: 0.7 },
  wolf: { voice: 'wolf', often: (h) => (h.night ? 0.9 : 0), reach: 300, level: 0.95, howl: 4.6 },
  lynx: { voice: 'lynx', often: (h) => (h.season === 'spring' ? 2.4 : h.season === 'winter' ? 1.2 : 0.7), reach: 160, level: 0.6 },
  // Only the one who dances sings, and only in spring.
  grouse: { voice: 'grouse', often: (h, a) => (a.habit?.act === 'dance' && !h.night ? 5 : 0), reach: 90, level: 0.55 },
  bison: { voice: 'bison', often: (h, a) => (a.size < 0.8 ? 0 : h.season === 'summer' ? 1.4 : 0.6), reach: 200, level: 0.9 },
  meerkat: { voice: 'peep', often: () => 5, reach: 60, level: 0.4 },
  fennec: { voice: 'yip', often: (h) => (h.night ? 3 : 0.4), reach: 90, level: 0.45 },
  monitor: { voice: 'hiss', often: () => 1.2, reach: 32, level: 0.4 },
  tiger: { voice: 'tiger', often: (h, a) => (a.size < 0.7 ? 0 : h.night ? 1.6 : 0.6), reach: 260, level: 0.95 },
  crocodile: { voice: 'bellow', often: () => 0.7, reach: 150, level: 0.8 },
  ostrich: { voice: 'boom', often: (h, a) => (h.night || a.size < 0.7 ? 0 : 0.7), reach: 220, level: 0.7 },
  hippo: { voice: 'hippo', often: (h) => (h.night ? 0.9 : 0.5), reach: 260, level: 0.9 },
  rhino: { voice: 'snort', often: (_h, a) => (a.size < 0.7 ? 0 : 2), reach: 90, level: 0.6 },
  warthog: { voice: 'grunt', often: (h) => (h.night ? 0 : 3), reach: 80, level: 0.5 },
  lioncub: { voice: 'mew', often: (h) => (h.night ? 0.4 : 1.8), reach: 100, level: 0.45 },
  flamingo: { voice: 'gabble', often: (h) => (h.night ? 0 : 0.35), reach: 170, level: 0.5 },
  snowleopard: { voice: 'lynx', often: (h) => (h.season === 'winter' ? 1.6 : 0.5), reach: 150, level: 0.6 },
  puma: { voice: 'puma', often: (h) => (h.night ? 1.2 : 0.35), reach: 220, level: 0.7 },
  walrus: { voice: 'walrus', often: () => 1.1, reach: 190, level: 0.8 },
  arcticfox: { voice: 'yap', often: () => 1.4, reach: 130, level: 0.5 },
  snowowl: { voice: 'snowowl', often: (h) => (h.night ? 2 : 1), reach: 190, level: 0.55 },
  cat: { voice: 'meow', often: (h, a) => (a.habit?.act === 'rest' ? 0 : h.night ? 2 : 1), reach: 50, level: 0.4 },
  dog: { voice: 'dog', often: (h, a) => (a.habit?.act === 'rest' || a.size < 0.6 ? 0 : h.night ? 0.5 : 0.9), reach: 180, level: 0.6 },
  husky: { voice: 'woo', often: (_h, a) => (a.habit?.act === 'rest' ? 0.1 : 0.7), reach: 200, level: 0.6, howl: 2.2 },
  hen: { voice: 'cluck', often: () => 1.6, reach: 55, level: 0.45 },
  rooster: { voice: 'rooster', often: () => 1.3, reach: 240, level: 0.65, howl: 2 },
  chick: { voice: 'cheep', often: () => 1.4, reach: 28, level: 0.3 },
  whitegoose: { voice: 'gander', often: () => 1.2, reach: 100, level: 0.55 },
  eagle: { voice: 'eagle', often: (h) => (h.night ? 0 : 1.2), reach: 260, level: 0.6 },
  roadrunner: { voice: 'beepbird', often: (h) => (h.night ? 0 : 2.2), reach: 100, level: 0.5 },
  raccoon: { voice: 'raccoon', often: () => 4, reach: 50, level: 0.4 },
  jerboa: { voice: 'jerboa', often: () => 2, reach: 40, level: 0.3 },
  coyote: { voice: 'coyote', often: (h) => (h.night ? 1.6 : 0.12), reach: 300, level: 0.75, howl: 3.4 },
};

/** Seconds of rest for each voice, so that a flock is not a brass band. */
export const REST: Partial<Record<NatureVoice, number>> = { eagle: 9, beepbird: 4, raccoon: 3, jerboa: 2, bats: 2, wolf: 9, coyote: 8, neigh: 5, clatter: 5, moose: 6, bison: 3.5, whistle: 6, hooves: 1.55, swan: 4, grouse: 5, tiger: 12, bellow: 8, boom: 6, hippo: 6, gabble: 4, walrus: 4, puma: 10, woo: 5, rooster: 9, dog: 1.3, cluck: 2.4, peep: 2, meow: 4, cheep: 2.5 };

/** What is heard when somebody takes to its wings; most only make a noise with them. */
export const TAKEOFF: Partial<Record<SpeciesName, NatureVoice>> = { heron: 'heron', goose: 'honk', duck: 'quack', drake: 'quack', flamingo: 'gabble', whitegoose: 'gander' };
/** Those on guard, and how they warn the others. */
export const ALARM: Partial<Record<SpeciesName, NatureVoice>> = { marmot: 'whistle', meerkat: 'peep' };
