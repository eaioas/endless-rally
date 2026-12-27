import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
  SpotLight,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { Car } from '../physics/car';
import { carById } from '../physics/cars';
import { weave } from './atmosphere';
import { designOf, shellOf, shiftOf, trimOf } from './carBodies';
import { paintSheet, type Livery } from './carPaint';
import { WHEEL_Y, wheelGeometry } from './carShell';

/** Lacquer and glass: mirrors the sky, more so at a flat angle and on dark glass, until dirt dulls it. */
const GLOSS_HEAD = `
varying vec3 vBody; uniform float uDirt; uniform vec3 uDirtColor; uniform float uShine;
uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform vec3 uGlint; float grimeMask;`;
const GRIME = `
{
  // Dirt climbs from the sills upwards in blotches.
  float speck = airNoise(floor((vBody.zy + vBody.xx * 0.37 + 20.0) * 13.0) * 0.61);
  float grime = uDirt * (1.25 - smoothstep(-0.3, 0.8, vBody.y) * 0.75) + (speck - 0.5) * 0.5 * step(0.02, uDirt);
  grimeMask = smoothstep(0.32, 0.62, grime) * 0.86;
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColor * (0.85 + 0.3 * speck), grimeMask);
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
  private readonly rubber: MeshLambertMaterial;
  private readonly brakeLights: MeshLambertMaterial;
  private readonly dirt = { value: 0 };
  private readonly dirtColor = { value: new Color(0x8a6a48) };
  private readonly beam = new SpotLight(0xffefcf, 0, 130, 0.64, 0.85, 0.9);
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

    this.body = new Mesh(shellOf(id), this.gloss(1, true));
    this.trim = new Mesh(trimOf(id, livery), this.gloss(0.7, false));
    this.rubber = this.gloss(0.45, false);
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
      const mesh = new Mesh(wheel, this.rubber);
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
    this.beam.target.position.set(0, -0.6, 23);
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

  private gloss(shine: number, painted: boolean): MeshLambertMaterial {
    const { ghost } = this;
    return weave(
      new MeshLambertMaterial({ vertexColors: !painted, transparent: ghost, opacity: ghost ? 0.38 : 1, depthWrite: !ghost }),
      {
        key: painted ? 'paint' : 'trim',
        uniforms: { uDirt: this.dirt, uDirtColor: this.dirtColor, uShine: { value: ghost ? 0 : shine } },
        vertexHead: 'varying vec3 vBody;',
        vertexBody: 'vBody = position;',
        fragmentHead: GLOSS_HEAD,
        fragmentColor: GRIME,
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

  setDirt(amount: number, color: Color) {
    this.dirt.value = amount;
    this.dirtColor.value.copy(color);
  }

  /** 0 = off, 1 = full beam. */
  setLights(level: number) {
    this.beam.intensity = level * 230;
    for (const g of this.glow) g.visible = level > 0.25;
  }

  update(car: Car, dt: number) {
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
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.beam.dispose();
    (this.glow[0]?.material as MeshBasicMaterial | undefined)?.dispose();
    for (const m of [this.body.material, this.trim.material, this.rubber, this.brakeLights]) m.dispose();
    this.root.removeFromParent();
  }
}
