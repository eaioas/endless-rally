import type { CarInput } from '../physics/car';
import { approach, clamp, lerp } from './rng';

export type TouchScheme = 'wheel' | 'buttons' | 'tilt' | 'auto';
export type ControlId = 'steer' | 'left' | 'right' | 'gas' | 'brake' | 'hand';

/** Place of one control: distance of its centre from the nearest side and from the bottom, in shares of the screen height. */
export interface Spot {
  side: 'left' | 'right';
  x: number;
  y: number;
  size: number;
}
export type Layout = Record<ControlId, Spot>;

export const DEFAULT_LAYOUT: Layout = {
  steer: { side: 'left', x: 0.42, y: 0.24, size: 1 },
  left: { side: 'left', x: 0.2, y: 0.22, size: 1 },
  right: { side: 'left', x: 0.52, y: 0.22, size: 1 },
  gas: { side: 'right', x: 0.2, y: 0.27, size: 1 },
  brake: { side: 'right', x: 0.5, y: 0.2, size: 1 },
  hand: { side: 'right', x: 0.47, y: 0.5, size: 1 },
};

/** Controls on screen in each scheme. */
export const SCHEME_CONTROLS: Record<TouchScheme, ControlId[]> = {
  wheel: ['steer', 'gas', 'brake', 'hand'],
  buttons: ['left', 'right', 'gas', 'brake', 'hand'],
  tilt: ['gas', 'brake', 'hand'],
  auto: ['brake', 'hand'],
};

/** Base sizes in shares of the screen height: width, height. */
const SIZE: Record<ControlId, [number, number]> = {
  steer: [0.72, 0.3],
  left: [0.28, 0.3],
  right: [0.28, 0.3],
  gas: [0.29, 0.38],
  brake: [0.25, 0.28],
  hand: [0.19, 0.19],
};
export const MIN_SIZE = 0.6;
export const MAX_SIZE = 1.6;

const LABEL: Record<ControlId, string> = { steer: 'Руль', left: 'Влево', right: 'Вправо', gas: 'Газ', brake: 'Тормоз', hand: 'Ручник' };
const ICON: Record<ControlId, string> = {
  steer: '<path d="M4 24l10-8v16zM96 24l-10-8v16z"/>',
  left: '<path d="M33 8 13 24l20 16z"/>',
  right: '<path d="M15 8l20 16-20 16z"/>',
  gas: '<path d="M24 8 41 28H30v13H18V28H7z"/>',
  brake: '<path d="M24 41 7 21h11V8h12v13h11z"/>',
  hand: '<path fill-rule="evenodd" d="M24 5a19 19 0 1 0 0 38 19 19 0 0 0 0-38zm0 5a14 14 0 1 1 0 28 14 14 0 0 1 0-28zm-6 5v18h5v-6h3c5 0 7-3 7-6s-2-6-7-6zm5 4h3c4 0 4 4 0 4h-3z"/>',
};

export const copyLayout = (l: Layout): Layout => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { ...v }])) as Layout;

/** Saved layouts may be old or damaged: keep only what makes sense, fill the rest from the default. */
export function cleanLayout(saved: unknown): Layout {
  const out = copyLayout(DEFAULT_LAYOUT);
  if (!saved || typeof saved !== 'object') return out;
  for (const id of Object.keys(out) as ControlId[]) {
    const s = (saved as Record<string, Partial<Spot>>)[id];
    if (!s || typeof s !== 'object') continue;
    if (s.side === 'left' || s.side === 'right') out[id].side = s.side;
    for (const key of ['x', 'y', 'size'] as const) {
      const v = s[key];
      if (typeof v === 'number' && Number.isFinite(v)) out[id][key] = key === 'size' ? clamp(v, MIN_SIZE, MAX_SIZE) : clamp(v, 0.05, 2);
    }
  }
  return out;
}

/**
 * Thumb travel to steering: a small dead zone, then finer near the centre. Full lock is always
 * within reach; higher sensitivity only brings it closer and makes the middle livelier.
 */
export function thumbToSteer(share: number, sensitivity: number): number {
  const reach = lerp(0.97, 0.5, sensitivity);
  const a = clamp((Math.abs(share) - 0.05) / (reach - 0.05), 0, 1);
  // Left is positive for the car, while a thumb moving left has a negative offset.
  return -Math.sign(share) * a ** lerp(1.9, 1.1, sensitivity) || 0;
}

/** Tilt of the phone, degrees, to steering. */
export function tiltToSteer(degrees: number, sensitivity: number): number {
  const full = 34 - 20 * sensitivity;
  const a = clamp((Math.abs(degrees) - 1.5) / full, 0, 1);
  return -Math.sign(degrees) * a ** 1.2 || 0;
}

/**
 * Roll of the phone like a steering wheel, degrees, right edge down = positive.
 * Works from gravity, so it is steady whether the phone lies nearly flat or stands upright.
 */
