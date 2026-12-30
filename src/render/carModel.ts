import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
  SpotLight,
  Vector3,
  Vector4,
  type BufferGeometry,
} from 'three';
import type { Car } from '../physics/car';
import { carById } from '../physics/cars';
import { weave } from './atmosphere';
import { designOf, shellOf, shiftOf, trimOf } from './carBodies';
import { BACK, CAKE, CELL, CarDirt, DIRT, FLOOR, LEFT, dirtShape } from './carDirt';
import { paintSheet, type Livery } from './carPaint';
import { WHEEL_R, WHEEL_Y, wheelGeometry } from './carShell';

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
uniform vec4 uFilm; uniform float uWheel;`;
const WHEEL_GRIME = `
{
  float out1 = length(vBody.yz) / ${WHEEL_R.toFixed(3)};
  float round1 = atan(vBody.z, vBody.y) * 2.546479;
  float patch1 = airNoise(vec2(round1 + 16.0, out1 * 3.0 + uWheel * 5.0)) * 0.7 + airNoise(vec2(round1 * 2.0 + 7.0, out1 * 7.0 + uWheel * 3.0)) * 0.3;
  float cake = smoothstep(0.0, 0.05, uFilm.a * (out1 > 0.68 ? 0.95 : 0.72) - 0.18 - patch1 * 0.8);
  grimeMask = max(uFilm.a * (out1 > 0.68 ? 0.62 : 0.4), cake * 0.95);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFilm.rgb * mix(1.0, 0.86, cake), grimeMask);
}`;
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
  private readonly turns: number[] = [];

  /** A ghost is see-through, casts no shadow and has no working lights. */
  constructor(
    readonly id: string,
    livery: Livery,
    private readonly ghost = false,
  ) {
    const { config } = carById(id);
    const design = designOf(id);
    const { plan, art } = design;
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

    this.brakeLights = new MeshLambertMaterial({
      color: 0xb01f18,
      emissive: 0xff2a14,
      emissiveIntensity: 0,
      transparent: ghost,
      opacity: ghost ? 0.4 : 1,
    });
    const [x0, x1, y, h] = art.tail;
    const w = x1 - x0;
    for (const s of [1, -1]) {
      const lamp = new Mesh(new BoxGeometry(w * 0.56, h * 0.42, 0.02), this.brakeLights);
      lamp.position.set(s * (x0 + w * 0.45), y - h * 0.26, plan.tail - 0.004 + mid);
      this.root.add(lamp);
    }

    const wheel = wheelGeometry(design.rim.kind, design.rim.color);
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
    const shine = (g: BufferGeometry, x: number, py: number, z: number) => {
      const mesh = new Mesh(g, lit);
      mesh.position.set(x, py, z + mid);
      mesh.visible = false;
      this.glow.push(mesh);
      this.root.add(mesh);
    };
    for (const [x, ly, z, r] of design.lamps) shine(new CylinderGeometry(r * 0.88, r * 0.88, 0.012, 18).rotateX(Math.PI / 2), x, ly, z + 0.012);
    if (art.head) {
      const [h0, h1, hy, hh] = art.head;
      for (const s of [1, -1]) shine(new BoxGeometry(h1 - h0, hh, 0.012), (s * (h0 + h1)) / 2, hy - hh / 2, plan.nose + 0.004);
    }
  }

  private gloss(shine: number, part: 'paint' | 'trim' | 'wheel', wheel = 0): MeshLambertMaterial {
    const { ghost } = this;
    const uShine = { value: ghost ? 0 : shine };
    return weave(
      new MeshLambertMaterial({ vertexColors: part !== 'paint', transparent: ghost, opacity: ghost ? 0.38 : 1, depthWrite: !ghost }),
      {
        key: part,
        uniforms: part === 'wheel' ? { uShine, uFilm: this.films[wheel], uWheel: { value: wheel } } : { uShine, uDirtMap: { value: this.dirtMap } },
        vertexHead: 'varying vec3 vBody; varying vec3 vBodyN;',
        vertexBody: 'vBody = position; vBodyN = normal;',
        fragmentHead: part === 'wheel' ? WHEEL_HEAD : GRIME_HEAD,
        fragmentColor: part === 'wheel' ? WHEEL_GRIME : GRIME,
        fragmentBody: GLOSS,
      },
    );
  }

  private drawPaint(livery: Livery) {
    const { plan, art } = designOf(this.id);
    this.body.material.map?.dispose();
    const map = new CanvasTexture(paintSheet(plan, livery, art));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    this.body.material.map = map;
    this.body.material.needsUpdate = true;
  }

  repaint(livery: Livery) {
    this.drawPaint(livery);
    this.trim.geometry.dispose();
    this.trim.geometry = trimOf(this.id, livery);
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
    for (const g of this.glow) g.visible = level > 0.25;
  }

  update(car: Car, dt: number) {
    this.showDirt(dt);
    car.wheels.forEach((w, i) => {
      this.wheels[i].position.set(w.mount.x, w.mount.y - w.length, w.mount.z);
      this.wheels[i].rotation.y = w.angle;
      this.turns[i] = ((this.turns[i] ?? 0) + w.omega * dt) % (Math.PI * 2);
      this.rolling[i].rotation.x = this.turns[i];
    });
    this.brakeLights.emissiveIntensity = car.braking ? 1.8 : this.glow[0]?.visible ? 0.45 : 0;
  }

  dispose() {
    this.body.material.map?.dispose();
    this.dirtMap?.dispose();
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.beam.dispose();
    (this.glow[0]?.material as MeshBasicMaterial | undefined)?.dispose();
    for (const m of [this.body.material, this.trim.material, ...this.rubber, this.brakeLights]) m.dispose();
    this.root.removeFromParent();
  }
}
