import {
  BackSide,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  SRGBColorSpace,
  SpotLight,
  Vector3,
  Vector4,
  type BufferGeometry,
} from 'three';
import { clamp, lerp } from '../core/rng';
import type { Car } from '../physics/car';
import { carById } from '../physics/cars';
import { air, weave } from './atmosphere';
import { designOf, glassOf, lightsOf, shellOf, shiftOf, trimOf } from './carBodies';
import { BACK, CAKE, CELL, CarDirt, DIRT, FLOOR, LEFT, dirtShape } from './carDirt';
import { paintSheet, type Livery } from './carPaint';
import { WHEEL_Y, block, join, tube, wheelGeometry, wheelOf } from './carShell';
import { furnish } from './cars/cabin';
import { Cockpit } from './cars/cockpit';

/** Lacquer and glass: mirrors the sky, more so at a flat angle and on dark glass, until dirt dulls it. */
const GLOSS_HEAD = `
varying vec3 vBody; varying vec3 vBodyN; uniform float uShine;
uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform vec3 uGlint; float grimeMask;`;
const GRIME_HEAD = `${GLOSS_HEAD}
uniform sampler2D uDirtMap;
vec4 dirtPick(vec2 p, vec2 from, vec2 size) { return texture2D(uDirtMap, (from + clamp(p / ${CELL.toFixed(3)}, vec2(0.5), size - 0.5)) / vec2(${DIRT.w.toFixed(1)}, ${DIRT.h.toFixed(1)})); }`;
/** The sheet of dirt from three sides, see carDirt.ts. A thin layer tints the paint, a thick one covers it with a clean edge. */
const GRIME = `
{
  vec3 share = abs(vBodyN);
  if (vBodyN.y < -0.3) share = vec3(share.x + share.y, 0.0, share.z);
  share = pow(share, vec3(5.0));
  share /= share.x + share.y + share.z + 0.0001;
  vec3 at = vBody - vec3(${(-LEFT).toFixed(3)}, ${FLOOR.toFixed(3)}, ${BACK.toFixed(3)});
  vec4 flank = dirtPick(at.zy, vec2(0.0, vBody.x > 0.0 ? 0.0 : ${DIRT.right.toFixed(1)}), vec2(160.0, 54.0));
  vec4 above = dirtPick(at.zx, vec2(0.0, ${DIRT.top.toFixed(1)}), vec2(160.0, 70.0));
  vec4 ends = dirtPick(at.xy, vec2(vBodyN.z < 0.0 ? 0.0 : ${DIRT.nose.toFixed(1)}, ${DIRT.ends.toFixed(1)}), vec2(70.0, 54.0));
  float thick = dot(vec3(flank.a, above.a, ends.a), share);
  vec3 parts = vec3(flank.a, above.a, ends.a) * share + 0.0001;
  vec3 dirt = (flank.rgb * parts.x + above.rgb * parts.y + ends.rgb * parts.z) / (parts.x + parts.y + parts.z);
  dirt *= dirt;
  float cake = smoothstep(${(CAKE - 0.05).toFixed(2)}, ${(CAKE + 0.05).toFixed(2)}, thick);
  // The rim of a clod lies in its own shade.
  dirt *= mix(1.0, mix(0.74, 1.0, smoothstep(${(CAKE + 0.02).toFixed(2)}, ${(CAKE + 0.24).toFixed(2)}, thick)), cake);
  grimeMask = max(smoothstep(0.01, 0.46, thick) * 0.6, cake * 0.97);
  diffuseColor.rgb = mix(diffuseColor.rgb, dirt, grimeMask);
}`;
/** Wheels turn, so their dirt lies in rings and patches of its own: most on the tyre, less on the rim. film: colour and amount. */
const WHEEL_HEAD = `${GLOSS_HEAD}
uniform vec4 uFilm; uniform float uWheel; uniform float uRound;`;
const WHEEL_GRIME = `
{
  float out1 = length(vBody.yz) / uRound;
  float round1 = atan(vBody.z, vBody.y) * 2.546479;
  float patch1 = airNoise(vec2(round1 + 16.0, out1 * 3.0 + uWheel * 5.0)) * 0.7 + airNoise(vec2(round1 * 2.0 + 7.0, out1 * 7.0 + uWheel * 3.0)) * 0.3;
  float cake = smoothstep(0.0, 0.05, uFilm.a * (out1 > 0.68 ? 0.95 : 0.72) - 0.18 - patch1 * 0.8);
  grimeMask = max(uFilm.a * (out1 > 0.68 ? 0.62 : 0.4), cake * 0.95);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFilm.rgb * mix(1.0, 0.86, cake), grimeMask);
}`;
/** The back of the shell, seen through its windows: bare trim instead of paint. */
const LINING = `
if (!gl_FrontFacing) { diffuseColor.rgb = vec3(0.06, 0.066, 0.072); grimeMask = 1.0; }`;
/** Panes are the holes of the paint sheet. uPane = tint and how much of the inside it hides. */
const PANE_HEAD = `${GRIME_HEAD}
uniform vec4 uPane; uniform vec4 uFilm;`;
/** The strip against the sun along the top of the windscreen: uFilm = its colour and lower edge. */
const FILM = `float film = vBodyN.z > 0.2 && vBodyN.y > 0.2 && vBody.y > uFilm.a ? 1.0 : 0.0;`;
const PANE = `
if (diffuseColor.a > 0.5) discard;
${FILM}
diffuseColor = mix(uPane, vec4(uFilm.rgb, 0.94), film);
float pane = diffuseColor.a;
${GRIME}
pane = mix(pane, 1.0, grimeMask * 0.94);`;
const PANE_GLOSS = `
{
  vec3 wN = normalize(normal * mat3(viewMatrix));
  vec3 wR = reflect(airDir, wN);
  float rim = pow(1.0 - max(dot(-airDir, wN), 0.0), 3.0);
  vec3 below = uSkyLow * vec3(0.2, 0.15, 0.1);
  vec3 env = wR.y > 0.0 ? mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.7, wR.y)) : mix(uSkyLow, below, smoothstep(0.0, -0.12, wR.y));
  float k = clamp((0.1 + 0.62 * rim) * uShine, 0.0, 0.85) * (1.0 - grimeMask);
  float whole = 1.0 - (1.0 - pane) * (1.0 - k);
  outgoingLight = (outgoingLight * pane * (1.0 - k) + env * k + uGlint * pow(max(dot(wR, uSunDir), 0.0), 90.0) * uShine) / whole;
  diffuseColor.a = whole;
}`;
/**
 * The same panes from the driver's seat, without tint or shine: only dirt, and on the windscreen drops until a blade has taken them.
 * uFoot = height and place of the foot of the screen, and its slope up and back. uWipe = where in their swing the blades are, 0..1, negative = at rest.
 */
