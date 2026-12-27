import { Color, Quaternion, Vector3 } from 'three';
import { Sound } from './audio/sound';
import { Controls, type Action } from './core/input';
import { clamp, hashString } from './core/rng';
import { QUALITIES, loadRecord, loadSettings, loadStats, saveRecord, saveSettings, saveStats, type Quality, type StageRecord, type TimeOption } from './core/save';
import { Pacer } from './core/pacer';
import { TouchControls, isTouchDevice } from './core/touch';
import { Autopilot } from './modes/autopilot';
import { PaceNotes } from './modes/paceNotes';
import {
  GhostRecorder,
  RESET_PENALTY,
  STAGE_START,
  StageRun,
  ghostAt,
  medalFor,
  parTime,
  type GhostPose,
  type StageDef,
} from './modes/stage';
import { withAssists } from './physics/assists';
import { Car, type CarInput } from './physics/car';
import type { CarConfig } from './physics/carConfig';
import { carById, type CarSpec } from './physics/cars';
import type { SurfaceName } from './physics/surfaces';
import { ChaseCamera } from './render/camera';
import { LIVERIES } from './render/carPaint';
import { CarModel } from './render/carModel';
import { Effects } from './render/effects';
import { Gates } from './render/gates';
import { air } from './render/atmosphere';
import { Life } from './render/life';
import { computeMood, newMood } from './render/mood';
import { Stage } from './render/stage';
import { Water } from './render/water';
import { REACHES, WorldView } from './render/worldView';
import { Hud } from './ui/hud';
import { Menu } from './ui/menu';
import { TuningPanel, loadTuning } from './ui/tuning';
import { SEASON_LABELS, WEATHER_LABELS, type ClimateOptions, type SeasonMix, type Weather } from './world/climate';
import { newSample, type GroundSample } from './world/terrain';
import { World } from './world/world';

const DT = 1 / 120;
const FREE_START = 40;
const HOURS: Record<Exclude<TimeOption, 'cycle'>, number> = { day: 12.5, sunset: 17.3, night: 23 };
/** Game hours per real second: a day lasts about ten minutes, the night passes faster. */
const DAY_PACE = 24 / 660;

type State = 'menu' | 'drive' | 'pause' | 'result';

