import type { CarInput } from '../physics/car';
import { approach, clamp, lerp } from './rng';

export type Action = 'pause' | 'reset' | 'camera' | 'tuning' | 'autopilot' | 'help';

/** Physical key positions, so the layout (Russian or English) does not matter. */
const HELD: Record<string, 'up' | 'down' | 'left' | 'right' | 'hand'> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'hand',
};
const PRESSED: Record<string, Action> = {
  KeyR: 'reset',
  KeyC: 'camera',
  KeyT: 'tuning',
  F1: 'tuning',
  KeyP: 'autopilot',
  KeyH: 'help',
};
/** Standard gamepad buttons: Y, RB, menu. */
const PAD_ACTIONS: [number, Action][] = [
  [3, 'reset'],
  [5, 'camera'],
  [9, 'pause'],
];

export class Controls {
  readonly state: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  usingPad = false;
  /** 0..1, 0.5 = as tuned. */
  sensitivity = 0.5;
  /** Off while a menu is open, so arrows, space and letters work there as usual. */
  enabled = true;
  private readonly held = new Set<string>();
  private readonly padHeld = new Set<number>();

  constructor(private readonly onAction: (a: Action) => void) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !e.repeat) {
        this.onAction('pause');
        e.preventDefault();
        return;
      }
      if (!this.enabled) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const hold = HELD[e.code];
      const action = PRESSED[e.code];
      if (hold) this.held.add(hold);
      if (action && !e.repeat) this.onAction(action);
      if (hold || action) {
        this.usingPad = false;
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      const hold = HELD[e.code];
      if (hold) this.held.delete(hold);
    });
    window.addEventListener('blur', () => this.held.clear());
  }

  /** speed in m/s: the wheel gets heavier as the car goes faster. */
  update(dt: number, speed: number): CarInput {
    const s = this.state;
    const pad = this.readPad();
    if (!this.enabled) this.held.clear();
    else if (pad) return s;
    // Keys are on/off, so ease them in: quick to correct, slower to wind on full lock.
    const steer = (this.held.has('left') ? 1 : 0) - (this.held.has('right') ? 1 : 0);
    const reversing = steer !== 0 && Math.sign(steer) !== Math.sign(s.steer) && s.steer !== 0;
    const eager = 0.55 + this.sensitivity * 0.9;
    s.steer = approach(s.steer, steer, dt * eager * (steer === 0 || reversing ? 9 : lerp(6.5, 4.6, clamp(speed / 45, 0, 1))));
    s.throttle = approach(s.throttle, this.held.has('up') ? 1 : 0, dt * (this.held.has('up') ? 6 : 10));
    s.brake = approach(s.brake, this.held.has('down') ? 1 : 0, dt * (this.held.has('down') ? 6 : 12));
    s.handbrake = this.held.has('hand') ? 1 : 0;
    return s;
  }

  /** Somebody is using keys right now. */
  get typing(): boolean {
    return this.held.size > 0;
  }

  private readPad(): boolean {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) return false;
    for (const [button, action] of PAD_ACTIONS) {
      const down = pad.buttons[button]?.pressed;
      if (down && !this.padHeld.has(button)) this.onAction(action);
      if (down) this.padHeld.add(button);
      else this.padHeld.delete(button);
    }
    const raw = pad.axes[0] ?? 0;
    const dead = 0.08;
    const amount = clamp((Math.abs(raw) - dead) / (1 - dead), 0, 1);
    const throttle = pad.buttons[7]?.value ?? 0;
    const brake = pad.buttons[6]?.value ?? 0;
    const hand = pad.buttons[0]?.pressed || pad.buttons[2]?.pressed;
    if (amount > 0.1 || throttle > 0.1 || brake > 0.1 || hand) this.usingPad = true;
    if (!this.usingPad) return false;
    const s = this.state;
    s.steer = -Math.sign(raw) * amount ** 1.4;
    s.throttle = throttle;
    s.brake = brake;
    s.handbrake = hand ? 1 : 0;
    return true;
  }
}
