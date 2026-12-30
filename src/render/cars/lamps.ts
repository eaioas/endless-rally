import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import { bodyShell, type Plan } from '../carShell';
import type { P2 } from './parts';

/**
 * Lamps as they are on real cars: a pane that follows the bend of the body, with a thin dark gap around it,
 * and inside it bowls, bulbs, ribs and coloured fields. Everything is laid onto the shell itself, so nothing stands off it.
 */
export interface Light {
  /** Seen by day. */
  parts: BufferGeometry[];
  /** What shines with the headlights on, and what the brakes light up. */
  glow: BufferGeometry[];
  stop: BufferGeometry[];
}

export const gather = (...list: Light[]): Light => ({ parts: list.flatMap((l) => l.parts), glow: list.flatMap((l) => l.glow), stop: list.flatMap((l) => l.stop) });

type Shade = string | ((u: number, v: number) => Color);
const mixed = (a: string, b: string) => {
  const [from, to] = [new Color(a), new Color(b)];
  return (t: number) => from.clone().lerp(to, clamp(t, 0, 1));
};

/** Triangles of the left half of a shell, nine numbers each. */
const shells = new WeakMap<Plan, Float32Array>();
function shellOf(p: Plan): Float32Array {
  let found = shells.get(p);
  if (!found) {
    const g = bodyShell(p);
    const all = g.attributes.position.array;
    const out: number[] = [];
    for (let i = 0; i < all.length; i += 9) if (all[i] + all[i + 3] + all[i + 6] > 0) for (let k = 0; k < 9; k++) out.push(all[i + k]);
    g.dispose();
    found = Float32Array.from(out);
    shells.set(p, found);
  }
  return found;
}

/** Even bend over a lamp: height, slopes and roundings. */
const bend = (u: number, v: number) => [1, u * 5, v * 5, u * u * 25, u * v * 25, v * v * 25];

/** rows = six factors and the value they should give. */
function leastSquares(rows: number[][]): number[] {
  const m = Array.from({ length: 6 }, (_, i) => Array.from({ length: 7 }, (_, j) => rows.reduce((n, q) => n + q[i] * q[j], i === j ? 1e-4 : 0)));
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 6; k++) {
      if (k === i) continue;
      const f = m[k][i] / m[i][i];
      for (let j = i; j < 7; j++) m[k][j] -= f * m[i][j];
    }
  }
  return m.map((q, i) => q[6] / q[i]);
}

/** A place on the left flank of nose or tail and the way it looks: turn = around the corner, lean = up, radians. */
export class Spot {
  private readonly n: Vector3;
  private readonly u: Vector3;
  private readonly v: Vector3;
  private readonly at: Vector3;
  private readonly near: number[] = [];
  /** How deep behind the plane of the lamp the body lies in its middle. */
  private readonly depth: number;
  private even: number[] | null = null;

  /** end = 1 at the nose, -1 at the tail. In the plane of the lamp u runs outwards and v up. */
  constructor(
    p: Plan,
    readonly end: 1 | -1,
    at: [number, number, number],
    turn: number,
    lean: number,
  ) {
    const [st, ct, sl, cl] = [Math.sin(turn), Math.cos(turn), Math.sin(lean), Math.cos(lean)];
    this.n = new Vector3(st * cl, sl, end * ct * cl);
    this.u = new Vector3(ct, 0, -end * st);
    this.v = new Vector3(-st * sl, cl, -end * ct * sl);
    this.at = new Vector3(...at).addScaledVector(this.n, 0.35);
    const tris = shellOf(p);
    for (let i = 0; i < tris.length; i += 9) {
      const [x, y, z] = [0, 1, 2].map((k) => (tris[i + k] + tris[i + 3 + k] + tris[i + 6 + k]) / 3 - at[k]);
      if (x * x + y * y + z * z < 0.32) for (let k = 0; k < 9; k++) this.near.push(tris[i + k]);
    }
    this.depth = this.hit(0, 0) ?? 0.35;
  }