/** One world with everything that lives in it; replaced as a whole when a new drive starts. */
interface Session {
  world: World;
  car: Car;
  view: WorldView;
  water: Water;
  effects: Effects;
  life: Life;
  notes: PaceNotes;
  start: number;
  stage: {
    run: StageRun;
    gates: Gates;
    par: number;
    record: StageRecord | null;
    recorder: GhostRecorder;
    ghost: CarModel | null;
    /** Seconds since the finish line. */
    after: number;
  } | null;
}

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
  hour = 9;

  private spec!: CarSpec;
  /** Settings from the panel, and the same after the helper switch: the second one drives. */
  private tuned!: CarConfig;
  private config!: CarConfig;
  private model!: CarModel;
  private readonly hud = new Hud();
  private readonly menu: Menu;
  private tuning!: TuningPanel;
  private readonly controls: Controls;
  readonly touch: TouchControls;
  private readonly fingers = isTouchDevice();
  private quality: Quality = 'high';
  private readonly pacer = new Pacer();
  private readonly mood = newMood();
  private readonly weather: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0 };
  private readonly mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  private readonly before = { position: new Vector3(), rotation: new Quaternion() };
  private readonly shown = { position: new Vector3(), rotation: new Quaternion() };
  private readonly focus = new Vector3();
  private readonly spot: GroundSample = newSample();
  private readonly pose: GhostPose = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  private readonly light = new Color();
  private override: SurfaceName | null = null;
  private lastStart: (() => void) | null = null;

  private s = 0;
  private offset = 0;
  private driven = 0;
  /** Part of `driven` already added to the totals. */
  private counted = 0;
  private flipped = 0;
  private sunk = 0;
  private pedal = 0;
  private lastPedal = 0;
  private pops = 0;
  private popWait = 0;
  private readonly pipe = new Vector3();
  private lastDepth = 0;
  private backlog = 0;
  private ticks = 0;
  private clock = 0;
  private last = 0;
  private flash = 0;
  private nextFlash = 4;
  private gear = 1;
  private place = '';
  private surface: SurfaceName = 'gravel';

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.stage.root.add(this.chase.camera);
    this.takeCar();
    this.controls = new Controls((a) => this.act(a));
    this.touch = new TouchControls(this.settings);
    document.body.classList.toggle('touch', this.fingers);
    document.getElementById('quick')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (b) this.act(b.dataset.act as Action);
    });
    let painted = this.settings.livery;
    this.menu = new Menu(this.settings, this.stats, this.touch, this.fingers, {
      startFree: () => this.startFree(),
      startStage: (def) => this.startStage(def),
      resume: () => this.enter('drive'),
      restart: () => this.lastStart?.(),
      quit: () => this.toMenu(),
      click: () => this.sound.click(),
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
  private takeCar() {
    this.spec = carById(this.settings.car);
    this.tuned = loadTuning(this.spec);
    this.config = withAssists(this.tuned, this.settings.assists);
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
    Object.assign(this.config, withAssists(this.tuned, this.settings.assists));
  }

  // --- Starting and leaving drives

  private build(seed: string, climate: ClimateOptions, start: number, rally = false, gates: number[] = []): Session {
    const old = this.session as Session | undefined;
    if (old) {
      old.effects.dispose();
      old.life.dispose();
      old.view.dispose();
      old.water.dispose();
      old.stage?.gates.dispose();
      old.stage?.ghost?.dispose();
    }
    const world = new World(hashString(seed), climate, rally);
    world.surfaceOverride = this.override;
    const car = new Car(world, this.config, this.spec.engine);
    const view = new WorldView(world);
    view.setQuality(this.quality);
    const water = new Water(world);
    const effects = new Effects(world, view);
    const life = new Life(world, gates);
    this.stage.root.add(view.root, water.root, life.root, effects.root);
    this.session = { world, car, view, water, effects, life, notes: new PaceNotes(world.terrain.road, start, world.terrain.land), start, stage: null };
    this.driven = 0;
    this.counted = 0;
    this.ticks = 0;
    this.autopilot = false;
    this.nextFlash = 4;
    this.flash = 0;
    this.putOnRoad(start);
    // Everything around the start is ready before the first frame is shown.
    view.update(car.position.x, car.position.z, 0, Infinity);
    return this.session;
  }

  startFree() {
    this.goFull();
    this.saveTrip();
    this.lastStart = () => this.startFree();
    this.settings.road ||= Math.random().toString(36).slice(2, 8);
    saveSettings(this.settings);
    this.build(this.settings.road, { season: this.settings.season, weather: 'auto' }, FREE_START);
    this.hour = this.settings.time === 'cycle' ? 9 : HOURS[this.settings.time];
    this.hud.endStage();
    this.enter('drive');
    this.hud.toast(this.fingers ? this.touchHint() : 'Esc: пауза и управление', 3.5);
  }

  startStage(def: StageDef) {
    this.goFull();
    this.saveTrip();
    this.lastStart = () => this.startStage(def);
    const session = this.build(def.seed, { season: def.season, weather: def.weather }, STAGE_START, true, [STAGE_START + 10, STAGE_START + def.length + 6]);
    this.hour = def.hour;
    const run = new StageRun(def);
    const gates = new Gates(session.world, run);
    this.stage.root.add(gates.root);
    const record = loadRecord(def.id);
    let ghost: CarModel | null = null;
    if (record && record.ghost.length > 14) {
      ghost = new CarModel(record.car, { name: '', paint: 0xbfe6ff, stripe: 0xffffff, second: 0xffffff }, true);
      this.stage.root.add(ghost.root);
    }
    const par = parTime(session.world, STAGE_START, run.finish, this.config.gravity);
    session.stage = { run, gates, par, record, recorder: new GhostRecorder(), ghost, after: 0 };
    this.hud.startStage(session.world.terrain.road, run);
    this.enter('drive');
  }

  private touchHint(): string {
    if (window.innerHeight > window.innerWidth) return 'Удобнее играть, повернув телефон боком';
    const { scheme } = this.settings;
    if (scheme === 'tilt') return 'Наклоняйте телефон, как руль';
    if (scheme === 'auto') return 'Касайтесь левой или правой стороны экрана';
    return 'Кнопки можно передвинуть в настройках';
  }

  /** Phones: use the whole screen and stay sideways where the browser allows it. Needs a tap. */
  private goFull() {
    if (!this.fingers) return;
    // The permission for tilt lasts only until the page is reloaded.
    if (this.settings.scheme === 'tilt') {
      void this.touch.enableTilt().then((ok) => {
        if (!ok) this.hud.toast('Нет доступа к наклону: выберите другую схему в настройках', 4);
      });
    }
    if (document.fullscreenElement) return;
    const lock = (screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock;
    document.documentElement
      .requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => lock?.call(screen.orientation, 'landscape'))
      .catch(() => {});
  }

  private toMenu() {
    this.saveTrip();
    this.hud.endStage();
    this.rebuildDemo();
    this.enter('menu');
  }

  /** The drive shown behind the menu. */
  private rebuildDemo() {
    this.build(this.settings.road || 'rally', { season: this.settings.season, weather: 'auto' }, 600);
    this.hour = this.settings.time === 'cycle' ? 10 : HOURS[this.settings.time];
  }

  private enter(state: State) {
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
      this.menu.pause(this.session.stage ? 'stage' : 'free');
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
    const { stage } = this.session;
    switch (action) {
      case 'reset':
        if (stage) {
          if (stage.run.phase !== 'run') return;
          stage.run.penalty += RESET_PENALTY;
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
        if (stage) {
          this.hud.toast('В заезде на время автопилот выключен');
          return;
        }
        this.autopilot = !this.autopilot;
        this.hud.toast(this.autopilot ? 'Автопилот включён' : 'Управление у вас');
        break;
    }
  }

  private putOnRoad(s: number) {
    const { car, world, start } = this.session;
    const road = world.terrain.road;
    this.s = Math.max(start, s);
    car.place(road.at(road.x, this.s), road.at(road.z, this.s), road.at(road.heading, this.s));
    this.before.position.copy(car.position);
    this.before.rotation.copy(car.rotation);
    this.chase.snap(car, car.position);
    this.flipped = 0;
    this.sunk = 0;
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
    this.stage.setQuality(quality, REACHES[quality].land);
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
    if (!this.session.stage) this.stats.longest = Math.max(this.stats.longest, this.driven);
    saveStats(this.stats);
  }

  // --- Simulation

  private input(): CarInput {
    const { car, world, stage } = this.session;
    const { state } = this.controls;
    if (stage?.run.phase === 'countdown') return { throttle: 0, brake: 0, steer: state.steer, handbrake: 1 };
    const steerItself = this.autopilot || this.state !== 'drive' || stage?.run.phase === 'done';
    if (!steerItself) return state;
    this.pilot.pace = this.state === 'menu' ? 0.62 : 0.78;
    if (this.ticks % 4 === 0) this.pilot.update(car, world);
    if (stage?.run.phase === 'done') {
      this.pilot.input.throttle = 0;
      this.pilot.input.brake = car.speed > 1 ? 0.7 : 0;
      this.pilot.input.handbrake = car.speed > 1 ? 0 : 1;
    }
    return this.pilot.input;
  }

  private simulate() {
    const { car, world, effects, stage } = this.session;
    this.before.position.copy(car.position);
    this.before.rotation.copy(car.rotation);
    const input = this.input();
    this.pedal = input.throttle;
    car.step(DT, input);
    this.chase.feel(car);
    this.ticks++;

    const human = this.state === 'drive' && !this.autopilot;
    if (human) {
      this.driven += Math.hypot(car.position.x - this.before.position.x, car.position.z - this.before.position.z);
      this.stats.topSpeed = Math.max(this.stats.topSpeed, car.speed * 3.6);
      this.stats.jump = Math.max(this.stats.jump, car.airTime);
    }
    if (this.state === 'drive') {
      if (car.impact > 2.2) {
        this.sound.hit(car.impact);
        if (this.fingers && this.settings.vibrate) navigator.vibrate?.(Math.min(90, 15 + car.impact * 7));
        effects.crash(car.position, Math.min(1, car.impact / 10));
        effects.sparks(car.position, car, Math.min(1, car.impact / 10));
      } else if (car.impact > 1.1) this.sound.crack();
      if (car.landing > 1) this.sound.land(car.landing);
      if (car.drivetrain.gear !== this.gear) {
        if (car.drivetrain.gear > this.gear && this.gear > 0) {
          this.sound.shift();
          if (car.drivetrain.boost > 0.7 && Math.random() < 0.6) this.backfire();
        }
        this.gear = car.drivetrain.gear;
      }
    }

    if (car.depth > 1.1) this.sunk += DT;
    else this.sunk = 0;
    if (this.sunk > 0.7) {
      this.hud.toast('Машина утонула, возвращаю на дорогу');
      this.flipped = 9;
    }
    if (car.depth > 0.12 && this.lastDepth <= 0.12 && car.velocity.length() > 5 && this.state === 'drive') this.sound.splash();
    this.lastDepth = car.depth;

    // Lifting off at high revs: unburnt fuel explodes in the exhaust.
    const push = car.reversing ? 0 : this.pedal;
    if (push < 0.2 && this.lastPedal >= 0.2 && car.drivetrain.rpm > car.drivetrain.spec.maxRpm * 0.6) this.pops = 1 + Math.floor(Math.random() * 3);
    this.lastPedal = push;
    if (this.pops > 0 && (this.popWait -= DT) < 0) {
      this.pops--;
      this.popWait = 0.07 + Math.random() * 0.13;
      this.backfire();
    }

    // On its roof and not moving: put it back without waiting for the R key.
    if (this.sunk <= 0.7) this.flipped = car.upright < 0.35 && car.velocity.lengthSq() < 6 ? this.flipped + DT : 0;
    if (this.flipped > 1.8) {
      if (stage && stage.run.phase === 'run') stage.run.penalty += RESET_PENALTY;
      this.putOnRoad(this.s);
    }

    if (this.ticks % 4 === 0) {
      const g = world.locate(car.position.x, car.position.z, this.spot);
      this.offset = g.d - g.halfWidth;
      this.s = world.progress(car.position.x, car.position.z);
    }
    if (stage) this.runStage(stage);
    if (this.ticks % 24 === 0) {
      this.surface = world.surfaceName(car.position.x, car.position.z);
      const kind = world.climate.weatherAt(this.s);
      this.place = `${SEASON_LABELS[world.climate.seasonAt(this.s)]}, ${WEATHER_LABELS[kind]}`;
    }
    if (this.ticks % 600 === 0) world.prune(car.position.x, car.position.z, 700);
  }

  private backfire() {
    const { car, effects } = this.session;
    this.pipe.copy(this.model.exhaust).applyQuaternion(car.rotation).add(car.position);
    effects.flame(this.pipe, car);
    if (this.state === 'drive') this.sound.pop();
  }

  private runStage(stage: NonNullable<Session['stage']>) {
    const { car } = this.session;
    const { run } = stage;
    const event = run.step(DT, this.s, this.offset);
    if (run.phase === 'run') stage.recorder.sample(run.time, car);
    if (event) {
      switch (event.type) {
        case 'count':
          this.hud.count(String(event.left));
          this.sound.beep(false);
          break;
        case 'go':
          this.hud.count('Старт!');
          this.sound.beep(true);
          break;
        case 'split':
          this.hud.showSplit(event.time, stage.record?.splits[event.index]);
          this.sound.chime();
          break;
        case 'missed':
          this.hud.toast('Отметка пропущена: +5 с');
          break;
        case 'finish': {
          this.hud.count('Финиш');
          this.sound.chime();
          const best = stage.record?.time ?? null;
          if (best === null || event.time < best) {
            const saved = saveRecord(run.def.id, { car: this.spec.id, time: event.time, splits: [...run.splits], ghost: stage.recorder.data });
            if (!saved) this.hud.toast('Не удалось сохранить результат: хранилище браузера недоступно', 4);
          }
          break;
        }
      }
    }
    if (run.phase === 'done' && this.state === 'drive') {
      stage.after += DT;
      if (stage.after > 1.8) {
        this.saveTrip();
        this.enter('result');
        this.menu.finish({
          def: run.def,
          time: run.total,
          penalty: run.penalty,
          medal: medalFor(run.total, stage.par),
          par: stage.par,
          best: stage.record?.time ?? null,
        });
      }
    }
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
    if (this.state === 'drive' || w < 900) cam.clearViewOffset();
    else cam.setViewOffset(w, h, -230, 0, w, h);
  }

  private air(dt: number) {
    const { world } = this.session;
    world.climate.mix(this.s, this.mix);
    world.climate.weather(this.s, this.weather);
    const cycling = this.settings.time === 'cycle' && !this.session.stage && this.state === 'drive';
    if (cycling) {
      const night = this.hour > 19.5 || this.hour < 5;
      this.hour = (this.hour + dt * DAY_PACE * (night ? 2 : 1)) % 24;
    }
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.weather.storm > 0.5) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) {
        this.nextFlash = 4 + Math.random() * 9;
        this.flash = 1;
        if (this.state === 'drive') this.sound.thunder(0.5 + Math.random() * 1.8);
      }
    }
    computeMood(this.hour, this.weather, this.mix, this.flash, this.mood);
    this.stage.apply(this.mood, this.clock, dt, this.weather.wind, this.shown.position);
    this.model.setLights(clamp((this.mood.dark - 0.3) * 2.2, 0, 1));
  }

  private noise() {
    const { car, world } = this.session;
    if (this.state !== 'drive') {
      this.sound.update(null);
      return;
    }
    let slip = 0;
    for (const w of car.wheels) if (w.grounded) slip = Math.max(slip, w.slip);
    const winter = world.climate.winter(this.s);
    const input = this.autopilot ? this.pilot.input : this.controls.state;
    this.sound.update({
      rpm: car.drivetrain.rpm,
      throttle: car.reversing ? input.brake : input.throttle,
      speed: car.velocity.length(),
      slide: clamp((slip - 0.8) / 1.5, 0, 1),
      grounded: car.grounded,
      soft: this.surface === 'mud' || this.surface === 'grass' || this.surface === 'ford' ? 0.7 : winter,
      rain: this.weather.fall * (1 - winter),
      wind: this.weather.wind,
      boost: car.drivetrain.boost,
      crowd: this.session.life.cheer,
    });
  }

  /** budget = milliseconds of world building allowed in this frame. */
  draw(dt: number, budget: number) {
    const { car, world, view, water, effects, life, notes, stage } = this.session;
    const { shown } = this;
    const t = clamp(this.backlog / DT, 0, 1);
    shown.position.lerpVectors(this.before.position, car.position, t);
    shown.rotation.slerpQuaternions(this.before.rotation, car.rotation, t);
    this.model.root.position.copy(shown.position);
    this.model.root.quaternion.copy(shown.rotation);
    this.model.root.visible = true;
    this.model.update(car, dt);
    const garage = this.state === 'menu' && this.menu.inGarage;
    this.chase.close += ((garage ? 1 : 0) - this.chase.close) * (this.state === 'menu' ? Math.min(1, dt * 4) : 1);
    if (garage) this.chase.orbit += dt * 0.45;
    else this.chase.orbit = this.state === 'menu' ? 0.65 + Math.sin(this.clock * 0.12) * 0.5 : 0;
    this.chase.update(dt, car, shown.position, shown.rotation, (x, z) => world.height(x, z));
    this.air(dt);
    air.uCar.value.copy(shown.position).add(this.stage.root.position);
    view.update(shown.position.x, shown.position.z, dt, budget);
    view.setNight(this.mood.dark);
    water.update(shown.position.z, this.mood);
    this.light.copy(this.mood.low).lerp(this.mood.skyFill, 0.5);
    // Point sizes are in picture pixels, so they follow the height of the picture.
    const dot = (this.settings.pixels > 0 ? this.settings.pixels : window.innerHeight * Math.min(window.devicePixelRatio, 2)) / 190;
    effects.update(dt, car, shown.position, this.chase.camera, this.weather, this.mix, this.mood, this.light, dot);
    this.model.setDirt(effects.dirt, effects.dirtColor);
    if (dt > 0) life.update(dt, car, this.mood.dark, this.weather.storm);

    if (stage) {
      if (stage.ghost) {
        const pose = stage.run.phase === 'run' ? ghostAt(stage.record!.ghost, stage.run.time, this.pose) : null;
        // Hidden when it would sit right on top of the car and block the view.
        const near = pose ? Math.hypot(pose.position[0] - shown.position.x, pose.position[2] - shown.position.z) : 0;
        stage.ghost.root.visible = pose !== null && near > 3.2;
        if (pose) {
          stage.ghost.root.position.set(...pose.position);
          stage.ghost.root.quaternion.set(...pose.rotation);
        }
      }
      this.hud.updateStage(stage.run, this.s);
    }
    if (this.state === 'drive') {
      const metres = stage ? Math.max(0, stage.run.finish - this.s) : this.driven;
      this.hud.update(car, metres, stage !== null, this.place, this.surface);
      const road = world.terrain.road;
      this.hud.setNotes(road, stage || this.settings.signs ? notes.upcoming(this.s, car.speed) : [], this.s);
    }
    this.tuning.update(car);
    this.noise();
    this.focus.copy(shown.position).addScaledVector(car.forwardAxis as Vector3, 26);
    this.stage.render(this.chase.camera, this.focus);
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

  // --- Development helpers

  /** Moves the car along the road and rebuilds everything around it. */
  jump(s: number) {
    this.session.world.terrain.road.ensureLength(s + 500);
    this.putOnRoad(s);
    this.draw(0, Infinity);
  }

  /** Runs the simulation ahead without waiting; the autopilot drives. */
  skip(seconds: number, pace = 0.78) {
    const { car, world } = this.session;
    for (let i = 0; i < seconds / DT; i++) {
      this.pilot.pace = pace;
      if (i % 4 === 0) Object.assign(this.controls.state, this.pilot.update(car, world));
      this.simulate();
      if (i % 4 === 0) this.chase.update(DT * 4, car, car.position, car.rotation, (x, z) => world.height(x, z));
    }
    Object.assign(this.controls.state, { throttle: 0, brake: 0, steer: 0, handbrake: 0 });
    this.backlog = 0;
    this.draw(1 / 60, Infinity);
    return { kmh: Math.round(car.speed * 3.6), s: Math.round(this.s) };
  }
}
