import { Color, Vector2, Vector3, type Material } from 'three';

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
  /** Car position in shifted coordinates, for grass that bends away. */
  uCar: { value: new Vector3() },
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

const HEAD = /* glsl */ `
varying vec3 vAirView;
uniform vec3 uSunDir;
uniform vec3 uHazeSun;
uniform vec2 uValley;
uniform float uShade;
uniform vec2 uDrift;
uniform vec3 uThrough;
uniform float uTime;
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
        root = instanceMatrix[3].xyz;
      #endif
      float up = max(position.y, 0.0);
      float phase = root.x * 0.13 + root.z * 0.17;
      float gust = up * up * 0.0032 * (0.35 + uWind * 1.7);
      transformed.x += (sin(uTime * 1.25 + phase) + 0.4 * sin(uTime * 3.1 + phase * 2.0)) * gust;
      transformed.z += cos(uTime * 1.05 + phase * 1.3) * gust;`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAirView;\nuniform float uTime;\nuniform float uWind;\nuniform vec3 uCar;\n${o.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.sway ? sway : ''}\n${o.vertexBody ?? ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAirView = mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${o.fragmentHead ?? ''}`)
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
