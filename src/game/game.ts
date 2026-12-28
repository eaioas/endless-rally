import { Color, Quaternion, Vector3 } from 'three';
import { Sound } from '../audio/sound';
import { Controls, type Action } from '../core/input';
import { Pacer } from '../core/pacer';
import { clamp } from '../core/rng';
import { QUALITIES, loadSettings, loadStats, saveSettings, saveStats, type Quality, type TimeOption } from '../core/save';
import { TouchControls, isTouchDevice } from '../core/touch';
import { Autopilot } from '../modes/autopilot';
import { RESET_PENALTY, STAGE_START, type StageDef } from '../modes/stage';
import { withAssists, withDrift } from '../physics/assists';
import type { CarInput } from '../physics/car';
import type { CarConfig } from '../physics/carConfig';
import { carById, type CarSpec } from '../physics/cars';
import type { SurfaceName } from '../physics/surfaces';
import { ChaseCamera } from '../render/camera';
import { CarModel } from '../render/carModel';
import { LIVERIES } from '../render/carPaint';
import { Stage } from '../render/stage';
import { REACHES } from '../render/worldView';
import { Hud } from '../ui/hud';
import { Menu } from '../ui/menu';
import { TuningPanel, loadTuning } from '../ui/tuning';
import { SEASON_LABELS, WEATHER_LABELS } from '../world/climate';
import { newSample, type GroundSample } from '../world/terrain';
import { Air } from './air';
import { Feedback } from './feedback';
import { goFullScreen, onTap, touchHint, wakeTilt } from './phone';
import { Rescue } from './rescue';
import { createSession, disposeSession, type Session, type SessionOptions } from './session';
import { TimedRun } from './timedRun';

/** Physics step. Everything that moves the car runs at this rate, whatever the screen does. */
export const DT = 1 / 120;
const FREE_START = 40;
/** Where the car behind the menu drives. */
const DEMO_START = 600;
const HOURS: Record<Exclude<TimeOption, 'cycle'>, number> = { day: 12.5, sunset: 17.3, night: 23 };

export type State = 'menu' | 'drive' | 'pause' | 'result';

/**
 * Ties the parts together: which screen is open, which world is loaded, and the order of work
 * in a frame (input, physics steps, drawing). Rules and looks live in the other folders.
 */
export class Game {
  readonly stage: Stage;
  readonly chase = new ChaseCamera();
  readonly settings = loadSettings();
  readonly stats = loadStats();
  readonly sound = new Sound();
  readonly pilot = new Autopilot();
  session!: Session;
  state: State = 'menu';
  autopilot = false;
  readonly air = new Air();

  private spec!: CarSpec;
  /** Settings from the panel, and the same after the helper switch: the second one drives. */
  private tuned!: CarConfig;
  private config!: CarConfig;
  model!: CarModel;
  readonly hud = new Hud();
  readonly menu: Menu;
  private tuning!: TuningPanel;
  readonly controls: Controls;
  readonly touch: TouchControls;
  private readonly fingers = isTouchDevice();
  private quality: Quality = 'high';
  private readonly pacer = new Pacer();
  private readonly before = { position: new Vector3(), rotation: new Quaternion() };
  private readonly shown = { position: new Vector3(), rotation: new Quaternion() };
  private readonly focus = new Vector3();
  private readonly spot: GroundSample = newSample();
  private readonly tint = new Color();
  private override: SurfaceName | null = null;
  private lastStart: (() => void) | null = null;

