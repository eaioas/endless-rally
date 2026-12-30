import {
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import type { RainName } from '../../core/save';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import { DRY, type Shelter } from './shelter';

const wrap = (value: number, size: number) => ((value % size) + size) % size;

interface Look {
  /** Strokes in a downpour, all around the camera; about a quarter of them is in the picture. */
  strokes: number;
  /** Width of a stroke in metres, and the least one in lines of a picture that is LINES high: distant strokes stay visible. */
  width: number;
  least: number;
  /** Length compared with the usual one. */
  long: number;
  alpha: number;
  /** Metres per second. Slower than real rain: the eye should be able to follow a stroke. */
  fall: number;
  /** How much of the car's speed the drops come towards the camera with: 1 = as in reality, 0 = they always fall straight. */
  rush: number;
  splashes: number;
  tint: Color;
}
const LOOKS: Record<RainName, Look> = {
  toward: { strokes: 9000, width: 0.03, least: 2.3, long: 1.05, alpha: 0.8, fall: 15, rush: 1, splashes: 1.1, tint: new Color(0x9fd6f6) },
  heavy: { strokes: 15000, width: 0.024, least: 1.8, long: 1.7, alpha: 0.72, fall: 22, rush: 0.8, splashes: 1.8, tint: new Color(0xd2ebf8) },
  fine: { strokes: 11000, width: 0.012, least: 1.15, long: 0.75, alpha: 0.62, fall: 12, rush: 0.8, splashes: 0.8, tint: new Color(0xd2ebf8) },
  splashes: { strokes: 0, width: 0.01, least: 1, long: 1, alpha: 0, fall: 15, rush: 0, splashes: 1.9, tint: new Color(0xd2ebf8) },
};
const STROKES = Math.max(...Object.values(LOOKS).map((l) => l.strokes));
/** Strokes look the same with every pixel setting: their width is counted in a picture of this height. */
const LINES = 540;
const SPLASHES = 320;
const ON_CAR = 36;
/** Seconds a splash lives. */
const LIFE = 0.3;
/** The drops fill three boxes around the camera, one inside the other: many close by and still some at the horizon. Width and height in metres. */
const BOXES: [number, number][] = [[24, 15], [56, 34], [130, 76]];
/** The boxes reach further forwards and upwards, where the camera looks. Shares of their size. */
const FORWARD = 0.38;
const UPWARD = 0.2;
/** From this speed on, m/s, the view ahead is kept as clear as it gets. */
const FAST = 22;

/**
 * Drawn rain. The drops hang in the world and wrap around the camera, so a moving car meets them by itself: they come
 * out of the distance and fly past at the edges. A standing car sees them fall straight down. Over the road ahead and
 * over the car they fade away, the faster the more.
 */
export class Rain {
  readonly root = new Group();
  look: RainName = 'toward';
  private readonly shared = { color: { value: new Color() }, time: { value: 0 } };
  private readonly strokes: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly ground: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly body: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly point = new Vector3();
  private readonly turned = new Quaternion();
  /** How far all drops have moved past the camera. */
  private readonly moved = new Vector3();
  private readonly before = new Vector3(NaN);
  /** Velocity of the camera without its shaking. */
  private readonly pace = new Vector3();
  private next = 0;
  private nextOnCar = 0;
  private due = 0;
  private dueOnCar = 0;

  constructor(
    private readonly world: World,
    private readonly shelter: Shelter,
  ) {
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
    // The boxes in turn, so that a light rain has some of each.
    g.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: STROKES * 4 }, () => Math.random()), 4));
    g.setAttribute('ring', new InstancedBufferAttribute(Float32Array.from({ length: STROKES }, (_, i) => i % BOXES.length), 1));
    const mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          ...this.shared,
          ...this.shelter.uniforms,
          box: { value: BOXES.map(([w, h]) => new Vector3(w, h, w)) },
          shift: { value: BOXES.map(() => new Vector3()) },
          middle: { value: BOXES.map(() => new Vector3()) },
          way: { value: new Vector3(0, -1, 0) },
          stretch: { value: 1 },
          width: { value: 0.02 },
          open: { value: new Vector2(1, 1) },
          pixel: { value: 0.002 },
          alpha: { value: 0.7 },
          clear: { value: 0 },
          ahead: { value: new Vector2() },
          car: { value: new Vector2() },
        },
        vertexShader: /* glsl */ `
          uniform vec3 box[3]; uniform vec3 shift[3]; uniform vec3 middle[3];
          uniform vec3 way; uniform float stretch; uniform float width; uniform vec2 open; uniform float pixel; uniform float clear; uniform vec2 ahead; uniform vec2 car;
          attribute vec4 seed; attribute float ring;
          varying vec2 vQ; varying float vA;
          ${DRY}
          void main() {
            int k = int(ring + 0.5);
            vec3 size = box[k];
            vec3 q = mod(seed.xyz * size + shift[k], size) - size * 0.5;
            vec4 head = modelViewMatrix * vec4(q + middle[k], 1.0);
            float far = -head.z;
            vQ = position.xy;
            // Drops leave their box unseen.
            vec3 rim = 0.5 - abs(q) / size;
            vA = smoothstep(0.0, 0.1, min(rim.x, min(rim.y, rim.z))) * smoothstep(1.6, 4.5, far) * mix(1.0, 0.6, smoothstep(15.0, 90.0, far));
            vA *= open_(q + middle[k]);
            float reach = (0.34 + far * 0.02) * (0.75 + 0.5 * seed.w) * stretch;
            vec4 tail = modelViewMatrix * vec4(q + middle[k] - way * reach, 1.0);
            if (vA <= 0.0 || tail.z > -0.5) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }
            vec4 a = projectionMatrix * head;
            vec4 b = projectionMatrix * tail;
            // Measured in halves of the height of the picture.
            vec2 square = vec2(open.x / open.y, 1.0);
            vec2 at = a.xy / a.w;
            vec2 along = (b.xy / b.w - at) * square;
            float seen = length(along);
            along = seen > 0.0001 ? along / seen : vec2(0.0, 1.0);
            float half_ = max(width * 0.5 / (far * open.y), pixel * mix(1.0, 0.66, smoothstep(10.0, 60.0, far)));
            vec4 v = mix(a, b, position.y);
            v.xy += vec2(along.y, -along.x) / square * position.x * half_ * (1.0 - 0.5 * position.y) * v.w;
            gl_Position = v;
            // The road ahead, the car and what lies between them stay free. Close drops give way first.
            vec2 line = (car - ahead) * square;
            vec2 off = (at - ahead) * square;
            float gap = length(off - line * clamp(dot(off, line) / max(dot(line, line), 0.0001), 0.0, 1.0));
            float least = mix(mix(0.3, 0.02, clear), mix(0.6, 0.3, clear), smoothstep(8.0, 45.0, far));
            vA *= mix(least, 1.0, smoothstep(0.1, mix(0.5, 0.8, clear), gap));
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float alpha; varying vec2 vQ; varying float vA;
          void main() {
            // Thick at the front end, thin behind, like a stroke of a brush.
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
   * fall 0..1. roof = how much rock there is over the car. lines = height of the picture in pixels as it is really drawn.
   * position and car belong together: where the car is shown in this frame.
   */
  update(dt: number, camera: PerspectiveCamera, position: Vector3, car: Car, fall: number, roof: number, light: Color, lines: number) {
    this.root.visible = fall > 0.02;
    if (!this.root.visible) return;
    const { shared, strokes, moved, pace, before, point } = this;
    const kind = LOOKS[this.look];
    shared.time.value = (shared.time.value + dt) % 3600;
    // At night the drops must not glow like stars.
    const day = clamp(Math.max(light.r, light.g, light.b) * 1.8, 0, 1);
    shared.color.value.copy(light).lerp(kind.tint, lerp(0.24, 0.74, day));

    // What the camera really did since the last frame. Being put somewhere else is not driving.
    point.subVectors(camera.position, before);
    before.copy(camera.position);
    const went = point.length() < 9;
    if (went) moved.addScaledVector(point, -kind.rush);
    moved.y -= kind.fall * dt;
    if (went && dt > 0) pace.lerp(point.divideScalar(dt), 1 - Math.exp(-9 * dt));
    const speed = pace.length();
    const clear = smoothstep(2, FAST, speed);

    const u = strokes.material.uniforms;
    strokes.position.copy(camera.position);
    const look = point.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const flat = Math.hypot(look.x, look.z) || 1;
    BOXES.forEach(([w, h], i) => {
      const middle = (u.middle.value as Vector3[])[i].set((look.x / flat) * w * FORWARD, h * UPWARD, (look.z / flat) * w * FORWARD);
      // The box moves on, the drops in it stay where they are.
      (u.shift.value as Vector3[])[i].set(wrap(moved.x - middle.x, w), wrap(moved.y - middle.y, h), wrap(moved.z - middle.z, w));
    });
    const way = (u.way.value as Vector3).copy(pace).multiplyScalar(-kind.rush);
    way.y -= kind.fall;
    // Faster drops draw longer strokes.
    u.stretch.value = kind.long * Math.min(2.4, way.length() / kind.fall);
    way.normalize();
    u.width.value = kind.width;
    u.alpha.value = kind.alpha * lerp(0.62, 1, day);
    u.clear.value = clear;
    const high = Math.tan((camera.fov * Math.PI) / 360);
    u.open.value.set(high * camera.aspect, high);
    // With very coarse pixels a stroke is at least one of them wide.
    u.pixel.value = Math.max(kind.least / LINES, 1 / lines);
    strokes.geometry.instanceCount = Math.floor(kind.strokes * clamp(0.3 + fall * 0.7, 0, 1));
    strokes.visible = kind.strokes > 0;
    this.turned.copy(camera.quaternion).invert();
    this.project(point.copy(car.forwardAxis as Vector3).multiplyScalar(48).add(position), camera, high, u.ahead.value);
    this.project(point.copy(position), camera, high, u.car.value);

    this.land(dt, position, car, fall * kind.splashes, roof);
  }

  /** Where a point of the world is in the picture, from -1 to 1. Points behind the camera change nothing. */
  private project(p: Vector3, camera: PerspectiveCamera, high: number, out: Vector2) {
    p.sub(camera.position).applyQuaternion(this.turned);
    if (p.z < -1) out.set(p.x / -p.z / high / camera.aspect, p.y / -p.z / high).clampScalar(-1, 0.6);
  }

  /** New splashes on the ground ahead and on the roof of the car. */
  private land(dt: number, position: Vector3, car: Car, much: number, roof: number) {
    const { road } = this.world.terrain;
    const now = this.shared.time.value;
    const spots = this.ground.geometry.attributes.spot as InstancedBufferAttribute;
    this.due = Math.min(this.due + dt * much * 700, 30);
    const s = this.world.routeAt(position.z);
    while (this.due >= 1) {
      this.due -= 1;
      // Most of them on the road, where they are seen; the others beside it.
      const at = Math.max(4, s - 4 + Math.random() ** 1.5 * 26);
      if (this.world.roof(at) > 0) continue;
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
    this.dueOnCar = Math.min(this.dueOnCar + dt * much * (1 - roof) * 90, 6);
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
