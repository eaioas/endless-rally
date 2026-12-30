import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { approach, clamp, lerp } from '../../core/rng';
import type { Car } from '../../physics/car';
import { GLYPHS } from '../carPaint';
import { join, slab, solid, tube } from '../carShell';
import type { CabinPlan, Dial, Panel, Stick } from './cabin';

/** Points of an instrument panel to the metre. */
const FINE = 1100;
/** The needle of a dial runs from here around to the right, radians from the top. */
const FROM = -2.25;
const SWEEP = 4.5;
/** The wheel turns this many times further than the front wheels, standing and at speed: there they move only a little, and one should still see it. */
const RATIO = [2.6, 6.2];
const UP = new Vector3(0, 1, 0);

function digits(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number) {
  const cell = h / 5;
  const wide = (text.length * 4 - 1) * cell;
  [...text].forEach((ch, n) =>
    [...GLYPHS[ch]].forEach((bit, i) => {
      if (bit === '1') g.fillRect(x - wide / 2 + (n * 4 + (i % 3)) * cell, y - h / 2 + Math.floor(i / 3) * cell, cell + 0.5, cell + 0.5);
    }),
  );
}

/** The face of a panel: plate, dials with their scales, warning lamps. Seen by the driver, so left is left. lit = only what glows at night. */
function drawPanel(p: Panel, lit: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.round(p.size[0] * FINE);
  cv.height = Math.round(p.size[1] * FINE);
  const g = cv.getContext('2d')!;
  g.fillStyle = lit ? '#0a0a0b' : p.back;
  g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, cv.width, cv.height);
  const at = (x: number, y: number) => [cv.width / 2 - x * FINE, cv.height / 2 - y * FINE] as const;
  for (const d of p.dials) {
    const [x, y] = at(d.x, d.y);
    const r = d.r * FINE;
    const disc = (radius: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, radius, 0, 7);
      g.fill();
    };
    disc(r * 1.12, '#0b0d0f');
    disc(r * 1.04, lit ? '#141517' : '#59636a');
    disc(r * 0.97, p.face);
    const turn = (v: number) => FROM + (v / d.max) * SWEEP - Math.PI / 2;
    if (d.red !== undefined) {
      g.strokeStyle = '#e0301e';
      g.lineWidth = r * 0.12;
      g.beginPath();
      g.arc(x, y, r * 0.86, turn(d.red), turn(d.max));
      g.stroke();
    }
    g.strokeStyle = g.fillStyle = p.ink;
    for (let v = 0; v <= d.max + 0.001; v += d.step / 2) {
      const a = turn(v);
      const long = Math.round((v / d.step) * 2) % 2 === 0;
      g.lineWidth = long ? r * 0.07 : r * 0.04;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      g.lineTo(x + Math.cos(a) * r * (long ? 0.74 : 0.82), y + Math.sin(a) * r * (long ? 0.74 : 0.82));
      g.stroke();
      if (long && d.r > 0.034) digits(g, String(Math.round(v)), x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, r * 0.2);
    }
  }
  for (const [lx, ly, size, color] of p.lamps ?? []) {
    const [x, y] = at(lx, ly);
    g.fillStyle = '#0b0d0f';
    g.fillRect(x - (size * FINE) / 2 - 2, y - (size * FINE) / 2 - 2, size * FINE + 4, size * FINE + 4);
    g.fillStyle = color;
    g.fillRect(x - (size * FINE) / 2, y - (size * FINE) / 2, size * FINE, size * FINE);
  }
  return cv;
}

/** A display that is drawn anew whenever a figure on it changes. */
class Screen {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly g: CanvasRenderingContext2D;
  private readonly map: CanvasTexture;
  private shown = '';
  private wait = 0;

  constructor(private readonly panel: Panel) {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = Math.round((256 * panel.size[1]) / panel.size[0]);
    this.g = cv.getContext('2d')!;
    this.map = new CanvasTexture(cv);
    this.map.colorSpace = SRGBColorSpace;
    this.map.generateMipmaps = false;
    this.map.minFilter = LinearFilter;
    this.mesh = new Mesh(new PlaneGeometry(...panel.size), new MeshBasicMaterial({ map: this.map }));
  }

