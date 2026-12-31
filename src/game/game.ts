import { Color, Quaternion, Vector3 } from 'three';
import { Sound } from '../audio/sound';
import { Controls, type Action } from '../core/input';
import { Pacer } from '../core/pacer';
import { clamp, lerp } from '../core/rng';
import { QUALITIES, loadAlbum, loadSettings, loadStats, saveSettings, saveSight, saveStats, type Quality, type TimeOption } from '../core/save';
import { TouchControls, isTouchDevice } from '../core/touch';
import { ALBUM, albumEntry } from '../modes/album';
import { Autopilot } from '../modes/autopilot';
import { CoDriver, signAhead } from '../modes/codriver';
import type { PaceNotes } from '../modes/paceNotes';
import { RESET_PENALTY, STAGE_START, type StageDef } from '../modes/stage';
import { withAssists, withDrift } from '../physics/assists';
import { Car, type CarInput } from '../physics/car';
import type { CarConfig } from '../physics/carConfig';
import { carById, type CarSpec } from '../physics/cars';
import type { SurfaceName } from '../physics/surfaces';
import { ChaseCamera } from '../render/camera';
import { GpuTimer } from '../render/gpuTimer';
import { CarModel } from '../render/carModel';
import { lookOf } from '../render/carBodies';
import { Stage } from '../render/stage';
import { REACHES } from '../render/worldView';
import { Hud } from '../ui/hud';
import { Menu } from '../ui/menu';
import { Meter } from '../ui/meter';
import { TuningPanel, loadTuning } from '../ui/tuning';
import { WEATHER_LABELS } from '../world/climate';
import type { LandName } from '../world/lands';
import { STRETCH } from '../world/props';
import { ROAD_STEP, type Road } from '../world/road';
import { festive, settlementAt } from '../world/settlement';
import { newSample, type GroundSample } from '../world/terrain';
import { Air, headlights } from './air';
import { Feedback, type Way } from './feedback';
import { FreeRun } from './freeRun';
import { Photographer } from './photo';
import { goFullScreen, onTap, touchHint, wakeTilt } from './phone';
import { Rescue } from './rescue';
import { Scout, type Sight } from './scout';
import { inTheWay } from '../render/life/habits';
import { surroundings } from './surroundings';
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
  readonly timer: GpuTimer;
  readonly meter: Meter;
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
  /** Metres to the left of the middle of the road. */
  private aside = 0;
  private readonly way: Way = { s: 0, bridge: null, soaked: false };
  /** The car is at the bottom of a gorge. */
  private gorge = false;
  private driven = 0;
  /** Part of `driven` already added to the totals. */
  private counted = 0;
  private readonly rescue = new Rescue();
  readonly feedback = new Feedback(this.sound);
  backlog = 0;
  private ticks = 0;
  clock = 0;
  private last = 0;
  /** When the work on the frame before really began. */
  private began = 0;
  /** Seconds since the background sounds were last asked about the place. */
  private listened = 0;
  private place = '';
  private land: LandName | null = null;
  private village = -1;
  private dusty = false;
  private readonly album = new Set(loadAlbum());
  private codriver = new CoDriver();
  private readonly photographer = new Photographer();
  private scout!: Scout;
  private surface: SurfaceName = 'gravel';

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.stage.root.add(this.chase.camera, this.photographer.camera);
    this.timer = new GpuTimer(this.stage.renderer.getContext() as WebGL2RenderingContext);
    this.meter = new Meter(() => this.stage.weight());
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
      tryVoice: () => this.sound.tryCoDriver(),
      tryRain: () => this.session.effects.setRain(this.settings.rain, true),
      changed: () => {
        this.applySettings();
        this.passTuning();
        if (this.spec.id !== carById(this.settings.car).id) {
          this.takeCar();
          this.swapCar();
        }
        if (paved !== this.settings.relief) {
          paved = this.settings.relief;
          if (this.state === 'menu') this.rebuildDemo();
        }
        if (painted !== this.settings.livery) {
          painted = this.settings.livery;
          this.model.repaint(lookOf(this.spec.id, painted));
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
    this.model = new CarModel(this.spec.id, lookOf(this.spec.id, this.settings.livery));
    this.model.simplify(this.quality === 'low');
    this.chase.seat.copy(this.model.eye);
    this.chase.bonnet.copy(this.model.bonnet);
    this.stage.root.add(this.model.root);
    this.sound.setEngine(this.spec.id);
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
    this.session.effects.setRain(this.settings.rain);
    this.model.dirt?.clear();
    this.driven = 0;
    this.counted = 0;
    this.ticks = 0;
    this.autopilot = false;
    this.land = null;
    this.village = -1;
    this.air.calm();
    this.putOnRoad(options.start);
    const { car, view, world, life, company } = this.session;
    if (company) this.session.free = new FreeRun(options.seed, world, this.stage.root, this.stats, this.hud, this.sound, company);
    this.codriver = new CoDriver();
    this.scout = new Scout(world, life, company, this.album);
    this.dusty = false;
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
    this.build({ seed: this.settings.road, climate: { season: this.settings.season, weather: 'auto', lively: true, deeds: this.settings.events }, start: FREE_START, relief: this.settings.relief });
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

  /** Another car on the same spot: the world around it stays, so one can leaf through the garage without waiting. */
  private swapCar() {
    this.session.car = new Car(this.session.world, this.config, this.spec.engine);
    this.putOnRoad(this.s);
    this.stage.warm(this.chase.camera);
  }

  /** The drive shown behind the menu. */
  private rebuildDemo() {
    this.build({ seed: this.settings.road || 'rally', climate: { season: this.settings.season, weather: 'auto', lively: true, deeds: this.settings.events }, start: DEMO_START, relief: this.settings.relief });
    this.air.hour = this.settings.time === 'cycle' ? 10 : HOURS[this.settings.time];
  }

  enter(state: State) {
    this.state = state;
    if (state !== 'drive') this.sound.hush();
    this.controls.enabled = state === 'drive';
    this.touch.show(this.fingers && state === 'drive');
    if (state === 'drive') {
      this.touch.centreTilt();
      this.pacer.restart();
      this.meter.gauge.clear();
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
        this.session.free?.interrupt();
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
    this.session.free?.interrupt();
  }

  applySettings() {
    this.stage.painter.lines = this.settings.pixels;
    this.sound.setVolume(this.settings.volume);
    this.sound.setCoDriver(this.settings.voice, this.settings.codriver);
    (this.session as Session | undefined)?.effects.setRain(this.settings.rain);
    this.controls.sensitivity = this.settings.sensitivity;
    this.touch.apply();
    this.meter.set(this.settings.load ? 'full' : this.settings.fps ? 'fps' : 'off');
    const { quality, found } = this.settings;
    const known = QUALITIES.includes(found as Quality) ? (found as Quality) : this.fingers ? 'medium' : 'high';
    this.setQuality(quality === 'auto' ? known : quality);
  }

  private setQuality(quality: Quality) {
    this.quality = quality;
    this.model.simplify(quality === 'low');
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

    const trouble = this.rescue.step(DT, car, this.gorge);
    if (trouble) {
      if (trouble === 'fallen') this.hud.toast('Машина сорвалась в ущелье, возвращаю на дорогу');
      if (trouble === 'sunk') this.hud.toast('Машина утонула, возвращаю на дорогу');
      timed?.penalise();
      this.putOnRoad(this.s);
    }

    if (this.ticks % 4 === 0) {
      const g = world.locate(car.position.x, car.position.z, this.spot);
      this.offset = g.d - g.halfWidth;
      this.aside = g.u;
      this.s = world.progress(car.position.x, car.position.z);
      const { crossings } = world.terrain;
      this.gorge = car.position.y < (crossings?.gorgeAt(car.position.x, car.position.z, this.s)?.level ?? -Infinity) + 10;
    }
    if (driving && !this.autopilot) this.session.free?.step(DT, car, this.s, this.offset, this.aside);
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
      const dust = this.air.weather.dust > 0.4;
      this.place = `${world.climate.labelAt(this.s)}, ${dust ? 'пыльная буря' : WEATHER_LABELS[world.climate.weatherAt(this.s)]}`;
      if (dust && !this.dusty && driving) this.hud.toast('Пыльная буря: впереди почти ничего не видно', 3);
      this.dusty = dust;
      this.greet();
    }
    if (this.ticks % 600 === 0) world.prune(car.position.x, car.position.z, 700);
  }

  /** Says where one has just arrived. */
  private greet() {
    const { terrain } = this.session.world;
    const { lands } = terrain;
    const stretch = Math.floor(this.s / ROAD_STEP / STRETCH);
    const inside = terrain.land.plot(stretch, 1) === 'village' || terrain.land.plot(stretch, -1) === 'village';
    const village = inside ? stretch >> 1 : -1;
    if (village >= 0 && village !== this.village && this.state === 'drive') {
      const { pride } = settlementAt(terrain, stretch, STRETCH);
      this.hud.toast(`${pride.name}: ${festive(terrain, village) ? 'сегодня праздник' : pride.about}`, 3.5);
    }
    if (village >= 0) this.village = village;
    const land = lands.at(this.s);
    if (land === this.land) return;
    if (this.land && lands.varied && this.state === 'drive') this.hud.toast(lands.label(this.s), 3);
    this.land = land;
  }

  // --- Drawing

  private resize() {
    this.stage.resize(this.chase.camera);
    this.touch.apply();
    this.shiftView();
    this.menu.reveal(true);
  }

  /** Beside an open menu the car is shown in the middle of the free part of the window. */
  private shiftView() {
    const cam = this.chase.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { left, below } = this.menu.cover;
    // On an upright phone most screens take the whole window, so there is nowhere to move the car; only the garage leaves it room above.
    if (this.state === 'drive' || w - left < 120) cam.clearViewOffset();
    else cam.setViewOffset(w, h, -left / 2, below / 2, w, h);
  }

  /** How bright the headlights are now. */
  private beams = 0;

  private light(dt: number) {
    const { air, stage, settings } = this;
    const driving = this.state === 'drive';
    const clockRuns = settings.time === 'cycle' && !this.session.timed && driving;
    if (air.update(dt, this.session.world, this.s, clockRuns, this.shown.position.x, this.shown.position.z) && driving) this.sound.thunder(0.5 + Math.random() * 1.8);
    stage.apply(air.mood, this.clock, dt, air.weather.wind, this.shown.position);
    const { world, car } = this.session;
    const { road } = world.terrain;
    this.beams = headlights(air.mood.dark, world, this.s, Math.cos(car.heading - road.at(road.heading, this.s)));
    this.model.setLights(this.beams);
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
    const { shown, model, air } = this;
    // Physics runs in fixed steps; the picture shows the moment between the last two.
    const t = clamp(this.backlog / DT, 0, 1);
    shown.position.lerpVectors(this.before.position, car.position, t);
    shown.rotation.slerpQuaternions(this.before.rotation, car.rotation, t);
    model.root.position.copy(shown.position);
    model.root.quaternion.copy(shown.rotation);
    model.sit(this.chase.view === 'cabin' && this.state !== 'menu');
    model.update(car, dt, this.autopilot ? this.pilot.input.handbrake : this.controls.state.handbrake);
    this.film(dt);
    this.light(dt);

    const { mood, weather, season } = air;
    view.update(shown.position.x, shown.position.z, dt, budget, this.chase.direction);
    view.props.setNight(mood.dark);
    water.update(shown.position.z, mood);
    this.session.crossings.update(shown.position.z, budget, mood.dark);
    this.tint.copy(mood.low).lerp(mood.skyFill, 0.5);
    // Point sizes are in picture pixels, so they follow the height of the picture.
    const dot = this.stage.renderer.domElement.height / 190;
    effects.update(dt, car, shown.position, this.chase.camera, weather, season, mood, this.tint, dot, model.dirt);
    if (dt > 0) {
      this.company(dt);
      life.update(dt, car, mood.night, weather.storm, { eclipse: mood.eclipse, hour: this.morning(), calm: clamp(1.3 - weather.cloud * 1.6 - weather.wind - season.winter * 0.5, 0, 1), wind: weather.wind, clock: air.hour, beams: this.beams, look: this.chase.direction });
      this.hear();
    }
    timed?.draw(shown.position, this.s);
    this.session.free?.draw(shown.position, shown.rotation, car, this.s, this.state !== 'menu');

    if (this.state === 'drive') {
      const metres = timed ? Math.max(0, timed.run.finish - this.s) : this.driven;
      this.hud.update(car, metres, timed !== null, this.place, this.surface);
      this.callNotes(world.terrain.road, notes);
      const input = this.autopilot ? this.pilot.input : this.controls.state;
      const { canyon, city, crossings } = world.terrain;
      // Under a ledge one side is open: half a tunnel.
      const ledge = crossings?.roof(this.s) ?? 0;
      this.way.s = world.routeAt(shown.position.z);
      this.way.bridge = crossings?.bridgeAt(this.way.s) ?? null;
      this.way.soaked = crossings?.veilAt(this.way.s) != null && !world.frozen(shown.position.z);
      this.feedback.hum(car, input, this.surface, weather, world.climate.winter(this.s), life.cheer, Math.max(canyon.share(this.s), 0.45 * city.share(this.s), 0.8 * ledge), Math.max(canyon.roof(this.s), 0.4 * ledge), this.way);
    } else this.sound.update(null);
    this.sound.sit(this.state !== 'drive' ? 'behind' : this.chase.view === 'cabin' ? 'inside' : this.chase.view === 'hood' ? 'cabin' : 'behind');
    this.listened += dt;
    if (this.listened > 0.12) {
      this.sound.listen(this.listened, surroundings(world, air, shown.position.x, shown.position.z, this.s, this.state === 'drive' ? car.velocity.length() : 0));
      this.listened = 0;
    }
    this.tuning.update(car);
    this.focus.copy(shown.position).addScaledVector(car.forwardAxis as Vector3, 26);
    view.sight = this.stage.sight;
    if (this.state === 'drive' && dt > 0) {
      const sight = this.scout.update(dt, shown.position, this.chase.direction, this.s, mood, weather, this.stage.falling);
      if (sight) this.collect(sight);
    }
    this.stage.render(this.chase.camera, this.focus, shown.position);
  }

  /** Bends and jumps ahead: on the screen and in the words of the co-driver. */
  private callNotes(road: Road, notes: PaceNotes) {
    const { settings, s, codriver, hud } = this;
    const { car, timed } = this.session;
    const speed = Math.max(0, car.speed);
    const list = notes.upcoming(s, speed, 12);
    // In a timed run one always gets some help.
    const place = settings.notes === 'off' && timed ? 'road' : settings.notes;
    hud.setNotes(road, place === 'top' ? list.slice(0, 4) : [], s);
    const sign = place === 'road' ? codriver.sign(list, s, speed) : null;
    hud.callSign(road, sign, sign ? (sign.now.s - s) / signAhead(speed) : 0);
    if (document.body.dataset.notes !== place) document.body.dataset.notes = place;
    if (!settings.codriver) return;
    const words = codriver.update(list, s, speed);
    if (words) this.sound.call(words);
  }

  /** Those on the road go on, and are heard. */
  private company(dt: number) {
    const { company, car, free, effects, life, world } = this.session;
    if (!company || !free) return;
    company.update(dt, car, this.s);
    const { road } = world.terrain;
    for (const v of company.vehicles) {
      if (v.v < 3 || Math.abs(v.s - this.s) > 130 || Math.random() > dt * v.v * 1.6) continue;
      const h = road.at(road.heading, v.s);
      const back = v.s - 2;
      const x = road.at(road.x, back) + Math.cos(h) * v.u;
      const z = road.at(road.z, back) - Math.sin(h) * v.u;
      effects.trail(x, world.height(x, z), z, Math.sin(h) * v.v, Math.cos(h) * v.v);
    }
    // The plane flattens the grass under it: a little dust rises along the road where it has just been.
    const plane = life.lowPlane;
    if (plane?.flying && plane.high < 24 && plane.ahead > 6 && plane.ahead < 160 && Math.random() < dt * 40) {
      const at = this.s + plane.ahead - 10 - Math.random() * 25;
      const h = road.at(road.heading, at);
      const u = (Math.random() - 0.5) * 7;
      const x = road.at(road.x, at) + Math.cos(h) * u;
      const z = road.at(road.z, at) - Math.sin(h) * u;
      effects.trail(x, world.height(x, z), z, Math.sin(h) * 14, Math.cos(h) * 14);
    }
    free.listen(life.railway!.near, life.fireworks!.bangs, this.state === 'drive');
  }

  /** The animals around: each is heard from where it stands. */
  private hear() {
    const { life, car } = this.session;
    if (!life.cries.length) return;
    const { x, z } = this.shown.position;
    const look = this.chase.direction;
    for (const c of life.cries) {
      const [dx, dz] = [c.x - x, c.z - z];
      const far = Math.hypot(dx, dz);
      // Left of where one looks is the left ear.
      this.sound.cry(c.voice, far, clamp((-(dx * look.z - dz * look.x) / Math.max(far, 1) / Math.max(0.2, Math.hypot(look.x, look.z))) * 0.9, -0.9, 0.9), c.level, car.velocity.length());
    }
    life.cries.length = 0;
  }

  /** The hour for the balloons: where the day stands still at noon, the morning lasts. */
  private morning(): number {
    return this.air.hour === HOURS.day ? 9 : this.air.hour;
  }

  /** A new page of the album: one more picture is drawn before the usual one, so nothing flickers. */
  private collect(sight: Sight) {
    const { world, life } = this.session;
    life.pose(true);
    // Nothing solid at the lens nor halfway to what is photographed.
    const between = (x: number, z: number) => [1, 0.72, 0.45].some((k) => inTheWay(world, lerp(sight.target.x, x, k), lerp(sight.target.z, z, k), 0.4));
    const developing = this.photographer.take(this.stage, sight, this.shown.position, this.chase.direction, (x, z) => world.height(x, z), (x, z) => world.crowded(x, z, 2.4) || between(x, z));
    life.pose(false);
    this.album.add(sight.id);
    const { id } = sight;
    const entry = albumEntry(id);
    const count = `В альбоме ${this.album.size} из ${ALBUM.length}`;
    // The page counts from now on, even if the game is closed before the photo is ready.
    saveSight(id, '');
    void developing.then((photo) => {
      if (!photo) return;
      saveSight(id, photo);
      if (this.state === 'drive') this.hud.showPhoto(photo, entry.name, count);
    });
    this.sound.shutter();
    if (entry.group === 'finds') {
      this.hud.toast(`Тайник найден: ${entry.name.toLowerCase()}`, 3);
      this.sound.chime();
    }
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const start = performance.now();
    const gap = now - this.last;
    // The browser's own times stay even when a frame is late, so jerks are judged by the clock.
    const waited = start - this.began;
    this.began = start;
    // After a pause or a slow frame, slow down for a moment instead of jumping ahead.
    const dt = clamp(gap / 1000, 0, 0.08);
    this.watchSpeed(gap / 1000);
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
    if (this.meter.full) this.timer.begin();
    this.draw(running ? dt : 0, 4);
    if (this.meter.full) this.timer.end();
    if (this.state === 'drive') this.meter.frame(now, waited, performance.now() - start, this.timer.last);
  }
}
