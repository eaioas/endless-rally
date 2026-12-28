import type { DeedKind, DeedPlan } from '../world/deeds';
import type { Land } from '../world/land';
import { ROAD_STEP, type Road } from '../world/road';

export interface PaceNote {
  kind: 'corner' | 'jump' | 'climb' | 'descent' | 'ford' | 'deed';
  /** Where it starts and ends, metres along the road. */
  s: number;
  end: number;
  /** 1 = left, -1 = right, 0 for a jump. For an event: the side it is on. */
  dir: number;
  /** 1 = hairpin, 2 slow ... 6 almost straight. */
  grade: number;
  degrees: number;
  /** Steepness of a climb or descent, percent. */
  slope?: number;
  /** What there is to do. */
  deed?: DeedKind;
}

/** Those worth a sign. Slow cars and dust are seen without one. */
const DEEDS: Partial<Record<DeedKind, string>> = { drift: 'Участок заноса', radar: 'Радар', jump: 'Дальний прыжок', train: 'Поезд', herd: 'Стадо', tree: 'Упавшее дерево', wash: 'Размытая дорога' };
/** These ask for care, the others are for fun. */
export const HAZARDS: ReadonlySet<DeedKind> = new Set<DeedKind>(['herd', 'tree', 'wash']);

const BEND = 1 / 260;

export function gradeFor(radius: number): number {
  if (radius < 27) return 1;
  if (radius < 42) return 2;
  if (radius < 60) return 3;
  if (radius < 92) return 4;
  if (radius < 145) return 5;
  return 6;
}

export function noteText(n: PaceNote): string {
  if (n.kind === 'jump') return 'Трамплин';
  if (n.kind === 'ford') return 'Брод';
  if (n.deed) return DEEDS[n.deed]!;
  if (n.kind === 'climb') return `Подъём ${n.slope}%`;
  if (n.kind === 'descent') return `Спуск ${n.slope}%`;
  const side = n.dir > 0 ? 'Левый' : 'Правый';
  return n.grade === 1 ? (n.dir > 0 ? 'Шпилька влево' : 'Шпилька вправо') : `${side} ${n.grade}`;
}

/** Reads the road ahead like a co-driver and turns its curvature into notes. */
export class PaceNotes {
  readonly notes: PaceNote[] = [];
  private index: number;
  private open: { from: number; dir: number; sum: number; peak: number } | null = null;
  private jump = 0;
  private hill: { from: number; dir: number; peak: number; startY: number } | null = null;

  constructor(
    private readonly road: Road,
    from: number,
    private readonly land?: Land,
    private readonly deeds: DeedPlan | null = null,
  ) {
    this.index = Math.floor(from / ROAD_STEP);
    this.fordsTo = from;
    while (this.jump < road.jumps.length && road.jumps[this.jump].s < from) this.jump++;
  }

  scanTo(s: number) {
    const { road } = this;
    road.ensureLength(s + 120);
    for (; this.index * ROAD_STEP < s; this.index++) {
      const k = road.curvature[this.index];
      const dir = Math.abs(k) > BEND ? Math.sign(k) : 0;
      if (this.open && dir !== this.open.dir) this.close();
      if (dir !== 0) {
        this.open ??= { from: this.index, dir, sum: 0, peak: 0 };
        this.open.sum += Math.abs(k) * ROAD_STEP;
        this.open.peak = Math.max(this.open.peak, Math.abs(k));
      }
      this.watchHill();
    }
    this.watchDeeds(s);
    this.watchFords(s);
    for (; this.jump < road.jumps.length && road.jumps[this.jump].s < s; this.jump++) {
      const j = road.jumps[this.jump];
      if (j.height > 0.95) this.add({ kind: 'jump', s: j.s - 12, end: j.s + 12, dir: 0, grade: 0, degrees: 0 });
    }
  }

