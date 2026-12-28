import { Color } from 'three';
import { clamp, smoothstep } from '../core/rng';
import { groundSnow, type RoadState, type SeasonMix } from '../world/climate';
import { PLOT_FROM } from '../world/land';
import type { LandMix, LandName } from '../world/lands';
import { ROAD_REACH, type GroundSample } from '../world/terrain';
import type { World } from '../world/world';
import type { Touch } from '../world/year';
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
const FALLEN = hex(0xc9762c);
const SNOW = [hex(0xe9f0f3), hex(0xcfdde8)];
const PACKED_SNOW = hex(0xd9e3ea);
const ICE = hex(0x8fbdd6);
export const HAY = hex(0xe3bd5c);
const SOIL = hex(0x8c6239);
const BURNT = hex(0xd9b455);
const FALLOW = hex(0x86765c);
const DANDELION = hex(0xe8cf3a);
const RED_EARTH = [hex(0xb8653c), hex(0x934c30)];
const RED_ROAD = hex(0xb9693f);
const PALE = hex(0xd2b083);
const BOARDS = hex(0xd9a868);
const TRODDEN = hex(0xb79b72);
/** Tone of the land in every country, and how much of it shows. */
const COUNTRY: Partial<Record<LandName, [Color, number]>> = { steppe: [hex(0xb7b45a), 0.34], lakes: [hex(0x6fa04a), 0.22], taiga: [hex(0x55703a), 0.34] };

const ONLY_RED: LandMix = { forest: 0, steppe: 0, lakes: 0, taiga: 0, red: 1 };

/** Colours of the land by place and season. Every method writes into `out` and returns it. */
export class GroundPaint {
  private mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  /** Seasons change over hundreds of metres, so one answer serves a strip of eight. */
  private readonly strips = new Map<number, SeasonMix>();
  private readonly extras = new Map<number, { touch: Touch; lands: LandMix }>();
  private extra: { touch: Touch; lands: LandMix } = { touch: { bloom: 0, heat: 0, bare: 0, thaw: 0 }, lands: { forest: 1, steppe: 0, lakes: 0, taiga: 0, red: 0 } };
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly c2 = new Color();

  constructor(private readonly world: World) {}

  private season(z: number): SeasonMix {
    const strip = Math.floor(z / 8);
    let mix = this.strips.get(strip);
    let extra = this.extras.get(strip);
    if (!mix || !extra) {
      if (this.strips.size > 2000) {
        this.strips.clear();
        this.extras.clear();
      }
      mix = this.world.climate.mix(this.world.routeAt(strip * 8 + 4), { summer: 0, autumn: 0, winter: 0, spring: 0 });
      this.strips.set(strip, mix);
      const s = this.world.routeAt(strip * 8 + 4);
      extra = { touch: this.world.climate.touch(s, { bloom: 0, heat: 0, bare: 0, thaw: 0 }), lands: this.world.terrain.lands.mix(s, { forest: 0, steppe: 0, lakes: 0, taiga: 0, red: 0 }) };
      this.extras.set(strip, extra);
    }
    this.extra = extra;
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
    const { touch, lands } = this.extra;
    for (const name of ['steppe', 'lakes', 'taiga'] as const) if (lands[name] > 0) out.lerp(COUNTRY[name]![0], COUNTRY[name]![1] * lands[name] * (1 - autumn * 0.6));
    if (touch.bloom > 0) out.lerp(DANDELION, touch.bloom * 0.26 * b);
    if (touch.heat > 0) out.lerp(BURNT, touch.heat * (0.55 + 0.25 * a));
    if (touch.bare > 0) out.lerp(FALLOW, touch.bare * 0.7);
    if (lands.red > 0) out.lerp(this.c2.copy(RED_EARTH[0]).lerp(RED_EARTH[1], b), lands.red * 0.88);
    out.lerp(EARTH, smoothstep(0.42, 0.85, slope) * (1 - lands.red));
    const snow = groundSnow(mix.winter, t.noise2, x, z);
    if (snow > 0) out.lerp(this.c2.copy(SNOW[0]).lerp(SNOW[1], clamp(0.3 + b + slope * 0.8, 0, 1)), snow * (1 - 0.5 * smoothstep(0.7, 1.2, slope)));
    return out;
  }

  private readonly roadTouch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0 };
  private readonly roadLook = { s: NaN, heat: 0, red: 0 };

  private roadExtra(s: number) {
    const look = this.roadLook;
    if (look.s === s) return look;
    look.s = s;
    look.heat = this.world.climate.touch(s, this.roadTouch).heat;
    look.red = this.world.terrain.lands.value(s, ONLY_RED);
    return look;
  }

  /** The road itself: material, ruts, puddles, leaves, snow and ice. */
  road(s: number, u: number, out: Color): Color {
    const t = this.world.terrain;
    const st = this.world.roadState(s, this.state);
    const { heat, red } = this.roadExtra(s);
    out.copy(GRAVEL).lerp(DIRT, st.dirt).lerp(RED_ROAD, red * 0.6).lerp(PALE, heat * 0.35).multiplyScalar(1 - 0.22 * st.wet).lerp(MUD, st.mud * 0.9);
    const rut = clamp(1 - Math.abs(Math.abs(u) - 0.95) / 0.5, 0, 1);
    out.multiplyScalar(1 + 0.07 * t.noise2(s / 9, u / 2.5) - 0.17 * rut);
    if (st.leaves > 0) {
      const litter = t.noise(s / 2.3, u * 1.7) + Math.abs(u) * 0.12 - 0.35;
      out.lerp(FALLEN, clamp(litter * 2, 0, 0.6) * st.leaves);
    }
    if (st.snow > 0) out.lerp(this.c2.copy(PACKED_SNOW).multiplyScalar(1 - 0.13 * rut + 0.04 * t.noise2(s / 6, u)), st.snow);
    if (st.ice > 0) out.lerp(ICE, st.ice * 0.85);
    // Ramps are laid with boards.
    if (t.deeds?.onRamp(s)) out.lerp(BOARDS, 0.8).multiplyScalar(Math.floor(s) % 2 ? 1.06 : 0.86);
    return out;
  }

  /** Ploughed and sown land has its own colour, strongest in its own season. */
  field(g: GroundSample, x: number, z: number, out: Color): Color {
    const { terrain } = this.world;
    if (terrain.deeds && g.d < ROAD_REACH && g.d > g.halfWidth + 0.5) {
      const bare = terrain.deeds.trodden(x, z, g.s);
      if (bare > 0) out.lerp(this.c2.copy(TRODDEN).lerp(SNOW[1], this.mix.winter * 0.75), bare * 0.8);
    }
    const plot = terrain.land.plotAt(g);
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
