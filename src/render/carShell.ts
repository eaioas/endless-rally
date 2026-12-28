import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep } from '../core/rng';

export type Key = [z: number, value: number];
export type Curve = (z: number) => number;
type Hex = number | string;

/** Value along the car from a few key points, straight lines between them. */
export function curve(keys: Key[]): Curve {
  const k = [...keys].sort((p, q) => p[0] - q[0]);
  return (z) => {
    if (z <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (z <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (z - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
    }
    return k[k.length - 1][1];
  };
}

/** Lines of one car. Lengths run from the middle of the wheelbase, forward is positive. */
export interface Plan {
  /** Half the wheelbase, half the track. */
  axle: number;
  track: number;
  nose: number;
  tail: number;
  archR: number;
  flare: number;
  /** How far beyond the arch the swelling of the wing reaches: 1 = square box, 1.6 = soft blister. */
  swell: number;
  top: Curve;
  belt: Curve;
  half: Curve;
  sill: Curve;
  cab: { front: number; roofFront: number; roofBack: number; back: number; roof: Curve; low: Curve; high: Curve };
}

export const WHEEL_R = 0.33;
export const WHEEL_W = 0.235;
export const WHEEL_Y = -0.22;

/** Skins half-sections (outer edge to centre line) into a surface mirrored left to right. */
function loft(sections: { z: number; pts: [number, number][] }[], caps: boolean): BufferGeometry {
  const out: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => {
    out.push(...a, ...b, ...c, -c[0], c[1], c[2], -b[0], b[1], b[2], -a[0], a[1], a[2]);
  };
  for (let i = 1; i < sections.length; i++) {
    const s = sections[i - 1];
    const t = sections[i];
    for (let k = 1; k < s.pts.length; k++) {
      const a = [...s.pts[k - 1], s.z];
      const b = [...s.pts[k], s.z];
      const c = [...t.pts[k], t.z];
      const d = [...t.pts[k - 1], t.z];
      tri(a, b, c);
      tri(a, c, d);
    }
  }
  if (caps) {
    for (const [s, front] of [[sections[0], false], [sections[sections.length - 1], true]] as const) {
      const c = [0, (s.pts[0][1] + s.pts[s.pts.length - 1][1]) / 2, s.z];
      const ring: [number, number][] = [[0, s.pts[0][1]], ...s.pts];
      for (let k = 1; k < ring.length; k++) {
        const a = [...ring[k - 1], s.z];
        const b = [...ring[k], s.z];
        if (front) tri(a, b, c);
        else tri(b, a, c);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  return g;
}

/** Bonnet, wings, doors and tail in one skin, with the wheel arches cut into its lower edge. */
export function bodyShell(p: Plan): BufferGeometry {
  const zs = new Set<number>([p.nose, p.tail]);
  const put = (z: number) => {
    if (z > p.tail && z < p.nose) zs.add(+z.toFixed(3));
  };
  for (let z = p.tail; z < p.nose; z += 0.1) put(z);
  for (const e of [0.02, 0.05, 0.1]) {
    put(p.nose - e);
    put(p.tail + e);
  }
  for (const c of [p.axle, -p.axle]) {
    for (const k of [0, 0.22, 0.42, 0.6, 0.75, 0.87, 0.95, 0.995, 1.06, 1.2, p.swell]) {
      put(c + k * p.archR);
      put(c - k * p.archR);
    }
  }
  const sections = [...zs].sort((a, b) => a - b).map((z) => {
    const w = p.half(z);
    const belt = p.belt(z);
    const top = p.top(z);
    let sill = p.sill(z);
    let flare = 0;
    for (const c of [p.axle, -p.axle]) {
      const d = Math.abs(z - c);
      if (d < p.archR) sill = Math.max(sill, WHEEL_Y + 0.02 + Math.sqrt(p.archR ** 2 - d * d));
      flare = Math.max(flare, smoothstep(p.archR * p.swell, p.archR * 1.02, d));
    }
    flare *= p.flare;
    const mid = Math.max(sill + 0.03, lerp(p.sill(z), belt, 0.62));
    const pts: [number, number][] = [
      [w - 0.13, sill],
      [w + flare - 0.012, sill],
      [w + flare, sill + 0.03],
      [w + flare, mid],
      [w + flare * 0.55, Math.max(mid + 0.02, belt - 0.05)],
      [w - 0.012, belt],
      [w - 0.055, belt + (top - belt) * 0.55],
      [w * 0.7, top - 0.012],
      [w * 0.35, top - 0.002],
      [0, top],
    ];
    return { z, pts };
  });
  return loft(sections, true);
}

/** Height at which the glass house grows out of the body. */
export const cabinBase = (p: Plan, z: number) => Math.min(p.top(z) - 0.04, p.cab.roof(z) - 0.005);

export function cabinShell(p: Plan): BufferGeometry {
  const c = p.cab;
  const zs = [c.roofFront, c.roofBack, c.roofFront + 0.04, c.roofBack - 0.05];
  for (let i = 0; i <= 26; i++) zs.push(lerp(c.back, c.front, i / 26));
  const sections = [...new Set(zs.map((z) => +z.toFixed(3)))].sort((a, b) => a - b).map((z) => {
    const y1 = c.roof(z);
    const y0 = cabinBase(p, z);
    const low = c.low(z);
    const high = lerp(low, c.high(z), clamp((y1 - y0) / 0.42, 0, 1));
    const pts: [number, number][] = [
      [low, y0],
      [lerp(low, high, 0.5) + 0.008, lerp(y0, y1, 0.5)],
      [high, y1 - 0.035],
      [high - 0.045, y1 - 0.004],
      [high * 0.5, y1 + 0.012],
      [0, y1 + 0.016],
    ];
    return { z, pts };
  });
  return loft(sections, false);
}

/** The drawing the paint is taken from: one strip per side of the car, 230 pixels to the metre. */
export const SHEET = { w: 1024, h: 1600, scale: 230, right: 368, top: 736, ends: 1180, front: 480, z0: -2.2, y0: -0.45, x0: 1.02 };

/** Texture coordinates by the way each facet looks: sides, top, nose and tail have their own drawings. */
export function unwrap(g: BufferGeometry, p: Plan, body: boolean): BufferGeometry {
  const S = SHEET;
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const v = [new Vector3(), new Vector3(), new Vector3()];
  const e1 = new Vector3();
  const e2 = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(pos, i + k));
    n.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize();
    const mx = (v[0].x + v[1].x + v[2].x) / 3;
    const my = (v[0].y + v[1].y + v[2].y) / 3;
    const mz = (v[0].z + v[1].z + v[2].z) / 3;
    // Wings and arches always take the side drawing, whichever way their facets lean.
    const flank = body && Math.abs(mx) > p.half(mz) * 0.86 && my < p.belt(mz) + 0.03 && mz > p.tail + 0.03 && mz < p.nose - 0.03;
    if (flank) n.set(Math.sign(mx), 0, 0);
    v.forEach((q, k) => {
      let x: number;
      let y: number;
      if (Math.abs(n.x) > 0.62) {
        x = (n.x > 0 ? -q.z - S.z0 : q.z - S.z0) * S.scale;
        y = (n.x > 0 ? 0 : S.right) + (1.1 - (q.y - S.y0)) * S.scale + 60;
      } else if (Math.abs(n.z) > 0.8) {
        x = (n.z < 0 ? 0 : S.front) + ((n.z < 0 ? -q.x : q.x) + S.x0) * S.scale;
        y = S.ends + (0.55 - q.y) * S.scale + 10;
      } else {
        x = (q.z - S.z0) * S.scale;
        y = S.top + (0.96 - q.x) * S.scale;
      }
      uv.set([x / S.w, 1 - y / S.h], (i + k) * 2);
    });
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

export function skin(p: Plan): BufferGeometry {
  return join([unwrap(toCreasedNormals(bodyShell(p), 0.62), p, true), unwrap(toCreasedNormals(cabinShell(p), 0.62), p, false)]);
}

export function join(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('Car parts have different attributes');
  return g;
}

// --- Bolt-on parts, each painted one colour

export function solid(g: BufferGeometry, color: Hex): BufferGeometry {
  const n = toCreasedNormals(g.index ? g.toNonIndexed() : g, 0.7);
  n.deleteAttribute('uv');
  const c = new Color(color);
  const col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new BufferAttribute(col, 3));
  return n;
}

export const slab = (w: number, h: number, l: number, x: number, y: number, z: number, color: Hex, r = 0.025) =>
  solid(new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2.1, h / 2.1, l / 2.1)).translate(x, y, z), color);

export const barrel = (r: number, depth: number, x: number, y: number, z: number, color: Hex, front = r) =>
  solid(new CylinderGeometry(front, r, depth, 18).rotateX(Math.PI / 2).translate(x, y, z), color);

/** Wing section: rounded front edge, thin tail, slight camber. */
export function wing(w: number, chord: number, thick: number, tilt: number, y: number, z: number, color: Hex): BufferGeometry {
  const s = new Shape();
  s.moveTo(chord / 2, 0);
  s.quadraticCurveTo(chord / 2, thick, chord * 0.2, thick);
  s.quadraticCurveTo(-chord * 0.2, thick, -chord / 2, thick * 0.35);
  s.lineTo(-chord / 2, thick * 0.1);
  s.quadraticCurveTo(0, -thick * 0.2, chord / 2, 0);
  const g = new ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 5 });
  g.translate(0, 0, -w / 2).rotateY(-Math.PI / 2).rotateX(-tilt).translate(0, y, z);
  return solid(g, color);
}

