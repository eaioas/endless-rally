import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial, Matrix4, type InstancedMesh, type Vector3 } from 'three';
import { approach, clamp, smoothstep } from '../../core/rng';
import { PLANE_EVERY, PLANE_PATIENCE, clearSky, planeFrom } from '../../modes/company';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { planeShape } from '../companyShapes';
import type { Cry } from './calls';
import { Troupe } from './troupe';

/** Metres behind the car at which it appears, and ahead of it at which the haze has it. */
const FROM = 230;
const GONE = 540;
/** Metres over the road as it passes the car. */
const OVER = 15;
/** Over the ground, m/s; never much slower past the car than the last number. */
const SPEED = 60;
const PAST = 22;
/** Seconds from the start of its voice to the loudest moment in it. */
const VOICE_PEAK = 3.8;

/** An old silver plane that now and then comes up from behind, thunders over the roof and climbs away. */
export class LowPlane extends Troupe {
  /** Where it is, for the album and the dust under it. */
  readonly at = { x: 0, y: 0, z: 0, heading: 0 };
  flying = false;
  /** Metres ahead of the car along the road, and how high over the road. */
  ahead = 0;
  high = 0;
  private readonly body: InstancedMesh;
  private readonly lamps: InstancedMesh;
  private readonly blades: InstancedMesh;
  private readonly disc: InstancedMesh;
  private readonly props: [number, number, number][];
  private readonly skin = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x262c31 }), { bright: true });
  private readonly glow = weave(new MeshBasicMaterial({ vertexColors: true }), { bright: true });
  private readonly blur = weave(new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide }), { bright: true, key: 'propeller' });
  private readonly spin = new Matrix4();
  private readonly spot = { x: 0, y: 0, z: 0 };
  private readonly before = { x: 0, y: 0, z: 0 };
  /** Metres along the road. */
  private way = 0;
  private lift = 0;
  private said = false;
  private wait = 0;
  /** The visit that is over, so that it does not come twice. */
  private done = -1;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const shape = planeShape();
    this.props = shape.props;
    this.body = this.make(shape.body, 1, this.skin);
    this.lamps = this.make(shape.lamps, 1, this.glow as unknown as MeshLambertMaterial, false);
    this.blades = this.make(shape.blades, 2, this.hard, false);
    this.disc = this.make(shape.disc, 2, this.blur as unknown as MeshLambertMaterial, false);
  }

  /** The course of the road with its bends ironed out: a plane does not follow every corner. */
  private course(s: number, out: { x: number; y: number; z: number }) {
    const { road } = this.world.terrain;
    out.x = out.y = out.z = 0;
    for (let k = -4; k <= 4; k++) {
      const i = Math.max(0, s + k * 28);
      out.x += road.at(road.x, i) / 9;
      out.y += road.at(road.y, i) / 9;
      out.z += road.at(road.z, i) / 9;
    }
    return out;
  }

  /** s = metres of the car along the road; dark as in the sky. */
  update(dt: number, car: Car, s: number, time: number, dark: number, cries: Cry[]) {
    if (!this.flying) {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 0.5;
      const k = Math.floor(s / PLANE_EVERY);
      const from = planeFrom(this.world.seed, k);
      if (k === this.done || s < from || s > from + PLANE_PATIENCE || dark > 0.25 || !clearSky(this.world, s)) return;
      this.done = k;
      this.flying = true;
      this.said = false;
      this.way = s - FROM;
      this.lift = 0;
    }
    const { road } = this.world.terrain;
    road.ensureLength(this.way + 400);
    const h = road.at(road.heading, s);
    const along = car.velocity.x * Math.sin(h) + car.velocity.z * Math.cos(h);
    const v = Math.max(SPEED, along + PAST);
    this.way += v * dt;
    this.ahead = this.way - s;
    if (this.ahead > GONE || this.ahead < -FROM - 150) {
      this.flying = false;
      for (const mesh of [this.body, this.lamps, this.blades, this.disc]) this.flush(mesh, 0);
      return;
    }
    // The voice starts so that its loudest moment is the one overhead.
    if (!this.said && -this.ahead < VOICE_PEAK * (v - along)) {
      this.said = true;
      cries.push({ voice: 'flyby', x: car.position.x, z: car.position.z, level: 2.2 });
    }
    const here = this.course(this.way, this.spot);
    // As it passes it is right over the roof, wherever on its road or beside it the car is.
    const own = this.course(s, this.before);
    const over = smoothstep(240, 30, Math.abs(this.ahead));
    here.x += (car.position.x - own.x) * over;
    here.z += (car.position.z - own.z) * over;
    const next = this.course(this.way + 30, this.before);
    const heading = Math.atan2(next.x - here.x, next.z - here.z);
    const grade = (next.y - here.y) / 30;
    const last = this.course(this.way - 30, this.before);
    let turn = heading - Math.atan2(here.x - last.x, here.z - last.z);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / 30;
    // Level over the car, then up and away.
    const climb = smoothstep(50, 480, this.ahead) * 40 + smoothstep(-80, -FROM, this.ahead) * 6;
    const ground = Math.max(this.world.height(here.x, here.z), this.world.height(here.x + Math.sin(heading) * 70, here.z + Math.cos(heading) * 70));
    this.lift = approach(this.lift, Math.max(0, ground + OVER - (here.y + OVER + climb)), 16 * dt);
    this.high = OVER + climb + this.lift;
    const y = here.y + this.high + Math.sin(time * 1.7) * 0.25;
    this.at.x = here.x;
    this.at.y = y;
    this.at.z = here.z;
    this.at.heading = heading;
    // Well ahead it waggles its wings: hello.
    const hello = smoothstep(35, 60, this.ahead) * smoothstep(190, 150, this.ahead);
    const roll = clamp(-Math.atan((v * v * turn) / 9.8), -0.35, 0.35) + Math.sin(((this.ahead - 40) / 75) * Math.PI * 2) * 0.42 * hello;
    const pitch = -Math.atan(grade + (this.ahead > 40 ? 0.14 * smoothstep(40, 240, this.ahead) : 0));
    this.e.set(pitch, heading, roll, 'YXZ');
    this.m.compose(this.p.set(here.x - this.base.x, y, here.z - this.base.z), this.q.setFromEuler(this.e), this.s.setScalar(smoothstep(GONE, GONE - 90, this.ahead)));
    this.body.setMatrixAt(0, this.m);
    this.lamps.setMatrixAt(0, this.m);
    this.lamps.setColorAt(0, this.c.setScalar(time % 1.1 < 0.16 ? 2.4 : 1));
    this.props.forEach(([px, py, pz], i) => {
      this.m2.multiplyMatrices(this.m, this.spin.makeRotationZ(time * 43 + i * 1.3).setPosition(px, py, pz));
      this.blades.setMatrixAt(i, this.m2);
      this.disc.setMatrixAt(i, this.m2);
    });
    this.flush(this.body, 1);
    this.flush(this.lamps, 1);
    this.flush(this.blades, 2);
    this.flush(this.disc, 2);
  }

  dispose() {
    super.dispose();
    this.skin.dispose();
    this.glow.dispose();
    this.blur.dispose();
  }
}
