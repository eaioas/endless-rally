import { BufferAttribute, BufferGeometry, Color, Group, Points, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import { clamp } from '../../core/rng';
import type { Weather } from '../../world/climate';
import { DRY, type Shelter } from './shelter';

const BOX = new Vector3(34, 18, 34);
const DUST = new Color(0xd9a566);
const WHITE = new Color(1, 1, 1);
const FLAKES = 2200;

/** Snow, and the dust of a storm: a box of flakes that wraps around the camera, moved entirely on the GPU. Rain is in rain.ts. */
export class Precipitation {
  readonly group = new Group();
  private readonly snow: Points<BufferGeometry, ShaderMaterial>;
  private readonly fallen = new Vector3();
  private readonly speed = new Vector3();

  constructor(shelter: Shelter) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from({ length: FLAKES * 3 }, () => Math.random()), 3));
    const uniforms = { ...shelter.uniforms, box: { value: BOX }, shift: { value: new Vector3() }, color: { value: new Color() }, dot: { value: 2 } };
    const vertexShader = /* glsl */ `
      uniform vec3 box; uniform vec3 shift; uniform float dot;
      ${DRY}
      void main() {
        vec3 p = mod(position * box + shift, box) - box * 0.5;
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(dot * 9.0 / -v.z, 1.0, dot * 2.5);
        gl_Position = open_(p) > 0.5 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
      }`;
    const fragmentShader = 'uniform vec3 color; void main() { gl_FragColor = vec4(color, 0.95);\n#include <colorspace_fragment>\n}';
    this.snow = new Points(g, new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.group.add(this.snow);
  }

  update(dt: number, camera: PerspectiveCamera, weather: Weather, winter: number, light: Color, dot: number) {
    this.group.position.copy(camera.position);
    // Dust flies like snow, only sideways and brown.
    const dusty = weather.dust > 0.03;
    this.snow.visible = dusty || (winter > 0.5 && weather.fall > 0.02);
    if (!this.snow.visible) return;
    const { speed } = this;
    if (dusty) speed.set(19, -0.7, 7);
    else speed.set(weather.wind * 9, -2.4 - weather.wind * 2, weather.wind * 3.6);
    this.fallen.addScaledVector(speed, dt);
    const wrap = (value: number, size: number) => ((value % size) + size) % size;
    const u = this.snow.material.uniforms;
    u.shift.value.set(
      wrap(this.fallen.x - camera.position.x, BOX.x),
      wrap(this.fallen.y - camera.position.y, BOX.y),
      wrap(this.fallen.z - camera.position.z, BOX.z),
    );
    if (dusty) u.color.value.copy(light).multiply(DUST).multiplyScalar(1.5);
    else u.color.value.copy(light).lerp(WHITE, 0.45);
    u.dot.value = dot;
    this.snow.geometry.setDrawRange(0, Math.floor(FLAKES * clamp(Math.max(weather.fall, weather.dust), 0, 1)));
  }

  dispose() {
    this.snow.geometry.dispose();
    this.snow.material.dispose();
  }
}