  /** Metres along the road, and from its edge: negative = on the road. */
  s = 0;
  private offset = 0;
  private driven = 0;
  /** Part of `driven` already added to the totals. */
  private counted = 0;
  private readonly rescue = new Rescue();
  readonly feedback = new Feedback(this.sound);
  backlog = 0;
  private ticks = 0;
  clock = 0;
  private last = 0;
  private place = '';
  private surface: SurfaceName = 'gravel';

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.stage.root.add(this.chase.camera);
    this.takeCar();
    this.controls = new Controls((a) => this.act(a));
    this.touch = new TouchControls(this.settings);
    document.body.classList.toggle('touch', this.fingers);
    onTap(document.getElementById('quick')!, (b) => this.act(b.dataset.act as Action));
    let painted = this.settings.livery;
    let paved = this.settings.relief;
    this.menu = new Menu(this.settings, this.stats, this.touch, this.fingers, {
      startFree: () => this.startFree(),
      startStage: (def) => this.startStage(def),
      resume: () => this.enter('drive'),
      restart: () => this.lastStart?.(),
      quit: () => this.toMenu(),
      click: () => this.sound.click(),
      opened: () => this.shiftView(),
      arrange: (on) => {
        this.touch.arrange(on);
        this.touch.show(on);
        document.body.classList.toggle('arranging', on);
      },
      tilt: () => this.touch.enableTilt(),
      changed: () => {
        this.applySettings();
        this.passTuning();
        if (this.spec.id !== carById(this.settings.car).id) {
          this.takeCar();
          this.rebuildDemo();
        }
        if (paved !== this.settings.relief) {
          paved = this.settings.relief;
          if (this.state === 'menu') this.rebuildDemo();
        }
        if (painted !== this.settings.livery) {
          painted = this.settings.livery;
          this.model.repaint(LIVERIES[painted] ?? LIVERIES[0]);
        }
        saveSettings(this.settings);
      },
    });
    this.applySettings();

