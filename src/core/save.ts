import type { AssistLevel, DriftStyle } from '../physics/assists';
import type { Season } from '../world/climate';
import type { ReliefName } from '../world/relief';
import { store } from './store';
import { DEFAULT_LAYOUT, cleanLayout, copyLayout, type Layout, type TouchScheme } from './touch';

export type TimeOption = 'cycle' | 'day' | 'sunset' | 'night';

/** Looks of the rain; the first one falls until another is chosen. */
export const RAINS = ['toward', 'heavy', 'fine', 'splashes'] as const;
export type RainName = (typeof RAINS)[number];

/** Voices of the co-driver; the first one speaks until another is chosen. */
export const VOICES = ['commander', 'bass', 'hoarse'] as const;
export type VoiceName = (typeof VOICES)[number];

/** How much grass, forest and light effects to draw. */
export type Quality = 'high' | 'medium' | 'low';
export const QUALITIES: Quality[] = ['low', 'medium', 'high'];

export interface Settings {
  /** Picture height in chunky pixels, 0 = filter off. */
  pixels: number;
  volume: number;
  /** Signs of bends and jumps: a large one over the road, a strip at the top, or none. Timed stages always show some. */
  notes: 'road' | 'top' | 'off';
  /** The co-driver calls them out, and in whose voice. */
  codriver: boolean;
  voice: VoiceName;
  rain: RainName;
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
  /** Slides, radars, long jumps and parcels in a free drive. */
  events: boolean;
  /** Frames per second on the screen, and everything about the load of the device. */
  fps: boolean;
  load: boolean;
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
  /** Best at the things to do along the road: points, km/h, metres; and how many parcels arrived. */
  slide: number;
  radar: number;
  leap: number;
  parcels: number;
  /** Trains left behind. */
  trains: number;
}

const DEFAULTS: Settings = { pixels: 540, volume: 0.7, notes: 'road', codriver: true, voice: 'commander', rain: 'toward', car: 'spark', quality: 'auto', found: '', scheme: 'wheel', layout: DEFAULT_LAYOUT, sensitivity: 0.5, opacity: 0.55, assists: 'normal', drift: 'obedient', relief: 'country', events: true, fps: false, load: false, vibrate: true, livery: 0, season: 'cycle', time: 'cycle', road: '' };
const NO_STATS: Stats = { distance: 0, longest: 0, topSpeed: 0, jump: 0, slide: 0, radar: 0, leap: 0, parcels: 0, trains: 0 };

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
  // Before there was a choice, signs could only be switched off.
  if (!read('rally.settings.v2', { signs: true }).signs && !read('rally.settings.v2', { notes: '' }).notes) s.notes = 'off';
  if (!['road', 'top', 'off'].includes(s.notes)) s.notes = DEFAULTS.notes;
  if (!VOICES.includes(s.voice)) s.voice = DEFAULTS.voice;
  if (!RAINS.includes(s.rain)) s.rain = DEFAULTS.rain;
  return s;
}
export const freshLayout = () => copyLayout(DEFAULT_LAYOUT);
export const saveSettings = (s: Settings) => write('rally.settings.v2', s);
export const loadStats = () => read('rally.stats.v1', NO_STATS);
export const saveStats = (s: Stats) => write('rally.stats.v1', s);

/** Best results at single places along the roads. Only the latest ones are kept. */
const DEEDS = 'rally.deeds.v1';
const MOST_DEEDS = 400;

function deeds(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(store.getItem(DEEDS) ?? 'null');
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))) as Record<string, number>;
  } catch {
    return {};
  }
}

export const loadDeed = (place: string): number => deeds()[place] ?? 0;

export function saveDeed(place: string, value: number) {
  const all = deeds();
  // The newest stands last.
  delete all[place];
  all[place] = value;
  write(DEEDS, Object.fromEntries(Object.entries(all).slice(-MOST_DEEDS)));
}

/** Pages of the album that are filled, in the order they were found. Every photo lies under its own key. */
const ALBUM = 'rally.album.v1';

export function loadAlbum(): string[] {
  try {
    const value: unknown = JSON.parse(store.getItem(ALBUM) ?? '[]');
    return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSight(id: string, photo: string) {
  write(ALBUM, [...loadAlbum().filter((v) => v !== id), id]);
  // Without room for the photo the page still counts.
  write(`rally.photo.${id}.v1`, photo);
}

export function loadPhoto(id: string): string {
  try {
    const value: unknown = JSON.parse(store.getItem(`rally.photo.${id}.v1`) ?? '""');
    return typeof value === 'string' && value.startsWith('data:image/jpeg;base64,') ? value : '';
  } catch {
    return '';
  }
}

export function loadRecord(id: string): StageRecord | null {
  const r = read<StageRecord>(`rally.stage.${id}.v1`, { car: 'spark', time: 0, splits: [], ghost: [] });
  return r.time > 0 && Array.isArray(r.splits) && Array.isArray(r.ghost) ? r : null;
}

/** Falls back to saving without the ghost when browser storage is full. */
export function saveRecord(id: string, r: StageRecord): boolean {
  return write(`rally.stage.${id}.v1`, r) || write(`rally.stage.${id}.v1`, { ...r, ghost: [] });
}
