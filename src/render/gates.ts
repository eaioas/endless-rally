import { BoxGeometry, Group, Mesh, MeshLambertMaterial, type BufferGeometry } from 'three';
import { weave } from './atmosphere';
import { merge, paint } from './shapes';
import type { StageRun } from '../modes/stage';
import { STAGE_START } from '../modes/stage';
import type { World } from '../world/world';

const box = (w: number, h: number, l: number, x: number, y: number, z: number, hex: number) =>
  paint(new BoxGeometry(w, h, l).translate(x, y, z), hex);

const INK = 0x1b2a2d;
const WHITE = 0xf4f6f0;

/** Arch across the road: red for the start, chequered for the finish, as at a real rally. */
function arch(half: number, kind: 'start' | 'finish'): BufferGeometry {
  const parts = [box(0.28, 5, 0.28, half, 2.2, 0, INK), box(0.28, 5, 0.28, -half, 2.2, 0, INK)];
  const cells = 16;
  const w = (half * 2 + 0.28) / cells;
  for (let i = 0; i < cells; i++) {
    for (let r = 0; r < 3; r++) {
      const hex = kind === 'start' ? (r === 1 ? WHITE : 0xd8382b) : (i + r) % 2 ? WHITE : INK;
      parts.push(box(w, 0.36, 0.2, -half - 0.14 + (i + 0.5) * w, 4.05 + r * 0.36, 0, hex));
    }
  }
  return merge(parts);
}

/** Yellow boards on both sides mark a split. */
function boards(half: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const s of [half, -half]) {
    parts.push(box(0.1, 2, 0.1, s, 0.8, 0, INK), box(1, 1, 0.08, s, 2.1, 0, 0xf7c92b), box(0.62, 0.14, 0.12, s, 2.1, 0, INK), box(0.14, 0.62, 0.12, s, 2.1, 0, INK));
  }
  return merge(parts);
}

export class Gates {
  readonly root = new Group();
  private readonly material = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));

  constructor(world: World, run: StageRun) {
    const road = world.terrain.road;
    road.ensureLength(run.finish + 300);
    const put = (s: number, make: (half: number) => BufferGeometry, solid: boolean) => {
      const half = road.at(road.halfWidth, s) + 1.1;
      const mesh = new Mesh(make(half), this.material);
      const h = road.at(road.heading, s);
      mesh.position.set(road.at(road.x, s), road.at(road.y, s), road.at(road.z, s));
      mesh.rotation.y = h;
      mesh.castShadow = true;
      this.root.add(mesh);
      for (const side of [1, -1]) {
        const x = mesh.position.x + Math.cos(h) * half * side;
        const z = mesh.position.z - Math.sin(h) * half * side;
        if (solid) world.extras.push({ x, y: world.height(x, z), z, radius: 0.2, height: 5, type: 'solid', broken: false });
      }
    };
    put(STAGE_START + 5, (half) => arch(half, 'start'), true);
    for (const s of run.checkpoints) put(s, boards, false);
    put(run.finish, (half) => arch(half, 'finish'), true);
  }

  dispose() {
    for (const m of this.root.children as Mesh[]) m.geometry.dispose();
    this.material.dispose();
    this.root.removeFromParent();
  }
}