  /** Distance along the line of sight to the body, or null beside it. */
  private hit(u: number, v: number): number | null {
    const { near: t, n } = this;
    const ox = this.at.x + this.u.x * u + this.v.x * v;
    const oy = this.at.y + this.u.y * u + this.v.y * v;
    const oz = this.at.z + this.u.z * u + this.v.z * v;
    let best = Infinity;
    for (let i = 0; i < t.length; i += 9) {
      const [ax, ay, az] = [t[i], t[i + 1], t[i + 2]];
      const [e1x, e1y, e1z] = [t[i + 3] - ax, t[i + 4] - ay, t[i + 5] - az];
      const [e2x, e2y, e2z] = [t[i + 6] - ax, t[i + 7] - ay, t[i + 8] - az];
      // Looking against the normal of the lamp.
      const [px, py, pz] = [-n.y * e2z + n.z * e2y, -n.z * e2x + n.x * e2z, -n.x * e2y + n.y * e2x];
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-9) continue;
      const [sx, sy, sz] = [ox - ax, oy - ay, oz - az];
      const a = (sx * px + sy * py + sz * pz) / det;
      if (a < -1e-6 || a > 1.000001) continue;
      const [qx, qy, qz] = [sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x];
      const b = -(n.x * qx + n.y * qy + n.z * qz) / det;
      if (b < -1e-6 || a + b > 1.000001) continue;
      const d = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (d > 0 && d < best) best = d;
    }
    return best < Infinity ? best : null;
  }

  /**
   * Glass knows no creases: one even bend is laid through the body behind the outline, just high enough for no metal to come through.
   * Without it everything lies on the metal itself.
   */
  settle(outline: P2[]): this {
    const rows: number[][] = [];
    const [cu, cv] = middle(outline);
    for (const k of [0, 0.35, 0.65, 0.85, 1]) {
      for (const [u, v] of outline) {
        const d = this.hit(cu + (u - cu) * k, cv + (v - cv) * k);
        if (d !== null && Math.abs(d - this.depth) < 0.14) rows.push([...bend(cu + (u - cu) * k, cv + (v - cv) * k), d]);
      }
    }
    const fit = leastSquares(rows);
    const over = rows.map((q) => fit.reduce((n, f, i) => n + f * q[i], 0) - q[6]);
    fit[0] -= clamp(Math.max(...over), 0, 0.016);
    this.even = fit;
    return this;
  }

  /** The point of the body behind u, v, raised towards the eye. deep = down on the metal below the glass, never above it. */
  on(u: number, v: number, lift: number, deep = false): Vector3 {
    const own = this.even && bend(u, v).reduce((n, b, i) => n + b * this.even![i], 0);
    // Beside the edge of the body the lamp goes on in its own plane.
    const metal = own === null || deep ? clamp(this.hit(u, v) ?? this.depth + 0.05, this.depth - 0.12, this.depth + 0.16) : 0;
    const d = own === null ? metal : deep ? clamp(metal, own, own + 0.05) : own;
    return this.at.clone().addScaledVector(this.u, u).addScaledVector(this.v, v).addScaledVector(this.n, lift - d);
  }

  /** Way a pane looks at a point that lies du, dv off its middle: glass is always a little round, whatever the metal below does. */
  way(du: number, dv: number): Vector3 {
    return this.n.clone().addScaledVector(this.u, du).addScaledVector(this.v, dv).normalize();
  }
}

