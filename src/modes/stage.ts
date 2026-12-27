import type { Car } from '../physics/car';
import type { ClimateOptions } from '../world/climate';
import { ROAD_STEP, type Road } from '../world/road';
import type { World } from '../world/world';

export interface StageDef extends ClimateOptions {
  id: string;
  name: string;
  seed: string;
  /** Time of day, hours. */
  hour: number;
  length: number;
}

export const STAGES: StageDef[] = [
  { id: 'log', name: 'Сухой лог', seed: 'log-1', season: 'summer', weather: 'clear', hour: 11, length: 3200 },
  { id: 'leaf', name: 'Листопад', seed: 'leaf-4', season: 'autumn', weather: 'cloudy', hour: 15, length: 3800 },
  { id: 'mud', name: 'Распутица', seed: 'mud-2', season: 'spring', weather: 'rain', hour: 10, length: 4000 },
  { id: 'white', name: 'Белая просека', seed: 'white-3', season: 'winter', weather: 'clear', hour: 13, length: 4400 },
  { id: 'night', name: 'Ночной перевал', seed: 'night-7', season: 'summer', weather: 'clear', hour: 23, length: 5000 },
  { id: 'storm', name: 'Метель', seed: 'storm-5', season: 'winter', weather: 'blizzard', hour: 16.4, length: 6000 },
];

export const STAGE_START = 60;
export const RESET_PENALTY = 3;
export const MISS_PENALTY = 5;
const COUNTDOWN = 3.2;

export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDAL_LABELS: Record<Medal, string> = { gold: 'Золото', silver: 'Серебро', bronze: 'Бронза' };

/**
 * Reference time from the shape of the road and its grip: the fastest speed allowed by every
 * corner, joined by realistic acceleration and braking.
 */
export function parTime(world: World, from: number, to: number, gravity: number): number {
  const road = world.terrain.road;
  road.ensureLength(to + 200);
  const step = ROAD_STEP * 2;
  const n = Math.ceil((to - from) / step) + 1;
  const v = new Float64Array(n);
  const mu = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = from + i * step;
    mu[i] = world.gripAhead(s) * gravity;
    v[i] = Math.min(50, Math.sqrt((mu[i] * 0.62) / Math.max(1e-4, Math.abs(road.at(road.curvature, s)))));
  }
  v[0] = 0.5;
  for (let i = 1; i < n; i++) {
    const pull = Math.min(mu[i] * 0.72, 330 / (v[i - 1] + 6)) - 0.0006 * v[i - 1] ** 2;
    v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * Math.max(0.2, pull) * step));
  }
  let time = 0;
  for (let i = n - 2; i >= 0; i--) {
    v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * mu[i] * 0.6 * step));
    time += (2 * step) / Math.max(1, v[i] + v[i + 1]);
  }
  return time;
}

export function medalTimes(par: number): Record<Medal, number> {
  return { gold: par * 1.06, silver: par * 1.2, bronze: par * 1.42 };
}

export function medalFor(time: number, par: number): Medal | null {
  const t = medalTimes(par);
  return time <= t.gold ? 'gold' : time <= t.silver ? 'silver' : time <= t.bronze ? 'bronze' : null;
}

export function formatTime(t: number): string {
  const total = Math.max(0, Math.round(t * 100));
  const minutes = Math.floor(total / 6000);
  const seconds = Math.floor(total / 100) % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')},${String(total % 100).padStart(2, '0')}`;
}

export type StageEvent =
  | { type: 'count'; left: number }
  | { type: 'go' }
  | { type: 'split'; index: number; time: number }
  | { type: 'missed'; index: number }
  | { type: 'finish'; time: number };

/** Clock and checkpoints of one timed run. */
export class StageRun {
  phase: 'countdown' | 'run' | 'done' = 'countdown';
  time = 0;
  penalty = 0;
  readonly finish: number;
  readonly checkpoints: number[];
  readonly splits: number[] = [];
  private wait = COUNTDOWN;
  private next = 0;

