import { Quaternion, Vector3 } from 'three';
import { approach, clamp, lerp } from '../core/rng';
import { absScale, biteLimit, isSliding, slideAssist, slideSteer, steerAngle, tractionScale, yawAssist } from './assists';
import { DEFAULT_CAR, type CarConfig } from './carConfig';
import { CARS, type EngineSpec } from './cars';
import { Drivetrain } from './drivetrain';
import { SURFACES, type Surface } from './surfaces';
import { solveTire, type TireState } from './tire';

export interface CarInput {
  throttle: number;
  brake: number;
  /** -1 = right, 1 = left. */
  steer: number;
  handbrake: number;
}

export interface Obstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  /** solid stops the car, soft slows it, breakable gets knocked over. */
  type: 'solid' | 'soft' | 'breakable';
  broken: boolean;
}

/** What the car needs to know about the world. */
export interface Ground {
  height(x: number, z: number): number;
  normal(x: number, z: number, out: Vector3): Vector3;
  surface(x: number, z: number, out: Surface): Surface;
  /** Small bumps, -1..1, scaled by the surface roughness. */
  bump(x: number, z: number): number;
  obstacles(x: number, z: number): readonly Obstacle[];
  /** Height of the water surface, -Infinity on dry land. */
  water?(x: number, z: number): number;
}

export interface Wheel {
  front: boolean;
  /** 1 = left, -1 = right. */
  side: number;
  /** Suspension mount in car space. */
  mount: Vector3;
  omega: number;
  angle: number;
  compression: number;
  /** Mount to wheel centre, metres. */
  length: number;
  grounded: boolean;
  load: number;
  slip: number;
  contact: Vector3;
  surface: Surface;
}

const UP = new Vector3(0, 1, 0);
/** After a slide the wheel wakes up over this time, seconds, so catching the car does not throw it the other way. */
const SETTLE = 0.3;

/** Points of the body shell that can hit the ground, in car space. */
function hullPoints(c: CarConfig): [number, number, number][] {
  const low = c.bodyHalf - 0.07;
  const mid = c.bodyHalf - 0.03;
  const top = c.bodyHalf * 0.667;
  const out: [number, number, number][] = [];
  for (const s of [1, -1]) {
    out.push(
      [s * low, -0.24, c.bodyNose],
      [s * low, -0.24, -c.bodyTail],
      [s * mid, 0.3, c.bodyNose - 0.15],
      [s * mid, 0.34, -c.bodyTail + 0.05],
      [s * top, c.bodyRoof, 0.35],
      [s * top, c.bodyRoof, -1],
    );
  }
  return out;
}

export class Car {
  readonly position = new Vector3();
  readonly rotation = new Quaternion();
  readonly velocity = new Vector3();
  /** World space, rad/s. */
  readonly spin = new Vector3();
  readonly wheels: Wheel[] = [];
  readonly drivetrain: Drivetrain;
  private readonly hull: [number, number, number][];
  config: CarConfig;

  steer = 0;
  reversing = false;
  braking = false;
  /** Angle between the nose and the direction of travel, positive = sliding left. */
  drift = 0;
  /** The driver is holding the car in a slide. */
  sliding = false;
  /** Forward speed, m/s. */
  speed = 0;
  airTime = 0;
  /** How deep the wheels stand in water, metres. */
  depth = 0;
  /** Biggest velocity change from a hit during the last step, m/s. */
  impact = 0;
  /** Downward speed at the moment the wheels touch down after a jump, m/s; 0 on every other step. */
  landing = 0;

  /** Seconds left of the calm after a slide. */
  private settle = 0;
  private readonly forward = new Vector3();
  private readonly left = new Vector3();
  private readonly up = new Vector3();
  private readonly force = new Vector3();
  private readonly torque = new Vector3();
  private readonly inverse = new Quaternion();
  private readonly tire: TireState = { slip: 0, kLong: 0, kLat: 0, limit: 0 };
  private readonly brakeOut = { torque: 0 };
  private readonly normals = [0, 1, 2, 3].map(() => new Vector3(0, 1, 0));
  private readonly v1 = new Vector3();
  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();
  private readonly v4 = new Vector3();
  private readonly v5 = new Vector3();
  private readonly q1 = new Quaternion();