    const wake = () => this.sound.unlock();
    // iPhones count a tap only when the finger is lifted, other browsers when it lands.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) window.addEventListener(type, wake, { passive: true });
    window.addEventListener('keydown', wake);
    window.addEventListener('resize', () => this.resize());
    // Phones report the new size a moment after they were turned.
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.resize(), 250));
    window.addEventListener('pagehide', () => this.saveTrip());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'drive') this.enter('pause');
      this.sound.rest(document.hidden);
    });
  }

  begin() {
    this.resize();
    this.toMenu();
    requestAnimationFrame((now) => {
      this.last = now;
      this.frame(now);
    });
  }

  /** Loads the car chosen in the garage: its settings, shape and voice. */
  takeCar() {
    this.spec = carById(this.settings.car);
    this.tuned = loadTuning(this.spec);
    this.config = this.handling();
    (this.model as CarModel | undefined)?.dispose();
    this.model = new CarModel(this.spec.id, LIVERIES[this.settings.livery] ?? LIVERIES[0]);
    this.stage.root.add(this.model.root);
    this.sound.setEngine(this.spec.sound);
    (this.tuning as TuningPanel | undefined)?.dispose();
    this.tuning = new TuningPanel(
      this.spec,
      this.tuned,
      (surface) => {
        this.override = surface;
        this.session.world.surfaceOverride = surface;
      },
      (text) => this.hud.toast(text),
      () => this.passTuning(),
    );
  }

  /** The car reads its config object directly, so the numbers are replaced in place. */
  private passTuning() {
    Object.assign(this.config, this.handling());
  }

  /** The tuned car with the help and the slides chosen in the settings. */
  private handling(): CarConfig {
    return withAssists(withDrift(this.tuned, this.settings.drift), this.settings.assists);
  }

  // --- Starting and leaving drives

  /** Replaces the world. Everything around the start is ready before the first frame is shown. */
  build(options: SessionOptions): Session {
    if (this.session as Session | undefined) disposeSession(this.session);
    this.session = createSession(options, this.config, this.spec.engine, this.override, this.quality, this.stage.root);
    this.driven = 0;
    this.counted = 0;
    this.ticks = 0;
    this.autopilot = false;
    this.air.calm();
    this.putOnRoad(options.start);
    const { car, view } = this.session;
    view.update(car.position.x, car.position.z, 0, Infinity);
    this.stage.warm(this.chase.camera);
    return this.session;
  }

  startFree() {
    this.takeScreen();
    this.saveTrip();
    this.lastStart = () => this.startFree();
    this.settings.road ||= Math.random().toString(36).slice(2, 8);
    saveSettings(this.settings);
    this.build({ seed: this.settings.road, climate: { season: this.settings.season, weather: 'auto' }, start: FREE_START, relief: this.settings.relief });
    this.air.hour = this.settings.time === 'cycle' ? 9 : HOURS[this.settings.time];
    this.hud.endStage();
    this.enter('drive');
    this.hud.toast(this.fingers ? touchHint(this.settings.scheme) : 'Esc: пауза и управление', 3.5);
  }

  startStage(def: StageDef) {
    this.takeScreen();
    this.saveTrip();
    this.lastStart = () => this.startStage(def);
    const session = this.build({
      seed: def.seed,
      climate: { season: def.season, weather: def.weather },
      start: STAGE_START,
      rally: true,
      gates: [STAGE_START + 10, STAGE_START + def.length + 6],
    });
    this.air.hour = def.hour;
    session.timed = new TimedRun(def, session.world, this.config.gravity, this.stage.root, this.hud, this.sound);
    this.enter('drive');
  }

  private takeScreen() {
    if (!this.fingers) return;
    wakeTilt(this.touch, this.settings.scheme, (text, seconds) => this.hud.toast(text, seconds));
    goFullScreen();
  }

  private toMenu() {
    this.saveTrip();
    this.hud.endStage();
    this.rebuildDemo();
    this.enter('menu');
  }

  /** The drive shown behind the menu. */
  private rebuildDemo() {
    this.build({ seed: this.settings.road || 'rally', climate: { season: this.settings.season, weather: 'auto' }, start: DEMO_START, relief: this.settings.relief });
    this.air.hour = this.settings.time === 'cycle' ? 10 : HOURS[this.settings.time];
  }

  enter(state: State) {
    this.state = state;
    this.controls.enabled = state === 'drive';
    this.touch.show(this.fingers && state === 'drive');
    if (state === 'drive') {
      this.touch.centreTilt();
      this.pacer.restart();
    }
    document.body.dataset.state = state;
    this.hud.show(state === 'drive');
    if (state === 'drive') this.menu.hide();
    else if (state === 'menu') this.menu.home();
    else if (state === 'pause') {
      this.saveTrip();
      this.menu.pause(this.session.timed ? 'stage' : 'free');
    }
    if (state !== 'drive' && this.tuning.visible) this.tuning.toggle();
    this.shiftView();
    this.backlog = 0;
  }

  private act(action: Action) {
    if (action === 'pause') {
      if (this.state === 'drive') this.enter('pause');
      else this.menu.escape();
      return;
    }
    if (this.state !== 'drive') return;
    const { timed } = this.session;
    switch (action) {
      case 'reset':
        if (timed) {
          if (!timed.penalise()) return;
          this.hud.toast(`Возврат на дорогу: +${RESET_PENALTY} с`);
        }
        this.putOnRoad(this.s);
        break;
      case 'camera':
        this.chase.next();
        break;
      case 'tuning':
        this.tuning.toggle();
        break;
      case 'autopilot':
        if (timed) {
          this.hud.toast('В заезде на время автопилот выключен');
          return;
        }
        this.autopilot = !this.autopilot;
        this.hud.toast(this.autopilot ? 'Автопилот включён' : 'Управление у вас');
        break;
    }
  }

  putOnRoad(s: number) {
    const { car, world, start } = this.session;
    const road = world.terrain.road;
    this.s = Math.max(start, s);
    car.place(road.at(road.x, this.s), road.at(road.z, this.s), road.at(road.heading, this.s));
    this.before.position.copy(car.position);
    this.before.rotation.copy(car.rotation);
    this.chase.snap(car, car.position);
    this.rescue.clear();
  }

  private applySettings() {
    this.stage.painter.lines = this.settings.pixels;
    this.sound.setVolume(this.settings.volume);
    this.controls.sensitivity = this.settings.sensitivity;
    this.touch.apply();
    const { quality, found } = this.settings;
    const known = QUALITIES.includes(found as Quality) ? (found as Quality) : this.fingers ? 'medium' : 'high';
    this.setQuality(quality === 'auto' ? known : quality);
  }

  private setQuality(quality: Quality) {
    this.quality = quality;
    this.stage.setQuality(quality, REACHES[quality].land, this.state === 'drive');
    (this.session as Session | undefined)?.view.setQuality(quality);
    this.resize();
  }

  /** With automatic detail: a device that cannot keep up gets a lighter picture, one step at a time. */
  private watchSpeed(frame: number) {
    if (this.settings.quality !== 'auto' || this.state !== 'drive') return;
    const at = QUALITIES.indexOf(this.quality);
    const verdict = this.pacer.frame(frame, at > 0);
    if (verdict === 'lower') this.setQuality(QUALITIES[at - 1]);
    else if (verdict === 'undo') this.setQuality(QUALITIES[Math.min(at + 1, QUALITIES.length - 1)]);
    else if (verdict === 'keep' && this.settings.found !== this.quality) {
      this.settings.found = this.quality;
      saveSettings(this.settings);
    }
  }

  /** Adds the current drive to the totals. Demo driving in the menu does not count. */
  private saveTrip() {
    if (this.driven <= this.counted) return;
    this.stats.distance += this.driven - this.counted;
    this.counted = this.driven;
    if (!this.session.timed) this.stats.longest = Math.max(this.stats.longest, this.driven);
    saveStats(this.stats);
  }

  // --- Simulation

  /** Who drives in this step: the player, or the autopilot in the menu, on request and after the finish. */
  private input(): CarInput {
    const { car, world, timed } = this.session;
    const { state } = this.controls;
    const phase = timed?.run.phase;
    if (phase === 'countdown') return { throttle: 0, brake: 0, steer: state.steer, handbrake: 1 };
    if (!this.autopilot && this.state === 'drive' && phase !== 'done') return state;
    this.pilot.pace = this.state === 'menu' ? 0.62 : 0.78;
    if (this.ticks % 4 === 0) this.pilot.update(car, world);
    if (phase === 'done') {
      const rolling = car.speed > 1;
      Object.assign(this.pilot.input, { throttle: 0, brake: rolling ? 0.7 : 0, handbrake: rolling ? 0 : 1 });
    }
    return this.pilot.input;
  }

  /** One physics step and everything that has to notice it. */
  simulate() {
    const { car, world, effects, timed } = this.session;
    const { x, z } = car.position;
    this.before.position.copy(car.position);
    this.before.rotation.copy(car.rotation);
    const input = this.input();
    car.step(DT, input);
    this.chase.feel(car);
    this.ticks++;

    const driving = this.state === 'drive';
    if (driving && !this.autopilot) {
      this.driven += Math.hypot(car.position.x - x, car.position.z - z);
      this.stats.topSpeed = Math.max(this.stats.topSpeed, car.speed * 3.6);
      this.stats.jump = Math.max(this.stats.jump, car.airTime);
    }
    this.feedback.step(DT, car, input.throttle, this.model, effects, driving, this.fingers && this.settings.vibrate);

    const trouble = this.rescue.step(DT, car);
    if (trouble) {
      if (trouble === 'sunk') this.hud.toast('Машина утонула, возвращаю на дорогу');
      timed?.penalise();
      this.putOnRoad(this.s);
    }

    if (this.ticks % 4 === 0) {
      const g = world.locate(car.position.x, car.position.z, this.spot);
      this.offset = g.d - g.halfWidth;
      this.s = world.progress(car.position.x, car.position.z);
    }
    if (timed) {
      const result = timed.step(DT, car, this.spec.id, this.s, this.offset);
      if (result && driving) {
        this.saveTrip();
        this.enter('result');
        this.menu.finish(result);
      }
    }
    if (this.ticks % 24 === 0) {
      this.surface = world.surfaceName(car.position.x, car.position.z);
      this.place = `${SEASON_LABELS[world.climate.seasonAt(this.s)]}, ${WEATHER_LABELS[world.climate.weatherAt(this.s)]}`;
    }
    if (this.ticks % 600 === 0) world.prune(car.position.x, car.position.z, 700);
  }

  // --- Drawing

  private resize() {
    this.stage.resize(this.chase.camera);
    this.touch.apply();
    this.shiftView();
  }

  /** Beside an open menu the car is shown in the middle of the free part of the window. */
  private shiftView() {
    const cam = this.chase.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const panel = this.menu.width;
    // On an upright phone the menu takes the whole window, so there is nowhere to move the car.
    if (this.state === 'drive' || w - panel < 120) cam.clearViewOffset();
    else cam.setViewOffset(w, h, -panel / 2, 0, w, h);
  }

  private light(dt: number) {
    const { air, stage, settings } = this;
    const driving = this.state === 'drive';
    const clockRuns = settings.time === 'cycle' && !this.session.timed && driving;
    if (air.update(dt, this.session.world, this.s, clockRuns) && driving) this.sound.thunder(0.5 + Math.random() * 1.8);
    stage.apply(air.mood, this.clock, dt, air.weather.wind, this.shown.position);
    this.model.setLights(clamp((air.mood.dark - 0.3) * 2.2, 0, 1));
  }

  /** The menu looks at the car from the side; the garage comes close and walks around it. */
  private film(dt: number) {
    const { chase, shown, session } = this;
    const menu = this.state === 'menu';
    const garage = menu && this.menu.inGarage;
    chase.close += ((garage ? 1 : 0) - chase.close) * (menu ? Math.min(1, dt * 4) : 1);
    if (garage) chase.orbit += dt * 0.45;
    else chase.orbit = menu ? 0.65 + Math.sin(this.clock * 0.12) * 0.5 : 0;
    chase.update(dt, session.car, shown.position, shown.rotation, (x, z) => session.world.height(x, z));
  }

  /** budget = milliseconds of world building allowed in this frame. */
  draw(dt: number, budget: number) {
    const { car, world, view, water, effects, life, notes, timed } = this.session;
    const { shown, model, air, settings } = this;
    // Physics runs in fixed steps; the picture shows the moment between the last two.
    const t = clamp(this.backlog / DT, 0, 1);
    shown.position.lerpVectors(this.before.position, car.position, t);
    shown.rotation.slerpQuaternions(this.before.rotation, car.rotation, t);
    model.root.position.copy(shown.position);
    model.root.quaternion.copy(shown.rotation);
    model.update(car, dt);
    this.film(dt);
    this.light(dt);

    const { mood, weather, season } = air;
    view.update(shown.position.x, shown.position.z, dt, budget, this.chase.direction);
    view.props.setNight(mood.dark);
    water.update(shown.position.z, mood);
    this.tint.copy(mood.low).lerp(mood.skyFill, 0.5);
    // Point sizes are in picture pixels, so they follow the height of the picture.
    const dot = (settings.pixels > 0 ? settings.pixels : window.innerHeight * Math.min(window.devicePixelRatio, 2)) / 190;
    effects.update(dt, car, shown.position, this.chase.camera, weather, season, mood, this.tint, dot);
    model.setDirt(effects.dirt, effects.dirtColor);
    if (dt > 0) life.update(dt, car, mood.dark, weather.storm);
    timed?.draw(shown.position, this.s);

    if (this.state === 'drive') {
      const metres = timed ? Math.max(0, timed.run.finish - this.s) : this.driven;
      this.hud.update(car, metres, timed !== null, this.place, this.surface);
      this.hud.setNotes(world.terrain.road, timed || settings.signs ? notes.upcoming(this.s, car.speed) : [], this.s);
      const input = this.autopilot ? this.pilot.input : this.controls.state;
      this.feedback.hum(car, input, this.surface, weather, world.climate.winter(this.s), life.cheer);
    } else this.sound.update(null);
    this.tuning.update(car);
    this.focus.copy(shown.position).addScaledVector(car.forwardAxis as Vector3, 26);
    view.sight = this.stage.sight;
    this.stage.render(this.chase.camera, this.focus, shown.position);
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    // After a pause or a slow frame, slow down for a moment instead of jumping ahead.
    const dt = clamp((now - this.last) / 1000, 0, 0.08);
    this.watchSpeed((now - this.last) / 1000);
    this.last = now;
    this.controls.update(dt, Math.abs(this.session.car.speed));
    if (this.touch.visible && this.state === 'drive') {
      const fingers = this.touch.update(dt);
      if (!this.controls.typing && !this.controls.usingPad) Object.assign(this.controls.state, fingers);
    }
    const running = this.state !== 'pause';
    if (running) {
      this.clock += dt;
      this.backlog += dt;
      while (this.backlog >= DT) {
        this.simulate();
        this.backlog -= DT;
      }
    }
    this.draw(running ? dt : 0, 4);
  }
}
