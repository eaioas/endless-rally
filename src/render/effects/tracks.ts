import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, MeshLambertMaterial, Vector3 } from 'three';

/** Tyre marks: a ring of flat quads laid on the ground behind each wheel. */
export class Tracks {
  readonly mesh: Mesh;
  private readonly count = 2600;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly last = [0, 1, 2, 3].map(() => ({ on: false, l: new Vector3(), r: new Vector3(), a: 0 }));
  private next = 0;
  private readonly base = new Vector3(Infinity, 0, 0);
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor() {
    this.pos = new Float32Array(this.count * 12);
    this.col = new Float32Array(this.count * 16);
    const index = new Uint16Array(this.count * 6);
    for (let i = 0; i < this.count; i++) index.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    // Lit like the ground it lies on, so marks do not glow at night.
    const up = new Float32Array(this.count * 12);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('normal', new BufferAttribute(up, 3));
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      g,
      new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    );
    this.mesh.frustumCulled = false;
  }

  clear() {
    this.col.fill(0);
    this.send('color', 0, this.col.length);
    for (const w of this.last) w.on = false;
  }

  /** Only what has changed goes to the graphics card: all marks together are 280 kilobytes. */
  private send(name: 'position' | 'color', from: number, count: number) {
    const a = this.mesh.geometry.attributes[name] as BufferAttribute;
    a.addUpdateRange(from, count);
    a.needsUpdate = true;
  }

  lay(i: number, contact: Vector3, side: Vector3, color: Color, strength: number) {
    const w = this.last[i];
    if (strength < 0.03) {
      w.on = false;
      return;
    }
    if (Math.abs(contact.x - this.base.x) + Math.abs(contact.z - this.base.z) > 900) {
      this.base.copy(contact);
      this.mesh.position.copy(contact);
      this.clear();
    }
    const l = this.a.copy(contact).addScaledVector(side, 0.11);
    const r = this.b.copy(contact).addScaledVector(side, -0.11);
    l.y += 0.025;
    r.y += 0.025;
    l.sub(this.base);
    r.sub(this.base);
    if (w.on) {
      const d = w.l.distanceTo(l);
      if (d < 0.35) return;
      if (d < 4) {
        const n = this.next;
        this.next = (n + 1) % this.count;
        this.pos.set([w.l.x, w.l.y, w.l.z, w.r.x, w.r.y, w.r.z, l.x, l.y, l.z, r.x, r.y, r.z], n * 12);
        const { r: cr, g: cg, b: cb } = color;
        this.col.set([cr, cg, cb, w.a, cr, cg, cb, w.a, cr, cg, cb, strength, cr, cg, cb, strength], n * 16);
        this.send('position', n * 12, 12);
        this.send('color', n * 16, 16);
      }
    }
    w.on = true;
    w.l.copy(l);
    w.r.copy(r);
    w.a = strength;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
  }
}