/** Flat plate standing along the car, cut to a side profile given as [z, y] corners. */
export function fin(profile: [number, number][], thick: number, x: number, color: Hex): BufferGeometry {
  const s = new Shape(profile.map(([z, y]) => new Vector2(z, y)));
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1 });
  return solid(g.translate(0, 0, -thick / 2).rotateY(-Math.PI / 2).translate(x, 0, 0), color);
}

/** Mud flap hanging slightly backwards. */
export const flap = (x: number, z: number, color: Hex) =>
  solid(new RoundedBoxGeometry(WHEEL_W + 0.02, 0.27, 0.016, 1, 0.006).rotateX(0.16).translate(x, WHEEL_Y - 0.04, z), color);

export type Rim = 'spokes' | 'five' | 'dish' | 'mesh';

export function wheelGeometry(rim: Rim, color: Hex): BufferGeometry {
  const R = WHEEL_R;
  const W = WHEEL_W / 2;
  const parts: BufferGeometry[] = [];
  const lathe = (pts: [number, number][], c: Hex) =>
    solid(new LatheGeometry(pts.map(([r, y]) => new Vector2(Math.max(r, 0.0001), y)), 26).rotateZ(-Math.PI / 2), c);
  parts.push(lathe([[R * 0.66, -W], [R * 0.9, -W * 1.02], [R * 0.985, -W * 0.78], [R, -W * 0.5], [R, W * 0.5], [R * 0.985, W * 0.78], [R * 0.9, W * 1.02], [R * 0.66, W]], 0x1b1c1f));
  for (let i = 0; i < 26; i++) {
    parts.push(solid(new BoxGeometry(W * 1.9, 0.014, 0.03).translate(0, R + 0.002, 0).rotateX((i / 26) * Math.PI * 2), 0x141518));
  }
  const shade = new Color(color).multiplyScalar(0.4).getHex();
  // The flank of the tyre catches a little light, with a thin pale line around it.
  for (const s of [1, -1]) {
    const flank = (r0: number, r1: number, out: number, c: Hex) => {
      const pts: [number, number][] = [[R * r0, s * W * out], [R * r1, s * W * (out - 0.015)]];
      parts.push(lathe(s > 0 ? pts.reverse() : pts, c));
    };
    flank(0.71, 0.9, 1.045, 0x2b2d31);
    flank(0.8, 0.825, 1.06, 0xb9b6aa);
    if (rim !== 'dish') parts.push(solid(new CylinderGeometry(R * 0.44, R * 0.44, 0.012, 20).rotateZ(Math.PI / 2).translate(-s * W * 0.58, 0, 0), 0x8d979c));
  }
  for (const s of [1, -1]) {
    const bowl: [number, number][] = [[R * 0.67, W * 0.98], [R * 0.7, W * 1.03], [R * 0.62, W * 0.98], [R * 0.58, W * 0.55], [0, W * 0.5]];
    parts.push(lathe((s > 0 ? bowl : [...bowl].reverse()).map(([r, y]) => [r, y * s]), rim === 'dish' ? color : shade));
    const spokes = rim === 'spokes' ? 8 : rim === 'mesh' ? 16 : rim === 'five' ? 5 : 0;
    for (let i = 0; i < spokes; i++) {
      const thick = rim === 'five' ? 0.085 : rim === 'mesh' ? 0.02 : 0.045;
      const lean = rim === 'mesh' ? (i % 2 ? 0.45 : -0.45) : 0;
      // Plain boxes: rounded edges two millimetres wide were three quarters of all triangles of a wheel.
      const g = new BoxGeometry(0.03, R * 0.56, thick).rotateX(lean).translate(-s * W * 0.72, R * 0.37, 0);
      parts.push(solid(g.rotateX(((rim === 'mesh' ? Math.floor(i / 2) * 2 : i) / spokes) * Math.PI * 2), color));
    }
    if (rim === 'dish') {
      // A flat cover with a ring of cooling holes.
      parts.push(solid(new CylinderGeometry(R * 0.6, R * 0.6, 0.02, 22).rotateZ(Math.PI / 2).translate(-s * W * 0.86, 0, 0), color));
      for (let i = 0; i < 9; i++) {
        parts.push(solid(new CylinderGeometry(0.02, 0.02, 0.026, 8).rotateZ(Math.PI / 2).translate(-s * W * 0.86, R * 0.44, 0).rotateX((i / 9) * Math.PI * 2), 0x15171a));
      }
    }
    parts.push(solid(new CylinderGeometry(R * 0.15, R * 0.18, 0.05, 12).rotateZ(Math.PI / 2).translate(-s * W * 0.76, 0, 0), color));
  }
  return join(parts);
}