  update(car: Car, dt: number, dark: number) {
    // By day it is as bright as the board around it, at night it must not dazzle.
    this.mesh.material.color.setScalar(lerp(0.85, 0.5, dark));
    this.wait -= dt;
    if (this.wait > 0 && dt > 0) return;
    this.wait = 0.07;
    const { screen } = this.panel;
    const speed = String(Math.round(Math.abs(car.speed) * 3.6));
    const { gear, rpm } = car.drivetrain;
    const share = clamp(rpm / 1000 / screen!.maxRpm, 0, 1);
    const steps = Math.round(share * 24);
    const now = `${speed}|${gear}|${steps}`;
    if (now === this.shown) return;
    this.shown = now;
    const { g, map } = this;
    const { width: w, height: h } = g.canvas;
    g.fillStyle = '#05070a';
    g.fillRect(0, 0, w, h);
    // Lights along the top: green, yellow, red, then it is time to shift.
    const lit = clamp((share - 0.55) / 0.4, 0, 1) * 10;
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i < lit ? (i < 4 ? '#35d04f' : i < 7 ? '#f2c61c' : '#ff3322') : '#1a2026';
      g.fillRect(w * 0.06 + (i * w * 0.88) / 10, h * 0.05, w * 0.066, h * 0.1);
    }
    for (let i = 0; i < 24; i++) {
      g.fillStyle = i < steps ? (i > 19 ? '#ff3322' : screen!.accent) : '#141a20';
      g.fillRect(w * 0.05 + (i * w * 0.9) / 24, h * (0.36 - 0.12 * (i / 24)), w * 0.028, h * (0.06 + 0.12 * (i / 24)));
    }
    const big = gear < 0 ? 'R' : String(gear);
    const [middle, side] = screen!.order === 'gear' ? [big, speed] : [speed, big];
    g.fillStyle = screen!.ink;
    digits(g, middle, w * (screen!.order === 'gear' ? 0.24 : 0.36), h * 0.69, h * 0.44);
    g.fillStyle = screen!.accent;
    digits(g, side, w * (screen!.order === 'gear' ? 0.68 : 0.84), h * 0.69, h * (screen!.order === 'gear' ? 0.34 : 0.4));
    map.needsUpdate = true;
  }

  dispose() {
    this.map.dispose();
    this.mesh.material.dispose();
  }
}

/** Rim, spokes and hub, lying in the plane of x and y; the driver looks at it along z. */
function wheelOf(o: CabinPlan['wheel']): BufferGeometry {
  const parts = [solid(new TorusGeometry(o.r, 0.0165, 9, 36), o.rim), solid(new CylinderGeometry(0.038, 0.042, 0.03, 16).rotateX(Math.PI / 2).translate(0, 0, 0.012), o.metal), solid(new CylinderGeometry(0.026, 0.026, 0.034, 14).rotateX(Math.PI / 2).translate(0, 0, 0.006), o.hub)];
  for (const a of o.spokes) {
    parts.push(solid(new BoxGeometry(0.042, o.r - 0.03, 0.005).translate(0, (o.r + 0.03) / 2, 0.018).rotateZ(a), o.metal));
    parts.push(solid(new CylinderGeometry(0.009, 0.009, 0.007, 10).rotateX(Math.PI / 2).translate(0, o.r * 0.56, 0.018).rotateZ(a), '#0c0e10'));
  }
  // Buttons on the spokes, where the thumbs reach them.
  o.buttons?.forEach((color, i) => {
    const side = i % 2 ? -1 : 1;
    parts.push(solid(new CylinderGeometry(0.0095, 0.0095, 0.012, 10).rotateX(Math.PI / 2).translate(side * (0.07 + (i >> 1) * 0.026), i % 4 < 2 ? 0.012 : -0.014, 0.006), color));
  });
  // A mark at the top shows where straight ahead is.
  if (o.mark) parts.push(solid(new TorusGeometry(o.r, 0.0175, 9, 4, 0.16).rotateZ(Math.PI / 2 - 0.08), o.mark));
  return join(parts);
}