  constructor(readonly def: StageDef) {
    this.finish = STAGE_START + def.length;
    this.checkpoints = [0.25, 0.5, 0.75].map((f) => Math.round((STAGE_START + def.length * f) / ROAD_STEP) * ROAD_STEP);
  }

  get total(): number {
    return this.time + this.penalty;
  }

  /** s = distance along the road, offset = metres beyond the edge of the road (negative on it). */
  step(dt: number, s: number, offset: number): StageEvent | null {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.wait);
      this.wait -= dt;
      if (this.wait <= 0) {
        this.phase = 'run';
        return { type: 'go' };
      }
      const now = Math.ceil(this.wait);
      return now < before && now <= 3 ? { type: 'count', left: now } : null;
    }
    if (this.phase === 'done') return null;
    this.time += dt;

    const near = offset < 8;
    if (this.next < this.checkpoints.length) {
      const at = this.checkpoints[this.next];
      if (s >= at && near && s < at + 60) {
        this.splits.push(this.total);
        return { type: 'split', index: this.next++, time: this.total };
      }
      // Cutting across a field past a checkpoint costs time, but does not end the run.
      if (s >= at + 60) {
        this.penalty += MISS_PENALTY;
        this.splits.push(this.total);
        return { type: 'missed', index: this.next++ };
      }
      return null;
    }
    if (s >= this.finish && near) {
      this.phase = 'done';
      return { type: 'finish', time: this.total };
    }
    return null;
  }
}

const GHOST_STEP = 0.1;

/** Records the car ten times a second in whole centimetres, small enough for browser storage. */
export class GhostRecorder {
  readonly data: number[] = [];
  private due = 0;

  sample(time: number, car: Car) {
    if (time < this.due) return;
    this.due += GHOST_STEP;
    const { position: p, rotation: q } = car;
    this.data.push(
      Math.round(p.x * 100),
      Math.round(p.y * 100),
      Math.round(p.z * 100),
      Math.round(q.x * 1000),
      Math.round(q.y * 1000),
      Math.round(q.z * 1000),
      Math.round(q.w * 1000),
    );
  }
}

export interface GhostPose {
  position: [number, number, number];
  rotation: [number, number, number, number];
}

/** Pose at a moment, or null once the recording is over. */
export function ghostAt(data: readonly number[], time: number, out: GhostPose): GhostPose | null {
  const f = Math.max(0, time) / GHOST_STEP;
  const i = Math.floor(f);
  if ((i + 2) * 7 > data.length) return null;
  const t = f - i;
  const a = i * 7;
  for (let k = 0; k < 3; k++) out.position[k] = (data[a + k] + (data[a + 7 + k] - data[a + k]) * t) / 100;
  // Neighbouring samples may hold the same turn with opposite signs.
  let dot = 0;
  for (let k = 3; k < 7; k++) dot += data[a + k] * data[a + 7 + k];
  const sign = dot < 0 ? -1 : 1;
  let len = 0;
  for (let k = 0; k < 4; k++) {
    out.rotation[k] = data[a + 3 + k] * (1 - t) + data[a + 10 + k] * sign * t;
    len += out.rotation[k] ** 2;
  }
  len = Math.sqrt(len) || 1;
  for (let k = 0; k < 4; k++) out.rotation[k] /= len;
  return out;
}

/** Outline of the route for maps: runs left to right, `at` places a dot on it. */
export function routeMap(road: Road, from: number, to: number, width: number, height: number) {
  road.ensureLength(to + 20);
  const pts: [number, number][] = [];
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const s = from + ((to - from) * i) / steps;
    pts.push([road.at(road.z, s), -road.at(road.x, s)]);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 6;
  const k = Math.min((width - pad * 2) / (x2 - x1), (height - pad * 2) / Math.max(1, y2 - y1));
  const place = (x: number, y: number): [number, number] => [
    width / 2 + (x - (x1 + x2) / 2) * k,
    height / 2 + (y - (y1 + y2) / 2) * k,
  ];
  return {
    path: 'M' + pts.map(([x, y]) => place(x, y).map((v) => v.toFixed(1)).join(' ')).join('L'),
    at: (s: number) => place(road.at(road.z, s), -road.at(road.x, s)),
  };
}
