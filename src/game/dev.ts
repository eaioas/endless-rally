import { Matrix4, Vector3 } from 'three';
import type { AssistLevel } from '../physics/assists';
import type { CarInput } from '../physics/car';
import { CARS } from '../physics/cars';
import { air } from '../render/atmosphere';
import type { View } from '../render/camera';
import { does, type Doing } from '../render/life';
import type { SpeciesName } from '../render/life/species';
import type { DeedKind } from '../world/deeds';
import type { ReliefName } from '../world/relief';
import type { Season, WeatherKind } from '../world/climate';
import type { LandName } from '../world/lands';
import { PLACE, festive } from '../world/settlement';
import { DT, type Game } from './game';

export interface Scene {
  seed?: string;
  season?: Season | 'cycle';
  weather?: WeatherKind | 'auto';
  /** Time of day, hours. */
  hour?: number;
  /** Metres along the road. */
  s?: number;
  /** The first piece of this country instead of `s`; switches `lively` on. */
  land?: LandName;
  car?: string;
  livery?: number;
  view?: View;
  assists?: AssistLevel;
  relief?: ReliefName;
  /** Free driving with its periods and countries; timed stages have neither. */
  lively?: boolean;
  /** Things to do along the road; needs `lively`. */
  deeds?: boolean;
  /** Timed rally: many more spectators. */
  rally?: boolean;
  /** Seconds the autopilot drives before the picture is taken. */
  drive?: number;
}

/**
 * Console tools for checks, only in development: `rally.dev.scene({ season: 'winter', s: 1500 })`.
 * They run the game step by step without waiting for the screen, so they also work in a hidden tab.
 * Open the page as /?sandbox so that nothing here touches saved records.
 */
export class Dev {
  constructor(private readonly game: Game) {}

  /** Builds a place, lets the autopilot arrive there and freezes the picture for a screenshot. */
  scene(o: Scene = {}) {
    const { game } = this;
    if (o.car || o.livery !== undefined) {
      game.settings.car = o.car ?? game.settings.car;
      game.settings.livery = o.livery ?? game.settings.livery;
    }
    if (o.assists) game.settings.assists = o.assists;
    game.takeCar();
    game.settings.time = 'day';
    game.build({ seed: o.seed ?? 'test1', climate: { season: o.season ?? 'summer', weather: o.weather ?? 'clear', lively: o.lively ?? o.land !== undefined, deeds: o.deeds }, start: 40, rally: o.rally, relief: o.relief });
    game.air.hour = o.hour ?? 10;
    game.chase.view = o.view ?? 'chase';
    game.enter('drive');
    game.autopilot = true;
    const { lands, road } = game.session.world.terrain;
    let s = o.s ?? 900;
    // A little way behind the border, where nothing of the neighbour is left.
    if (o.land) for (s = 0; lands.at(s) !== o.land; ) s += 100;
    if (o.land) s += 900 + (o.s ?? 0);
    road.ensureLength(s + 500);
    game.putOnRoad(s);
    this.run(o.drive ?? 2);
    return this.freeze();
  }

  /** Puts the car before an event: `rally.dev.event('train')`. n = which of them along the road, back = metres before it. */
  event(kind: DeedKind | 'find' | 'feast' | 'bridge' | 'ledge' | 'veil', n = 0, back = 60, o: Scene = {}) {
    const { game } = this;
    const scene = { lively: true, deeds: true, drive: 0.1, ...o };
    this.scene({ ...scene, s: 900 });
    const { terrain } = game.session.world;
    const deeds = terrain.deeds!;
    // Some are rare: the road is looked through until there are enough of them.
    for (let to = 40_000; (kind === 'find' ? deeds.finds.length : deeds.list.filter((d) => d.kind === kind).length) <= n && !['feast', 'bridge', 'ledge', 'veil'].includes(kind); to += 40_000) deeds.ensure(to);
    let at = 0;
    const { crossings } = terrain;
    if (kind === 'bridge' || kind === 'ledge' || kind === 'veil') {
      const all = kind === 'bridge' ? crossings!.bridgesBetween(0, 300_000) : kind === 'ledge' ? crossings!.ledgesBetween(0, 300_000) : crossings!.veilsBetween(0, 300_000);
      for (let left = n, it = all.next(); !it.done; it = all.next()) if (left-- === 0) at = it.value.kind === 'veil' ? it.value.s : it.value.from;
    } else if (kind === 'find') at = deeds.finds[n].s;
    else if (kind === 'feast') {
      for (let id = 2, left = n; at === 0; id++) if (terrain.land.plot(id * 2, 1) === 'village' && festive(terrain, id) && left-- === 0) at = (id + 0.5) * PLACE;
    } else at = deeds.list.filter((d) => d.kind === kind)[n].from;
    this.scene({ ...scene, s: at - back });
    return { at: Math.round(at), ...this.info() };
  }