const INNER_HEAD = `${GRIME_HEAD}
uniform vec4 uFoot; uniform float uWipe; uniform float uBlade; uniform float uWet; uniform vec4 uFilm;`;
const WIPE_UP = 0.36;
const SWING = 1.15;
const PIVOTS = [0.3, -0.24];
const INNER = `
if (diffuseColor.a > 0.5) discard;
${FILM}
diffuseColor.rgb = uFilm.rgb;
${GRIME}
diffuseColor.a = max(grimeMask * 0.92, film * 0.45);
if (uWet > 0.02 && vBodyN.z * uFoot.z > 0.1 && vBodyN.y > 0.2) {
  vec2 q = vec2(vBody.x, (vBody.y - uFoot.x) / uFoot.z);
  vec2 cell = floor(q / 0.034);
  vec2 dice = airDice(cell);
  vec2 off = q - (cell + 0.3 + 0.4 * dice.yx) * 0.034;
  float since = 3.0;
  for (int i = 0; i < 2; i++) {
    vec2 arm = vec2((i == 0 ? ${PIVOTS[0].toFixed(2)} : ${PIVOTS[1].toFixed(2)}) - q.x / uBlade, q.y / uBlade);
    float turn = (atan(arm.y, arm.x) - 0.12) / 2.63;
    if (uWipe >= 0.0 && dot(arm, arm) < 0.31 && turn > 0.0 && turn < 1.0) since = min(since, min(fract(uWipe - turn * ${WIPE_UP}), fract(uWipe - ${(WIPE_UP * 2).toFixed(2)} + turn * ${WIPE_UP})) * ${SWING});
  }
  float r = (0.0035 + 0.0075 * dice.x * dice.x) * smoothstep(0.0, 0.5, since - dice.y * 1.4);
  if (dice.x < uWet * 0.75 + 0.12 && dot(off, off) < r * r) {
    diffuseColor.rgb = mix(uSkyLow * 0.35, uSkyHigh, smoothstep(0.4, -0.7, off.y / r));
    diffuseColor.a = max(diffuseColor.a, 0.42);
  }
}`;
const ROOM = 'grimeMask = 0.0;';
const GLOSS = `
{
  vec3 wN = normalize(normal * mat3(viewMatrix));
  vec3 wR = reflect(airDir, wN);
  float dark = 1.0 - smoothstep(0.02, 0.2, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
  float shine = uShine * mix(0.55, 1.35, dark) * (1.0 - grimeMask);
  float rim = pow(1.0 - max(dot(-airDir, wN), 0.0), 3.0);
  vec3 below = uSkyLow * vec3(0.2, 0.15, 0.1);
  vec3 env = wR.y > 0.0 ? mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.7, wR.y)) : mix(uSkyLow, below, smoothstep(0.0, -0.12, wR.y));
  outgoingLight = mix(outgoingLight, env, clamp((0.07 + 0.55 * rim) * shine, 0.0, 0.85));
  outgoingLight += uGlint * pow(max(dot(wR, uSunDir), 0.0), 90.0) * shine * 1.4;
}`;

