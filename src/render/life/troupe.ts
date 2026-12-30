import { Color, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, MeshLambertMaterial, type MeshBasicMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';

/** What animals, birds, people and windmill sails have in common: many moving copies of a few small meshes. */
export abstract class Troupe {
  readonly root = new Group();
  protected readonly hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  protected readonly m = new Matrix4();
  protected readonly m2 = new Matrix4();
  protected readonly p = new Vector3();
  protected readonly q = new Quaternion();
  protected readonly s = new Vector3();
  protected readonly e = new Euler();
  protected readonly c = new Color();

  constructor(
    protected readonly world: World,
    /** Everything is drawn relative to this point near the car, to stay precise far from the origin. */
    protected readonly base: Vector3,
  ) {}

  protected make(geometry: BufferGeometry, limit: number, material: MeshLambertMaterial | MeshBasicMaterial = this.hard, shadow = true): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, limit);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, new Color(1, 1, 1));
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    this.root.add(mesh);
    return mesh;
  }

  /** Call after the matrices of this frame have been written. */
  protected flush(mesh: InstancedMesh, count: number) {
    mesh.position.copy(this.base);
    mesh.count = count;
    // An empty list would still cost a draw call.
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const o of this.root.children as InstancedMesh[]) {
      o.geometry.dispose();
      o.dispose();
    }
  }
}

/** Removes everybody who belongs to a stretch of road that has been left behind. */
export function forget(list: { stretch: number }[], stretch: number) {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].stretch === stretch) list.splice(i, 1);
}
