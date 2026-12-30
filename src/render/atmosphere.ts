import { Color, DataTexture, LinearFilter, RGFormat, RepeatWrapping, ShaderChunk, Vector2, Vector3, type Material } from 'three';
import { mulberry32 } from '../core/rng';

/** Random numbers for the shaders, two in every point. Looking them up is much cheaper than working them out, and every graphics card gets the same ones. */
function dice(): DataTexture {
  const side = 32;
  const rng = mulberry32(3207);
  const texture = new DataTexture(Uint8Array.from({ length: side * side * 2 }, () => Math.floor(rng() * 256)), side, side, RGFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Values shared by every material in the world; changing one changes them all. */
export const air = {
  uDice: { value: dice() },
  uTime: { value: 0 },
  uWind: { value: 0.3 },
  uSunDir: { value: new Vector3(0, 1, 0) },
  /** Colour of the haze when looking towards the sun. */
  uHazeSun: { value: new Color(1, 0.9, 0.7) },
  /** Mist in low places: height below which it gathers, and its density. */
  uValley: { value: new Vector2(-6, 0.3) },
  /** Darkness of drifting cloud shadows. */
  uShade: { value: 0.2 },
  /** Moves the cloud shadow pattern; includes the shifted world origin. */
  uDrift: { value: new Vector2() },
  /** Sunlight shining through leaves and grass. */
  uThrough: { value: new Color(1, 0.9, 0.6) },
  /** Sky and sun colours for things that mirror them: car paint and glass. */
  uSkyLow: { value: new Color(0.8, 0.9, 1) },
  uSkyHigh: { value: new Color(0.2, 0.5, 0.8) },
  uGlint: { value: new Color(1, 1, 1) },
  /** Car position in shifted coordinates: grass bends away from it, and distances of detail are measured from it. */
  uCar: { value: new Vector3() },
  /** Where detailed trees take over from simple ones, and where things disappear, metres. */
  uSpan: { value: new Vector2(165, 600) },
  /** How far grass grows, metres, and how many tufts a full patch has. */
  uMeadow: { value: new Vector2(92, 700) },
  /** How far the small things on the ground are shown, metres. */
  uClutter: { value: 78 },
  /** Where the built land ends, metres. Everything near this edge lies lower and rises out of the haze as one drives. */
  uEdge: { value: 580 },
  /** How far ruts, holes and stones on the road are shown. */
  uTrack: { value: 84 },
  /** How hard it rains right now, for the rings on the puddles. */
  uRain: { value: 0 },
};

/** For roads: puddles that lie in the ruts and mirror the sky. wetness = metres to the left of the middle, metres along, how wet. */
export const WET = {
  vertexHead: 'attribute vec3 wetness; varying vec3 vWet;',
  vertexBody: 'vWet = wetness;',
  fragmentHead: 'varying vec3 vWet; uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform float uRain; float wetPool; float wetDamp;',
  fragmentColor: /* glsl */ `
  {
    wetDamp = vWet.z;
    float rut = 1.0 - smoothstep(0.08, 0.7, abs(abs(vWet.x) - 0.95));
    float lay = airNoise(vec2(vWet.y * 0.2, vWet.x * 0.6 + 5.0)) * 0.64 + airNoise(vec2(vWet.y * 0.7, vWet.x * 1.5 + 11.0)) * 0.36;
    float level = lay * 0.9 + rut * 0.17 + wetDamp * 0.15;
    float open = smoothstep(0.3, 0.6, wetDamp);
    wetPool = smoothstep(0.79, 0.815, level) * open;
    // Soaked ground is darker, darkest around the water.
    float rim = smoothstep(0.62, 0.8, level) * open;
    diffuseColor.rgb *= (1.0 - 0.2 * wetDamp) * (1.0 - 0.2 * rim);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.42, 0.46), wetPool);
  }`,
  fragmentBody: /* glsl */ `
  if (wetDamp > 0.05) {
    vec3 wN = vec3(0.0, 1.0, 0.0);
    if (uRain > 0.02 && airDist < 34.0 && wetPool > 0.01) {
      // Rings run over the water, two sizes of them.
      for (int i = 0; i < 2; i++) {
        vec2 q = vWet.xy * (i == 0 ? 2.6 : 4.1) + float(i) * 7.3;
        vec2 c = floor(q);
        float r = airHash(c);
        float t = fract(uTime * (1.1 + r * 0.5) + r * 9.0);
        vec2 to = fract(q) - 0.5 - (airDice(c + 3.0) - 0.5) * 0.4;
        float d = length(to);
        wN.xz += to / max(d, 0.01) * smoothstep(0.09, 0.0, abs(d - t * 0.4)) * (1.0 - t) * 0.5 * min(1.0, uRain * 1.6) * smoothstep(34.0, 18.0, airDist);
      }
    }
    wN = normalize(wN);
    float edgeOn = pow(1.0 - max(dot(-airDir, wN), 0.0), 3.0);
    vec3 up = reflect(airDir, wN);
    vec3 env = mix(uSkyLow, uSkyHigh, smoothstep(0.05, 0.75, up.y) * 0.8) * 0.78;
    outgoingLight = mix(outgoingLight, env, max(wetPool * (0.26 + 0.5 * edgeOn), wetDamp * edgeOn * edgeOn * 0.26));
  }`,
};

/**
 * For the frozen sea. ice: x = how clear it is, y = how much meltwater stands on it, z = whether snow drifts here at all. Patterns repeat after 512 m or a whole
 * part of it, the step in which the world origin moves. Needs uSkyLow and uSkyHigh.
 */
export const ICE = {
  vertexHead: 'attribute vec3 ice; varying vec4 vIce; varying float vDrift;',
  vertexBody: 'vIce = vec4(ice.xy, (modelMatrix * vec4(position, 1.0)).xz); vDrift = ice.z;',
  fragmentHead: /* glsl */ `
  varying vec4 vIce;
  varying float vDrift;
  uniform vec3 uGlint;
  uniform float uWind;
  float iceShine;
  // 0 on a crack between two floes, more inside them.
  float iceSeam(vec2 p) {
    vec2 c = floor(p);
    vec2 f = p - c;
    float a = 8.0;
    float b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y);
      vec2 q = o + airDice(c + o) - f;
      float d = dot(q, q);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }`,
  fragmentColor: /* glsl */ `
  iceShine = 0.0;
  if (vIce.x + vIce.y > 0.01) {
    vec2 q = vIce.zw;
    float away = length(vAirView);
    float lay = airNoise(q / 16.0) * 0.62 + airNoise(q / 5.33333 + 7.0) * 0.38;
    if (vIce.x > 0.01) {
      float clear = smoothstep(lay * 0.8, lay * 0.8 + 0.2, vIce.x);
      // The wind has left the snow in long tongues.
      float tongue = airNoise(vec2((q.x + q.y) / 16.0, (q.y - q.x) / 5.33333)) * 0.66 + airNoise(vec2((q.x + q.y) / 8.0, (q.y - q.x) / 2.0)) * 0.34;
      float snow = smoothstep(0.6, 0.68, tongue);
      float fine = 0.016 + away * 0.0003;
      float crack = smoothstep(fine * 1.7, 0.0, iceSeam(q / 16.0)) / (1.0 + away * 0.004);
      if (away < 90.0) crack = max(crack, smoothstep(fine * 2.2, 0.0, iceSeam(q / 5.33333 + 5.0)) * 0.6 * smoothstep(90.0, 40.0, away));
      vec3 ice = diffuseColor.rgb * (0.72 + 0.5 * airNoise(q / 8.0 + 3.0));
      ice = mix(ice, vec3(0.62, 0.86, 0.9), crack * 0.85);
      ice = mix(ice, vec3(0.8, 0.88, 0.93), snow);
      diffuseColor.rgb = mix(vec3(0.8, 0.88, 0.93), ice, clear);
      iceShine = clear * (1.0 - snow) * (1.0 - 0.6 * crack);
    }
    if (vIce.y > 0.01) {
      float level = airNoise(q / 16.0 + 11.0) * 0.7 + airNoise(q / 5.33333 + 2.0) * 0.3 - (1.0 - 0.4 * vIce.y);
      float pool = smoothstep(0.0, 0.03, level);
      diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.82, smoothstep(-0.07, 0.0, level)), mix(vec3(0.16, 0.6, 0.64), vec3(0.02, 0.28, 0.38), smoothstep(0.02, 0.2, level)), pool);
      iceShine = max(iceShine, pool);
    }
  }
  if (vDrift > 0.01 && uWind > 0.25) {
    // Snow runs over the ice in long snakes, along the wind.
    vec2 run = vec2(vIce.z + vIce.w, vIce.w - vIce.z);
    float snake = airNoise(vec2(run.x / 16.0 - uTime * (0.35 + uWind * 0.9), run.y / 2.0 + airNoise(vec2(run.x / 16.0, uTime * 0.2)) * 2.0)) * (0.45 + 0.55 * airNoise(vec2(run.x / 8.0 - uTime * (0.5 + uWind * 1.4), run.y / 4.0 + 9.0)));
    float drift = smoothstep(0.34, 0.6, snake) * smoothstep(0.25, 0.9, uWind) * vDrift * 0.75;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.96), drift);
    iceShine *= 1.0 - drift;
  }`,
  fragmentBody: /* glsl */ `
  if (iceShine > 0.01) {
    float iceEdge = pow(1.0 - max(-airDir.y, 0.0), 4.0);
    vec3 iceUp = reflect(airDir, normalize(vec3(airNoise(vIce.zw * 0.5) * 0.05 - 0.025, 1.0, airNoise(vIce.zw * 0.5 + 9.0) * 0.05 - 0.025)));
    vec3 iceSky = mix(uSkyLow, uSkyHigh, smoothstep(0.03, 0.6, iceUp.y));
    outgoingLight = mix(outgoingLight, iceSky, iceShine * (0.07 + 0.55 * iceEdge));
    outgoingLight += uGlint * pow(max(dot(iceUp, uSunDir), 0.0), 160.0) * iceShine * 0.8;
  }`,
};

/** Every facet of the ground is a shade lighter or darker than the next one: cut stone rather than cloth. Fades with distance, where the facets change their size. */
export const FACET = {
  vertexHead: 'flat out float vFacet;',
  vertexBody: 'vFacet = fract(sin(float(gl_VertexID % 977) * 12.9898) * 43758.5453) - 0.5;',
  fragmentHead: 'flat in float vFacet;',
  fragmentColor: (strength: number) => `diffuseColor.rgb *= 1.0 + vFacet * ${strength.toFixed(3)} * smoothstep(105.0, 40.0, length(vAirView));`,
};

/**
 * For the street of a town, only where WET is. tar: x = asphalt with what is left of its white line, y = slabs of concrete, each a shade of
 * its own with a dark joint. Lines end where a pixel is wider than they are, so nothing flickers.
 */
export const TAR = {
  vertexHead: 'attribute vec2 tar; varying vec2 vTar;',
  vertexBody: 'vTar = tar;',
  fragmentHead: 'varying vec2 vTar;',
  fragmentColor: /* glsl */ `
  if (vTar.x + vTar.y > 0.01) {
    float px = fwidth(vWet.x) + 0.002;
    float py = fwidth(vWet.y) + 0.002;
    if (vTar.x > 0.01) {
      float worn = airNoise(vec2(vWet.y * 0.5, vWet.x + 40.0)) * 0.65 + airNoise(vec2(vWet.y * 2.0, vWet.x * 5.0)) * 0.35;
      float line = smoothstep(0.075 + px, 0.075, abs(vWet.x)) * min(1.0, 0.16 / px) * step(fract(vWet.y / 8.0), 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.53), line * smoothstep(0.66, 0.52, worn) * 0.75 * smoothstep(0.7, 1.0, vTar.x));
    }
    if (vTar.y > 0.01) {
      vec2 slab = vec2(floor(vWet.y / 5.0), step(0.0, vWet.x));
      float joint = max(smoothstep(0.022 + py, 0.022, abs(fract(vWet.y / 5.0 + 0.5) - 0.5) * 5.0) * min(1.0, 0.045 / py), smoothstep(0.02 + px, 0.02, abs(vWet.x)) * min(1.0, 0.04 / px));
      diffuseColor.rgb *= mix(1.0, (0.9 + 0.2 * airHash(slab)) * (1.0 - 0.45 * joint), smoothstep(0.5, 1.0, vTar.y));
    }
  }`,
};

export interface WeaveOptions {
  /** Moves the vertices in the wind. */
  sway?: 'tree';
  /** Lets sunlight glow through. */
  leaf?: boolean;
  /** Stays visible further away than the ground: clouds, birds. */
  far?: boolean;
  /** No cloud shadows, for things above the clouds or lit from inside. */
  bright?: boolean;
  /** Extra code and uniforms for special materials. */
  key?: string;
  uniforms?: Record<string, { value: unknown }>;
  vertexHead?: string;
  vertexBody?: string;
  fragmentHead?: string;
  /** Runs before lighting, may change diffuseColor. */
  fragmentColor?: string;
  /** Uses the normal as given on both faces, so thin leaves never turn black. */
  upright?: boolean;
  /** Runs after lighting, may change outgoingLight. */
  fragmentBody?: string;
}

/**
 * Things stand up from the ground at the edge of sight instead of appearing at once. Near and far
 * versions of a tree overlap for a few metres: the new one grows inside the old one.
 * span: x = 0 always, 1 near version, 2 far version; y = how far this kind is drawn; z = share of the usual distance of detail.
 */
export const RISE_HEAD = 'attribute vec3 span; uniform vec2 uSpan;';
/** Detail never ends closer than this, metres. */
export const NEAREST = 30;
export const RISE_BODY = /* glsl */ `
  #ifdef USE_INSTANCING
    float away = distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz, uCar.xz);
    float last = min(span.y, uSpan.y);
    float rise = 1.0 - smoothstep(last * 0.84, last, away);
    float mark = max(uSpan.x * span.z, ${NEAREST.toFixed(1)}) * (0.95 + 0.1 * fract(instanceMatrix[0].x * 7.31));
    if (span.x > 1.5) rise *= away < mark - 4.0 ? 0.0 : mix(0.5, 1.0, smoothstep(mark - 4.0, mark, away));
    else if (span.x > 0.5) rise *= away > mark + 4.0 ? 0.0 : mix(0.8, 1.0, smoothstep(mark + 4.0, mark, away));
    transformed *= rise;
  #endif`;

/** Shadows end softly at the border of the shadow map. */
const SOFT_EDGE = ShaderChunk.lights_fragment_begin.replace(
  /getShadow\( directionalShadowMap\[ i \],([^?:]*?)vDirectionalShadowCoord\[ i \] \)/,
  'mix(1.0, getShadow( directionalShadowMap[ i ],$1vDirectionalShadowCoord[ i ] ), airEdge(vDirectionalShadowCoord[ i ].xy))',
);

/** The filter of three.js turns its five looks by random angles, which leaves grain on every edge. Always the same angle gives a clean soft line. */
const CALM_SHADOW = ShaderChunk.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.9');

/**
 * With smooth edges the graphics card asks for the colour in the middle of a pixel even where the triangle covers only its corner. For a road seen
 * along the horizon that is far outside of the triangle, and out came single dark blue dots which blinked. `centroid` stays inside.
 */
const INSIDE = {
  vertex: ShaderChunk.color_pars_vertex.replace('varying', 'centroid varying'),
  fragment: ShaderChunk.color_pars_fragment.replace('varying', 'centroid varying'),
};

const HEAD = /* glsl */ `
centroid varying vec3 vAirView;
uniform vec3 uSunDir;
uniform vec3 uHazeSun;
uniform vec2 uValley;
uniform float uShade;
uniform vec2 uDrift;
uniform vec3 uThrough;
uniform float uTime;
uniform sampler2D uDice;
float airEdge(vec2 p) { vec2 e = smoothstep(0.5, 0.41, abs(p - 0.5)); return e.x * e.y; }
// Two random numbers for whole p, the same again after 32.
vec2 airDice(vec2 p) { return texture2D(uDice, (p + 0.5) / 32.0).rg; }
float airHash(vec2 p) { return airDice(p).r; }
// The graphics card itself blends the four corners.
float airNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  return texture2D(uDice, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0).r;
}
`;

/** Adds the shared air to a standard three.js material: coloured haze, valley mist, cloud shadows, wind. */
export function weave<T extends Material>(material: T, o: WeaveOptions = {}): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air, o.uniforms);
    const sway = `
      vec3 root = vec3(0.0);
      #ifdef USE_INSTANCING
        root = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
      #endif
      float up = max(position.y, 0.0);
      // Whole turns in 512 m, the step in which the world origin moves: the trees never notice it.
      float phase = root.x * 0.1349903 + root.z * 0.1718059;
      float gust = up * up * 0.0032 * (0.35 + uWind * 1.7);
      transformed.x += (sin(uTime * 1.25 + phase) + 0.4 * sin(uTime * 3.1 + phase * 2.0)) * gust;
      transformed.z += cos(uTime * 1.05 + phase * 2.0) * gust;`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\ncentroid varying vec3 vAirView;\nuniform float uTime;\nuniform float uWind;\nuniform vec3 uCar;\nuniform float uEdge;\n${o.vertexHead ?? ''}`)
      .replace('#include <color_pars_vertex>', INSIDE.vertex)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.sway ? sway : ''}\n${o.vertexBody ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${o.far ? '' : `float brink = smoothstep(uEdge * 0.84, uEdge, length(mvPosition.xyz));
        if (brink > 0.0) {
          mvPosition.xyz -= viewMatrix[1].xyz * brink * brink * 70.0;
          gl_Position = projectionMatrix * mvPosition;
        }`}
        vAirView = mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${o.fragmentHead ?? ''}`)
      .replace('#include <color_pars_fragment>', INSIDE.fragment)
      .replace('#include <lights_fragment_begin>', SOFT_EDGE)
      .replace('#include <shadowmap_pars_fragment>', CALM_SHADOW)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.fragmentColor ?? ''}`)
      .replace(
        '#include <normal_fragment_begin>',
        o.upright ? 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;' : '#include <normal_fragment_begin>',
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 airTo = vAirView * mat3(viewMatrix);
        float airDist = length(airTo);
        vec3 airDir = airTo / max(airDist, 0.001);
        vec3 airAt = cameraPosition + airTo;
        float airSun = max(dot(airDir, uSunDir), 0.0);
        ${o.bright ? '' : `float airCloud = airNoise((airAt.xz + uDrift) / 160.0) * 0.7 + airNoise((airAt.xz + uDrift) / 53.333) * 0.3;
        outgoingLight *= 1.0 - uShade * smoothstep(0.46, 0.62, airCloud);`}
        ${o.leaf ? 'outgoingLight += diffuseColor.rgb * uThrough * (0.12 + pow(airSun, 3.0) * 0.9);' : ''}
        ${o.fragmentBody ?? ''}
        #include <opaque_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          ${o.far ? 'float airFog = smoothstep(fogNear * 2.0, fogFar * 2.4, airDist) * 0.8;' : 'float airFog = smoothstep(fogNear, fogFar, airDist); airFog = airFog * (0.55 + 0.45 * airFog);'}
          ${o.far ? '' : `float airLow = clamp((uValley.x - airAt.y) / 15.0, 0.0, 1.0);
          airFog = 1.0 - (1.0 - airFog) * (1.0 - airLow * uValley.y * (1.0 - exp(-airDist * 0.016)));`}
          vec3 airHaze = mix(fogColor, uHazeSun, pow(airSun, 5.0) * 0.8);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, airHaze, airFog);
        #endif`,
      );
  };
  material.customProgramCacheKey = () => `air:${o.sway ?? ''}:${o.leaf ?? ''}:${o.far ?? ''}:${o.bright ?? ''}:${o.key ?? ''}`;
  return material;
}