/** Fingers around a rim or a knob. */
const glove = () => join([slab(0.055, 0.095, 0.05, 0, 0, -0.012, '#20252b', 0.022), slab(0.06, 0.08, 0.03, 0, 0, 0.018, '#2b3138', 0.014), slab(0.03, 0.05, 0.03, 0.02, 0.045, -0.015, '#2b3138', 0.012), slab(0.058, 0.02, 0.054, 0, -0.045, -0.014, '#c9c3b2', 0.008)]);

const stickOf = (o: Stick) =>
  join([
    tube([0, 0, 0], [0, o.long, 0], 0.009, '#aab2b6'),
    solid(new SphereGeometry(0.024, 12, 9).translate(0, o.long, 0), o.color),
  ]);

interface Needle {
  mesh: Mesh;
  dial: Dial;
  shown: number;
}

/** What the driver sees and moves: wheel, own hands, levers, needles. Built only when somebody sits down in the car. */
export class Cockpit {
  readonly root = new Group();
  private readonly wheel = new Group();
  private readonly hands: { mesh: Mesh; arm: Mesh; side: number; elbow: Vector3; reach: number }[] = [];
  private readonly gear: Group;
  private readonly brake: Group;
  private readonly needles: Needle[] = [];
  private readonly screens: Screen[] = [];
  private readonly glowing: MeshLambertMaterial[] = [];
  private last = 1;
  private shifting = 0;
  private pulled = 0;
  private readonly v = new Vector3();
  private readonly way = new Vector3();
  private readonly q = new Quaternion();

  constructor(
    private readonly plan: CabinPlan,
    private readonly material: MeshLambertMaterial,
  ) {
    const { root, wheel } = this;
    const o = plan.wheel;
    const x = plan.side * plan.apart;
    wheel.position.set(x, o.y, o.z);
    wheel.rotation.x = o.tilt;
    wheel.add(new Mesh(wheelOf(o), material));
    root.add(wheel);
    for (const p of plan.panels) this.mount(p);
    this.gear = this.stick(plan.gear);
    this.brake = this.stick(plan.brake);
    for (const side of [1, -1]) {
      const mesh = new Mesh(glove(), material);
      const sleeve = solid(new CylinderGeometry(0.036, 0.05, 1, 9, 1, true).translate(0, 0.5, 0), plan.suit);
      const arm = new Mesh(sleeve, material);
      root.add(mesh, arm);
      this.hands.push({ mesh, arm, side, elbow: new Vector3(x + side * 0.25, o.y - 0.24, plan.eye[1] + 0.12), reach: 0 });
    }
  }

  private stick(o: Stick): Group {
    const g = new Group();
    g.position.set(...o.at);
    g.rotation.x = o.lean;
    g.add(new Mesh(stickOf(o), this.material));
    this.root.add(g);
    return g;
  }

  /** Puts something flat where a panel is, facing the driver, who looks forward. */
  private board(p: Panel): Group {
    const group = new Group();
    group.position.set(...p.at);
    group.rotation.set(-p.tilt, Math.PI, 0, 'YXZ');
    this.root.add(group);
    return group;
  }

  private mount(p: Panel) {
    if (p.screen) {
      const screen = new Screen(p);
      this.board(p).add(screen.mesh);
      this.screens.push(screen);
      return;
    }
    const [map, emissiveMap] = [false, true].map((lit) => {
      const t = new CanvasTexture(drawPanel(p, lit));
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    const face = new MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap, emissiveIntensity: 0 });
    const board = new Mesh(new PlaneGeometry(...p.size), face);
    const group = this.board(p);
    group.add(board);
    const ink = new MeshLambertMaterial({ color: p.needle, emissive: p.needle, emissiveIntensity: 0 });
    this.glowing.push(face, ink);
    for (const dial of p.dials) {
      const g = new BoxGeometry(dial.r * 0.075, dial.r * 0.92, 0.002).translate(0, dial.r * 0.34, 0);
      const mesh = new Mesh(g, ink);
      mesh.position.set(-dial.x, dial.y, 0.004);
      group.add(mesh);
      this.needles.push({ mesh, dial, shown: 0 });
    }
  }

