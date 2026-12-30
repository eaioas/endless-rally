import { Vector3 } from 'three';
import type { Sound } from '../audio/sound';
import { clamp } from '../core/rng';
import type { Car, CarInput } from '../physics/car';
import type { SurfaceName } from '../physics/surfaces';
import type { CarModel } from '../render/carModel';
import type { Effects } from '../render/effects';
import type { Weather } from '../world/climate';
import { Crossings, type Bridge } from '../world/crossings';

/** What the wheels run over and what falls on the roof. */
export interface Way {
  s: number;
  bridge: Bridge | null;
  /** Right under a waterfall. */
  soaked: boolean;
}

const SOFT: SurfaceName[] = ['mud', 'grass', 'ford', 'sand', 'deepSand'];

/** Turns what the car does into sound, sparks, flames and vibration. */
export class Feedback {
  private gear = 1;
  private lastPedal = 0;
  private lastDepth = 0;
  private pops = 0;
  private popWait = 0;
  private readonly pipe = new Vector3();
  private soaked = false;
  /** The last joint each axle has passed. */
  private readonly passed = [NaN, NaN];

  constructor(private readonly sound: Sound) {}

  /** One physics step. audible = the player is driving, not watching the menu. */
  step(dt: number, car: Car, pedal: number, model: CarModel, effects: Effects, audible: boolean, vibrate: boolean) {
    const { sound } = this;
    if (audible) {
      if (car.impact > 2.2) {
        const force = Math.min(1, car.impact / 10);
        sound.hit(car.impact);
        if (vibrate) navigator.vibrate?.(Math.min(90, 15 + car.impact * 7));
        effects.crash(car.position, force);
        effects.sparks(car.position, car, force);
      } else if (car.impact > 1.1) sound.crack();
      if (car.landing > 1) sound.land(car.landing);
      if (car.depth > 0.12 && this.lastDepth <= 0.12 && car.velocity.length() > 5) sound.splash();

      const { gear, boost } = car.drivetrain;
      if (gear !== this.gear) {
        if (gear > this.gear && this.gear > 0) {
          sound.shift();
          if (boost > 0.7 && Math.random() < 0.6) this.backfire(car, model, effects, audible);
        }
        this.gear = gear;
      }
    }
    this.lastDepth = car.depth;

    // Lifting off at high revs: unburnt fuel explodes in the exhaust.
    const push = car.reversing ? 0 : pedal;
    const { rpm, spec } = car.drivetrain;
    if (push < 0.2 && this.lastPedal >= 0.2 && rpm > spec.maxRpm * 0.6) this.pops = 1 + Math.floor(Math.random() * 3);
    this.lastPedal = push;
    if (this.pops > 0 && (this.popWait -= dt) < 0) {
      this.pops--;
      this.popWait = 0.07 + Math.random() * 0.13;
      this.backfire(car, model, effects, audible);
    }
  }

  backfire(car: Car, model: CarModel, effects: Effects, audible: boolean) {
    this.pipe.copy(model.exhaust).applyQuaternion(car.rotation).add(car.position);
    effects.flame(this.pipe, car);
    if (audible) this.sound.pop();
  }

  /** Continuous sounds, once per frame. */
  hum(car: Car, input: CarInput, surface: SurfaceName, weather: Weather, winter: number, crowd: number, canyon: number, tunnel: number, way: Way) {
    if (way.soaked && !this.soaked) this.sound.drench();
    this.soaked = way.soaked;
    this.joints(car, way);
    let slip = 0;
    for (const w of car.wheels) if (w.grounded) slip = Math.max(slip, w.slip);
    this.sound.update({
      rpm: car.drivetrain.rpm,
      redline: car.drivetrain.rpm > car.drivetrain.spec.maxRpm,
      // The gearbox lifts the throttle for a moment while it changes.
      throttle: car.drivetrain.shiftTimer > 0 ? 0 : car.reversing ? input.brake : input.throttle,
      speed: car.velocity.length(),
      slide: clamp((slip - 0.8) / 1.5, 0, 1),
      grounded: car.grounded,
      soft: SOFT.includes(surface) ? 0.7 : winter,
      ice: surface === 'seaIce' ? 1 : 0,
      tar: surface === 'asphalt' ? 1 : 0,
      wood: surface === 'planks' ? 1 : 0,
      rain: weather.fall * (1 - winter),
      wind: weather.wind,
      boost: car.drivetrain.boost,
      shaft: (Math.abs(car.speed) / car.config.wheelRadius / (2 * Math.PI)) * 4,
      crowd,
      canyon,
      tunnel,
    });
  }

  /** Front and rear axle, one after the other: ta-dam. */
  private joints(car: Car, { bridge, s }: Way) {
    if (bridge?.look !== 'steel' || !car.grounded) {
      this.passed[0] = this.passed[1] = NaN;
      return;
    }
    const [first, step] = Crossings.joints(bridge);
    [1.25, -1.25].forEach((axle, i) => {
      const n = Math.floor((s + axle - bridge.from - first) / step);
      if (n !== this.passed[i] && !Number.isNaN(this.passed[i])) this.sound.joint(car.velocity.length());
      this.passed[i] = n;
    });
  }
}