export function rollFrom(beta: number, gamma: number, angle: number): number {
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  const across = Math.cos(b) * Math.sin(g);
  const along = Math.sin(b);
  const turned = ((angle % 360) + 360) % 360;
  const down = turned === 90 ? along : turned === 270 ? -along : turned === 180 ? -across : across;
  return (Math.asin(clamp(down, -1, 1)) * 180) / Math.PI;
}

interface TiltPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface TouchSettings {
  scheme: TouchScheme;
  layout: Layout;
  sensitivity: number;
  opacity: number;
}

/** On-screen controls. Every finger is tracked separately, so steering, gas and handbrake work together. */
export class TouchControls {
  readonly state: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  readonly root = document.createElement('div');
  /** Called while arranging, whenever something moved or was picked. */
  onArrange: (id: ControlId | null) => void = () => {};
  picked: ControlId | null = null;
  private readonly nodes = new Map<ControlId, HTMLElement>();
  private readonly fingers = new Map<number, ControlId>();
  private readonly pressed = new Set<ControlId>();
  private thumb = 0;
  private half = 0;
  private arranging = false;
  private grab: { id: ControlId; pointer: number; dx: number; dy: number } | null = null;
  private tiltZero: number | null = null;
  private roll = 0;
  private listening = false;

  constructor(private readonly settings: TouchSettings) {
    this.root.id = 'touch';
    this.root.hidden = true;
    for (const id of Object.keys(DEFAULT_LAYOUT) as ControlId[]) {
      const el = document.createElement('div');
      el.className = `pad ${id}`;
      el.dataset.id = id;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', LABEL[id]);
      const box = id === 'steer' ? '0 0 100 48' : '0 0 48 48';
      el.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${ICON[id]}</svg>${id === 'steer' ? '<i class="knob"></i>' : ''}`;
      this.nodes.set(id, el);
      this.root.appendChild(el);
    }
    document.body.appendChild(this.root);
    this.root.addEventListener('pointerdown', (e) => this.down(e));
    this.root.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.root.addEventListener(type, (e) => this.up(e));
    // Long presses must not open menus or select anything mid-corner.
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.apply();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(on: boolean) {
    this.root.hidden = !on;
    if (!on) this.release();
  }

  /** Lets go of everything, for example when a menu opens under the fingers. */
  release() {
    this.fingers.clear();
    this.pressed.clear();
    this.half = 0;
    this.thumb = 0;
    this.nodes.forEach((n) => n.classList.remove('on'));
    Object.assign(this.state, { throttle: 0, brake: 0, steer: 0, handbrake: 0 });
    this.drawKnob();
  }

  /** Places and sizes the controls after a change of settings or screen. */
  apply() {
    const { scheme, layout, opacity } = this.settings;
    const H = window.innerHeight;
    const W = window.innerWidth;
    // On a tall narrow screen the height would give giant buttons, so the width limits them.
    const unit = Math.min(H, W * 0.62);
    const shown = SCHEME_CONTROLS[scheme];
    this.root.style.setProperty('--pads', String(this.arranging ? Math.max(0.5, opacity) : opacity));
    this.root.dataset.scheme = scheme;
    for (const [id, el] of this.nodes) {
      const visible = shown.includes(id);
      el.hidden = !visible;
      if (!visible) continue;
      const s = layout[id];
      const w = SIZE[id][0] * unit * s.size;
      const h = SIZE[id][1] * unit * s.size;
      // Never off the screen, whatever was saved on another phone.
      const cx = clamp(s.x * unit, w / 2 + 4, W - w / 2 - 4);
      const cy = clamp(s.y * unit, h / 2 + 4, H - h / 2 - 4);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.left = s.side === 'left' ? `calc(env(safe-area-inset-left) + ${cx - w / 2}px)` : 'auto';
      el.style.right = s.side === 'right' ? `calc(env(safe-area-inset-right) + ${cx - w / 2}px)` : 'auto';
      el.style.bottom = `calc(env(safe-area-inset-bottom) * 0.6 + ${cy - h / 2}px)`;
      el.classList.toggle('picked', this.arranging && this.picked === id);
    }
  }

  // --- Driving

  update(dt: number): CarInput {
    const { state, settings } = this;
    let steer = 0;
    if (settings.scheme === 'wheel') steer = thumbToSteer(this.thumb, settings.sensitivity);
    else if (settings.scheme === 'tilt') steer = this.tiltZero === null ? 0 : tiltToSteer(this.roll - this.tiltZero, settings.sensitivity);
    else if (settings.scheme === 'auto') steer = -this.half;
    else steer = (this.pressed.has('left') ? 1 : 0) - (this.pressed.has('right') ? 1 : 0);
    // Taps are eased like keys; a thumb or a tilt is already smooth.
    const digital = settings.scheme === 'buttons' || settings.scheme === 'auto';
    const rate = digital ? (steer === 0 ? 9 : 4.5 + settings.sensitivity * 5) : 22;
    state.steer = approach(state.steer, steer, dt * rate);
    const brake = this.pressed.has('brake');
    const gas = settings.scheme === 'auto' ? !brake : this.pressed.has('gas');
    state.throttle = approach(state.throttle, gas ? 1 : 0, dt * (gas ? 6 : 10));
    state.brake = approach(state.brake, brake ? 1 : 0, dt * (brake ? 6 : 12));
    state.handbrake = this.pressed.has('hand') ? 1 : 0;
    return state;
  }

  private down(e: PointerEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.pad');
    const id = el?.dataset.id as ControlId | undefined;
    e.preventDefault();
    if (this.arranging) {
      if (id && el) {
        const r = el.getBoundingClientRect();
        this.grab = { id, pointer: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
        this.root.setPointerCapture(e.pointerId);
      }
      this.picked = id ?? null;
      this.apply();
      this.onArrange(this.picked);
      return;
    }
    if (!id) {
      if (this.settings.scheme === 'auto') {
        this.fingers.set(e.pointerId, 'steer');
        this.half = e.clientX < window.innerWidth / 2 ? -1 : 1;
      }
      return;
    }
    this.root.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, id);
    this.pressed.add(id);
    el!.classList.add('on');
    if (id === 'steer') this.steerTo(e);
  }

  private move(e: PointerEvent) {
    if (this.grab?.pointer === e.pointerId) {
      this.dragTo(e);
      return;
    }
    const id = this.fingers.get(e.pointerId);
    if (id === 'steer' && this.settings.scheme === 'wheel') this.steerTo(e);
    else if (id === 'left' || id === 'right') {
      // Sliding the thumb across both arrows changes direction without lifting it.
      const other = id === 'left' ? 'right' : 'left';
      const r = this.nodes.get(other)!.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right) {
        this.fingers.set(e.pointerId, other);
        this.press(id, false);
        this.press(other, true);
      }
    }
  }

  private up(e: PointerEvent) {
    if (this.grab?.pointer === e.pointerId) this.grab = null;
    const id = this.fingers.get(e.pointerId);
    if (!id) return;
    this.fingers.delete(e.pointerId);
    if ([...this.fingers.values()].includes(id)) return;
    this.press(id, false);
    if (id === 'steer') {
      this.thumb = 0;
      this.half = 0;
      this.drawKnob();
    }
  }

  private press(id: ControlId, on: boolean) {
    if (on) this.pressed.add(id);
    else this.pressed.delete(id);
    this.nodes.get(id)!.classList.toggle('on', on);
  }

  private steerTo(e: PointerEvent) {
    const r = this.nodes.get('steer')!.getBoundingClientRect();
    this.thumb = clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.42), -1, 1);
    this.drawKnob();
  }

  private drawKnob() {
    const knob = this.nodes.get('steer')!.querySelector<HTMLElement>('.knob')!;
    knob.style.left = `${50 + this.thumb * 36}%`;
  }

  // --- Arranging

  arrange(on: boolean) {
    this.arranging = on;
    this.grab = null;
    this.picked = on ? SCHEME_CONTROLS[this.settings.scheme][0] ?? null : null;
    this.release();
    this.root.classList.toggle('arranging', on);
    this.apply();
  }

  resize(id: ControlId, size: number) {
    this.settings.layout[id].size = clamp(size, MIN_SIZE, MAX_SIZE);
    this.apply();
  }

  private dragTo(e: PointerEvent) {
    const { id, dx, dy } = this.grab!;
    const H = window.innerHeight;
    const W = window.innerWidth;
    const unit = Math.min(H, W * 0.62);
    const x = e.clientX - dx;
    const s = this.settings.layout[id];
    // A control belongs to the half it stands in, so it stays under the thumb on a wider phone.
    s.side = x < W / 2 ? 'left' : 'right';
    s.x = (s.side === 'left' ? x : W - x) / unit;
    s.y = (H - (e.clientY - dy)) / unit;
    this.apply();
    this.onArrange(id);
  }

  // --- Tilt

  /** Must run inside a tap: iPhones show a permission question only then. */
  async enableTilt(): Promise<boolean> {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    const ask = (DeviceOrientationEvent as unknown as TiltPermission).requestPermission;
    if (ask) {
      try {
        if ((await ask.call(DeviceOrientationEvent)) !== 'granted') return false;
      } catch {
        return false;
      }
    }
    if (!this.listening) {
      this.listening = true;
      window.addEventListener('deviceorientation', (e) => {
        if (e.beta === null || e.gamma === null) return;
        const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
        this.roll = rollFrom(e.beta, e.gamma, angle);
        this.tiltZero ??= this.roll;
      });
    }
    return true;
  }

  /** The way the phone is held right now becomes "straight ahead". */
  centreTilt() {
    this.tiltZero = this.listening ? this.roll : null;
  }
}

/** A device that is mainly used with fingers. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