/** Both sides at once, ready for the same material as all other parts. */
function twin(points: Vector3[], ways: Vector3[], colors: Color[], tris: number[]): BufferGeometry {
  const [pos, nor, col]: number[][] = [[], [], []];
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < tris.length; i += 3) {
    let t = [tris[i], tris[i + 1], tris[i + 2]];
    a.subVectors(points[t[1]], points[t[0]]).cross(b.subVectors(points[t[2]], points[t[0]]));
    if (a.dot(ways[t[0]]) < 0) t = [t[0], t[2], t[1]];
    for (const [side, order] of [[1, t], [-1, [t[0], t[2], t[1]]]] as const) {
      for (const k of order) {
        pos.push(points[k].x * side, points[k].y, points[k].z);
        nor.push(ways[k].x * side, ways[k].y, ways[k].z);
        col.push(colors[k].r, colors[k].g, colors[k].b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

const middle = (o: P2[]): P2 => [o.reduce((n, q) => n + q[0], 0) / o.length, o.reduce((n, q) => n + q[1], 0) / o.length];
const paint = (shade: Shade, u: number, v: number) => (typeof shade === 'string' ? new Color(shade) : shade(u, v));

/** A field of glass inside an outline. lift = how far above the metal, swell = how far its middle stands out further, metres. */
function field(s: Spot, outline: P2[], lift: number, shade: Shade, o: { rings?: number; swell?: number; round?: number } = {}): BufferGeometry {
  const { rings = 3, swell = 0, round = 1.2 } = o;
  const [cu, cv] = middle(outline);
  const n = outline.length;
  const reach = Math.max(...outline.map(([u, v]) => Math.hypot(u - cu, v - cv)));
  const [points, ways, colors, tris]: [Vector3[], Vector3[], Color[], number[]] = [[], [], [], []];
  const put = (u: number, v: number, k: number) => {
    points.push(s.on(u, v, lift + swell * (1 - k * k)));
    ways.push(s.way(((u - cu) / reach) * round * 0.6, ((v - cv) / reach) * round));
    colors.push(paint(shade, u, v));
  };
  put(cu, cv, 0);
  for (let r = 1; r <= rings; r++) for (const [u, v] of outline) put(cu + ((u - cu) * r) / rings, cv + ((v - cv) * r) / rings, r / rings);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push(0, 1 + i, 1 + j);
    for (let r = 1; r < rings; r++) {
      const [a, b] = [1 + (r - 1) * n, 1 + r * n];
      tris.push(a + i, b + i, b + j, a + i, b + j, a + j);
    }
  }
  return twin(points, ways, colors, tris);
}

/** Dark joint around a pane: from under its edge down to the metal. */
function joint(s: Spot, outline: P2[], wide: number): BufferGeometry {
  const outer = grown(outline, wide);
  const n = outline.length;
  const c = new Color(GAP);
  const points = [...grown(outline, -0.003).map(([u, v]) => s.on(u, v, RIM - 0.003)), ...outer.map(([u, v]) => s.on(u, v, RIM - 0.002)), ...outer.map(([u, v]) => s.on(u, v, -0.004, true))];
  const [cu, cv] = middle(outline);
  const ways = points.map((_, i) => (i < 2 * n ? s.way(0, 0) : s.way((outer[i % n][0] - cu) * 9, (outer[i % n][1] - cv) * 9)));
  const tris: number[] = [];
  for (let i = 0; i < n; i++) for (const k of [0, n]) tris.push(k + i, k + n + i, k + n + ((i + 1) % n), k + i, k + n + ((i + 1) % n), k + ((i + 1) % n));
  return twin(points, ways, points.map(() => c), tris);
}

/** A line laid on the pane. wide may change along it. */
function streak(s: Spot, line: P2[], wide: number | ((t: number) => number), lift: number, color: string): BufferGeometry {
  const [points, ways, colors, tris]: [Vector3[], Vector3[], Color[], number[]] = [[], [], [], []];
  const c = new Color(color);
  line.forEach(([u, v], i) => {
    const [pu, pv] = line[Math.max(0, i - 1)];
    const [nu, nv] = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(nu - pu, nv - pv) || 1;
    const half = (typeof wide === 'number' ? wide : wide(i / (line.length - 1))) / 2;
    const [ou, ov] = [(-(nv - pv) / long) * half, ((nu - pu) / long) * half];
    points.push(s.on(u + ou, v + ov, lift), s.on(u - ou, v - ov, lift));
    ways.push(s.way(0, 0), s.way(0, 0));
    colors.push(c, c);
    if (i) tris.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  return twin(points, ways, colors, tris);
}

// --- Outlines

/** Corners rounded off with radius r, then points at even distances. */
export function shape(corners: P2[], r = 0.012, n = 30): P2[] {
  const k = corners.length;
  const path: P2[] = [];
  corners.forEach((q, i) => {
    const [a, b] = [corners[(i + k - 1) % k], corners[(i + 1) % k]];
    const [la, lb] = [Math.hypot(a[0] - q[0], a[1] - q[1]), Math.hypot(b[0] - q[0], b[1] - q[1])];
    const [ra, rb] = [Math.min(r, la * 0.48) / la, Math.min(r, lb * 0.48) / lb];
    const [p0, p2]: P2[] = [[q[0] + (a[0] - q[0]) * ra, q[1] + (a[1] - q[1]) * ra], [q[0] + (b[0] - q[0]) * rb, q[1] + (b[1] - q[1]) * rb]];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      path.push([p0[0] * (1 - t) ** 2 + 2 * q[0] * t * (1 - t) + p2[0] * t * t, p0[1] * (1 - t) ** 2 + 2 * q[1] * t * (1 - t) + p2[1] * t * t]);
    }
  });
  return even([...path, path[0]], n);
}

/** n points at even distances along a line; a closed line gives its first point only once. */
function even(path: P2[], n: number): P2[] {
  const far = [0];
  for (let i = 1; i < path.length; i++) far.push(far[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const out: P2[] = [];
  for (let i = 0, k = 1; i < n; i++) {
    const d = (far[far.length - 1] * i) / n;
    while (far[k] < d) k++;
    const t = (d - far[k - 1]) / (far[k] - far[k - 1] || 1);
    out.push([lerp(path[k - 1][0], path[k][0], t), lerp(path[k - 1][1], path[k][1], t)]);
  }
  return out;
}

/** The same outline or line, larger. */
export const scaled = (o: P2[], k: number): P2[] => o.map(([u, v]) => [u * k, v * k]);

/** An egg: its thin end points along tilt. thin = 0 for an ellipse, 0.5 for a drop. */
export const egg = (ru: number, rv: number, tilt = 0, thin = 0, n = 30): P2[] =>
  Array.from({ length: n }, (_, i): P2 => {
    const a = (i / n) * Math.PI * 2;
    const [x, y] = [Math.cos(a) * ru, Math.sin(a) * rv * (1 - thin * Math.cos(a))];
    return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
  });

const grown = (o: P2[], by: number): P2[] => {
  const [cu, cv] = middle(o);
  return o.map(([u, v]) => {
    const long = Math.hypot(u - cu, v - cv) || 1;
    return [u + ((u - cu) / long) * by, v + ((v - cv) / long) * by];
  });
};

/** What is left of an outline where along * (u, v) lies between from and to. */
function cut(o: P2[], along: P2, from: number, to: number, n = 20): P2[] {
  let out = o;
  for (const [sign, edge] of [[1, from], [-1, -to]] as const) {
    const side = ([u, v]: P2) => sign * (u * along[0] + v * along[1]) - edge;
    const next: P2[] = [];
    out.forEach((a, i) => {
      const b = out[(i + 1) % out.length];
      const [da, db] = [side(a), side(b)];
      if (da >= 0) next.push(a);
      if (da * db < 0) next.push([lerp(a[0], b[0], da / (da - db)), lerp(a[1], b[1], da / (da - db))]);
    });
    out = next;
  }
  return out.length < 3 ? [] : even([...out, out[0]], n);
}

const range = (o: P2[], along: P2): [number, number] => {
  const all = o.map(([u, v]) => u * along[0] + v * along[1]);
  return [Math.min(...all), Math.max(...all)];
};

// --- Lamps

const GAP = '#07090a';
const RIM = 0.007;

/** Silver bowl behind clear glass: it mirrors the dark ground above and the bright sky below. */
const bowl = (cv: number, half: number) => {
  const dark = mixed('#63717a', '#c2cfd5');
  const light = mixed('#c2cfd5', '#f8fbfb');
  return (_u: number, v: number) => {
    const t = clamp(0.5 - (v - cv) / half / 2, 0, 1);
    return t < 0.5 ? dark(t * 2) : light(t * 2 - 1);
  };
};

/** One bulb with its own round bowl. */
function bulb(s: Spot, u: number, v: number, r: number, lift: number): { parts: BufferGeometry[]; glow: BufferGeometry[] } {
  const disc = (k: number): P2[] => egg(r * k, r * k, 0, 0, 16).map(([a, b]) => [a + u, b + v]);
  return {
    parts: [
      field(s, disc(1), lift, '#39454d', { rings: 3 }),
      field(s, disc(0.88), lift + 0.0012, bowl(v, r), { rings: 3, swell: 0.0008, round: 2 }),
      field(s, disc(0.3), lift + 0.0032, '#fff7e0', { rings: 1 }),
    ],
    // Domed: on a round nose a flat disc sinks into the glass.
    glow: [field(s, disc(0.84), lift + 0.005, '#ffffff', { rings: 3, swell: 0.005 })],
  };
}

/**
 * Glass headlamp up to the nineties: ribbed glass over a silver bowl. bulbs = u, v, radius of the round bowls in it;
 * amber = the indicator takes everything beyond this u; swell = how far its middle bulges.
 */
export function glassLamp(s: Spot, outline: P2[], o: { bulbs: [number, number, number][]; amber?: number; ribs?: number; swell?: number }): Light {
  s.settle(outline);
  const [u0, u1] = range(outline, [1, 0]);
  const [v0, v1] = range(outline, [0, 1]);
  const edge = o.amber ?? u1;
  const clear = o.amber === undefined ? outline : cut(outline, [1, 0], u0 - 1, edge, 26);
  const swell = o.swell ?? 0.003;
  const lamps = o.bulbs.map(([u, v, r]) => bulb(s, u, v, r, RIM + swell + 0.0002));
  const ribs = o.ribs ?? 7;
  const parts = [
    joint(s, outline, 0.009),
    ...(o.amber === undefined ? [] : [field(s, outline, RIM - 0.003, GAP, { rings: 2, round: 0 })]),
    field(s, clear, RIM, bowl((v0 + v1) / 2, (v1 - v0) / 2), { rings: 4, swell }),
    ...lamps.flatMap((l) => l.parts),
    ...Array.from({ length: ribs }, (_, i) => {
      const u = lerp(u0, edge, (i + 1) / (ribs + 1));
      const [a, b] = range(cut(outline, [1, 0], u - 0.004, u + 0.004, 8), [0, 1]);
      return streak(s, [[u, a + 0.004], [u, (a + b) / 2], [u, b - 0.004]], 0.0022, RIM + swell + 0.002, '#8d9ba3');
    }),
  ];
  if (o.amber !== undefined) {
    const warm = mixed('#8a3a08', '#f08a24');
    parts.push(field(s, cut(outline, [1, 0], edge + 0.004, u1 + 1, 16), RIM, (_u, v) => warm(0.95 - (v - v0) / (v1 - v0) / 1.4), { rings: 2, swell: 0.003 }));
  }
  return { parts, glow: lamps.flatMap((l) => l.glow), stop: [] };
}

/**
 * Lamp of today: smoked glass, lenses deep in it, a line of light.
 * line = the running light, lenses = u, v, radius.
 */
export function smokedLamp(s: Spot, outline: P2[], o: { lenses: [number, number, number][]; line: P2[]; wide: number | ((t: number) => number) }): Light {
  s.settle(outline);
  const [v0, v1] = range(outline, [0, 1]);
  const depth = mixed('#3b4850', '#0b0f12');
  const parts = [
    joint(s, outline, 0.008),
    // Darkest in the middle: there one looks deepest into it.
    field(s, outline, RIM, (_u, v) => depth(smoothstep(0, 0.7, 1 - Math.abs((v - v0) / (v1 - v0) - 0.45) * 2)), { rings: 4, swell: 0.004 }),
  ];
  const glow: BufferGeometry[] = [];
  for (const [u, v, r] of o.lenses) {
    const disc = (k: number): P2[] => egg(r * k, r * k, 0, 0, 14).map(([a, b]) => [a + u, b + v]);
    const lens = mixed('#dfeaf0', '#41525e');
    parts.push(
      field(s, disc(1.22), RIM + 0.004, '#6d7a82', { rings: 1 }),
      field(s, disc(1.06), RIM + 0.005, '#0a0d10', { rings: 1 }),
      field(s, disc(0.9), RIM + 0.0062, (a, b) => lens(Math.hypot(a - u + r * 0.2, b - v - r * 0.25) / r), { rings: 2, round: 2.4 }),
    );
    glow.push(field(s, disc(0.92), RIM + 0.0085, '#ffffff', { rings: 1 }));
  }
  const line = even([...o.line, o.line[o.line.length - 1]], 14);
  parts.push(streak(s, line, o.wide, RIM + 0.0055, '#f4f9fb'));
  glow.push(streak(s, line, o.wide, RIM + 0.008, '#ffffff'));
  return { parts, glow, stop: [] };
}

type Tint = 'red' | 'amber' | 'clear' | 'dark';
const TINTS: Record<Tint, [string, string]> = { red: ['#5e0b09', '#d8281e'], amber: ['#7a3206', '#ec8420'], clear: ['#8b9398', '#eef1ef'], dark: ['#120506', '#3a0b0b'] };

/**
 * Tail lamp: fields of coloured glass side by side with fine ribs across them.
 * along = the way the fields follow each other, fields = where each ends on that way, 0..1, and its colour;
 * stop = which of them the brakes light up; ribs = how many lie across the glass.
 */
export function tailLamp(s: Spot, outline: P2[], o: { along?: P2; fields: [end: number, tint: Tint][]; stop: number[]; ribs?: number; bulbs?: boolean }): Light {
  const along = o.along ?? [1, 0];
  s.settle(outline);
  const [a0, a1] = range(outline, along);
  const [v0, v1] = range(outline, [0, 1]);
  const parts = [joint(s, outline, 0.009), field(s, outline, RIM - 0.003, GAP, { rings: 2, round: 0 })];
  const stop: BufferGeometry[] = [];
  let from = 0;
  o.fields.forEach(([end, tint], i) => {
    const [lo, hi] = [lerp(a0, a1, from) + (i ? 0.0022 : -1), lerp(a0, a1, end) - (i < o.fields.length - 1 ? 0.0022 : -1)];
    const piece = cut(outline, along, lo, hi, 22);
    from = end;
    if (!piece.length) return;
    const tone = mixed(...TINTS[tint]);
    // Light falls through the glass from above and gathers at its foot.
    parts.push(field(s, piece, RIM, (_u, v) => tone(0.3 + 0.7 * smoothstep(1, 0.1, (v - v0) / (v1 - v0))), { rings: 3, swell: 0.003, round: 0.7 }));
    if (o.bulbs !== false && tint !== 'dark') {
      const [cu, cv] = middle(piece);
      const [[p0, p1], [q0, q1]] = [range(piece, [1, 0]), range(piece, [0, 1])];
      const r = Math.min(p1 - p0, q1 - q0) * 0.32;
      const inner = mixed(tint === 'red' ? '#ff6a55' : tint === 'amber' ? '#ffc46a' : '#ffffff', TINTS[tint][1]);
      parts.push(field(s, egg(r, r, 0, 0, 14).map(([x, y]): P2 => [x + cu, y + cv]), RIM + 0.004, (x, y) => inner(Math.hypot(x - cu, y - cv) / r), { rings: 2 }));
    }
    if (o.stop.includes(i)) stop.push(field(s, grown(piece, -0.004), RIM + 0.0052, '#ffffff', { rings: 2, swell: 0.002 }));
  });
  const ribs = o.ribs ?? 5;
  for (let i = 1; i <= ribs; i++) {
    const v = lerp(v0, v1, i / (ribs + 1));
    const [lo, hi] = range(cut(outline, [0, 1], v - 0.003, v + 0.003, 8), [1, 0]);
    const line = Array.from({ length: 7 }, (_, k): P2 => [lerp(lo + 0.005, hi - 0.005, k / 6), v]);
    parts.push(streak(s, line, 0.0024, RIM + 0.0085, '#1d0404'));
  }
  return { parts, glow: [], stop };
}

/** Tail lamp of today: nearly black glass with a drawn line of red light in it. */
export function neonLamp(s: Spot, outline: P2[], line: P2[], wide: number | ((t: number) => number)): Light {
  s.settle(outline);
  const [v0, v1] = range(outline, [0, 1]);
  const tone = mixed('#8c1713', '#2c0a0b');
  const path = even([...line, line[line.length - 1]], 16);
  const thick = typeof wide === 'number' ? () => wide : wide;
  return {
    parts: [
      joint(s, outline, 0.008),
      field(s, outline, RIM, (_u, v) => tone((v - v0) / (v1 - v0)), { rings: 4, swell: 0.004 }),
      streak(s, path, (t) => thick(t) * 2, RIM + 0.0045, '#a81c16'),
      streak(s, path, wide, RIM + 0.0058, '#ff4a38'),
    ],
    glow: [],
    stop: [streak(s, path, (t) => thick(t) * 1.25, RIM + 0.0075, '#ffffff')],
  };
}

/** Round lamp that stands free or in a hole of the nose: a bright rim, domed ribbed glass, a silver bowl with the bulb in it. One side only is given, the other is its mirror image. */
export function roundLamp(x: number, y: number, z: number, r: number, o: { turn?: number; lean?: number; rim?: string; shell?: string; deep?: number } = {}): Light {
  const [turn, lean] = [o.turn ?? 0, o.lean ?? 0];
  const [st, ct, sl, cl] = [Math.sin(turn), Math.cos(turn), Math.sin(lean), Math.cos(lean)];
  // Leaning back comes first, then the turn outwards.
  const way = (a: number, b: number, c: number) => new Vector3(a * ct + (c * cl - b * sl) * st, b * cl + c * sl, -a * st + (c * cl - b * sl) * ct);
  const spin = (a: number, b: number, c: number) => way(a, b, c).add(new Vector3(x, y, z));
  const aim = (a: number, b: number, c: number) => way(a, b, c).normalize();
  const N = 22;
  /** A body of rotation from [radius, forward] points, painted ring by ring. */
  const lathe = (profile: P2[], shade: (k: number, a: number, b: number) => Color, soft = 1): BufferGeometry => {
    const [points, ways, colors, tris]: [Vector3[], Vector3[], Color[], number[]] = [[], [], [], []];
    profile.forEach(([q, f], k) => {
      const [bq, bf] = profile[Math.max(0, k - 1)];
      const [nq, nf] = profile[Math.min(profile.length - 1, k + 1)];
      // Square to the profile, away from the axis or forward.
      const [ow, fw] = [-(nf - bf), nq - bq].map((d) => d * soft);
      for (let i = 0; i < N; i++) {
        const [c, s] = [Math.cos((i / N) * Math.PI * 2), Math.sin((i / N) * Math.PI * 2)];
        points.push(spin(c * q, s * q, f));
        ways.push(aim(c * ow, s * ow, fw || 1e-4));
        colors.push(shade(k, c * q, s * q));
        if (k) {
          const j = (i + 1) % N;
          const [a, b] = [(k - 1) * N, k * N];
          tris.push(a + i, b + i, b + j, a + i, b + j, a + j);
        }
      }
    });
    return twin(points, ways, colors, tris);
  };
  const silver = bowl(0, r);
  const metal = new Color(o.rim ?? '#d5dcdf');
  const shadow = new Color('#0c0f11');
  const glass = (k: number, a: number, b: number) => {
    const q = Math.hypot(a, b) / r;
    // Bulb, its dark socket, then the bowl with the ribs of the glass over it.
    if (k < 2) return new Color('#fff6dd');
    if (q < 0.34) return new Color('#4a565e');
    const c = silver(a, b);
    return c.multiplyScalar((0.94 + 0.1 * Math.cos((a / r) * 21)) * (q > 0.9 ? 0.62 : 1));
  };
  const cap = (k: number, more = 0): P2 => [r * k, 0.05 * r + 0.17 * r * (1 - k * k) + more];
  const parts = [
    lathe([0, 0.14, 0.24, 0.32, 0.5, 0.7, 0.88, 0.97].map((k) => cap(Math.max(k, 0.001))), glass),
    lathe([[r * 0.95, 0.0], [r * 0.97, 0.1 * r], [r * 1.03, 0.14 * r], [r * 1.1, 0.08 * r], [r * 1.12, -0.12 * r]], (k) => (k < 1 ? shadow : metal)),
  ];
  if (o.shell) {
    const dark = new Color(o.shell);
    const deep = o.deep ?? 1.2;
    parts.push(lathe([[r * 1.12, -0.1 * r], [r * 1.2, -0.06 * r], [r * 1.2, -0.4 * r], [r * 1.0, -deep * 0.75 * r], [r * 0.6, -deep * r], [0.001, -deep * 1.04 * r]], () => dark));
  }
  return { parts, glow: [lathe([0, 0.3, 0.6, 0.86].map((k) => cap(Math.max(k, 0.001), 0.004)), () => new Color('#ffffff'))], stop: [] };
}

/** Fog lamp, reflector or indicator: a small pane of one colour on the body. */
export function smallPane(s: Spot, outline: P2[], from: string, to: string): Light {
  const [v0, v1] = range(outline, [0, 1]);
  const tone = mixed(from, to);
  return { parts: [field(s, grown(outline, 0.006), RIM - 0.003, GAP, { rings: 1 }), field(s, outline, RIM, (_u, v) => tone((v1 - v) / (v1 - v0)), { rings: 2, swell: 0.002 })], glow: [], stop: [] };
}
