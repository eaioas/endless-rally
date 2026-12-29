import { Color } from 'three';
import { clamp, smoothstep } from '../core/rng';
import { groundSnow, type RoadState, type SeasonMix } from '../world/climate';
import { PLOT_FROM } from '../world/land';
import { landMix, type LandLook, type LandMix, type LandName } from '../world/lands';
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

/** Sand in the light and in the hollows, and the road through it. */
const SAND = { dunes: [hex(0xf0cf90), hex(0xd9aa68), hex(0xb58a5c)], cacti: [hex(0xd3a26c), hex(0xb9814f), hex(0xa87650)] };
const OASIS = hex(0x7ea83e);
/** Walls of a canyon in the light and in the shade, its bottom, and its road. */
const CANYON = { red: [hex(0xcf7645), hex(0xa8512f), hex(0xcb9160), hex(0xb0714a)], gorge: [hex(0xa3a8a2), hex(0x767d7e), hex(0x6f8150), hex(0x938c7c)] };
const DARK = hex(0x120d0c);
/** The floor of the jungle, light and dark, and the clay of its road. */
const JUNGLE = { deep: [hex(0x3f7a2c), hex(0x275526), hex(0x8f4b2c)], bright: [hex(0x6fb03c), hex(0x4a9038), hex(0xb5683a)] };

/** Dry grass in the light and in the hollows, the earth between it, and the road; under the baobabs the earth itself is red. */
const SAVANNA = { acacia: [hex(0xe0c37c), hex(0xc4a460), hex(0xbd8450), hex(0xb98456)], baobab: [hex(0xc07a48), hex(0x9a9148), hex(0xa8522f), hex(0xbb5c34)] };

/** The same land after the first rains. */
const GREENED = [hex(0x9fbc55), hex(0x6f9c3e)];

/** Snow over the ice in the light, in the hollows, and ice that looks out of it; clear ice, deep and shallow; the road through both. */
const SEA = { snow: [hex(0xfbfdff), hex(0xb4d2e6), hex(0x7fc4da)], glass: [hex(0x0f5668), hex(0x2f98a4), hex(0x55bcc0)], road: { pack: hex(0x6fb9d2), glass: hex(0xdfeaf0) }, slush: hex(0xb9d3de) };

/** Asphalt or slabs of concrete, the yards beside them, and the ground between the houses. */
const CITY = { green: [hex(0x6b6f70), hex(0x9a978a), hex(0x64883c)], works: [hex(0xb4afa2), hex(0x857a6b), hex(0x8a7a5f)] };