  /** Puts the car before the n-th place where such an animal lives: `rally.dev.beast('boar')`, or does something: `rally.dev.beast('bison', 0, 80, {}, 'cross')`. A road with much of its country has to be chosen. */
  beast(kind: SpeciesName, n = 0, back = 45, o: Scene = {}, doing?: Doing) {
    const { game } = this;
    const scene = { lively: true, deeds: true, drive: 0.1, ...o };
    this.scene({ ...scene, s: 300 });
    let k = 1;
    for (let left = n; left >= 0; left--) k = k < 0 ? -1 : game.session.life.find(kind, k + 1, game.air.mood.dark, doing);
    if (k < 0) return null;
    this.scene({ ...scene, s: k * 128 });
    const near = game.session.life.cast.filter((a) => a.kind === kind && does(a, doing)).map((a) => game.session.world.progress(a.x, a.z));
    const at = Math.min(...near.filter((s) => s > k * 128 - 40));
    this.scene({ ...scene, s: at - back });
    return { at: Math.round(at), ...this.info() };
  }

  /** Looks at one animal with the sun behind the lens and draws that. away = metres from it, high = height of the lens, turn = walks around it. */
  portrait(kind: SpeciesName, { n = 0, away = 5, high = 1.2, turn = 0, lens = 40, aim = 0.6, doing }: { n?: number; away?: number; high?: number; turn?: number; lens?: number; aim?: number; doing?: Doing } = {}) {
    const { game } = this;
    const { life, world, car } = game.session;
    const list = life.cast.filter((a) => a.kind === kind && !a.gone && does(a, doing)).sort((a, b) => Math.hypot(a.x - car.position.x, a.z - car.position.z) - Math.hypot(b.x - car.position.x, b.z - car.position.z));
    const a = list[n];
    if (!a) return null;
    const { camera } = game.chase;
    const way = Math.atan2(air.uSunDir.value.x, air.uSunDir.value.z) + turn;
    camera.position.set(a.x + Math.sin(way) * away, 0, a.z + Math.cos(way) * away);
    camera.position.y = Math.max(world.height(camera.position.x, camera.position.z) + 0.35, a.y + high);
    camera.fov = lens;
    camera.updateProjectionMatrix();
    // By hand: the camera hangs in a world that is moved about.
    camera.quaternion.setFromRotationMatrix(new Matrix4().lookAt(camera.position, new Vector3(a.x, a.y + aim, a.z), camera.up));
    game.stage.render(camera, camera.position, camera.position);
    return { kind, x: Math.round(a.x), z: Math.round(a.z), act: a.habit?.act };
  }

  /** Plays on for some seconds. With `keys` the car is driven by these inputs instead of the autopilot. */
  run(seconds: number, keys?: Partial<CarInput>) {
    const { game } = this;
    if (keys) game.autopilot = false;
    for (let i = 0; i < seconds * 60; i++) {
      if (keys) Object.assign(game.controls.state, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, keys);
      for (let k = 0; k < Math.round(1 / 60 / DT); k++) game.simulate();
      game.clock += 1 / 60;
      game.backlog = 0;
      game.draw(1 / 60, Infinity);
    }
    return this.info();
  }

  /** Stops time but keeps the driving display, so a screenshot shows exactly this moment. */
  freeze() {
    const { game } = this;
    game.enter('pause');
    game.menu.hide();
    game.hud.show(true);
    game.chase.camera.clearViewOffset();
    return this.info();
  }

  info() {
    const { game } = this;
    const { car, view, life } = game.session;
    return {
      s: Math.round(game.s),
      kmh: Math.round(car.speed * 3.6),
      drift: Math.round((car.drift * 180) / Math.PI),
      surface: game.session.world.surfaceName(car.position.x, car.position.z),
      dirt: +(game.model.dirt?.level ?? 0).toFixed(2),
      ...view.stats,
      grass: view.grass.count,
      ...life.stats,
    };
  }

