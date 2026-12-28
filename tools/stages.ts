import { hashString } from '../src/core/rng';
import { Autopilot } from '../src/modes/autopilot';
import { PaceNotes } from '../src/modes/paceNotes';
import { STAGES, STAGE_START, formatTime, medalTimes, parTime, type StageDef } from '../src/modes/stage';
import { Car } from '../src/physics/car';
import { DEFAULT_CAR } from '../src/physics/carConfig';
import { World } from '../src/world/world';
import { DT } from '../tests/helpers';

function scan(world: World, def: StageDef): PaceNotes {
  const notes = new PaceNotes(world.terrain.road, STAGE_START, world.terrain.land);
  notes.scanTo(STAGE_START + def.length);
  return notes;
}

/** npm run stages: medal times next to what the autopilot really drives, for choosing and balancing stages. */
function pilot(def: StageDef, pace: number): string {
  const world = new World(hashString(def.seed), def, true);
  const { road } = world.terrain;
  const car = new Car(world);
  const driver = new Autopilot();
  driver.pace = pace;
  const put = (s: number) => car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
  put(STAGE_START);
  let [s, time, still, resets] = [STAGE_START, 0, 0, 0];
  for (let i = 0; s < STAGE_START + def.length && time < 900; i++) {
    if (i % 4 === 0) driver.update(car, world);
    car.step(DT, driver.input);
    time += DT;
    if (i % 12 !== 0) continue;
    s = world.progress(car.position.x, car.position.z);
    still = car.velocity.length() < 1.5 ? still + 12 * DT : 0;
    if (still > 3 || car.upright < 0.2) {
      resets++;
      still = 0;
      time += 3;
      put(s + 4);
    }
  }
  return `${formatTime(time)}${resets ? ` (возвратов ${resets})` : ''}`;
}

export const parts = () => STAGES.map((def) => [def.id]);

export function main([id]: string[]): number {
  const def = STAGES.find((d) => d.id === id)!;
  const world = new World(hashString(def.seed), def, true);
  const medals = medalTimes(parTime(world, STAGE_START, STAGE_START + def.length, DEFAULT_CAR.gravity));
  const { notes } = scan(world, def);
  console.log(`${def.name} (${def.id}), ${def.length} м, подсказок ${notes.length}`);
  console.log(`  золото ${formatTime(medals.gold)}, серебро ${formatTime(medals.silver)}, бронза ${formatTime(medals.bronze)}`);
  console.log(`  автопилот спокойно ${pilot(def, 0.75)}, быстро ${pilot(def, 0.95)}, на пределе ${pilot(def, 1.1)}`);
  return 0;
}