export class CarModel {
  readonly root = new Group();
  /** Tip of the exhaust pipe in car space. */
  readonly exhaust = new Vector3();
  private readonly wheels: Group[] = [];
  private readonly rolling: Mesh[] = [];
  private readonly body: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly trim: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly rubber: MeshLambertMaterial[];
  private readonly brakeLights: MeshLambertMaterial;
  /** A ghost stays clean. */
  readonly dirt: CarDirt | null;
  private readonly dirtMap: DataTexture | null;
  private readonly films = [0, 1, 2, 3].map(() => ({ value: new Vector4() }));
  private sincePrint = 1;
  /** Wide and weak, and it hardly fades with distance: a strong one burned a glowing spot into the road before the car. */
  private readonly beam = new SpotLight(0xffefcf, 0, 130, 0.95, 1, 0.4);
  private readonly glow: Mesh[] = [];
  private readonly stops: Mesh;
  /** Seats, crew and panes; a ghost has none of them. */
  private room: Mesh<BufferGeometry, MeshLambertMaterial> | null = null;
  private driver: Mesh<BufferGeometry, MeshLambertMaterial> | null = null;
  private panes: Mesh<BufferGeometry, MeshLambertMaterial> | null = null;
  private inner: Mesh<BufferGeometry, MeshLambertMaterial> | null = null;
  private cockpit: Cockpit | null = null;
  private readonly blades: Mesh[] = [];
  private readonly pane = { value: new Vector4(0.012, 0.02, 0.027, 0.5) };
  private readonly foot = { value: new Vector4() };
  private readonly film = { value: new Vector4() };
  private readonly wipe = { value: -1 };
  /** Size of the blades: a narrow screen has short ones. */
  private readonly blade = { value: 1 };
  private readonly tone = new Color();
  private inside = false;
  private plain = false;
  private dark = 0;
  /** Where the driver's eyes are, in car space. */
  readonly eye = new Vector3(0.34, 0.6, -0.3);
  /** And the camera over the bonnet. */
  readonly bonnet = new Vector3(0, 0.86, 0.62);
  private readonly turns: number[] = [];

