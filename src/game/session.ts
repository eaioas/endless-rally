import type { Group } from 'three';
import { hashString } from '../core/rng';
import type { Quality } from '../core/save';
import { PaceNotes } from '../modes/paceNotes';
import { Car } from '../physics/car';
import type { CarConfig } from '../physics/carConfig';
import type { EngineSpec } from '../physics/cars';
import type { SurfaceName } from '../physics/surfaces';
import { Effects } from '../render/effects';
import { Life } from '../render/life';
import { CrossingView } from '../render/crossingView';
import { Water } from '../render/water';
import { WorldView } from '../render/worldView';
import { Company } from '../modes/company';
import type { ClimateOptions } from '../world/climate';
import type { ReliefName } from '../world/relief';
import { World } from '../world/world';
import type { FreeRun } from './freeRun';
import type { TimedRun } from './timedRun';

/** One world with everything that lives in it; replaced as a whole when a new drive starts. */
export interface Session {
  world: World;
  car: Car;
  view: WorldView;
  water: Water;
  crossings: CrossingView;
  effects: Effects;
  life: Life;
  notes: PaceNotes;
  /** Where the drive begins, metres along the road. */
  start: number;
  /** Set for a drive from A to B. */
  timed: TimedRun | null;
  /** Set for a free drive with things to do. */
  free: FreeRun | null;
  /** Those met on the road in a free drive with events. */
  company: Company | null;
}

export interface SessionOptions {
  /** Name of the road: the same name always gives the same world. */
  seed: string;
  climate: ClimateOptions;
  start: number;
  /** A timed rally has more spectators; `gates` are extra places with a crowd on both sides. */
  rally?: boolean;
  relief?: ReliefName;
  gates?: number[];
}

export function createSession(o: SessionOptions, config: CarConfig, engine: EngineSpec, surface: SurfaceName | null, quality: Quality, root: Group): Session {
  const world = new World(hashString(o.seed), o.climate, o.rally ?? false, o.relief);
  world.surfaceOverride = surface;
  const view = new WorldView(world);
  view.setQuality(quality);
  const water = new Water(world);
  const crossings = new CrossingView(world);
  const company = world.terrain.deeds ? new Company(world) : null;
  const life = new Life(world, o.gates ?? [], company);
  const effects = new Effects(world, view.paint);
  root.add(view.root, water.root, crossings.root, life.root, effects.root);
  return {
    world,
    car: new Car(world, config, engine),
    view,
    water,
    crossings,
    effects,
    life,
    notes: new PaceNotes(world.terrain.road, o.start, world.terrain.land, world.terrain.deeds),
    start: o.start,
    timed: null,
    free: null,
    company,
  };
}

export function disposeSession(s: Session) {
  s.effects.dispose();
  s.life.dispose();
  s.view.dispose();
  s.water.dispose();
  s.crossings.dispose();
  s.timed?.dispose();
  s.free?.dispose();
}
