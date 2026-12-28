import { Color, ShaderChunk, Vector2, Vector3, type Material } from 'three';

/** Values shared by every material in the world; changing one changes them all. */
export const air = {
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
        vec2 to = fract(q) - 0.5 - (vec2(airHash(c + 3.0), airHash(c + 8.0)) - 0.5) * 0.4;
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
 * span: x = 0 always, 1 near version, 2 far version; y = how far this kind is drawn.
 */
export const RISE_HEAD = 'attribute vec2 span; uniform vec2 uSpan;';
export const RISE_BODY = /* glsl */ `
  #ifdef USE_INSTANCING
    float away = distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz, uCar.xz);
    float last = min(span.y, uSpan.y);
    float rise = 1.0 - smoothstep(last * 0.84, last, away);
    float mark = uSpan.x * (0.95 + 0.1 * fract(instanceMatrix[0].x * 7.31));
    if (span.x > 1.5) rise *= away < mark - 4.0 ? 0.0 : mix(0.5, 1.0, smoothstep(mark - 4.0, mark, away));
    else if (span.x > 0.5) rise *= away > mark + 4.0 ? 0.0 : mix(0.8, 1.0, smoothstep(mark + 4.0, mark, away));
    transformed *= rise;
  #endif`;

/** Shadows end softly at the border of the shadow map. */
const SOFT_EDGE = ShaderChunk.lights_fragment_begin.replace(
  /getShadow\( directionalShadowMap\[ i \],([^?:]*?)vDirectionalShadowCoord\[ i \] \)/,
  'mix(1.0, getShadow( directionalShadowMap[ i ],$1vDirectionalShadowCoord[ i ] ), airEdge(vDirectionalShadowCoord[ i ].xy))',
);

const HEAD = /* glsl */ `
varying vec3 vAirView;
uniform vec3 uSunDir;
uniform vec3 uHazeSun;
uniform vec2 uValley;
uniform float uShade;
uniform vec2 uDrift;
uniform vec3 uThrough;
uniform float uTime;
float airEdge(vec2 p) { vec2 e = smoothstep(0.5, 0.41, abs(p - 0.5)); return e.x * e.y; }
float airHash(vec2 p) { p = mod(p, 32.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float airNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(airHash(i), airHash(i + vec2(1, 0)), f.x), mix(airHash(i + vec2(0, 1)), airHash(i + vec2(1, 1)), f.x), f.y);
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
      .replace('#include <common>', `#include <common>\nvarying vec3 vAirView;\nuniform float uTime;\nuniform float uWind;\nuniform vec3 uCar;\nuniform float uEdge;\n${o.vertexHead ?? ''}`)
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
      .replace('#include <lights_fragment_begin>', SOFT_EDGE)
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