  /** A ghost is see-through, casts no shadow and has no working lights. */
  constructor(
    readonly id: string,
    livery: Livery,
    private readonly ghost = false,
  ) {
    const { config } = carById(id);
    const design = designOf(id);
    const mid = shiftOf(id);
    this.exhaust.set(design.exhaust[0], design.exhaust[1], design.exhaust[2] + mid);

    this.dirt = ghost ? null : new CarDirt(dirtShape(id));
    this.dirtMap = this.dirt && new DataTexture(this.dirt.data, DIRT.w, DIRT.h);
    if (this.dirtMap) this.dirtMap.magFilter = this.dirtMap.minFilter = LinearFilter;
    this.body = new Mesh(shellOf(id), this.gloss(1, 'paint'));
    this.trim = new Mesh(trimOf(id, livery), this.gloss(0.7, 'trim'));
    this.rubber = this.films.map((_, i) => this.gloss(0.45, 'wheel', i));
    this.drawPaint(livery);
    this.root.add(this.body, this.trim);
    if (this.hollow) this.furnish(mid);

    this.brakeLights = new MeshLambertMaterial({
      color: 0xb01f18,
      emissive: 0xff2a14,
      emissiveIntensity: 0,
      transparent: ghost,
      opacity: ghost ? 0.4 : 1,
    });
    const lights = lightsOf(id);
    // By day only the glass is seen; this lies over it while it shines.
    this.stops = new Mesh(join(lights.stop).translate(0, 0, mid), this.brakeLights);
    this.root.add(this.stops);

    const wheel = wheelGeometry(design.rim.kind, livery.rim ?? design.rim.color, wheelOf(design.plan));
    for (let i = 0; i < 4; i++) {
      const steer = new Group();
      const mesh = new Mesh(wheel, this.rubber[i]);
      steer.add(mesh);
      this.root.add(steer);
      this.wheels.push(steer);
      this.rolling.push(mesh);
      // A resting pose for the ghost, whose wheels are not simulated.
      steer.position.set(i % 2 ? -config.halfTrack : config.halfTrack, WHEEL_Y, i < 2 ? config.frontAxle : -config.rearAxle);
    }
    for (const m of [this.body, this.trim, ...this.rolling]) {
      m.castShadow = !ghost;
      m.receiveShadow = !ghost;
    }
    if (ghost) return;

    // Higher than the real lamps: from bumper height the light only grazes the road and vanishes.
    this.beam.position.set(0, 2.7, 2.1);
    this.beam.target.position.set(0, -0.2, 23);
    this.root.add(this.beam, this.beam.target);
    const lit = new MeshBasicMaterial({ color: 0xfff1bd });
    const glow = new Mesh(join(lights.glow).translate(0, 0, mid), lit);
    glow.visible = false;
    this.glow.push(glow);
    this.root.add(glow);
  }

  /** One can look into this car. */
  private get hollow(): boolean {
    return !this.ghost;
  }

  private gloss(shine: number, part: 'paint' | 'trim' | 'wheel' | 'room' | 'pane' | 'inner', wheel = 0): MeshLambertMaterial {
    const { ghost } = this;
    const uShine = { value: ghost ? 0 : shine };
    const glass = part === 'pane' || part === 'inner';
    const open = part === 'paint' && this.hollow;
    const m = new MeshLambertMaterial({ vertexColors: part !== 'paint' && !glass, transparent: ghost || glass, opacity: ghost ? 0.38 : 1, depthWrite: !ghost && !glass });
    m.side = open ? DoubleSide : part === 'inner' ? BackSide : FrontSide;
    if (open) {
      m.alphaTest = 0.5;
      // As for any closed body: with both sides in the shadow map the paint would shade itself.
      m.shadowSide = BackSide;
    }
    const dirty = { uShine, uDirtMap: { value: this.dirtMap } };
    return weave(m, {
      key: open ? 'shell' : part,
      uniforms:
        part === 'wheel' ? { uShine, uFilm: this.films[wheel], uWheel: { value: wheel }, uRound: { value: wheelOf(designOf(this.id).plan).r } }
        : part === 'pane' ? { ...dirty, uPane: this.pane, uFilm: this.film }
        : part === 'inner' ? { ...dirty, uFoot: this.foot, uWipe: this.wipe, uBlade: this.blade, uWet: air.uRain, uFilm: this.film }
        : dirty,
      vertexHead: 'varying vec3 vBody; varying vec3 vBodyN;',
      vertexBody: 'vBody = position; vBodyN = normal;',
      fragmentHead: part === 'wheel' ? WHEEL_HEAD : part === 'pane' ? PANE_HEAD : part === 'inner' ? INNER_HEAD : GRIME_HEAD,
      fragmentColor: part === 'wheel' ? WHEEL_GRIME : part === 'pane' ? PANE : part === 'inner' ? INNER : part === 'room' ? ROOM : open ? GRIME + LINING : GRIME,
      fragmentBody: part === 'pane' ? PANE_GLOSS : part === 'inner' ? '' : GLOSS,
    });
  }

