import { clamp, hashInts, lerp, mulberry32, smoothstep, type Rng } from '../core/rng';

/** Distance between stored centreline points, metres. */
export const ROAD_STEP = 2;
/** The road never turns further than this from its overall course, so it cannot cross itself. */
export const MAX_HEADING = (75 * Math.PI) / 180;
export const MIN_RADIUS = 18;
export const MAX_GRADE = 0.105;

interface Segment {
  length: number;
  /** Signed peak curvature, positive = left. */
  curvature: number;
  ramp: number;
}

/** Closest road position to a point in the world. */
export interface RoadHit {
  /** Distance to the centreline. */
  d: number;
  /** Signed offset, positive = left. */
  u: number;
  /** Distance along the road. */
  s: number;
}

/**
 * Endless centreline built from a seed. Points are appended as the player drives and
 * are always the same for the same seed, no matter how fast or in which order they are asked for.
 */
export class Road {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly z: number[] = [];
  readonly heading: number[] = [];
  readonly curvature: number[] = [];
  readonly halfWidth: number[] = [];
  /** Slope of the hillside across the road, positive = higher on the left. */
  readonly hillside: number[] = [];

  private readonly rng: Rng;
  private segment: Segment = { length: 90, curvature: 0, ramp: 0 };
  private along = 0;
  private plannedHeading = 0;
  private straightRun = 0;
  private baseY: number;
  private grade = 0;
  /** Humps placed on fast sections, for the pace notes. */
  readonly jumps: { s: number; height: number }[] = [];
  private crests: { at: number; length: number; height: number }[] = [];
  private readonly phase: number;

  constructor(
    seed: number,
    private readonly hills: (x: number, z: number, s: number) => number,
    /** How flat and wide the land lies there, 0..1: over a frozen sea there are no humps, and the road is broader. */
    private readonly plain: (s: number) => number = () => 0,
  ) {
    this.rng = mulberry32(hashInts(seed, 101));
    this.phase = this.rng() * 1000;
    this.baseY = hills(0, 0, 0);
    this.push(0, 0, 0, 0);
  }

  get length(): number {
    return (this.x.length - 1) * ROAD_STEP;
  }

  ensureLength(s: number) {
    while (this.length < s) this.grow();
  }

  ensureZ(z: number) {
    while (this.z[this.z.length - 1] < z) this.grow();
  }

  /** Index of the last point at or before z. */
  indexAtZ(z: number): number {
    let lo = 0;
    let hi = this.z.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.z[mid] <= z) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Interpolated value of one of the point arrays at distance s. */
  at(values: readonly number[], s: number): number {
    this.ensureLength(s + ROAD_STEP * 2);
    const f = Math.max(0, s / ROAD_STEP);
    const i = Math.floor(f);
    return lerp(values[i], values[i + 1], f - i);
  }

  /** Exact projection, searching around a point index that is already close. */
  project(px: number, pz: number, near: number, out: RoadHit): RoadHit {
    const last = this.x.length - 1;
    let i = clamp(near, 0, last);
    const dist2 = (k: number) => (this.x[k] - px) ** 2 + (this.z[k] - pz) ** 2;
    let best = dist2(i);
    for (;;) {
      if (i < last && dist2(i + 1) < best) best = dist2(++i);
      else if (i > 0 && dist2(i - 1) < best) best = dist2(--i);
      else break;
    }
    out.d = Infinity;
    for (const a of [i - 1, i]) {
      if (a < 0 || a >= last) continue;
      const dx = this.x[a + 1] - this.x[a];
      const dz = this.z[a + 1] - this.z[a];
      const t = clamp(((px - this.x[a]) * dx + (pz - this.z[a]) * dz) / (dx * dx + dz * dz), 0, 1);
      const ox = px - this.x[a] - dx * t;
      const oz = pz - this.z[a] - dz * t;
      const d = Math.hypot(ox, oz);
      if (d < out.d) {
        out.d = d;
        out.s = (a + t) * ROAD_STEP;
        // Left of the direction of travel is (dz, -dx).
        out.u = ox * dz - oz * dx >= 0 ? d : -d;
      }
    }
    return out;
  }

  private push(x: number, z: number, heading: number, curvature: number) {
    const s = this.x.length * ROAD_STEP;
    let y = this.baseY;
    for (const c of this.crests) {
      const t = (s - c.at) / c.length;
      if (t > 0 && t < 1) y += c.height * (0.5 - 0.5 * Math.cos(t * Math.PI * 2));
    }
    this.x.push(x);
    this.y.push(y);
    this.z.push(z);
    this.heading.push(heading);
    this.curvature.push(curvature);
    const [cx, cz] = [Math.cos(heading) * 9, Math.sin(heading) * 9];
    const slope = (this.hills(x + cx, z - cz, s) - this.hills(x - cx, z + cz, s)) / 18;
    this.hillside.push(lerp(this.hillside[this.hillside.length - 1] ?? slope, slope, 0.12));
    // Wider in the slow corners, gently varying elsewhere.
    this.halfWidth.push(3.5 + 0.45 * Math.sin(s / 170 + this.phase) + 0.9 * smoothstep(0.012, 0.045, Math.abs(curvature)) + 0.7 * this.plain(s));
  }

