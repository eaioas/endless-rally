import { Color, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/rng';
import { SEASONS, type SeasonMix, type Weather } from '../world/climate';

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
});

const hex = (h: number) => new Color(h);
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
const WHITE = hex(0xffffff);
const c = new Color();
const c2 = new Color();

export function computeMood(hour: number, weather: Weather, season: SeasonMix, flash: number, out: Mood): Mood {
  const height = Math.sin(((hour - 6) / 12) * Math.PI);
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
    const look = LOOK[k];
    c.add(c2.copy(look.low).multiplyScalar(w));
    out.mountain.add(c2.copy(look.mountain).multiplyScalar(w));
    out.shadowTint.x += look.shadow[0] * w;
    out.shadowTint.y += look.shadow[1] * w;
    out.shadowTint.z += look.shadow[2] * w;
    out.lightTint.x += look.light[0] * w;
    out.lightTint.y += look.light[1] * w;
    out.lightTint.z += look.light[2] * w;
    out.peaks += look.peaks * w;
    out.saturation += look.saturation * w;
    out.contrast += look.contrast * w;
  }
  out.high.copy(NIGHT.high).lerp(DAY.high, day).lerp(DUSK.high, dusk);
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
    out.sun.copy(DAY.sun).lerp(DUSK.sun, dusk);
    out.sunPower = 3 * smoothstep(0, 0.28, height);
    const turn = ((hour - 12) / 12) * Math.PI;
    out.sunDir.set(-Math.sin(turn) * 0.9, Math.max(0.24, height * 0.8), 0.5).normalize();
  } else {
    out.sun.copy(NIGHT.sun);
    out.sunPower = 0.75 * smoothstep(0, 0.25, -height);
    out.sunDir.set(-0.45, 0.75, 0.35).normalize();
  }
  out.fill = lerp(0.9, 1.4, day) + dusk * 0.7 + season.winter * 0.2 * day;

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
  out.hazeSun.copy(out.low).lerp(out.sun, 0.55 * (1 - grim) * smoothstep(-0.05, 0.1, height) + 0.02);
  out.hazeSun.multiplyScalar(1 + 0.22 * (1 - grim) * day);
  out.through.copy(out.sun).multiplyScalar(0.42 * day * (1 - grim));
  out.rays = (0.28 + dusk * 0.55 + early * 0.25 + season.autumn * 0.1) * (1 - grim) * smoothstep(0, 0.12, height);
  out.dark = clamp(1 - day * 1.25 + weather.fog * 0.35 + weather.storm * 0.35, 0, 1);

  if (flash > 0) {
    out.fill += flash * 3;
    out.low.lerp(hex(0xe9eeff), flash * 0.6);
    out.high.lerp(hex(0xc9d3f5), flash * 0.6);
  }
  return out;
}
