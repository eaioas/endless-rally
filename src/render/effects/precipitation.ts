import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineSegments,
  Points,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { clamp } from '../../core/rng';
import type { Weather } from '../../world/climate';

const BOX = new Vector3(34, 18, 34);

/** Rain streaks and snowflakes: a box of drops that wraps around the camera, moved entirely on the GPU. */
export class Precipitation {
  readonly group = new Group();
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly snow: Points<BufferGeometry, ShaderMaterial>;
  private readonly fallen = new Vector3();
  private readonly drops = 1500;
  private readonly flakes = 2200;

  constructor() {
    const seeds = (n: number, copies: number) => {
      const p = new Float32Array(n * copies * 3);
      const end = new Float32Array(n * copies);
      for (let i = 0; i < n; i++) {
        const v = [Math.random(), Math.random(), Math.random()];
        for (let c = 0; c < copies; c++) {
          p.set(v, (i * copies + c) * 3);
          end[i * copies + c] = c;
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p, 3));
      g.setAttribute('end', new BufferAttribute(end, 1));
      return g;
    };
    const uniforms = () => ({
      box: { value: BOX },
      shift: { value: new Vector3() },
      streak: { value: new Vector3() },
      color: { value: new Color() },
      alpha: { value: 1 },
      dot: { value: 2 },
    });
    const vertexShader = /* glsl */ `
      uniform vec3 box; uniform vec3 shift; uniform vec3 streak; uniform float dot;
      attribute float end;
      void main() {
        vec3 p = mod(position * box + shift, box) - box * 0.5;
        p += streak * end;
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(dot * 9.0 / -v.z, 1.0, dot * 2.5);
        gl_Position = projectionMatrix * v;
      }`;
    const fragmentShader = 'uniform vec3 color; uniform float alpha; void main() { gl_FragColor = vec4(color, alpha);\n#include <colorspace_fragment>\n}';
    const material = () => new ShaderMaterial({ uniforms: uniforms(), vertexShader, fragmentShader, transparent: true, depthWrite: false });
    this.rain = new LineSegments(seeds(this.drops, 2), material());
    this.snow = new Points(seeds(this.flakes, 1), material());
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    this.group.add(this.rain, this.snow);
  }

  update(dt: number, camera: PerspectiveCamera, cameraSpeed: Vector3, weather: Weather, winter: number, light: Color, dot: number) {
    this.group.position.copy(camera.position);
    const isSnow = winter > 0.5;
    const windX = weather.wind * (isSnow ? 9 : 5);
    const v = isSnow ? new Vector3(windX, -2.4 - weather.wind * 2, windX * 0.4) : new Vector3(windX, -21, windX * 0.4);
    this.fallen.addScaledVector(v, dt);
    const wrap = (value: number, size: number) => ((value % size) + size) % size;
    const target = isSnow ? this.snow : this.rain;
    this.rain.visible = !isSnow && weather.fall > 0.02;
    this.snow.visible = isSnow && weather.fall > 0.02;
    if (!target.visible) return;
    const u = target.material.uniforms;
    u.shift.value.set(
      wrap(this.fallen.x - camera.position.x, BOX.x),
      wrap(this.fallen.y - camera.position.y, BOX.y),
      wrap(this.fallen.z - camera.position.z, BOX.z),
    );
    // Streaks lean against the movement of the camera, which is what makes rain look fast.
    u.streak.value.copy(v).sub(cameraSpeed).multiplyScalar(0.03);
    u.color.value.copy(light).lerp(new Color(1, 1, 1), 0.45);
    u.alpha.value = isSnow ? 0.95 : 0.5;
    u.dot.value = dot;
    const share = clamp(weather.fall, 0, 1);
    target.geometry.setDrawRange(0, Math.floor((isSnow ? this.flakes : this.drops) * share) * (isSnow ? 1 : 2));
  }

  dispose() {
    for (const o of [this.rain, this.snow]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