  private furnish(mid: number) {
    const { plan, cabin, hood } = designOf(this.id);
    const { room, driver } = furnish(plan, cabin);
    const stuff = this.gloss(0.16, 'room');
    this.room = new Mesh(room.translate(0, 0, mid), stuff);
    this.driver = new Mesh(driver.translate(0, 0, mid), stuff);
    this.panes = new Mesh(glassOf(this.id), this.gloss(1, 'pane'));
    this.panes.material.map = this.body.material.map;
    this.room.receiveShadow = this.driver.receiveShadow = true;
    this.root.add(this.room, this.driver, this.panes);
    this.eye.set(cabin.side * cabin.apart, cabin.eye[0], cabin.eye[1] + mid);
    if (hood) this.bonnet.set(0, hood[0], hood[1] + mid);

    // Two blades lie at the foot of the windscreen, in its plane.
    const { cab } = plan;
    const [z0, z1] = [cab.front - 0.05, cab.roofFront + 0.06];
    const [y0, y1] = [cab.roof(z0), cab.roof(z1)];
    const long = Math.hypot(z1 - z0, y1 - y0);
    const [up, back] = [(y1 - y0) / long, (z1 - z0) / long];
    this.foot.value.set(y0, z0 + mid, up, back);
    this.film.value.w = lerp(cab.roof(cab.front), cab.roof(cab.roofFront), 0.84);
    const blade = join([tube([0, 0, 0], [0.3, 0, 0], 0.007, '#101316', 5), block(0.42, 0.014, 0.012, 0.36, 0, 0, '#0b0d0f', 0.004)]);
    const lie = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, up, back), new Vector3(0, back, -up)));
    const wide = cab.low(cab.front);
    this.blade.value = wide < 0.63 ? wide / 0.81 : 1;
    for (const x of PIVOTS) {
      const holder = new Group();
      const mesh = new Mesh(blade, stuff);
      holder.quaternion.copy(lie);
      holder.scale.setScalar(this.blade.value);
      holder.position.set(x * this.blade.value, y0 - back * 0.03, z0 + mid + up * 0.03);
      holder.add(mesh);
      this.blades.push(mesh);
      this.root.add(holder);
    }
  }

  /** The camera takes the driver's seat, or leaves it. */
  sit(inside: boolean) {
    const cabin = designOf(this.id).cabin;
    if (inside === this.inside || !this.room) return;
    this.inside = inside;
    if (inside && !this.cockpit) {
      this.cockpit = new Cockpit(cabin, this.room.material);
      this.cockpit.root.position.z = shiftOf(this.id);
      this.inner = new Mesh(this.panes!.geometry, this.gloss(0, 'inner'));
      this.inner.material.map = this.body.material.map;
      this.inner.renderOrder = 6;
      this.root.add(this.cockpit.root, this.inner);
    }
    this.show();
  }

  /** On a weak device nobody looks through the glass from outside: it is dark. */
  simplify(plain: boolean) {
    this.plain = plain;
    this.show();
  }

  private show() {
    const { inside, plain } = this;
    if (!this.room || !this.driver || !this.panes) return;
    this.room.visible = inside || !plain;
    this.driver.visible = !inside && !plain;
    this.pane.value.w = plain ? 1 : 0.5;
    if (this.cockpit) this.cockpit.root.visible = inside;
    if (this.inner) this.inner.visible = inside;
  }

  private drawPaint(livery: Livery) {
    const { plan, art } = designOf(this.id);
    const { r, g, b } = this.tone.set(livery.second);
    Object.assign(this.film.value, { x: r, y: g, z: b });
    this.body.material.map?.dispose();
    const map = new CanvasTexture(paintSheet(plan, livery, art, this.hollow));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    for (const mesh of [this.body, this.panes, this.inner]) {
      if (!mesh) continue;
      mesh.material.map = map;
      mesh.material.needsUpdate = true;
    }
  }

  repaint(livery: Livery) {
    this.drawPaint(livery);
    this.trim.geometry.dispose();
    this.trim.geometry = trimOf(this.id, livery);
    const { rim, plan } = designOf(this.id);
    const wheel = wheelGeometry(rim.kind, livery.rim ?? rim.color, wheelOf(plan));
    this.rolling[0].geometry.dispose();
    for (const m of this.rolling) m.geometry = wheel;
  }

  /** The blades swing while it rains and stop where they lie. */
  private swing(dt: number) {
    const { wipe } = this;
    if (wipe.value < 0 && air.uRain.value > 0.08) wipe.value = 0;
    if (wipe.value >= 0) {
      wipe.value += dt / SWING;
      if (wipe.value >= 1) wipe.value = air.uRain.value > 0.08 ? wipe.value % 1 : -1;
    }
    const t = Math.max(0, wipe.value);
    const turn = t < WIPE_UP ? t / WIPE_UP : Math.max(0, 2 - t / WIPE_UP);
    for (const b of this.blades) b.rotation.z = 0.12 + 2.63 * turn;
  }

  /** Brings the dirt to the screen, ten times a second at most. */
  private showDirt(dt: number) {
    const { dirt, dirtMap } = this;
    this.sincePrint += dt;
    if (!dirt?.stale || !dirtMap || (dt > 0 && this.sincePrint < 0.1)) return;
    this.sincePrint = 0;
    dirt.print();
    dirtMap.needsUpdate = true;
    dirt.wheels.forEach((w, i) => this.films[i].value.set(w.r, w.g, w.b, w.a));
  }

  /** 0 = off, 1 = full beam at night, more in a tunnel. */
  setLights(level: number) {
    this.beam.intensity = level * 18;
    this.dark = clamp(level, 0, 1);
    for (const g of this.glow) g.visible = level > 0.25;
  }

  /** pull = 0..1, how far the handbrake is pulled: the driver's hand shows it. */
  update(car: Car, dt: number, pull = 0) {
    this.showDirt(dt);
    this.swing(dt);
    if (this.inside) this.cockpit?.update(car, dt, this.dark, pull);
    car.wheels.forEach((w, i) => {
      this.wheels[i].position.set(w.mount.x, w.mount.y - w.length, w.mount.z);
      this.wheels[i].rotation.y = w.angle;
      this.turns[i] = ((this.turns[i] ?? 0) + w.omega * dt) % (Math.PI * 2);
      this.rolling[i].rotation.x = this.turns[i];
    });
    this.brakeLights.emissiveIntensity = car.braking ? 1.8 : this.glow[0]?.visible ? 0.45 : 0;
    this.stops.visible = this.brakeLights.emissiveIntensity > 0;
  }

  dispose() {
    this.body.material.map?.dispose();
    this.dirtMap?.dispose();
    this.cockpit?.dispose();
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.beam.dispose();
    (this.glow[0]?.material as MeshBasicMaterial | undefined)?.dispose();
    for (const m of [this.body.material, this.trim.material, this.room?.material, this.panes?.material, this.inner?.material, ...this.rubber, this.brakeLights]) m?.dispose();
    this.root.removeFromParent();
  }
}
