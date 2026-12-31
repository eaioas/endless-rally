import { Color, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/rng';
import { hex } from './color';
import { SEASONS, type SeasonMix, type Weather } from '../world/climate';
import type { LandLook, LandMix } from '../world/lands';
import type { Touch } from '../world/year';

/** Everything about light, air and colour at one moment. */
export interface Mood {
  high: Color;
  low: Color;
  sun: Color;
  sunPower: number;
  sunDir: Vector3;
  skyFill: Color;
  groundFill: Color;
  fill: number;
  fogNear: number;
  fogFar: number;
  /** Haze colour towards the sun. */
  hazeSun: Color;
  /** Mist lying in the valleys, 0..1. */
  valley: number;
  cloud: number;
  cloudColor: Color;
  /** Strength of cloud shadows on the ground and of light shining through leaves. */
  shade: number;
  through: Color;
  mountain: Color;
  /** Snow on the peaks, 0..1. */
  peaks: number;
  stars: number;
  rays: number;
  shadowTint: Vector3;
  lightTint: Vector3;
  saturation: number;
  contrast: number;
  /** 0 = broad daylight, 1 = headlights are a must. */
  dark: number;
  /** Northern lights, 0..1. */
  aurora: number;
  /** Rainbow after the rain and falling stars, 0..1. */
  rainbow: number;
  meteors: number;
  /** A solar eclipse, 0..1 (1 = total), and where the moon stands: in halves of the two discs from the sun's middle. */
  eclipse: number;
  moon: number;
  /** Halo and mock suns, 0..1. */
  halo: number;
  /** Where the sun is drawn in the sky; the light itself comes from sunDir. */
  skySun: Vector3;
  /** `dark` as it would be without an eclipse: animals do not change their habits for a minute of night. */
  night: number;
  /** 1 = nothing on the horizon, 0 = mountains all around. */
  open: number;
}

export const newMood = (): Mood => ({
  high: new Color(),
  low: new Color(),
  sun: new Color(),
  sunPower: 1,
  sunDir: new Vector3(0, 1, 0),
  skyFill: new Color(),
  groundFill: new Color(),
  fill: 1,
  fogNear: 100,
  fogFar: 400,
  hazeSun: new Color(),
  valley: 0,
  cloud: 0,
  cloudColor: new Color(),
  shade: 0,
  through: new Color(),
  mountain: new Color(),
  peaks: 0,
  stars: 0,
  rays: 0,
  shadowTint: new Vector3(),
  lightTint: new Vector3(),
  saturation: 1,
  contrast: 0,
  dark: 0,
  aurora: 0,
  rainbow: 0,
  meteors: 0,
  eclipse: 0,
  moon: 0,
  halo: 0,
  skySun: new Vector3(0, 1, 0),
  night: 0,
  open: 0,
});

const DAY = { high: hex(0x2f86c9), sun: hex(0xffeccb), sky: hex(0xbfdcf0), ground: hex(0x8f8a55) };
const DUSK = { high: hex(0x4a5aa8), low: hex(0xffa873), sun: hex(0xff9a55), sky: hex(0xc0a0c8), ground: hex(0x86584a) };
const NIGHT = { high: hex(0x0a1636), low: hex(0x243c66), sun: hex(0x9fbcec), sky: hex(0x4a66a8), ground: hex(0x1f2a42) };

/** Each season has its own air and its own colour grade. */
const LOOK: Record<keyof SeasonMix, { low: Color; mountain: Color; peaks: number; shadow: number[]; light: number[]; saturation: number; contrast: number }> = {
  summer: { low: hex(0xcfe6ea), mountain: hex(0x4d7f9c), peaks: 0.25, shadow: [-0.02, 0.0, 0.05], light: [0.035, 0.018, -0.03], saturation: 1.24, contrast: 0.3 },
  autumn: { low: hex(0xf0dcb6), mountain: hex(0x7c7596), peaks: 0.35, shadow: [0.02, -0.012, 0.03], light: [0.055, 0.015, -0.055], saturation: 1.3, contrast: 0.32 },
  winter: { low: hex(0xd3e4f2), mountain: hex(0x8fabc9), peaks: 1, shadow: [-0.025, 0.0, 0.065], light: [0.012, 0.01, 0.02], saturation: 1.2, contrast: 0.26 },
  spring: { low: hex(0xcdeee6), mountain: hex(0x5a9a9a), peaks: 0.6, shadow: [-0.018, 0.012, 0.03], light: [0.02, 0.028, -0.02], saturation: 1.28, contrast: 0.26 },
};
const SNOW_FILL = hex(0xa3b8d2);
const GREY = hex(0xa6b1b9);
const GLARE = hex(0xf4e2b4);
const DAMP = hex(0xd9d6cd);
const DUSTY = hex(0xf3cfa6);
const RED_PEAKS = hex(0xa8644c);
const SAND_AIR = { dunes: hex(0xf6dcaa), cacti: hex(0xf2cfa0) };
const SAND_PEAKS = { dunes: hex(0xcf9f63), cacti: hex(0xa56a4c) };
const GREEN_AIR = { deep: hex(0xa9cdb0), bright: hex(0xc9eef0) };
const GREEN_PEAKS = { deep: hex(0x3c7060), bright: hex(0x3f9080) };
const NOWHERE: Partial<LandMix> = {};
const FIRST: LandLook = { desert: 'dunes', jungle: 'deep', canyon: 'red', sea: 'pack', city: 'green', savanna: 'acacia' };
const PLAIN_AIR = { acacia: hex(0xf3e8cc), baobab: hex(0xf4d8b8) };
const PLAIN_PEAKS = { acacia: hex(0x6f86ac), baobab: hex(0xa06c5a) };
const CITY_AIR = { green: hex(0xdfe8d4), works: hex(0xe6cfae) };
const CITY_PEAKS = { green: hex(0x6f8f8c), works: hex(0x8d7a70) };
const SEA_AIR = { pack: hex(0xe6edf4), glass: hex(0xd3eef0) };
const SEA_HIGH = { pack: hex(0x6fa6d6), glass: hex(0x2f8fc4) };
const LOW_SUN = hex(0xffe6cc);
const ICE_FILL = hex(0xd4e8fb);
const ICE_BOUNCE = hex(0xb9d3ea);
const CANYON_AIR = { red: hex(0xf3cfa4), gorge: hex(0xb9c8cc) };
const CANYON_PEAKS = { red: hex(0xa8603f), gorge: hex(0x56656c) };
const NO_TOUCH: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
const WHITE = hex(0xffffff);
const c = new Color();
const c2 = new Color();

export function computeMood(hour: number, weather: Weather, season: SeasonMix, flash: number, out: Mood, touch: Touch = NO_TOUCH, lands: Partial<LandMix> = NOWHERE, aurora = 0, look: LandLook = FIRST): Mood {
  const { red = 0, desert = 0, jungle = 0, canyon = 0, sea = 0, city = 0, savanna = 0 } = lands;
  let height = Math.sin(((hour - 6) / 12) * Math.PI);
  // The sun of the far north stays low, and in summer it does not set.
  if (sea > 0) height = lerp(height, Math.max(Math.min(height, 0.35 + height * 0.3), lerp(-1, 0.13, smoothstep(0.35, 0.8, touch.melt))), sea);
  const day = smoothstep(-0.08, 0.38, height);
  const dusk = Math.exp(-(((height - 0.08) / 0.2) ** 2)) * 0.92;

  c.setRGB(0, 0, 0);
  out.mountain.setRGB(0, 0, 0);
  out.shadowTint.set(0, 0, 0);
  out.lightTint.set(0, 0, 0);
  out.peaks = out.saturation = out.contrast = 0;
  for (const k of SEASONS) {
    const w = season[k];
    if (w <= 0) continue;
    const own = LOOK[k];
    c.add(c2.copy(own.low).multiplyScalar(w));
    out.mountain.add(c2.copy(own.mountain).multiplyScalar(w));
    out.shadowTint.x += own.shadow[0] * w;
    out.shadowTint.y += own.shadow[1] * w;
    out.shadowTint.z += own.shadow[2] * w;
    out.lightTint.x += own.light[0] * w;
    out.lightTint.y += own.light[1] * w;
    out.lightTint.z += own.light[2] * w;
    out.peaks += own.peaks * w;
    out.saturation += own.saturation * w;
    out.contrast += own.contrast * w;
  }
  // Periods of the year and the country give the air a tone of their own.
  c.lerp(GLARE, touch.heat * 0.5).lerp(DAMP, touch.bare * 0.4).lerp(DUSTY, red * 0.4);
  out.mountain.lerp(RED_PEAKS, red * 0.75);
  if (desert > 0) {
    c.lerp(SAND_AIR[look.desert], desert * 0.8);
    out.mountain.lerp(SAND_PEAKS[look.desert], desert * 0.9);
  }
  if (savanna > 0) {
    c.lerp(PLAIN_AIR[look.savanna], savanna * (0.6 - 0.35 * touch.rains));
    out.mountain.lerp(PLAIN_PEAKS[look.savanna], savanna * 0.85);
  }
  if (jungle > 0) {
    c.lerp(GREEN_AIR[look.jungle], jungle * 0.8);
    out.mountain.lerp(GREEN_PEAKS[look.jungle], jungle * 0.85);
  }
  if (canyon > 0) {
    c.lerp(CANYON_AIR[look.canyon], canyon * 0.6);
    out.mountain.lerp(CANYON_PEAKS[look.canyon], canyon * 0.8);
  }
  out.open = sea + city * 0.45;
  if (city > 0) {
    c.lerp(CITY_AIR[look.city], city * 0.6);
    out.mountain.lerp(CITY_PEAKS[look.city], city * 0.7);
  }
  if (sea > 0) c.lerp(SEA_AIR[look.sea], sea * 0.75);
  out.peaks *= (1 - red * 0.9) * (1 - desert) * (1 - jungle);
  // Snow in Africa: far away and very high, over the golden grass.
  out.peaks = lerp(out.peaks, look.savanna === 'acacia' ? 1 : 0, savanna);
  out.saturation += touch.bloom * 0.06 - touch.bare * 0.16 - touch.heat * 0.04;
  out.saturation += jungle * 0.05;
  out.lightTint.x += touch.heat * 0.03 + red * 0.02 + desert * 0.03 + savanna * 0.03;
  out.lightTint.z -= touch.heat * 0.03 + desert * 0.025 + savanna * 0.02 - sea * 0.02;
  out.shadowTint.z += sea * 0.02;
  out.high.copy(NIGHT.high).lerp(sea > 0 ? c2.copy(DAY.high).lerp(SEA_HIGH[look.sea], sea) : DAY.high, day).lerp(DUSK.high, dusk);
  out.low.copy(NIGHT.low).lerp(c, day).lerp(DUSK.low, dusk);
  out.skyFill.copy(NIGHT.sky).lerp(DAY.sky, day).lerp(DUSK.sky, dusk);
  out.groundFill.copy(NIGHT.ground).lerp(DAY.ground, day).lerp(DUSK.ground, dusk);
  out.groundFill.lerp(SNOW_FILL, season.winter * 0.6 * day);
  out.mountain.multiplyScalar(lerp(0.13, 1, day)).lerp(c2.copy(DUSK.high).multiplyScalar(0.8), dusk * 0.6);
  out.shadowTint.multiplyScalar(lerp(0.7, 1, day));
  out.contrast -= dusk * 0.14;
  out.shadowTint.x += dusk * 0.02;
  out.shadowTint.z += dusk * 0.05;
  out.lightTint.x += dusk * 0.05;
  out.lightTint.z -= dusk * 0.03;

  if (height > 0) {
    out.sun.copy(DAY.sun).lerp(LOW_SUN, sea * 0.6).lerp(DUSK.sun, dusk);
    out.sunPower = 3 * smoothstep(0, 0.28, height);
    const turn = ((hour - 12) / 12) * Math.PI;
    out.sunDir.set(-Math.sin(turn) * 0.9, Math.max(0.24, height * 0.8), 0.5).normalize();
  } else {
    out.sun.copy(NIGHT.sun);
    out.sunPower = 0.75 * smoothstep(0, 0.25, -height);
    out.sunDir.set(-0.45, 0.75, 0.35).normalize();
  }
  out.fill = lerp(0.9, 1.4, day) + dusk * 0.7 + season.winter * 0.2 * day;
  if (sea > 0) {
    // White from below and from above: shadows on the ice are blue, never dark.
    out.fill += 0.55 * sea * day;
    out.sunPower *= 1 + 0.18 * sea * day;
    out.skyFill.lerp(ICE_FILL, sea * 0.7 * day * (1 - dusk));
    out.groundFill.lerp(ICE_BOUNCE, sea * 0.8 * day);
  }

  // Walls on all sides throw the light back into the street.
  if (city > 0) out.fill += 0.32 * city * day;

  // Bad weather flattens the light and drains the colour.
  const light = lerp(0.16, 1, day);
  const dull = clamp(weather.cloud * 0.85 + weather.fog * 0.3, 0, 1);
  const grim = smoothstep(0.35, 1, dull);
  c.copy(GREY).multiplyScalar(light * lerp(1, 0.6, weather.storm));
  out.high.lerp(c, grim * 0.8);
  c.multiplyScalar(1.12);
  out.low.lerp(c, grim * 0.72);
  out.mountain.lerp(c, grim * 0.6);
  out.sunPower *= 1 - 0.78 * grim;
  out.fill *= lerp(1, 1.14, grim) * lerp(1, 0.78, weather.storm);
  out.saturation *= lerp(1, 0.9, grim);
  // Inside fog there are no cloud shapes to see.
  out.cloud = weather.cloud * (1 - weather.fog * 0.75);
  out.cloudColor.copy(out.low).lerp(WHITE, 0.6 * day * (1 - grim)).lerp(DUSK.sun, dusk * 0.35 * (1 - grim));
  out.shade = 0.34 * day * (1 - grim) * smoothstep(0.05, 0.3, weather.cloud + 0.1);
  out.stars = 1 - smoothstep(-0.25, 0.02, height);

  const thick = clamp(weather.fog + weather.fall * 0.22, 0, 1);
  out.fogFar = lerp(610, 130, thick ** 0.6);
  out.fogNear = lerp(90, 6, thick ** 0.6);
  // Mist gathers in the valleys at dawn, dusk, in autumn and after rain.
  const early = Math.exp(-(((hour - 7) / 2.2) ** 2));
  out.valley = clamp(0.22 + early * 0.45 + dusk * 0.2 + season.autumn * 0.18 + weather.fog * 0.4, 0, 0.85);
  if (jungle > 0 && look.jungle === 'deep') {
    // Steam between the trees: one never sees far.
    out.fogFar = lerp(out.fogFar, Math.min(out.fogFar, 250), jungle);
    out.fogNear = lerp(out.fogNear, Math.min(out.fogNear, 14), jungle);
    out.valley = clamp(out.valley + 0.3 * jungle, 0, 0.9);
  }
  if (canyon > 0) {
    // Air between the walls: the next bend is already pale.
    out.fogFar = lerp(out.fogFar, Math.min(out.fogFar, look.canyon === 'gorge' ? 300 : 400), canyon);
    out.fogNear = lerp(out.fogNear, Math.min(out.fogNear, look.canyon === 'gorge' ? 20 : 45), canyon);
    out.rays += 0.15 * canyon;
  }
  if (city > 0) {
    // Old dust hangs between the houses, and more of it over the works.
    out.fogFar = lerp(out.fogFar, Math.min(out.fogFar, look.city === 'green' ? 520 : 430), city);
    out.fogNear = lerp(out.fogNear, Math.min(out.fogNear, look.city === 'green' ? 70 : 40), city);
    if (look.city === 'works') out.saturation -= 0.1 * city;
  }
  out.hazeSun.copy(out.low).lerp(out.sun, 0.55 * (1 - grim) * smoothstep(-0.05, 0.1, height) + 0.02);
  out.hazeSun.multiplyScalar(1 + 0.22 * (1 - grim) * day);
  out.through.copy(out.sun).multiplyScalar(0.42 * day * (1 - grim));
  out.rays = (0.28 + dusk * 0.55 + early * 0.25 + season.autumn * 0.1) * (1 - grim) * smoothstep(0, 0.12, height);
  out.dark = clamp(1 - day * 1.25 + weather.fog * 0.35 + weather.storm * 0.35, 0, 1);

  out.aurora = aurora * smoothstep(0.55, 0.85, out.dark) * smoothstep(0.55, 0.95, season.winter) * (1 - smoothstep(0.3, 0.75, weather.cloud));

  out.night = out.dark;
  out.eclipse = out.halo = out.moon = 0;
  out.skySun.copy(out.sunDir);

  if (flash > 0) {
    out.fill += flash * 3;
    out.low.lerp(hex(0xe9eeff), flash * 0.6);
    out.high.lerp(hex(0xc9d3f5), flash * 0.6);
  }
  return out;
}

const STORM_LOW = hex(0xc99a62);
const STORM_HIGH = hex(0xb98d5e);

/** A dust storm swallows the hills: brown air, a pale sun and nothing behind the next bend. */
export function raiseDust(mood: Mood, dust: number) {
  if (dust <= 0) return;
  const light = 0.14 + 0.86 * (1 - mood.dark);
  c.copy(STORM_LOW).multiplyScalar(light);
  mood.low.lerp(c, dust * 0.9);
  mood.hazeSun.lerp(c2.copy(c).multiplyScalar(1.12), dust * 0.85);
  mood.high.lerp(c.copy(STORM_HIGH).multiplyScalar(light), dust * 0.85);
  mood.mountain.lerp(c, dust * 0.9);
  mood.cloudColor.lerp(mood.low, dust * 0.8);
  mood.fogFar = lerp(mood.fogFar, Math.min(mood.fogFar, 150), dust);
  mood.fogNear = lerp(mood.fogNear, Math.min(mood.fogNear, 10), dust);
  mood.sunPower *= 1 - 0.62 * dust;
  mood.skyFill.lerp(c, dust * 0.5);
  mood.rays *= 1 - dust;
  mood.shade *= 1 - dust;
  mood.stars *= 1 - dust;
  mood.aurora *= 1 - dust;
}

const UMBRA = { high: hex(0x0d1a48), low: hex(0x4b4a70), mountain: hex(0x17162c), cloud: hex(0x34365a), sky: hex(0x5a6aa6), ground: hex(0x343250), sun: hex(0xa9bdf0) };

/**
 * The moon before the sun. At first the light only turns thin and cool, the eye hardly notices; the night comes with the last sliver.
 * Shadows stay where they were. cover = how much is covered, 1 = total.
 */
export function eclipseSky(mood: Mood, cover: number) {
  if (cover <= 0) return;
  const thin = smoothstep(0.15, 0.9, cover);
  const deep = smoothstep(0.55, 1, cover) ** 1.6;
  mood.eclipse = cover;
  mood.sun.lerp(UMBRA.sun, Math.max(thin * 0.5, deep));
  mood.sunPower *= (1 - 0.3 * thin) * (1 - 0.72 * deep);
  mood.fill *= (1 - 0.1 * thin) * (1 - 0.22 * deep);
  mood.skyFill.lerp(UMBRA.sky, deep);
  mood.groundFill.lerp(UMBRA.ground, deep);
  mood.high.multiplyScalar(1 - 0.3 * thin).lerp(UMBRA.high, deep);
  mood.low.multiplyScalar(1 - 0.22 * thin).lerp(UMBRA.low, deep);
  mood.hazeSun.lerp(mood.low, Math.max(thin * 0.6, deep));
  mood.mountain.multiplyScalar(1 - 0.2 * thin).lerp(UMBRA.mountain, deep);
  mood.cloudColor.multiplyScalar(1 - 0.25 * thin).lerp(UMBRA.cloud, deep);
  mood.through.multiplyScalar(1 - deep);
  mood.saturation *= 1 - 0.14 * thin * (1 - deep);
  mood.lightTint.x -= 0.03 * thin;
  mood.lightTint.z += 0.03 * thin;
  mood.shadowTint.z += 0.03 * deep;
  mood.rays *= 1 - thin;
  mood.shade *= 1 - deep;
  mood.dark = lerp(mood.dark, Math.max(mood.dark, 0.86), smoothstep(0.62, 0.98, cover));
  mood.stars = Math.max(mood.stars, 0.85 * smoothstep(0.86, 1, cover));
}

const FROST = { high: hex(0x1e62b0), low: hex(0x93b9dc) };

/** The air under three suns is hard and clear: a deeper blue against which the pale lights stand out, and no glare smeared over them. */
export function frostSky(mood: Mood, halo: number) {
  mood.halo = halo;
  mood.high.lerp(FROST.high, halo * 0.85);
  mood.low.lerp(FROST.low, halo * 0.75);
  mood.hazeSun.lerp(mood.low, halo * 0.55);
  mood.rays *= 1 - 0.85 * halo;
}
