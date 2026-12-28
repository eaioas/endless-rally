import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';

/** Fixed pool of little cubes: dust, spray, clods. The oldest one is reused when the pool is full. */
export class Debris {
  readonly mesh: InstancedMesh;
  private readonly pos: Float64Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly grow: Float32Array;
  private readonly weight: Float32Array;
  private readonly drag: Float32Array;
  private readonly spin: Quaternion[] = [];
  private next = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();

  constructor(
    private readonly count: number,
    /** Hot debris glows by itself: flames and sparks. */
    hot = false,
  ) {
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      hot ? new MeshBasicMaterial({ fog: false }) : new MeshLambertMaterial({ flatShading: true }),
      count,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.pos = new Float64Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1);
    this.life = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.grow = new Float32Array(count);
    this.weight = new Float32Array(count);
    this.drag = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.spin.push(new Quaternion(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize());
    }
  }

  spawn(at: Vector3, v: Vector3, color: Color, size: number, grow: number, life: number, weight: number, drag: number) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.pos.set([at.x, at.y, at.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.weight[i] = weight;
    this.drag[i] = drag;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number, base: Vector3, wind: Vector3) {
    this.mesh.position.copy(base);
    const { pos, vel } = this;
    for (let i = 0; i < this.count; i++) {
      const t = (this.age[i] += dt) / this.life[i];
      if (t >= 1) {
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      const k = i * 3;
      const slow = Math.exp(-this.drag[i] * dt);
      vel[k] = (vel[k] - wind.x) * slow + wind.x;
      vel[k + 1] = vel[k + 1] * slow - this.weight[i] * dt;
      vel[k + 2] = (vel[k + 2] - wind.z) * slow + wind.z;
      pos[k] += vel[k] * dt;
      pos[k + 1] += vel[k + 1] * dt;
      pos[k + 2] += vel[k + 2] * dt;
      // Swell quickly, then shrink to nothing instead of fading.
      const size = this.size[i] * (1 + this.grow[i] * Math.sqrt(t)) * Math.min(1, (1 - t) * 2.2);
      this.p.set(pos[k] - base.x, pos[k + 1] - base.y, pos[k + 2] - base.z);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.spin[i], this.s.setScalar(size)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial | MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}