  /** A hill counts once the road keeps rising or falling long enough to be felt. */
  private watchHill() {
    const { road, index } = this;
    // Slope over 40 metres, so single humps do not break a climb into pieces.
    const rise = (road.y[index + 10] - road.y[Math.max(0, index - 10)]) / ((index + 10 - Math.max(0, index - 10)) * ROAD_STEP);
    const start = Math.abs(rise) > 0.05 ? Math.sign(rise) : 0;
    const keeps = this.hill !== null && Math.sign(rise) === this.hill.dir && Math.abs(rise) > 0.03;
    if (this.hill && !keeps) {
      const { from, dir, peak, startY } = this.hill;
      const length = (index - from) * ROAD_STEP;
      if (length >= 50 && Math.abs(road.y[index] - startY) > 3) {
        this.add({
          kind: dir > 0 ? 'climb' : 'descent',
          s: from * ROAD_STEP,
          end: index * ROAD_STEP,
          dir: 0,
          grade: 0,
          degrees: 0,
          slope: Math.round(peak * 100),
        });
      }
      this.hill = null;
    }
    if (!this.hill && start !== 0) this.hill = { from: index, dir: start, peak: 0, startY: road.y[index] };
    if (this.hill) this.hill.peak = Math.max(this.hill.peak, Math.abs(rise));
  }

  private deed = 0;

  private watchDeeds(s: number) {
    if (!this.deeds) return;
    this.deeds.ensure(s);
    const { list } = this.deeds;
    for (; this.deed < list.length && list[this.deed].from < s; this.deed++) {
      const { kind, from: start, to, side, rail } = list[this.deed];
      if (!DEEDS[kind]) continue;
      const from = kind === 'herd' ? to - 25 : kind === 'tree' ? (start + to) / 2 : start;
      this.add({ kind: 'deed', deed: kind, s: from, end: from + 14, dir: rail?.side ?? side, grade: 0, degrees: 0 });
    }
  }

  private fordsTo: number;

  private watchFords(s: number) {
    if (!this.land) return;
    const from = this.fordsTo;
    if (s <= from) return;
    this.fordsTo = s;
    for (const f of this.land.fordsNear((from + s) / 2, (s - from) / 2)) {
      if (f.s <= from || f.s > s) continue;
      this.add({ kind: 'ford', s: f.s - 5, end: f.s + 12, dir: 0, grade: 0, degrees: 0 });
    }
  }

  private close() {
    const o = this.open!;
    this.open = null;
    const degrees = (o.sum * 180) / Math.PI;
    if (degrees < 12) return;
    this.add({
      kind: 'corner',
      s: o.from * ROAD_STEP,
      end: this.index * ROAD_STEP,
      dir: o.dir,
      grade: gradeFor(1 / o.peak),
      degrees,
    });
  }

  /** A corner stays on the strip until it is nearly over, a hill only until its middle. */
  private current(n: PaceNote, s: number): boolean {
    const last = n.kind === 'climb' || n.kind === 'descent' ? n.s + Math.min(60, (n.end - n.s) / 2) : n.end - 8;
    return last > s;
  }

  private add(n: PaceNote) {
    let i = this.notes.length;
    while (i > 0 && this.notes[i - 1].s > n.s) i--;
    this.notes.splice(i, 0, n);
  }

  /** The next notes worth calling at this speed. */
  upcoming(s: number, speed: number, limit = 4): PaceNote[] {
    this.scanTo(s + 640);
    while (this.notes.length && this.notes[0].end < s - 5) this.notes.shift();
    const reach = Math.max(170, speed * 8);
    return this.notes.filter((n) => this.current(n, s) && n.s - s < reach).slice(0, limit);
  }
}

/**
 * The corner drawn as in a rally road book: the car always enters from the bottom.
 * Traced from the real centreline, so the picture has the shape of the actual corner.
 */
