import { Color } from 'three';
import { clamp, smoothstep } from '../core/rng';
import { groundSnow, type RoadState, type SeasonMix } from '../world/climate';
import { PLOT_FROM } from '../world/land';
import type { GroundSample } from '../world/terrain';
import type { World } from '../world/world';
import { hex } from './color';

const GRASS: Record<'summer' | 'autumn' | 'spring', Color[]> = {
  summer: [hex(0x6f9438), hex(0xa3a545), hex(0x4c7a33)],
  autumn: [hex(0xa9913f), hex(0xc2933a), hex(0x82783a)],
  spring: [hex(0x7cb73e), hex(0xa2c656), hex(0x529a3c)],
};
export const EARTH = hex(0x8a6f4c);
const GRAVEL = hex(0xbba484);
const DIRT = hex(0xa9794c);
const MUD = hex(0x67482f);
const PUDDLE = hex(0x7f97a6);
const FALLEN = hex(0xc9762c);
const SNOW = [hex(0xe9f0f3), hex(0xcfdde8)];
const PACKED_SNOW = hex(0xd9e3ea);
const ICE = hex(0x8fbdd6);
export const HAY = hex(0xe3bd5c);
const SOIL = hex(0x8c6239);

/** Colours of the land by place and season. Every method writes into `out` and returns it. */
export class GroundPaint {
  private mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  /** Seasons change over hundreds of metres, so one answer serves a strip of eight. */
  private readonly strips = new Map<number, SeasonMix>();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly c2 = new Color();

  constructor(private readonly world: World) {}

  private season(z: number): SeasonMix {
    const strip = Math.floor(z / 8);
    let mix = this.strips.get(strip);
    if (!mix) {
      if (this.strips.size > 2000) this.strips.clear();
      mix = this.world.climate.mix(this.world.routeAt(strip * 8 + 4), { summer: 0, autumn: 0, winter: 0, spring: 0 });
      this.strips.set(strip, mix);
    }
    return mix;
  }

  /** Open land: seasonal grass, bare earth on slopes, patches of snow. */
  wild(x: number, z: number, slope: number, out: Color): Color {
    const t = this.world.terrain;
    const a = clamp(0.35 + t.noise(x / 95, z / 95 + 20) * 0.6, 0, 1);
    const b = clamp(t.noise2(x / 23, z / 23) * 0.5, 0, 1);
    const mix = (this.mix = this.season(z));
    // Under the snow lies the autumn ground.
    const autumn = mix.autumn + mix.winter;
    out.setRGB(0, 0, 0);
    for (const [k, w] of [['summer', mix.summer], ['autumn', autumn], ['spring', mix.spring]] as const) {
      if (w <= 0) continue;
      const [g0, g1, g2] = GRASS[k];
      this.c2.copy(g0).lerp(g1, a).lerp(g2, b).multiplyScalar(w);
      out.add(this.c2);
    }
    out.lerp(EARTH, smoothstep(0.42, 0.85, slope));
    const snow = groundSnow(mix.winter, t.noise2, x, z);
    if (snow > 0) out.lerp(this.c2.copy(SNOW[0]).lerp(SNOW[1], clamp(0.3 + b + slope * 0.8, 0, 1)), snow * (1 - 0.5 * smoothstep(0.7, 1.2, slope)));
    return out;
  }

  /** The road itself: material, ruts, puddles, leaves, snow and ice. */
  road(s: number, u: number, out: Color): Color {
    const t = this.world.terrain;
    const st = this.world.roadState(s, this.state);
    out.copy(GRAVEL).lerp(DIRT, st.dirt).multiplyScalar(1 - 0.22 * st.wet).lerp(MUD, st.mud * 0.9);
    const rut = clamp(1 - Math.abs(Math.abs(u) - 0.95) / 0.5, 0, 1);
    out.multiplyScalar(1 + 0.07 * t.noise2(s / 9, u / 2.5) - 0.17 * rut);
    const pool = t.noise2(s / 7, u * 0.9 + 9) + st.wet * 0.5 - 0.75;
    if (pool > 0 && st.wet > 0.3) out.lerp(PUDDLE, Math.min(0.8, pool * 5));
    if (st.leaves > 0) {
      const litter = t.noise(s / 2.3, u * 1.7) + Math.abs(u) * 0.12 - 0.35;
      out.lerp(FALLEN, clamp(litter * 2, 0, 0.6) * st.leaves);
    }
    if (st.snow > 0) out.lerp(this.c2.copy(PACKED_SNOW).multiplyScalar(1 - 0.13 * rut + 0.04 * t.noise2(s / 6, u)), st.snow);
    if (st.ice > 0) out.lerp(ICE, st.ice * 0.85);
    return out;
  }

  /** Ploughed and sown land has its own colour, strongest in its own season. */
  field(g: GroundSample, out: Color): Color {
    const plot = this.world.terrain.land.plotAt(g);
    if (plot !== 'wheat' && plot !== 'sunflower' && plot !== 'hay') return out;
    const { mix } = this;
    const edge = smoothstep(PLOT_FROM, PLOT_FROM + 2, g.d - g.halfWidth);
    const field = this.c2.copy(plot === 'sunflower' ? SOIL : HAY).lerp(SOIL, clamp(mix.spring * 0.6 + mix.autumn * 0.35, 0, 1));
    return out.lerp(field, edge * 0.7 * (1 - mix.winter * 0.95));
  }

  /** Colour of the ground under a point, for dust and spray. */
  at(g: GroundSample, x: number, z: number, out: Color): Color {
    return g.d < g.halfWidth ? this.road(g.s, 0, out) : this.wild(x, z, 0, out);
  }
}
