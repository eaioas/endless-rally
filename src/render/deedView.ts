import { BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, type BufferGeometry, type Quaternion, type Vector3 } from 'three';
import type { Prop } from '../world/props';
import { weave } from './atmosphere';
import { BOARD, parcelShape } from './deedShapes';
import { FIGURES, STROKES, box, merge } from './shapes';

const LIT = { best: new Color(0xf7c92b), now: new Color(0xf4f6f0) };
const DARK = new Color(0x24363a);
const PLACES = 3;

/** The moving part of the things to do: figures on the nearest radar board and the parcel on the roof. */
export class DeedView {
  readonly root = new Group();
  private readonly lamps = weave(new MeshBasicMaterial({ vertexColors: true }), { bright: true });
  private readonly card = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  private readonly board: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly parcel: Mesh;
  /** Vertices of one stroke. */
  private readonly each: number;
  private shown = '';

  constructor() {
    const k = BOARD.size / 2;
    const strokes: BufferGeometry[] = [];
    for (let i = 0; i < PLACES; i++) {
      for (const [x, y, wide] of STROKES) strokes.push(box((wide ? 0.98 : 0.24) * k, (wide ? 0.24 : 0.98) * k, 0.02, (i - 1) * k * 1.7 + x * k, BOARD.y + y * k, BOARD.z, 0xffffff));
    }
    this.each = strokes[0].attributes.position.count;
    this.board = new Mesh(merge(strokes), this.lamps);
    this.parcel = new Mesh(parcelShape(), this.card);
    this.parcel.castShadow = true;
    this.board.visible = this.parcel.visible = false;
    this.root.add(this.board, this.parcel);
  }

  /** Puts a number on a radar board. post = the board itself, null hides the figures. */
  radar(post: Prop | null, value: number, live: boolean) {
    this.board.visible = post !== null && !post.broken;
    if (!post) return;
    // Things from PropField stand a little into the ground.
    this.board.position.set(post.x, post.y - 0.06, post.z);
    this.board.rotation.y = post.turn;
    const text = value > 0 ? String(Math.min(999, Math.round(value))).padStart(PLACES, ' ') : '';
    const key = `${text}${live}`;
    if (key === this.shown) return;
    this.shown = key;
    const colors = this.board.geometry.attributes.color as BufferAttribute;
    for (let i = 0; i < PLACES; i++) {
      const lit = text[i] && text[i] !== ' ' ? FIGURES[Number(text[i])] : '0000000';
      for (let n = 0; n < 7; n++) {
        const c = lit[n] === '1' ? (live ? LIT.now : LIT.best) : DARK;
        const from = (i * 7 + n) * this.each;
        for (let v = from; v < from + this.each; v++) colors.setXYZ(v, c.r, c.g, c.b);
      }
    }
    colors.needsUpdate = true;
  }

  /** roof = height of the roof above the middle of the car. */
  carry(on: boolean, position: Vector3, rotation: Quaternion, roof: number) {
    this.parcel.visible = on;
    if (!on) return;
    this.parcel.position.set(0, roof - 0.02, -0.36).applyQuaternion(rotation).add(position);
    this.parcel.quaternion.copy(rotation);
  }

  dispose() {
    this.board.geometry.dispose();
    this.parcel.geometry.dispose();
    this.lamps.dispose();
    this.card.dispose();
    this.root.removeFromParent();
  }
}
