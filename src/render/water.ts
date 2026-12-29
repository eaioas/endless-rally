import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial } from 'three';
import { STREAM_HALF, STREAM_REACH, shoreRadius, streamBend, streamLevel, type Ford, type Lake } from '../world/land';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import type { Mood } from './mood';

const look = {
  uLow: { value: new Color() },
  uHigh: { value: new Color() },
  uSun: { value: new Color() },
};

/** Faceted water: reflects the sky, sparkles towards the sun, foams at the edge and freezes in winter. */
export function waterMaterial(): MeshLambertMaterial {
  return weave(new MeshLambertMaterial({ color: 0xffffff }), {
    key: 'water',
    bright: true,
    uniforms: look,
    vertexHead: 'attribute vec2 shore; varying vec2 vShore;',
    vertexBody: 'vShore = shore;',
    fragmentHead: 'varying vec2 vShore; uniform vec3 uLow; uniform vec3 uHigh; uniform vec3 uSun;',
    fragmentBody: /* glsl */ `
      vec2 wp = airAt.xz + uDrift;
      float flow = uTime * 0.55;
      vec2 cell = wp / 1.7;
      vec2 slope = vec2(
        airNoise(cell + vec2(flow, 0.0)) - airNoise(cell + vec2(flow + 0.7, 0.0)),
        airNoise(cell * 1.3 + vec2(0.0, flow)) - airNoise(cell * 1.3 + vec2(0.0, flow + 0.7)));
      float frost = vShore.y;
      vec3 wn = normalize(vec3(slope.x * 0.35, 1.0, slope.y * 0.35) * vec3(1.0 - frost * 0.8, 1.0, 1.0 - frost * 0.8));
      vec3 bounce = reflect(airDir, wn);
      float edgeOn = pow(1.0 - max(dot(-airDir, wn), 0.0), 3.0);
      vec3 sky = mix(uLow, uHigh, clamp(bounce.y * 1.5, 0.0, 1.0));
      vec3 deep = uHigh * vec3(0.16, 0.42, 0.42) + uLow * vec3(0.02, 0.09, 0.09);
      vec3 shallow = uLow * vec3(0.26, 0.5, 0.44);
      vec3 body = mix(deep, shallow, smoothstep(0.45, 1.0, vShore.x));
      vec3 wet = mix(body, sky, 0.22 + 0.72 * edgeOn);
      wet += uSun * step(0.9, pow(max(dot(bounce, uSunDir), 0.0), 60.0) + airNoise(wp * 1.9 + flow) * 0.18) * 1.3;
      wet = mix(wet, uLow, step(0.62, airNoise(wp * 0.9 + flow * 0.6) * 0.35 + vShore.x * 0.52) * 0.7);
      float crack = smoothstep(0.035, 0.0, abs(airNoise(wp / 4.1) - 0.5)) + smoothstep(0.02, 0.0, abs(airNoise(wp / 1.6 + 9.0) - 0.5)) * 0.5;
      vec3 iceCol = mix(uLow * vec3(0.62, 0.8, 0.92), sky, 0.25 + 0.4 * edgeOn) + uLow * crack * 0.22;
      iceCol = mix(iceCol, uLow * vec3(0.95, 0.98, 1.02), smoothstep(0.5, 0.72, airNoise(wp / 7.0)) * 0.8);
      outgoingLight = mix(wet, iceCol, frost);`,
  });
}

/** Lakes and streams around the car. */
export class Water {
  readonly root = new Group();
  private readonly material = waterMaterial();
  private readonly shown = new Map<Lake | Ford, Mesh>();
  private askedAt = Infinity;

  constructor(private readonly world: World) {}

  update(z: number, mood: Mood) {
    look.uLow.value.copy(mood.low);
    look.uHigh.value.copy(mood.high);
    look.uSun.value.copy(mood.sun).multiplyScalar(Math.min(1, mood.sunPower / 2));
    if (Math.abs(z - this.askedAt) < 24) return;
    this.askedAt = z;
    const { land } = this.world.terrain;
    const s = this.world.routeAt(z);
    const wanted = new Set<Lake | Ford>([...land.lakesNear(s, 1300), ...land.fordsNear(s, 900)]);
    for (const [item, mesh] of this.shown) {
      if (wanted.has(item)) continue;
      mesh.geometry.dispose();
      this.root.remove(mesh);
      this.shown.delete(item);
    }
    for (const item of wanted) {
      if (this.shown.has(item)) continue;
      const mesh = 'radius' in item ? this.lake(item) : this.stream(item);
      this.shown.set(item, mesh);
      this.root.add(mesh);
    }
  }

  private frost(z: number): number {
    return this.world.frozen(z) ? 1 : 0;
  }

  private lake(l: Lake): Mesh {
    const rings = [0, 0.45, 0.75, 0.92, 1.0, 1.07];
    const around = 36;
    const pos: number[] = [];
    const shore: number[] = [];
    const index: number[] = [];
    const frost = this.frost(l.z);
    rings.forEach((q, r) => {
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        const R = shoreRadius(l, a) * q;
        pos.push(Math.sin(a) * R, 0, Math.cos(a) * R);
        shore.push(q, frost);
        if (r === 0) continue;
        const n = (r - 1) * around + i;
        const m = (r - 1) * around + ((i + 1) % around);
        index.push(n, n + around, m, m, n + around, m + around);
      }
    });
    return this.mesh(pos, shore, index, l.x, l.level, l.z);
  }

  private stream(f: Ford): Mesh {
    const pos: number[] = [];
    const shore: number[] = [];
    const index: number[] = [];
    const frost = this.frost(f.z);
    const columns = [-1.12, -0.7, 0, 0.7, 1.12];
    const steps = 68;
    for (let i = 0; i <= steps; i++) {
      const t = -STREAM_REACH + (i / steps) * STREAM_REACH * 2;
      const taper = Math.min(1, (STREAM_REACH - Math.abs(t)) / 45);
      const half = STREAM_HALF * (0.35 + 0.65 * taper) * Math.min(1, taper * 6);
      columns.forEach((c, k) => {
        const across = streamBend(f, t) + c * half;
        pos.push(f.dx * t + f.dz * across, streamLevel(f, t) - f.level, f.dz * t - f.dx * across);
        shore.push(Math.abs(c) * 0.9, frost);
        if (i > 0 && k > 0) {
          const n = i * columns.length + k;
          const p = n - columns.length;
          index.push(p - 1, n - 1, p, p, n - 1, n);
        }
      });
    }
    return this.mesh(pos, shore, index, f.x, f.level, f.z);
  }

  private mesh(pos: number[], shore: number[], index: number[], x: number, y: number, z: number): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('shore', new BufferAttribute(new Float32Array(shore), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    // Which way the triangles face depends on the direction of the stream; water is seen from above only.
    if (g.attributes.normal.getY(Math.floor(g.attributes.normal.count / 2)) < 0) {
      g.setIndex([...index].reverse());
      g.computeVertexNormals();
    }
    const mesh = new Mesh(g, this.material);
    mesh.position.set(x, y, z);
    return mesh;
  }

  dispose() {
    for (const m of this.shown.values()) m.geometry.dispose();
    this.material.dispose();
    this.root.removeFromParent();
  }
}