  /** dark = 0..1: the instruments are lit at night. brake = 0..1 how far the handbrake is pulled. */
  update(car: Car, dt: number, dark: number, brake: number) {
    const { plan, wheel, gear } = this;
    // Looking forward, left is +x: the top of the wheel goes there in a turn to the left.
    wheel.rotation.z = clamp(-car.steer * lerp(RATIO[0], RATIO[1], clamp(Math.abs(car.speed) / 32, 0, 1)), -2.1, 2.1);
    wheel.updateMatrix();

    const now = car.drivetrain.gear;
    if (now !== this.last) {
      this.last = now;
      this.shifting = 0.34;
    }
    this.shifting = Math.max(0, this.shifting - dt);
    this.pulled += (brake - this.pulled) * (1 - Math.exp(-18 * dt));
    const place = now < 0 ? 5 : clamp(now - 1, 0, 5);
    const k = 1 - Math.exp(-22 * dt);
    gear.rotation.x += (plan.gear.lean + (place % 2 ? -0.13 : 0.13) - gear.rotation.x) * k;
    gear.rotation.z += (((place >> 1) - 1) * 0.12 - gear.rotation.z) * k;
    this.brake.rotation.x = plan.brake.lean - this.pulled * 0.5;

    for (const h of this.hands) {
      // The hand beside the levers leaves the wheel for them.
      const free = h.side === -plan.side;
      const wants = free && (this.pulled > 0.25 || this.shifting > 0) ? 1 : 0;
      h.reach = dt > 0 ? approach(h.reach, wants, dt * 9) : wants;
      const { mesh, arm, elbow } = h;
      mesh.position.set(h.side * plan.wheel.r, 0.035, -0.004).applyMatrix4(wheel.matrix);
      mesh.quaternion.copy(wheel.quaternion);
      if (h.reach > 0) {
        const lever = this.pulled > 0.25 ? this.brake : gear;
        const stick = lever === gear ? plan.gear : plan.brake;
        lever.updateMatrix();
        this.v.set(0, stick.long, 0).applyMatrix4(lever.matrix);
        mesh.position.lerp(this.v, h.reach);
        mesh.quaternion.slerp(lever.quaternion, h.reach);
      }
      this.way.subVectors(mesh.position, elbow);
      const long = this.way.length();
      arm.position.copy(elbow);
      arm.quaternion.copy(this.q.setFromUnitVectors(UP, this.way.divideScalar(long)));
      arm.scale.set(1, Math.max(0.1, long - 0.03), 1);
    }

    for (const n of this.needles) {
      const { dial } = n;
      const value =
        dial.shows === 'rpm' ? car.drivetrain.rpm / 1000 / dial.max
        : dial.shows === 'speed' ? (Math.abs(car.speed) * 3.6) / dial.max
        : dial.shows === 'boost' ? car.drivetrain.boost
        : (dial.rest ?? 0.4);
      n.shown += (clamp(value, 0, 1.04) - n.shown) * (dt > 0 ? 1 - Math.exp(-14 * dt) : 1);
      n.mesh.rotation.z = -(FROM + n.shown * SWEEP);
    }
    for (const m of this.glowing) m.emissiveIntensity = lerp(0, 0.75, dark);
    for (const s of this.screens) s.update(car, dt, dark);
  }

  dispose() {
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    for (const s of this.screens) s.dispose();
    for (const m of this.glowing) {
      m.map?.dispose();
      m.emissiveMap?.dispose();
      m.dispose();
    }
    this.root.removeFromParent();
  }
}