/** Colours of the land by place and season. Every method writes into `out` and returns it. */
export class GroundPaint {
  private mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  /** Seasons change over hundreds of metres, so one answer serves a strip of eight. */
  private readonly strips = new Map<number, SeasonMix>();
  private readonly extras = new Map<number, { touch: Touch; lands: LandMix; look: LandLook }>();
  private extra: { touch: Touch; lands: LandMix; look: LandLook } = { touch: { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 }, lands: landMix({ forest: 1 }), look: { desert: 'dunes', jungle: 'deep', canyon: 'red', sea: 'pack', city: 'green', savanna: 'acacia' } };
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly c2 = new Color();
  private readonly c3 = new Color();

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
      extra = { touch: this.world.climate.touch(s, { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 }), lands: this.world.terrain.lands.mix(s, landMix()), look: this.world.terrain.lands.look(s) };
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
    const { touch, lands, look } = this.extra;
    for (const name of ['steppe', 'lakes', 'taiga'] as const) if (lands[name] > 0) out.lerp(COUNTRY[name]![0], COUNTRY[name]![1] * lands[name] * (1 - autumn * 0.6));
    if (touch.bloom > 0) out.lerp(DANDELION, touch.bloom * 0.26 * b);
    if (touch.heat > 0) out.lerp(BURNT, touch.heat * (0.55 + 0.25 * a));
    if (touch.bare > 0) out.lerp(FALLOW, touch.bare * 0.7);
    if (lands.red > 0) out.lerp(this.c2.copy(RED_EARTH[0]).lerp(RED_EARTH[1], b), lands.red * 0.88);
    out.lerp(EARTH, smoothstep(0.42, 0.85, slope) * (1 - lands.red) * (1 - lands.desert) * (1 - lands.savanna));
    if (lands.jungle > 0) {
      const [light, dark, clay] = JUNGLE[look.jungle];
      out.lerp(this.c2.copy(light).lerp(dark, clamp(a * 0.6 + b * 0.8, 0, 1)).lerp(clay, smoothstep(0.5, 0.9, slope) * 0.8), lands.jungle * 0.9);
    }
    if (lands.savanna > 0) {
      const [light, shade, earth] = SAVANNA[look.savanna];
      const k = clamp(a * 0.7 + b * 0.6, 0, 1);
      this.c2.copy(light).lerp(shade, k);
      if (touch.rains > 0) this.c2.lerp(this.c3.copy(GREENED[0]).lerp(GREENED[1], k), touch.rains * 0.8);
      this.c2.lerp(earth, Math.max(smoothstep(0.35, 0.8, slope), (look.savanna === 'acacia' ? 0.4 : 0.7) * smoothstep(0.3, 0.6, t.noise2(x / 17 + 9, z / 17))));
      out.lerp(this.c2, lands.savanna * 0.94);
    }
    if (lands.desert > 0) {
      const [light, shade] = SAND[look.desert];
      // The wind sorts the sand into fine stripes.
      const stripes = 0.5 + 0.5 * Math.sin((x * 0.8 + z * 0.6) * 0.5 + t.noise(x / 40, z / 40) * 5);
      this.c2.copy(light).lerp(shade, clamp(a * 0.45 + b * 0.35 + stripes * 0.16 + slope * 0.35, 0, 1));
      const green = t.land.oasis(x, z, this.world.routeAt(z));
      if (green > 0) this.c2.lerp(OASIS, green * 0.85);
      out.lerp(this.c2, lands.desert * 0.97);
    }
    if (lands.canyon > 0) {
      const [light, shade, floor] = CANYON[look.canyon];
      const rock = smoothstep(0.35, 0.8, slope);
      this.c2.copy(floor).multiplyScalar(0.9 + 0.2 * a).lerp(this.c3.copy(light).lerp(shade, clamp(b + a * 0.4, 0, 1)), look.canyon === 'red' ? 0.35 + 0.65 * rock : rock);
      out.lerp(this.c2, lands.canyon * (0.8 + 0.2 * rock));
    }
    const snow = groundSnow(mix.winter, t.noise2, x, z);
    if (snow > 0) out.lerp(this.c2.copy(SNOW[0]).lerp(SNOW[1], clamp(0.3 + b + slope * 0.8, 0, 1)), snow * (1 - 0.5 * smoothstep(0.7, 1.2, slope)));
    if (lands.city > 0) out.lerp(CITY[look.city][2], lands.city * (look.city === 'green' ? 0.45 * (1 - autumn) : 0.62) * (1 - snow));
    if (lands.sea > 0) out.lerp(this.frozen(x, z, slope, look.sea, touch.melt), smoothstep(0.4, 0.9, lands.sea));
    return out;
  }

  /** The sea: snow in waves with ice between them, or clear ice whose cracks and snow the shader draws. */
  private frozen(x: number, z: number, slope: number, look: LandLook['sea'], melt: number): Color {
    const t = this.world.terrain;
    const ridge = t.sea.ridge(x, z, look);
    if (look === 'glass') {
      const [deep, middle, shallow] = SEA.glass;
      return this.c2.copy(deep).lerp(middle, clamp(0.5 + 0.7 * t.noise(x / 120, z / 160), 0, 1)).lerp(shallow, clamp(t.noise2(x / 60, z / 44), 0, 1) * 0.6 + ridge * 0.4);
    }
    const [light, shade, bare] = SEA.snow;
    const wave = 0.5 + 0.5 * t.noise(x / 26, z / 9);
    this.c2.copy(light).lerp(shade, clamp(0.75 * (1 - wave) ** 1.5 + slope * 1.4 + ridge * 0.35, 0, 1));
    this.c2.lerp(bare, smoothstep(0.42, 0.62, t.noise2(x / 52, z / 30) + (1 - wave) * 0.12) * 0.85);
    return this.c2.lerp(SEA.slush, melt * 0.4);
  }

  /** For the shader of the ground, three numbers: how clear the ice is at this place, how much water stands on it, and whether snow drifts here. */
  ice(z: number, out: Float32Array | number[], at: number) {
    this.season(z);
    const { lands, look, touch } = this.extra;
    if (lands.sea <= 0) return;
    out[at + 2] = smoothstep(0.7, 1, lands.sea);
    out[at] = look.sea === 'glass' ? smoothstep(0.55, 0.98, lands.sea) : 0;
    out[at + 1] = touch.melt * smoothstep(0.75, 1, lands.sea);
  }

  /** For the shader of the street: how much asphalt and how much concrete lies here. Snow covers the lines. */
  tar(s: number, out: Float32Array | number[], at: number) {
    const { lands, look } = this.roadExtra(s);
    if (lands.city <= 0) return;
    const bare = this.world.terrain.city.paved(s) * (1 - this.world.climate.winter(s));
    out[at] = look.city === 'green' ? bare : 0;
    out[at + 1] = look.city === 'works' ? bare : 0;
  }

  private readonly roadTouch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  private readonly roadLook: { s: number; heat: number; lands: LandMix; look: LandLook } = { s: NaN, heat: 0, lands: landMix(), look: { desert: 'dunes', jungle: 'deep', canyon: 'red', sea: 'pack', city: 'green', savanna: 'acacia' } };

  private roadExtra(s: number) {
    const look = this.roadLook;
    if (look.s === s) return look;
    look.s = s;
    look.heat = this.world.climate.touch(s, this.roadTouch).heat;
    this.world.terrain.lands.mix(s, look.lands);
    look.look = this.world.terrain.lands.look(s);
    return look;
  }

  /** The road itself: material, ruts, puddles, leaves, snow and ice. */
  road(s: number, u: number, out: Color): Color {
    const t = this.world.terrain;
    const st = this.world.roadState(s, this.state);
    const { heat, lands, look } = this.roadExtra(s);
    const paved = t.city.paved(s);
    out.copy(GRAVEL).lerp(DIRT, st.dirt).lerp(RED_ROAD, lands.red * 0.6).lerp(SAND[look.desert][2], lands.desert * 0.85).lerp(JUNGLE[look.jungle][2], lands.jungle * 0.75).lerp(CANYON[look.canyon][3], lands.canyon * 0.7).lerp(SAVANNA[look.savanna][3], lands.savanna * 0.85).lerp(PALE, heat * 0.35).lerp(CITY[look.city][0], paved).multiplyScalar(1 - 0.22 * st.wet).lerp(MUD, st.mud * 0.9);
    const rut = clamp(1 - Math.abs(Math.abs(u) - 0.95) / 0.5, 0, 1);
    out.multiplyScalar(1 + 0.07 * t.noise2(s / 9, u / 2.5) - 0.17 * rut * (1 - 0.75 * paved));
    if (st.leaves > 0) {
      const litter = t.noise(s / 2.3, u * 1.7) + Math.abs(u) * 0.12 - 0.35;
      out.lerp(FALLEN, clamp(litter * 2, 0, 0.6) * st.leaves * (1 - 0.6 * paved));
    }
    if (st.snow > 0) out.lerp(this.c2.copy(PACKED_SNOW).multiplyScalar(1 - 0.13 * rut + 0.04 * t.noise2(s / 6, u)), st.snow);
    if (st.ice > 0) out.lerp(ICE, st.ice * 0.85);
    if (lands.sea > 0) {
      // Swept ice with the scratches of all who came this way, or a white track over the blue.
      const scratch = 0.5 + 0.5 * t.noise2(s / 14, u * 3.1);
      const swept = look.sea === 'pack' ? st.ice : 0.25;
      this.c2.copy(PACKED_SNOW).lerp(SEA.road[look.sea], swept).multiplyScalar(0.93 + 0.1 * scratch - 0.1 * rut * (look.sea === 'pack' ? 0.4 : 1));
      out.lerp(this.c2, lands.sea);
    }
    this.dim(s, out);
    // Ramps are laid with boards.
    if (t.deeds?.onRamp(s)) out.lerp(BOARDS, 0.8).multiplyScalar(Math.floor(s) % 2 ? 1.06 : 0.86);
    return out;
  }

  /** Daylight reaches a few metres into a tunnel. */
  private dim(s: number, out: Color) {
    const deep = this.world.terrain.canyon.inside(s);
    if (deep > 0) out.lerp(DARK, 0.8 * smoothstep(0, 13, deep));
  }

  /** Ploughed and sown land has its own colour, strongest in its own season. */
  field(g: GroundSample, x: number, z: number, out: Color): Color {
    const { terrain } = this.world;
    if (g.d < 14) this.dim(g.s, out);
    if (terrain.deeds && g.d < ROAD_REACH && g.d > g.halfWidth + 0.5) {
      const bare = terrain.deeds.trodden(x, z, g.s);
      if (bare > 0) out.lerp(this.c2.copy(TRODDEN).lerp(SNOW[1], this.mix.winter * 0.75), bare * 0.8);
    }
    const { lands, look } = this.extra;
    if (lands.city > 0 && g.d < 14) {
      // A trodden strip of dust and gravel where the pavement was.
      const strip = smoothstep(4.4, 2.6, g.d - g.halfWidth) * lands.city * (look.city === 'green' ? 0.6 : 0.8);
      out.lerp(this.c2.copy(CITY[look.city][1]).lerp(SNOW[1], this.mix.winter * 0.8), strip);
    }
    const plot = terrain.land.plotAt(g);
    // Between the houses of a kraal the ground is swept and trodden.
    if (plot === 'village' && lands.savanna > 0.5) return out.lerp(this.c2.copy(SAVANNA[look.savanna][2]).lerp(TRODDEN, 0.45), 0.7 * smoothstep(PLOT_FROM - 3, PLOT_FROM + 2, g.d - g.halfWidth));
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
