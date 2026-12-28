import type { AssistLevel, DriftStyle } from '../physics/assists';
import type { Season } from '../world/climate';
import type { ReliefName } from '../world/relief';
import { store } from './store';
import { DEFAULT_LAYOUT, cleanLayout, copyLayout, type Layout, type TouchScheme } from './touch';

export type TimeOption = 'cycle' | 'day' | 'sunset' | 'night';

/** How much grass, forest and light effects to draw. */
export type Quality = 'high' | 'medium' | 'low';
export const QUALITIES: Quality[] = ['low', 'medium', 'high'];

export interface Settings {
  /** Picture height in chunky pixels, 0 = filter off. */
  pixels: number;
  volume: number;
  /** The strip of road signs at the top; timed stages always show it. */
  signs: boolean;
  car: string;
  quality: Quality | 'auto';
  /** What 'auto' has settled on for this device; empty until it has looked. */
  found: string;
  scheme: TouchScheme;
  layout: Layout;
  /** Steering response, 0..1, for fingers, tilt and keys alike. */
  sensitivity: number;
  /** Visibility of the on-screen buttons, 0..1. */
  opacity: number;
  assists: AssistLevel;
  drift: DriftStyle;
  /** How uneven the road is in a free drive; timed stages always use the same one. */
  relief: ReliefName;
  vibrate: boolean;
  livery: number;
  season: Season | 'cycle';
  time: TimeOption;
  road: string;
}

export interface StageRecord {
  car: string;
  time: number;
  splits: number[];
  ghost: number[];
}

export interface Stats {
  distance: number;
  longest: number;
  topSpeed: number;
  jump: number;
}

const DEFAULTS: Settings = { pixels: 540, volume: 0.7, signs: true, car: 'spark', quality: 'auto', found: '', scheme: 'wheel', layout: DEFAULT_LAYOUT, sensitivity: 0.5, opacity: 0.55, assists: 'normal', drift: 'obedient', relief: 'country', vibrate: true, livery: 0, season: 'cycle', time: 'cycle', road: '' };
const NO_STATS: Stats = { distance: 0, longest: 0, topSpeed: 0, jump: 0 };

function read<T extends object>(key: string, fallback: T): T {
  try {
    const value: unknown = JSON.parse(store.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return { ...fallback };
    const out = { ...fallback } as Record<string, unknown>;
    // Keep only fields of the expected type: old or damaged data must not break the game.
    for (const [k, v] of Object.entries(fallback)) {
      const saved = (value as Record<string, unknown>)[k];
      if (typeof saved === typeof v) out[k] = saved;
    }
    return out as T;
  } catch {
    return { ...fallback };
  }
}

function write(key: string, value: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): Settings {
  const s = read('rally.settings.v2', DEFAULTS);
  s.layout = cleanLayout(s.layout);
  return s;
}
export const freshLayout = () => copyLayout(DEFAULT_LAYOUT);
export const saveSettings = (s: Settings) => write('rally.settings.v2', s);
export const loadStats = () => read('rally.stats.v1', NO_STATS);
export const saveStats = (s: Stats) => write('rally.stats.v1', s);

export function loadRecord(id: string): StageRecord | null {
  const r = read<StageRecord>(`rally.stage.${id}.v1`, { car: 'spark', time: 0, splits: [], ghost: [] });
  return r.time > 0 && Array.isArray(r.splits) && Array.isArray(r.ghost) ? r : null;
}

/** Falls back to saving without the ghost when browser storage is full. */
export function saveRecord(id: string, r: StageRecord): boolean {
  return write(`rally.stage.${id}.v1`, r) || write(`rally.stage.${id}.v1`, { ...r, ghost: [] });
}