  constructor(
    readonly ground: Ground,
    config: CarConfig = { ...DEFAULT_CAR },
    engine: EngineSpec = CARS[0].engine,
  ) {
    this.config = config;
    this.drivetrain = new Drivetrain(engine);
    this.hull = hullPoints(config);
    for (const [front, side] of [
      [true, 1],
      [true, -1],
      [false, 1],
      [false, -1],
    ] as [boolean, number][]) {
      this.wheels.push({
        front,
        side,
        mount: new Vector3(),
        omega: 0,
        angle: 0,
        compression: 0,
        length: config.suspensionLength,
        grounded: false,
        load: 0,
        slip: 0,
        contact: new Vector3(),
        surface: { ...SURFACES.gravel },
      });
    }
  }

  /** Puts the car down at rest, facing heading (radians, 0 = +Z, positive = left). */
  place(x: number, z: number, heading: number) {
    const n = this.ground.normal(x, z, this.v1);
    this.q1.setFromUnitVectors(UP, n);
    this.rotation.setFromAxisAngle(UP, heading).premultiply(this.q1);
    const cfg = this.config;
    // Start with the springs already carrying the weight, so the car does not drop into place.
    const rest = (cfg.mass * cfg.gravity) / 4 / cfg.spring;
    const ride = cfg.wheelRadius + cfg.suspensionLength - rest - cfg.mountHeight;
    this.position.set(x, this.ground.height(x, z), z).addScaledVector(n, ride);
    this.velocity.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.steer = 0;
    this.drift = 0;
    this.sliding = false;
    this.speed = 0;
    this.airTime = 0;
    this.impact = 0;
    this.reversing = false;
    this.drivetrain.reset();
    for (const w of this.wheels) {
      w.omega = 0;
      w.compression = rest;
      w.grounded = true;
    }
    this.updateAxes();
  }

  get heading(): number {
    return Math.atan2(this.forward.x, this.forward.z);
  }

  get upright(): number {
    return this.up.y;
  }

  get forwardAxis(): Readonly<Vector3> {
    return this.forward;
  }

  get grounded(): boolean {
    return this.wheels.some((w) => w.grounded);
  }

  step(dt: number, input: CarInput) {
    const cfg = this.config;
    this.updateAxes();
    this.force.set(0, -cfg.mass * cfg.gravity, 0);
    this.torque.set(0, 0, 0);
    this.impact = 0;
    const fallSpeed = -this.velocity.y;

    this.speed = this.velocity.dot(this.forward);
    const vLeft = this.velocity.dot(this.left);
    const flat = Math.hypot(this.speed, vLeft);
    this.drift = this.speed > 2 ? Math.atan2(vLeft, this.speed) : 0;

    // The brake key doubles as reverse once the car has stopped.
    if (input.brake > 0.1 && input.throttle < 0.1 && this.speed < 0.8) this.reversing = true;
    if (input.throttle > 0.1 || (input.brake < 0.1 && this.speed > -0.3)) this.reversing = false;
    const throttle = this.reversing ? input.brake : input.throttle;
    let brake = this.reversing ? 0 : input.brake;
    if (!this.reversing && input.throttle > 0.1 && this.speed < -0.8) brake = Math.max(brake, input.throttle);
    this.braking = brake > 0.05;

    let targetSteer = steerAngle(input.steer, Math.max(0, this.speed), this.drift, cfg);
    const travel = Math.atan2(vLeft + this.spin.dot(this.up) * cfg.frontAxle, Math.max(1, this.speed));
    targetSteer = biteLimit(targetSteer, travel, this.wheels[0].surface.peakLat, input.steer, this.speed, cfg);
    this.sliding = isSliding(this.sliding, Math.abs(this.drift), this.speed, throttle, input.handbrake, cfg);
    this.settle = this.sliding ? SETTLE : Math.max(0, this.settle - dt);
    if (this.sliding) {
      const side = -Math.sign(this.drift);
      targetSteer = lerp(targetSteer, slideSteer(input.steer * side, side, travel, this.wheels[0].surface.peakLat), cfg.driftHold);
    }
    this.steer = approach(this.steer, targetSteer, cfg.steerRate * dt);

    this.suspension(dt);
    this.tires(dt, throttle, brake, input.handbrake, input.steer);
    this.aero(flat);
    this.wade();
    this.steadyHand(input, flat, throttle, brake);

    // Integrate: velocity first, then position, which stays stable with stiff springs.
    this.velocity.addScaledVector(this.force, dt / cfg.mass);
    this.inverse.copy(this.rotation).invert();
    const t = this.v1.copy(this.torque).applyQuaternion(this.inverse);
    const w = this.v2.copy(this.spin).applyQuaternion(this.inverse);
    const gx = w.y * w.z * (cfg.inertiaRoll - cfg.inertiaYaw);
    const gy = w.z * w.x * (cfg.inertiaPitch - cfg.inertiaRoll);
    const gz = w.x * w.y * (cfg.inertiaYaw - cfg.inertiaPitch);
    w.x += ((t.x - gx) / cfg.inertiaPitch) * dt;
    w.y += ((t.y - gy) / cfg.inertiaYaw) * dt;
    w.z += ((t.z - gz) / cfg.inertiaRoll) * dt;
    this.spin.copy(w).applyQuaternion(this.rotation).clampLength(0, 12);

    this.hitGround(dt);
    this.hitObstacles(dt);
    this.holdStill(throttle, brake);

    this.position.addScaledVector(this.velocity, dt);
    const s = this.spin;
    this.q1.set(s.x * dt * 0.5, s.y * dt * 0.5, s.z * dt * 0.5, 0).multiply(this.rotation);
    this.rotation.x += this.q1.x;
    this.rotation.y += this.q1.y;
    this.rotation.z += this.q1.z;
    this.rotation.w += this.q1.w;
    this.rotation.normalize();
    this.updateAxes();
    const down = this.grounded;
    this.landing = down && this.airTime > 0.12 ? Math.max(0, fallSpeed) : 0;
    this.airTime = down ? 0 : this.airTime + dt;
  }