  private grow() {
    const i = this.x.length - 1;
    if (this.along >= this.segment.length) this.nextSegment();
    const seg = this.segment;
    const mid = this.along + ROAD_STEP / 2;
    const ramp = seg.ramp > 0 ? clamp(Math.min(mid, seg.length - mid) / seg.ramp, 0, 1) : 1;
    const k = seg.curvature * ramp;
    const h0 = this.heading[i];
    const h1 = clamp(h0 + k * ROAD_STEP, -MAX_HEADING, MAX_HEADING);
    const hm = (h0 + h1) / 2;
    const x = this.x[i] + Math.sin(hm) * ROAD_STEP;
    const z = this.z[i] + Math.cos(hm) * ROAD_STEP;

    // The road follows the hills ahead, but its slope changes slowly.
    const ahead = 65;
    const wanted = clamp((this.hills(x + Math.sin(hm) * ahead, z + Math.cos(hm) * ahead, this.length + ahead) - this.baseY) / 80, -MAX_GRADE, MAX_GRADE);
    this.grade += clamp(wanted - this.grade, -0.0042, 0.0042);
    this.baseY += this.grade * ROAD_STEP;

    this.along += ROAD_STEP;
    this.push(x, z, h1, (h1 - h0) / ROAD_STEP);
  }

  private nextSegment() {
    const r = this.rng;
    const s = this.length;
    this.along = 0;
    this.crests = this.crests.filter((c) => c.at + c.length > s);

    // The rhythm drifts between flowing and twisty sections every kilometre or so.
    const twisty = 0.5 + 0.5 * Math.sin(s / 520 + this.phase) * Math.cos(s / 1310 + this.phase * 2);
    const wantStraight = this.straightRun < 1 && r() < lerp(0.62, 0.3, twisty);
    if (wantStraight) {
      const length = Math.round(lerp(lerp(60, 30, twisty), lerp(190, 80, twisty), r()) / ROAD_STEP) * ROAD_STEP;
      this.segment = { length, curvature: 0, ramp: 0 };
      this.straightRun++;
      if (length > 64 && r() < 0.55) {
        const crest = 34 + r() * 16;
        const at = s + (length - crest) * (0.3 + r() * 0.4);
        const height = 0.7 + r() * 0.8;
        if (this.plain(at + crest / 2) > 0.1) return;
        this.crests.push({ at, length: crest, height });
        this.jumps.push({ s: at + crest / 2, height });
      }
      return;
    }

    this.straightRun = 0;
    const pick = r();
    const slow = lerp(0.05, 0.2, twisty);
    const medium = slow + lerp(0.25, 0.45, twisty);
    let radius: number;
    let angle: number;
    if (pick < slow) {
      radius = MIN_RADIUS + r() * 8;
      angle = lerp(95, 148, r());
    } else if (pick < medium) {
      radius = 32 + r() * 40;
      angle = lerp(40, 95, r());
    } else {
      radius = 80 + r() * 150;
      angle = lerp(14, 48, r());
    }
    angle *= Math.PI / 180;

    // Choose a side with enough room left; tighten the angle if neither has it.
    const h = this.plannedHeading;
    const limit = MAX_HEADING - 0.03;
    const roomLeft = limit - h;
    const roomRight = h + limit;
    let dir = r() < roomLeft / (roomLeft + roomRight) ? 1 : -1;
    if (angle > (dir > 0 ? roomLeft : roomRight)) dir = roomLeft > roomRight ? 1 : -1;
    angle = Math.min(angle, dir > 0 ? roomLeft : roomRight);

    let k = 1 / radius;
    let ramp = clamp(radius * 0.45, 10, 40);
    // Trapezoid curvature profile: the area under it is the corner angle.
    let hold = angle / k - ramp;
    if (hold < 0) {
      hold = 0;
      k = angle / ramp;
    }
    const length = Math.max(ROAD_STEP * 2, Math.round((hold + ramp * 2) / ROAD_STEP) * ROAD_STEP);
    ramp = Math.min(ramp, length / 2);
    k = angle / (length - ramp);
    this.plannedHeading = h + dir * angle;
    this.segment = { length, curvature: dir * Math.min(k, 1 / MIN_RADIUS), ramp };
  }
}
