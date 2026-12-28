import {
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { clamp } from '../../core/rng';
import type { RainName } from '../../core/save';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';

interface Look {
  /** Strokes in a downpour. They fill the picture from the car to the horizon. */
  strokes: number;
  /** Width of a stroke in metres, and the least one in lines of a picture that is LINES high: distant strokes stay visible. */
  width: number;
  least: number;
  /** Length compared with the usual one. */
  long: number;
  alpha: number;
  /** Metres per second. Slower than real rain: the eye should be able to follow a stroke. */
  fall: number;
  /** Lean without any wind. It never depends on the speed of the car. */
  slant: number;
  splashes: number;
  tint: Color;
}
const LOOKS: Record<RainName, Look> = {
  drawn: { strokes: 4400, width: 0.036, least: 2.8, long: 1.15, alpha: 0.88, fall: 17, slant: 0.18, splashes: 1.1, tint: new Color(0x9fd6f6) },
  heavy: { strokes: 7000, width: 0.024, least: 1.9, long: 2, alpha: 0.78, fall: 25, slant: 0.4, splashes: 1.8, tint: new Color(0xd2ebf8) },
  fine: { strokes: 5600, width: 0.012, least: 1.15, long: 0.75, alpha: 0.62, fall: 13, slant: 0.1, splashes: 0.8, tint: new Color(0xd2ebf8) },
  splashes: { strokes: 0, width: 0.01, least: 1, long: 1, alpha: 0, fall: 15, slant: 0, splashes: 1.9, tint: new Color(0xd2ebf8) },
};
const STROKES = Math.max(...Object.values(LOOKS).map((l) => l.strokes));
/** Strokes look the same with every pixel setting: their width is counted in a picture of this height. */
const LINES = 540;
const SPLASHES = 320;
const ON_CAR = 36;
/** Seconds a splash lives. */
const LIFE = 0.3;

/**
 * Drawn rain. The strokes belong to the picture and not to the world: however fast the car goes and wherever it
 * turns, they always fall the same way. Still every stroke has a distance, so hills and trees stand in front of it.
 */
export class Rain {
  readonly root = new Group();
  look: RainName = 'drawn';
  private readonly shared = { color: { value: new Color() }, time: { value: 0 } };
  private readonly strokes: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly ground: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly body: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly point = new Vector3();
  /** Where the camera looks. */
  private yaw = 0;
  private next = 0;
  private nextOnCar = 0;
  private due = 0;
  private dueOnCar = 0;

  constructor(private readonly world: World) {
    this.strokes = this.makeStrokes();
    this.ground = this.splashes(SPLASHES);
    this.body = this.splashes(ON_CAR);
    this.root.add(this.strokes, this.ground, this.body);
    this.root.visible = false;
  }

  private makeStrokes(): Mesh<InstancedBufferGeometry, ShaderMaterial> {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(STROKES * 4);
    for (let i = 0; i < STROKES; i++) {
      // Three depths in turn, so that a light rain has some of each.
      const near = i % 5;
      const [from, to] = near < 2 ? [3.4, 11] : near < 4 ? [11, 30] : [30, 95];
      seed.set([Math.random(), Math.random(), from + (to - from) * Math.random(), Math.random()], i * 4);
    }
    g.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    const mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { ...this.shared, pan: { value: 0 }, fallen: { value: 0 }, stretch: { value: 1 }, width: { value: 0.02 }, slant: { value: 0.2 }, open: { value: new Vector2(1, 1) }, pixel: { value: 0.002 }, alpha: { value: 0.7 }, focus: { value: new Vector2() } },
        vertexShader: /* glsl */ `
          uniform float fallen; uniform float pan; uniform float stretch; uniform float width; uniform float slant; uniform vec2 open; uniform float pixel; uniform vec2 focus;
          attribute vec4 seed;
          varying vec2 vQ; varying float vA;
          void main() {
            float far = seed.z;
            // Sideways a stroke has a direction and not a place: when the car turns, it pans with the hills behind it.
            float wide = open.x * 1.25 + 0.35;
            float side = (fract(seed.x + pan) - 0.5) * 2.0 * wide;
            // Tall enough for the widest lens. It must not follow the lens, or all strokes would jump with it.
            float tall = 2.05 * far + 4.0;
            float y = tall * (0.5 - fract(seed.y + fallen * (0.9 + 0.2 * seed.w) / tall));
            float reach = (0.34 + far * 0.021) * (0.75 + 0.5 * seed.w) * stretch;
            // Upright world, turned with the camera: x to the right, z towards the viewer.
            vec3 at = vec3(side * far + slant * y, y, -far);
            vec3 along = normalize(vec3(slant, 1.0, 0.0));
            float w = max(width, pixel * far * mix(1.0, 0.68, smoothstep(12.0, 70.0, far))) * 0.5;
            at += along * position.y * reach + vec3(along.y, -along.x, 0.0) * position.x * w * (1.0 - 0.5 * position.y);
            vec4 v = modelViewMatrix * vec4(at, 1.0);
            gl_Position = projectionMatrix * v;
            vQ = position.xy;
            vA = mix(1.0, 0.55, smoothstep(12.0, 80.0, far)) * smoothstep(3.0, 5.5, far);
            // Close strokes give way to the road ahead, those behind them stay: there is no hole in the rain.
            vec2 off = (gl_Position.xy / gl_Position.w - focus) * vec2(open.x / open.y, 1.0);
            vA *= mix(mix(0.22, 0.55, smoothstep(6.0, 24.0, far)), 1.0, smoothstep(0.12, 0.6, length(off * vec2(1.0, 0.8))));
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float alpha; varying vec2 vQ; varying float vA;
          void main() {
            // Thick at the lower end, thin above, like a stroke of a brush.
            float o = vA * alpha * smoothstep(1.0, 0.45, vQ.y);
            if (o < 0.01) discard;
            gl_FragColor = vec4(color, o);
            #include <colorspace_fragment>
          }`,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return mesh;
  }

  /** Each is a ring that widens on the ground and a little crown standing in it. */
  private splashes(count: number): Mesh<InstancedBufferGeometry, ShaderMaterial> {
    const g = new InstancedBufferGeometry();
    // z = 0 the ring lying flat, 1 the crown facing the camera.
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, 0, 1, 1, 0, 1, 1, 1, 1, -1, 1, 1]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    g.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(count * 4).fill(-9), 4));
    const mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { ...this.shared, size: { value: 1 }, alpha: { value: 0.55 } },
        vertexShader: /* glsl */ `
          attribute vec4 spot; uniform float time; uniform float size;
          varying vec2 vQ; varying float vT; varying float vCrown; varying float vA;
          void main() {
            vT = (time - spot.w) / ${LIFE.toFixed(2)};
            vCrown = position.z;
            vQ = position.xy;
            vec4 v = modelViewMatrix * vec4(spot.xyz, 1.0);
            float far = -v.z;
            float s = size * (0.8 + 0.5 * fract(spot.x * 3.7 + spot.z));
            if (position.z < 0.5) v = modelViewMatrix * vec4(spot.xyz + vec3(position.x, 0.0, position.y) * 0.085 * s, 1.0);
            else v.xy += vec2(position.x * 0.045, position.y * 0.1) * s;
            vA = step(0.0, vT) * step(vT, 1.0) * smoothstep(30.0, 14.0, far) * smoothstep(2.2, 5.0, far);
            gl_Position = vA > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float alpha;
          varying vec2 vQ; varying float vT; varying float vCrown; varying float vA;
          void main() {
            float o;
            if (vCrown < 0.5) o = smoothstep(0.24, 0.05, abs(length(vQ) - 0.2 - vT * 0.75)) * (1.0 - vT) * 0.8;
            else {
              // Three drops jump out and fall back.
              float up = 4.0 * vT * (1.0 - vT);
              float spread = 0.2 + vT * 0.75;
              float d = min(length((vQ - vec2(0.0, up)) * vec2(1.0, 1.3)), min(length((vQ - vec2(spread, up * 0.62)) * vec2(1.0, 1.3)), length((vQ - vec2(-spread, up * 0.7)) * vec2(1.0, 1.3))));
              o = smoothstep(0.3, 0.12, d) * (1.0 - vT * vT);
            }
            o *= vA * alpha;
            if (o < 0.02) discard;
            gl_FragColor = vec4(color, o);
            #include <colorspace_fragment>
          }`,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  /**
   * fall and wind 0..1. lines = height of the picture in pixels as it is really drawn.
   * position and car belong together: where the car is shown in this frame.
   */
  update(dt: number, camera: PerspectiveCamera, position: Vector3, car: Car, fall: number, wind: number, light: Color, lines: number) {
    this.root.visible = fall > 0.02;
    if (!this.root.visible) return;
    const { shared, strokes } = this;
    const kind = LOOKS[this.look];
    shared.time.value = (shared.time.value + dt) % 3600;
    shared.color.value.copy(light).lerp(kind.tint, 0.74);

    const look = this.point.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const turn = Math.atan2(look.x, look.z) - this.yaw;
    const step = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.yaw += step;
    strokes.position.copy(camera.position);
    // The frame of the strokes looks along -z.
    strokes.rotation.y = this.yaw + Math.PI;
    const u = strokes.material.uniforms;
    u.slant.value = kind.slant + wind * 0.26;
    u.fallen.value = (u.fallen.value + dt * kind.fall) % 60000;
    u.stretch.value = kind.long;
    u.width.value = kind.width;
    u.alpha.value = kind.alpha;
    const high = Math.tan((camera.fov * Math.PI) / 360);
    u.open.value.set(high * camera.aspect, high);
    // Turning left moves everything to the right, by the same angle as the hills.
    u.pan.value = (((u.pan.value + step / (high * camera.aspect * 2.5 + 0.7)) % 1) + 1) % 1;
    // With very coarse pixels a stroke is at least one of them wide.
    u.pixel.value = 2 * high * Math.max(kind.least / LINES, 1 / lines);
    strokes.geometry.instanceCount = Math.floor(kind.strokes * clamp(0.3 + fall * 0.7, 0, 1));
    strokes.visible = kind.strokes > 0;
    // Where the road goes, seen in the picture.
    const p = this.point.copy(car.forwardAxis as Vector3).multiplyScalar(48).add(position).sub(camera.position);
    p.applyQuaternion(camera.quaternion.clone().invert());
    if (p.z < -1) u.focus.value.set((p.x / -p.z / high) / camera.aspect, p.y / -p.z / high).clampScalar(-0.7, 0.5);

    this.land(dt, position, car, fall * kind.splashes);
  }

  /** New splashes on the ground ahead and on the roof of the car. */
  private land(dt: number, position: Vector3, car: Car, much: number) {
    const { road } = this.world.terrain;
    const now = this.shared.time.value;
    const spots = this.ground.geometry.attributes.spot as InstancedBufferAttribute;
    this.due = Math.min(this.due + dt * much * 700, 30);
    const s = this.world.routeAt(position.z);
    while (this.due >= 1) {
      this.due -= 1;
      // Most of them on the road, where they are seen; the others beside it.
      const at = Math.max(4, s - 4 + Math.random() ** 1.5 * 26);
      const hw = road.at(road.halfWidth, at);
      const u = Math.random() < 0.8 ? (Math.random() * 2 - 1) * hw : (Math.random() < 0.5 ? 1 : -1) * (hw + Math.random() * 4);
      const h = road.at(road.heading, at);
      const x = road.at(road.x, at) + Math.cos(h) * u;
      const z = road.at(road.z, at) - Math.sin(h) * u;
      this.place(spots, this.next, x, this.world.height(x, z) + 0.02, z, now);
      this.next = (this.next + 1) % SPLASHES;
    }
    spots.needsUpdate = true;
    // Relative to a point near the car, to stay precise far from the start.
    this.ground.position.copy(this.anchor);
    this.ground.material.uniforms.size.value = 1;

    const own = this.body.geometry.attributes.spot as InstancedBufferAttribute;
    this.dueOnCar = Math.min(this.dueOnCar + dt * much * 90, 6);
    const { bodyRoof, bodyHalf } = car.config;
    while (this.dueOnCar >= 1) {
      this.dueOnCar -= 1;
      own.setXYZW(this.nextOnCar, (Math.random() * 2 - 1) * bodyHalf * 0.66, bodyRoof - 0.03, -1 + Math.random() * 1.35, now);
      this.nextOnCar = (this.nextOnCar + 1) % ON_CAR;
    }
    own.needsUpdate = true;
    this.body.position.copy(position);
    this.body.quaternion.copy(car.rotation);
    this.body.material.uniforms.size.value = 0.6;
  }

  /** Splashes are counted from here; moves in big steps, and those already there move with it. */
  private readonly anchor = new Vector3();
  private place(spots: InstancedBufferAttribute, i: number, x: number, y: number, z: number, now: number) {
    const { anchor } = this;
    if (Math.abs(x - anchor.x) + Math.abs(z - anchor.z) > 300) {
      const [ax, az] = [Math.round(x / 64) * 64, Math.round(z / 64) * 64];
      for (let k = 0; k < SPLASHES; k++) spots.setXYZ(k, spots.getX(k) + anchor.x - ax, spots.getY(k), spots.getZ(k) + anchor.z - az);
      anchor.set(ax, 0, az);
    }
    spots.setXYZW(i, x - anchor.x, y, z - anchor.z, now);
  }

  dispose() {
    for (const m of [this.strokes, this.ground, this.body]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