  private updateAxes() {
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation);
    this.left.set(1, 0, 0).applyQuaternion(this.rotation);
    this.up.set(0, 1, 0).applyQuaternion(this.rotation);
  }

  private pointVelocity(r: Vector3, out: Vector3): Vector3 {
    return out.crossVectors(this.spin, r).add(this.velocity);
  }

  private push(f: Vector3, r: Vector3) {
    this.force.add(f);
    this.torque.add(this.v5.crossVectors(r, f));
  }

  private suspension(dt: number) {
    const cfg = this.config;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const n = this.normals[i];
      w.mount.set(w.side * cfg.halfTrack, cfg.mountHeight, w.front ? cfg.frontAxle : -cfg.rearAxle);
      const start = this.v1.copy(w.mount).applyQuaternion(this.rotation).add(this.position);
      const before = w.compression;
      w.load = 0;
      w.grounded = false;

      if (this.up.y > 0.25) {
        // March down the strut to the ground; two Newton steps are plenty for smooth terrain.
        const reach = cfg.suspensionLength + cfg.wheelRadius;
        let t = clamp((start.y - this.ground.height(start.x, start.z)) / this.up.y, 0, reach + 0.5);
        const p = this.v2;
        for (let k = 0; k < 2; k++) {
          p.copy(start).addScaledVector(this.up, -t);
          this.ground.normal(p.x, p.z, n);
          const gap = (p.y - this.ground.height(p.x, p.z)) * n.y;
          t += gap / Math.max(0.3, this.up.dot(n));
        }
        this.ground.surface(p.x, p.z, w.surface);
        t -= this.ground.bump(p.x, p.z) * w.surface.rough;
        if (t < reach) {
          w.grounded = true;
          w.length = Math.max(t - cfg.wheelRadius, cfg.suspensionLength - cfg.suspensionTravel - 0.06);
          w.compression = Math.min(reach - t, cfg.suspensionTravel + 0.1);
          w.contact.copy(start).addScaledVector(this.up, -t);
        }
      }
      if (!w.grounded) {
        w.length = approach(w.length, cfg.suspensionLength, dt * 2.5);
        w.compression = 0;
        continue;
      }
      const rate = clamp((w.compression - before) / dt, -4, 4);
      let f = cfg.spring * w.compression + (rate > 0 ? cfg.dampBump : cfg.dampRebound) * rate;
      const over = w.compression - cfg.suspensionTravel;
      if (over > 0) f += over * 160000;
      w.load = Math.max(0, f);
    }
    // Anti-roll bars shift load between the two wheels of an axle.
    for (const [l, r, k] of [
      [0, 1, cfg.antiRollFront],
      [2, 3, cfg.antiRollRear],
    ]) {
      const a = this.wheels[l];
      const b = this.wheels[r];
      const f = (a.compression - b.compression) * k;
      if (a.grounded) a.load = Math.max(0, a.load + f);
      if (b.grounded) b.load = Math.max(0, b.load - f);
    }
  }

  private tires(dt: number, throttle: number, brake: number, handbrake: number, steerInput: number) {
    const cfg = this.config;
    const ws = this.wheels;
    const refLoad = (cfg.mass * cfg.gravity) / 4;
    // The handbrake opens the centre clutch, so the front keeps pulling while the rear is locked.
    const open = handbrake > 0.3;
    const frontOmega = (ws[0].omega + ws[1].omega) / 2;
    const rearOmega = (ws[2].omega + ws[3].omega) / 2;
    const rearOnly = cfg.driveFront <= 0;
    const driveOmega = rearOnly ? rearOmega : open ? frontOmega : (frontOmega + rearOmega) / 2;

    let spinSlip = 0;
    for (const w of ws) {
      if (!w.grounded) continue;
      const over = Math.abs(w.omega * cfg.wheelRadius) - Math.abs(this.speed);
      spinSlip = Math.max(spinSlip, over / Math.max(Math.abs(this.speed), 4) / w.surface.peakLong);
    }
    // With rear drive only, pulling the handbrake also means pressing the clutch.
    const power = open && rearOnly ? 0 : throttle * tractionScale(spinSlip, this.sliding ? 1 : steerInput, cfg);
    const drive = this.drivetrain.update(
      dt,
      power,
      this.reversing,
      driveOmega,
      this.speed / cfg.wheelRadius,
      cfg,
      this.brakeOut,
    );
    const frontShare = open && !rearOnly ? 1 : cfg.driveFront;

    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const share = (w.front ? frontShare : 1 - frontShare) / 2;
      const mate = ws[i ^ 1];
      // Limited-slip coupling across the axle and between the axles.
      let torque = drive * share + (mate.omega - w.omega) * (w.front ? (rearOnly ? 0 : 18) : 40);
      if (!open) torque += ((w.front ? rearOmega : frontOmega) - w.omega) * cfg.centreLock;
      let brakeTorque =
        (brake * cfg.brakeTorque * (w.front ? cfg.brakeFront : 1 - cfg.brakeFront)) / 2 + this.brakeOut.torque * share;
      const inertia = cfg.wheelInertia + (w.front && rearOnly ? 0 : 0.0028 * this.drivetrain.ratio ** 2);
      const n = this.normals[i];
      w.angle = w.front ? this.steer : 0;

      if (!w.grounded || w.load <= 0) {
        if (!w.front) brakeTorque += handbrake * cfg.handbrakeTorque * 0.5;
        w.omega += (torque / inertia) * dt;
        w.omega = approach(w.omega, 0, ((brakeTorque + 4) / inertia) * dt);
        w.omega = clamp(w.omega, -260, 260);
        w.slip = 0;
        continue;
      }

      const fwd = this.v1.set(Math.sin(w.angle), 0, Math.cos(w.angle)).applyQuaternion(this.rotation);
      fwd.addScaledVector(n, -fwd.dot(n)).normalize();
      const side = this.v2.crossVectors(n, fwd);
      const r = this.v3.copy(w.contact).sub(this.position);
      const v = this.pointVelocity(r, this.v4);
      const vLong = v.dot(fwd);
      const vLat = v.dot(side);

      const grip = w.front ? cfg.gripFront : cfg.gripRear;
      const tire = solveTire(vLong, vLat, w.omega * cfg.wheelRadius, w.load, refLoad, grip, w.surface, this.tire);
      const lockSlip = (vLong - w.omega * cfg.wheelRadius) / Math.max(Math.abs(vLong), 3) / w.surface.peakLong;
      // While turning, the front brakes give way so the tyres can still steer.
      if (w.front) brakeTorque *= 1 - 0.5 * Math.abs(steerInput);
      if (vLong > 4) brakeTorque *= absScale(lockSlip, cfg);
      if (!w.front) brakeTorque += (handbrake * cfg.handbrakeTorque) / 2;

      // Implicit solve: tyre force pulls the wheel towards road speed without overshooting.
      const R = cfg.wheelRadius;
      const g = dt / inertia;
      const denom = 1 + g * tire.kLong * R * R;
      let omega = (w.omega + g * (torque + tire.kLong * R * vLong)) / denom;
      omega = approach(omega, 0, (g * brakeTorque) / denom);
      w.omega = clamp(omega, -260, 260);

      const fLat = clamp(-tire.kLat * vLat, -tire.limit, tire.limit);
      const room = Math.sqrt(Math.max(0, tire.limit * tire.limit - fLat * fLat));
      let fLong = clamp(tire.kLong * (w.omega * R - vLong), -room, room);
      fLong -= (w.surface.drag * w.load * vLong) / (Math.abs(vLong) + 0.6);
      w.slip = tire.slip;

      this.push(this.v4.copy(n).multiplyScalar(w.load), r);
      // Raising the point where the force acts keeps the lean visible but tames rollovers.
      const height = -r.dot(this.up);
      const rSide = this.v3.addScaledVector(this.up, height * cfg.rollStability);
      this.push(this.v4.copy(side).multiplyScalar(fLat), rSide);
      const rLong = rSide.addScaledVector(this.up, height * (cfg.pitchStability - cfg.rollStability));
      this.push(this.v4.copy(fwd).multiplyScalar(fLong), rLong);
    }
  }

  /** Water holds the car back, the more the deeper and faster. */
  private wade() {
    const level = this.ground.water?.(this.position.x, this.position.z) ?? -Infinity;
    this.depth = clamp(level - (this.position.y - 0.52), 0, 2.5);
    if (this.depth > 0) {
      const v = this.velocity.length();
      this.force.addScaledVector(this.velocity, -Math.min(this.depth, 1) * (260 + 42 * v));
    }
  }

  private aero(flat: number) {
    const cfg = this.config;
    const v = this.velocity.length();
    this.force.addScaledVector(this.velocity, -cfg.airDrag * v);
    if (this.grounded) this.force.addScaledVector(this.up, -cfg.downforce * flat * flat);
  }

  /** Yaw calming on the ground, gentle levelling in the air. */
  private steadyHand(input: CarInput, flat: number, throttle: number, brake: number) {
    const cfg = this.config;
    const contacts = this.wheels.reduce((n, w) => n + (w.grounded ? 1 : 0), 0);
    if (contacts >= 2) {
      const yawRate = this.spin.dot(this.up);
      let accel = yawAssist(yawRate, this.drift, flat, input.steer * (1 - this.settle / SETTLE), input.handbrake, throttle, brake, this.wheels[0].surface.mu, cfg);
      if (this.sliding) {
        const { velocity: v, force: f } = this;
        const square = Math.max(9, v.x * v.x + v.z * v.z);
        const path = (f.x * v.z - f.z * v.x) / (cfg.mass * square);
        const against = Math.min(0, f.x * v.x + f.z * v.z) / square;
        f.x -= v.x * against * cfg.driftCarry * throttle * cfg.driftHold;
        f.z -= v.z * against * cfg.driftCarry * throttle * cfg.driftHold;
        // This is how the driver chooses the line: wheel into the slide tightens it, wheel against opens it.
        const ask = clamp(0.4 - 0.6 * input.steer * Math.sign(this.drift), 0, 1);
        const pull = (-Math.sin(this.drift) * cfg.driftPull * cfg.driftHold * ask * (0.35 + 0.65 * throttle) * cfg.mass * cfg.gravity * Math.min(1, this.wheels[2].surface.mu)) / Math.sqrt(square);
        f.x += v.z * pull;
        f.z -= v.x * pull;
        const slide = slideAssist(yawRate, Math.abs(this.drift), -Math.sign(this.drift), path, input.steer, input.handbrake, throttle, cfg);
        accel = lerp(accel, slide, cfg.driftHold);
      }
      this.torque.addScaledVector(this.up, (accel * cfg.inertiaYaw * contacts) / 4);
    } else if (contacts === 0 && this.up.y > 0.2 && cfg.assistAir > 0) {
      const n = this.ground.normal(this.position.x, this.position.z, this.v1);
      const tilt = this.v2.crossVectors(this.up, n);
      this.torque.addScaledVector(tilt, cfg.assistAir * cfg.inertiaPitch);
      this.torque.addScaledVector(this.spin, -0.45 * cfg.assistAir * cfg.inertiaRoll);
    }
  }

  /** Response of the body to an impulse along dir at offset r: 1 / effective mass. */
  private softness(r: Vector3, dir: Vector3): number {
    const cfg = this.config;
    const c = this.v5.crossVectors(r, dir).applyQuaternion(this.inverse);
    return (
      1 / cfg.mass +
      (c.x * c.x) / cfg.inertiaPitch +
      (c.y * c.y) / cfg.inertiaYaw +
      (c.z * c.z) / cfg.inertiaRoll
    );
  }

  private impulse(j: number, dir: Vector3, r: Vector3) {
    const cfg = this.config;
    this.velocity.addScaledVector(dir, j / cfg.mass);
    const c = this.v5.crossVectors(r, dir).multiplyScalar(j).applyQuaternion(this.inverse);
    c.x /= cfg.inertiaPitch;
    c.y /= cfg.inertiaYaw;
    c.z /= cfg.inertiaRoll;
    this.spin.add(c.applyQuaternion(this.rotation));
  }

  private bounce(n: Vector3, r: Vector3, restitution: number, friction: number, pushOut: number) {
    const v = this.pointVelocity(r, this.v3);
    const vn = v.dot(n);
    const j = Math.max(0, (-(1 + restitution) * Math.min(vn, 0) + (vn < pushOut ? pushOut : 0)) / this.softness(r, n));
    if (j <= 0) return;
    this.impulse(j, n, r);
    if (vn < 0) this.impact = Math.max(this.impact, -vn);
    const slide = this.pointVelocity(r, this.v3);
    slide.addScaledVector(n, -slide.dot(n));
    const speed = slide.length();
    if (speed > 1e-3) {
      const dir = this.v4.copy(slide).multiplyScalar(-1 / speed);
      this.impulse(Math.min(friction * j, speed / this.softness(r, dir)), dir, r);
    }
  }

  private hitGround(dt: number) {
    for (const [hx, hy, hz] of this.hull) {
      const r = this.v1.set(hx, hy, hz).applyQuaternion(this.rotation);
      const x = this.position.x + r.x;
      const z = this.position.z + r.z;
      const depth = this.ground.height(x, z) - (this.position.y + r.y);
      if (depth <= 0) continue;
      const n = this.ground.normal(x, z, this.v2);
      this.bounce(n, r, 0.1, 0.4, Math.min(1.5, (depth * 0.12) / dt));
    }
  }

  private hitObstacles(dt: number) {
    for (const o of this.ground.obstacles(this.position.x, this.position.z)) {
      if (o.broken) continue;
      const dx = o.x - this.position.x;
      const dz = o.z - this.position.z;
      const far = o.radius + 2.3;
      if (dx * dx + dz * dz > far * far) continue;
      if (this.position.y - 0.35 > o.y + o.height || this.position.y + 1 < o.y) continue;
      const local = this.v1.set(dx, 0, dz).applyQuaternion(this.inverse);
      const { bodyHalf, bodyNose, bodyTail } = this.config;
      const cx = clamp(local.x, -bodyHalf, bodyHalf);
      const cz = clamp(local.z, -bodyTail - 0.07, bodyNose + 0.07);
      let nx = cx - local.x;
      let nz = cz - local.z;
      const dist = Math.hypot(nx, nz);
      if (dist >= o.radius) continue;

      if (o.type === 'soft') {
        this.velocity.multiplyScalar(1 - 1.4 * dt);
        continue;
      }
      if (o.type === 'breakable') {
        if (this.velocity.lengthSq() < 4) continue;
        o.broken = true;
        this.velocity.multiplyScalar(0.985);
        this.impact = Math.max(this.impact, 1.2);
        continue;
      }
      let depth = o.radius - dist;
      if (dist < 1e-4) {
        // The centre is inside the body: leave through the nearest side.
        const sideRoom = bodyHalf - Math.abs(local.x);
        const endRoom = (local.z > 0 ? bodyNose : bodyTail) + 0.07 - Math.abs(local.z);
        nx = sideRoom < endRoom ? -Math.sign(local.x || 1) : 0;
        nz = sideRoom < endRoom ? 0 : -Math.sign(local.z || 1);
        depth = o.radius + Math.min(sideRoom, endRoom);
      }
      const n = this.v2.set(nx, 0, nz).applyQuaternion(this.rotation);
      n.y = 0;
      n.normalize();
      const r = this.v1.set(cx, -0.05, cz).applyQuaternion(this.rotation);
      this.bounce(n, r, 0.25, 0.25, 0);
      this.position.addScaledVector(n, depth * 0.6);
    }
  }

  /** Static friction: a parked car stays put on a slope instead of creeping. */
  private holdStill(throttle: number, brake: number) {
    if (throttle > 0.02 || this.up.y < 0.8) return;
    if (this.velocity.lengthSq() > 0.05 || this.spin.lengthSq() > 0.05) return;
    if (this.wheels.some((w) => !w.grounded)) return;
    const slope = Math.sqrt(Math.max(0, 1 - this.normals[0].y ** 2));
    const hold = this.wheels[0].surface.mu * (brake > 0.05 ? 0.9 : 0.6);
    if (slope > hold) return;
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.spin.y = 0;
  }
}
