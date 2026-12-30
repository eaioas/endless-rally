import { Matrix4, PerspectiveCamera, Vector3, type Quaternion } from 'three';
import { clamp, lerp } from '../core/rng';
import type { Car } from '../physics/car';

export const VIEWS = ['chase', 'far', 'hood', 'cabin'] as const;
export type View = (typeof VIEWS)[number];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Follows the direction of travel rather than the nose, so a drift is visible from behind. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(60, 1, 0.1, 1400);
  view: View = 'chase';
  /** Extra angle around the car, used by the menu to show it from the side. */
  orbit = 0;
  /** 0 = driving distance, 1 = close and low, to look the car over in the garage. */
  close = 0;
  private yaw = 0;
  private height = 0;
  private shake = 0;
  /** Vertical spring that sinks when the car lands. */
  private dip = 0;
  private dipSpeed = 0;
  /** Smoothed forward acceleration: the camera falls behind when the car pulls. */
  private pull = 0;
  private lastSpeed = 0;
  private time = 0;
  /** The driver's eyes in car space. */
  readonly seat = new Vector3(0.34, 0.6, -0.3);
  /** Where the camera over the bonnet stands. */
  readonly bonnet = new Vector3(0, 0.86, 0.62);
  /** The head leans against what the car does: to the left, up, forward, metres; and the gaze that goes with a slide, radians. */
  private readonly lean = new Vector3();
  private gaze = 0;
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  /** Where the camera points; the length means nothing. */
  readonly direction = new Vector3(0, 0, 1);
  private readonly up = new Vector3(0, 1, 0);
  private readonly matrix = new Matrix4();

  next() {
    this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length];
  }

  snap(car: Car, position: Vector3) {
    this.yaw = car.heading;
    this.height = position.y;
    this.shake = 0;
    this.dip = 0;
    this.dipSpeed = 0;
    this.pull = 0;
    this.lastSpeed = car.speed;
    this.lean.set(0, 0, 0);
    this.gaze = 0;
  }

  /** Called on every physics step, so a one-step hit or landing is never missed between frames. */
  feel(car: Car) {
    this.shake = Math.max(this.shake, clamp(car.impact * 0.05, 0, 0.35), clamp((car.landing - 2) * 0.035, 0, 0.2));
    this.dipSpeed -= Math.min(car.landing * 0.42, 3);
  }

  update(dt: number, car: Car, position: Vector3, rotation: Quaternion, ground: (x: number, z: number) => number) {
    this.time += dt;
    const speed = car.velocity.length();
    const cam = this.camera;
    // An upright phone is narrow: its lens is always open until the road ahead fits across it.
    const rest = cam.aspect < 1 ? clamp((Math.atan(Math.tan(0.44) / cam.aspect) * 360) / Math.PI, 60, 98) : 60;
    const fov = this.view === 'cabin' ? Math.max(rest, 66) : Math.max(rest, lerp(60, this.view === 'chase' ? 82 : 90, clamp(speed / 52, 0, 1) ** 1.15));
    this.shake *= Math.exp(-6 * dt);
    const rough = car.grounded ? car.wheels[2].surface.rough * clamp((speed - 12) / 35, 0, 1) : 0;
    const wobble = this.shake * Math.sin(this.time * 47) + rough * 1.6 * Math.sin(this.time * 31) * Math.sin(this.time * 13.7);
    if (dt > 0) {
      const accel = clamp((car.speed - this.lastSpeed) / dt, -16, 12);
      this.pull += (accel - this.pull) * (1 - Math.exp(-5 * dt));
      this.lastSpeed = car.speed;
      this.dipSpeed += (-150 * this.dip - 15 * this.dipSpeed) * dt;
      this.dip = clamp(this.dip + this.dipSpeed * dt, -0.7, 0.4);
    }

    if (this.view === 'hood') {
      this.eye.copy(this.bonnet).applyQuaternion(rotation).add(position);
      this.look.set(0, 0.5 + wobble, 9).applyQuaternion(rotation).add(position);
      this.up.set(0, 1, 0).applyQuaternion(rotation);
      this.yaw = car.heading;
      this.height = position.y;
    } else if (this.view === 'cabin') {
      const travel = Math.atan2(car.velocity.x, car.velocity.z);
      const drift = car.speed > 3 ? clamp(wrap(travel - car.heading), -0.7, 0.7) * 0.55 : 0;
      this.gaze += (drift + car.steer * 0.22 - this.gaze) * (1 - Math.exp(-5 * dt));
      // A turn to the left throws the head to the right, the brakes throw it forward.
      const k = 1 - Math.exp(-7 * dt);
      this.lean.x += (clamp(-car.spin.y * car.speed * 0.0022, -0.045, 0.045) - this.lean.x) * k;
      this.lean.y += (this.dip * 0.09 - this.lean.y) * k;
      this.lean.z += (clamp(-this.pull * 0.004, -0.045, 0.05) - this.lean.z) * k;
      this.eye.copy(this.seat).add(this.lean).applyQuaternion(rotation).add(position);
      this.look.set(Math.sin(this.gaze), -0.045 + wobble * 0.1, Math.cos(this.gaze)).applyQuaternion(rotation).add(this.eye);
      this.up.set(clamp(-car.spin.y * 0.02, -0.04, 0.04), 1, 0).applyQuaternion(rotation);
      this.yaw = car.heading;
      this.height = position.y;
    } else {
      const far = this.view === 'far';
      const moving = clamp((speed - 2) / 6, 0, 1);
      const travel = Math.atan2(car.velocity.x, car.velocity.z);
      const drift = car.speed > 0 ? wrap(travel - car.heading) : 0;
      const wanted = car.heading + clamp(drift, -0.9, 0.9) * 0.5 * moving;
      this.yaw += wrap(wanted - this.yaw) * (1 - Math.exp(-lerp(3.2, 6.5, moving) * dt));
      this.height += (position.y - this.height) * (1 - Math.exp(-11 * dt));
      // The lens opens with speed and would make the car small, so the near camera moves in as much: the car keeps its size.
      const opened = (fov - rest) / 22;
      // Upright windows are narrow: from a little further away the whole car fits in.
      const back = lerp(far ? 8.8 + speed * 0.008 + this.pull * 0.055 : lerp(5.7, 3.45, opened) + this.pull * 0.03, cam.aspect < 1 ? 5.9 : 4.7, this.close);
      const rise = lerp((far ? 3.4 : lerp(1.95, 1.7, opened)) + this.dip, 1.05, this.close);
      const sin = Math.sin(this.yaw + this.orbit);
      const cos = Math.cos(this.yaw + this.orbit);
      this.eye.set(position.x - sin * back, this.height + rise, position.z - cos * back);
      this.eye.y = Math.max(this.eye.y, ground(this.eye.x, this.eye.z) + 0.8);
      const ahead = lerp(4, 0, this.close);
      this.look.set(position.x + sin * ahead, this.height + lerp(0.75, 0.12, this.close) + wobble, position.z + cos * ahead);
      this.up.set(0, 1, 0);
    }

    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-4 * dt));
      cam.updateProjectionMatrix();
    }
    this.direction.subVectors(this.look, this.eye);
    // Set directly: Object3D.lookAt works in world space, and this camera lives in a shifted parent.
    cam.position.copy(this.eye);
    cam.quaternion.setFromRotationMatrix(this.matrix.lookAt(this.eye, this.look, this.up));
  }
}