  /** Honest price of a frame, processor and graphics together, in milliseconds. The limit for 60 fps is 16.6. */
  cost(frames = 600) {
    const { game } = this;
    const gl = game.stage.renderer.getContext();
    const pixel = new Uint8Array(4);
    game.enter('drive');
    game.autopilot = true;
    const times: number[] = [];
    // Let the graphics card finish everything that was asked of it before the measurement.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    for (let i = 0; i < frames; i++) {
      const start = performance.now();
      game.simulate();
      game.simulate();
      game.draw(1 / 60, 4);
      // Reading a pixel waits until the graphics card has really finished.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      times.push(performance.now() - start);
    }
    this.freeze();
    times.sort((a, b) => a - b);
    const at = (share: number) => +times[Math.min(frames - 1, Math.floor(frames * share))].toFixed(1);
    return { median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1), over16: times.filter((t) => t > 16.6).length };
  }

  /**
   * Real driving on the real screen, as the player sees it: which frames came late and what the game was doing then.
   * The window has to be in front. 'outside' = the game was ready in time, something else held the picture up.
   */
  async live(seconds = 20) {
    const { game } = this;
    const { session } = game;
    const spent: Record<string, number> = {};
    const undo: (() => void)[] = [];
    const watch = (owner: object, method: string, label: string) => {
      const o = owner as Record<string, (...a: unknown[]) => unknown>;
      const own = Object.hasOwn(o, method);
      const real = o[method];
      o[method] = function (this: unknown, ...a: unknown[]) {
        const start = performance.now();
        try {
          return real.apply(this, a);
        } finally {
          spent[label] = (spent[label] ?? 0) + performance.now() - start;
        }
      };
      undo.push(() => (own ? (o[method] = real) : delete o[method]));
    };
    watch(game, 'simulate', 'physics');
    watch(game, 'draw', 'draw');
    watch(game, 'collect', 'photo');
    watch(game.stage, 'render', 'render');
    watch(session.view, 'update', 'build');
    watch(session.effects, 'update', 'effects');
    watch(session.life, 'update', 'life');
    game.meter.set('full');
    game.enter('drive');
    game.autopilot = true;
    const frames: { gap: number; gpu: number; spent: Record<string, number> }[] = [];
    await new Promise<void>((done) => {
      let last = 0;
      let first = 0;
      const tick = () => {
        // The clock, not the time the browser hands over: that one stays even when a frame is late.
        const now = performance.now();
        first ||= now;
        // What was done since the last tick belongs to the frame that is shown now.
        if (last) frames.push({ gap: now - last, gpu: game.timer.last, spent: { ...spent } });
        for (const k of Object.keys(spent)) delete spent[k];
        last = now;
        if (now - first < seconds * 1000) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    for (const f of undo.reverse()) f();
    const gaps = frames.map((f) => f.gap).sort((a, b) => a - b);
    const usual = gaps[Math.floor(gaps.length * 0.3)];
    const late = frames.filter((f) => f.gap > usual * 1.5);
    const causes: Record<string, number> = {};
    for (const f of late) {
      const work = (f.spent.draw ?? 0) + (f.spent.physics ?? 0);
      const parts = Object.entries(f.spent).filter(([k]) => k !== 'draw').sort((a, b) => b[1] - a[1]);
      const cause = work > usual * 0.75 ? parts[0][0] : f.gpu > usual * 0.75 ? 'gpu' : 'outside';
      causes[cause] = (causes[cause] ?? 0) + 1;
    }
    const round = (n: number) => +n.toFixed(1);
    const worst = [...late].sort((a, b) => b.gap - a.gap).slice(0, 8).map((f) => ({ gap: round(f.gap), gpu: round(f.gpu), ...Object.fromEntries(Object.entries(f.spent).filter(([, v]) => v > 1).map(([k, v]) => [k, round(v)])) }));
    game.applySettings();
    this.freeze();
    return { fps: round((frames.length * 1000) / gaps.reduce((a, b) => a + b, 0)), usual: round(usual), late: late.length, causes, worst };
  }

  /**
   * How often building the world was visible. In every frame the camera stands still and the picture is
   * taken before and after the world was extended: any difference is something that popped up.
   */
  pops(seconds = 8, kmh = 130) {
    const { game } = this;
    const { car, world, view, effects, life } = game.session;
    const { road } = world.terrain;
    const shots = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 370, height: 180 }).getContext('2d', { willReadFrequently: true })!);
    const take = (k: number) => {
      game.stage.render(game.chase.camera, car.position, car.position);
      shots[k].drawImage(game.stage.renderer.domElement, 0, 0, 370, 180);
      return shots[k].getImageData(0, 0, 370, 180).data;
    };
    game.enter('drive');
    effects.root.visible = life.root.visible = false;
    let s = game.s;
    let pops = 0;
    let worst = 0;
    for (let i = 0; i < (seconds + 2) * 60; i++) {
      s += kmh / 3.6 / 60;
      car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
      game.chase.snap(car, car.position);
      game.chase.update(1 / 60, car, car.position, car.rotation, (x, z) => world.height(x, z));
      const build = () => view.update(car.position.x, car.position.z, 1 / 60, 4, game.chase.direction);
      // The first two seconds only bring the building up to speed.
      if (i < 120) {
        build();
        continue;
      }
      const before = take(0);
      build();
      const after = take(1);
      let changed = 0;
      for (let p = 0; p < before.length; p += 4) if (Math.max(Math.abs(before[p] - after[p]), Math.abs(before[p + 1] - after[p + 1]), Math.abs(before[p + 2] - after[p + 2])) > 10) changed++;
      if (changed > 25) pops++;
      worst = Math.max(worst, changed / (370 * 180));
    }
    effects.root.visible = life.root.visible = true;
    game.putOnRoad(s);
    this.freeze();
    return { pops, worstShare: +(worst * 100).toFixed(2) };
  }

  /** Loads worlds one after another: the numbers must settle, not grow. */
  leaks(rounds = 8) {
    const { memory } = this.game.stage.renderer.info;
    const out: string[] = [];
    for (let i = 0; i < rounds; i++) {
      this.scene({ seed: `leak${i % 2}`, drive: 0.2, car: CARS[i % CARS.length].id, view: 'cabin', rally: i % 2 === 1 });
      out.push(`${memory.geometries}/${memory.textures}`);
    }
    return out;
  }
}