export function tulip(road: Road, n: PaceNote, size = 40): { path: string; head: string } {
  if (n.kind === 'jump') {
    return { path: `M4 ${size - 9}H11Q${size / 2} ${size * 0.16} ${size - 11} ${size - 9}H${size - 4}`, head: '' };
  }
  if (n.kind === 'ford') {
    const wave = (y: number) => `M5 ${y}q5 -6 10 0t10 0t10 0`;
    return { path: wave(14) + wave(23) + wave(32), head: '' };
  }
  if (n.deed === 'jump') return { path: 'M3 33H14L22 23M27 14Q33 10 37 18', head: 'M22 23L15 31H22Z' };
  if (n.deed === 'train') return { path: 'M6 27V13H20V9H33V27ZM11 31V32M20 31V32M29 31V32M25 14H29V19H25Z', head: '' };
  if (n.deed === 'herd') return { path: 'M9 18H27V26M9 18V32M14 26V32M22 26V32M27 32V26M27 18L30 12H35V17H29M9 18L5 24M14 26H27', head: '' };
  if (n.deed === 'tree') return { path: 'M4 30H36M7 26L25 15M18 19L20 10M25 15L34 16M25 15L31 7', head: '' };
  if (n.deed === 'wash') return { path: 'M5 12Q10 7 15 12T25 12T35 12M8 33L13 21M20 33L20 27M32 33L27 21M20 23V19', head: '' };
  if (n.deed === 'radar') return { path: 'M5 9H35V25H5ZM20 25V36M11 17H17M21 17H29', head: '' };
  if (n.deed === 'drift') return { path: 'M9 36Q7 22 19 19T27 4M19 36Q18 29 27 25T36 6', head: '' };
  if (n.kind === 'climb' || n.kind === 'descent') {
    // The steeper the real hill, the steeper the arrow.
    const tilt = Math.min(1, (n.slope ?? 5) / 12) * (n.kind === 'climb' ? 1 : -1);
    const y0 = size / 2 + tilt * 11;
    const y1 = size / 2 - tilt * 11;
    const len = Math.hypot(24, y1 - y0);
    const ux = 24 / len;
    const uy = (y1 - y0) / len;
    const [ex, ey] = [30, y1];
    return {
      path: `M6 ${y0.toFixed(1)}L${ex} ${ey.toFixed(1)}M4 ${size - 3}H${size - 4}`,
      head: `M${(ex + ux * 7).toFixed(1)} ${(ey + uy * 7).toFixed(1)}L${(ex - uy * 6).toFixed(1)} ${(ey + ux * 6).toFixed(1)}L${(ex + uy * 6).toFixed(1)} ${(ey - ux * 6).toFixed(1)}Z`,
    };
  }
  const from = Math.max(0, n.s - 16);
  const to = n.end + 16;
  const h = road.at(road.heading, from);
  const x0 = road.at(road.x, from);
  const z0 = road.at(road.z, from);
  const pts: [number, number][] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const s = from + ((to - from) * i) / steps;
    const dx = road.at(road.x, s) - x0;
    const dz = road.at(road.z, s) - z0;
    // Left of the entry direction goes left on paper, forward goes up.
    const left = dx * Math.cos(h) - dz * Math.sin(h);
    const ahead = dx * Math.sin(h) + dz * Math.cos(h);
    pts.push([-left, -ahead]);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 7;
  const k = (size - pad * 2) / Math.max(x2 - x1, y2 - y1, 1);
  const map = ([x, y]: [number, number]): [number, number] => [
    size / 2 + (x - (x1 + x2) / 2) * k,
    size / 2 + (y - (y1 + y2) / 2) * k,
  ];
  const out = pts.map(map);
  const [ex, ey] = out[steps];
  const [px, py] = out[steps - 2];
  const len = Math.hypot(ex - px, ey - py) || 1;
  const ux = (ex - px) / len;
  const uy = (ey - py) / len;
  const f = (v: number) => v.toFixed(1);
  return {
    path: 'M' + out.map(([x, y]) => `${f(x)} ${f(y)}`).join('L'),
    head: `M${f(ex + ux * 6)} ${f(ey + uy * 6)}L${f(ex - uy * 5)} ${f(ey + ux * 5)}L${f(ex + uy * 5)} ${f(ey - ux * 5)}Z`,
  };
}
