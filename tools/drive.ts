import { easeKeys, type Keys } from '../src/core/input';
import { clamp, hashString } from '../src/core/rng';
import { Car, type CarInput } from '../src/physics/car';
import type { CarConfig } from '../src/physics/carConfig';
import { CARS, type CarSpec } from '../src/physics/cars';
import type { SurfaceName } from '../src/physics/surfaces';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT, IDLE, pad, run } from '../tests/helpers';

/**
 * Handling in numbers, so that a change can be judged before anybody has to feel it.
 *
 *   npm run drive                                 every car
 *   npm run drive -- spark                        one car
 *   npm run drive -- spark '{"turnIn":3.6}'       one car before and after a change
 */
const DEG = 180 / Math.PI;
const SURFACES: [SurfaceName, string][] = [['gravel', 'гравий'], ['snow', 'снег'], ['seaIce', 'морской лёд'], ['asphalt', 'асфальт']];
const PEDALS: [string, Partial<CarInput>][] = [['газ', { throttle: 1 }], ['накат', {}], ['тормоз', { brake: 0.5 }]];

function rolling(spec: CarSpec, config: CarConfig, surface: SurfaceName, kmh: number): Car {
  const car = new Car(pad(surface), config, spec.engine);
  car.place(0, 0, 0);
  run(car, 0.6, IDLE);
  car.velocity.set(0, 0, kmh / 3.6);
  for (const w of car.wheels) w.omega = kmh / 3.6 / config.wheelRadius;
  car.drivetrain.gear = kmh > 70 ? 3 : 2;
  return car;
}

/** Full steering from a straight: seconds until the nose has turned by 20 and by 90 degrees, and the largest slide. */
function corner(car: Car, pedals: Partial<CarInput>): string {
  let bite = 0;
  let done = 0;
  let slide = 0;
  run(car, 4, { ...pedals, steer: 1 }, (t) => {
    slide = Math.max(slide, Math.abs(car.drift));
    if (!bite && car.heading * DEG > 20) bite = t;
    if (car.heading * DEG >= 90) done = t;
    return done > 0 || car.speed < 1.5;
  });
  return `${bite.toFixed(2)} / ${done ? done.toFixed(1) : '—'} с, занос ${Math.round(slide * DEG)}°`;
}

function calm(car: Car): string {
  run(car, 0.9, { steer: 1 });
  const t = run(car, 4, { throttle: 0.5 }, () => Math.abs(car.drift) < 0.05 && Math.abs(car.spin.y) < 0.1);
  return `${t.toFixed(2)} с`;
}

type Where = 'summer' | 'winter' | 'sea' | 'city';
/** Roads that soon lead onto a frozen sea or into an empty town. */
const ROADS = { sea: ['лёд 5', 'море 2', 'шхуна 5'], city: ['город 2', 'город 4', 'город 6'] };

/** Drives like a person with a keyboard: keys are only on or off, eyes look ahead, reactions take a tenth of a second. */
function player(spec: CarSpec, config: CarConfig, where: Where, seed: number, pace: number) {
  const far = where === 'sea' || where === 'city' ? where : null;
  const world = new World(far ? hashString(ROADS[far][seed % 3]) : seed, { season: where === 'sea' ? 'winter' : where === 'city' ? 'summer' : where, weather: 'clear', lively: far !== null });
  const { road, lands } = world.terrain;
  let start = 40;
  if (far) while (!(far === 'sea' ? lands.seaAt(start) : lands.townAt(start))) start += 100;
  const car = new Car(world, config, spec.engine);
  const put = (s: number) => car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
  put(start);
  const input = { ...IDLE };
  const keys: Keys = { steer: 0, gas: false, brake: false, hand: false };
  const spot = newSample();
  let [s, time, off, stuck, still, slide] = [start, 0, 0, 0, 0, 0];
  const end = far ? start + 2000 : 3500;
  for (let i = 0; s < end && time < 260; i++) {
    if (i % 10 === 0) {
      world.locate(car.position.x, car.position.z, spot);
      s = world.progress(car.position.x, car.position.z);
      if (spot.d > spot.halfWidth + 0.6) off += 10 * DT;
      const aim = s + 6 + Math.max(0, car.speed) * 0.45;
      const wish = Math.atan2(road.at(road.x, aim) - car.position.x, road.at(road.z, aim) - car.position.z) - car.heading;
      const error = Math.atan2(Math.sin(wish), Math.cos(wish));
      const urge = (error - car.drift * 0.35) * 2.6 - car.spin.y * 0.32;
      keys.steer = Math.abs(urge) > (keys.steer ? 0.16 : 0.3) ? Math.sign(urge) : 0;
      let target = 44;
      for (let ahead = 0; ahead < 120; ahead += 4) {
        const bend = Math.max(Math.abs(road.at(road.curvature, s + ahead)), 0.0008);
        const grip = world.gripAhead(s + ahead) * config.gravity * pace;
        target = Math.min(target, Math.sqrt((grip * 0.8) / bend + 0.9 * grip * ahead));
      }
      keys.gas = car.speed < target;
      keys.brake = car.speed > target + 2;
      still = car.velocity.length() < 1.5 ? still + 10 * DT : 0;
      if (still > 3 || car.upright < 0.3) {
        stuck++;
        still = 0;
        put(s + 4);
      }
    }
    easeKeys(input, keys, DT, clamp(car.speed, 0, 90), 0.5);
    car.step(DT, input);
    time += DT;
    slide = Math.max(slide, Math.abs(car.drift));
  }
  return { time, off, stuck, slide: slide * DEG };
}

function trip(spec: CarSpec, config: CarConfig, where: Where, pace: number): string {
  const runs = [31, 32, 33].map((seed) => player(spec, config, where, seed, pace));
  const mean = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((n, r) => n + pick(r), 0) / runs.length;
  const stuck = runs.reduce((n, r) => n + r.stuck, 0);
  return `${mean((r) => r.time).toFixed(0)} с, вне дороги ${mean((r) => r.off).toFixed(1)} с, застрял ${stuck}, занос до ${Math.round(Math.max(...runs.map((r) => r.slide)))}°`;
}

function report(title: string, spec: CarSpec, config: CarConfig) {
  console.log(`\n${title}`);
  console.log('  Поворот с прямой: до 20° / до 90°');
  for (const [surface, name] of SURFACES) {
    for (const kmh of [50, 80]) {
      const line = PEDALS.map(([pedal, input]) => `${pedal} ${corner(rolling(spec, config, surface, kmh), input)}`);
      console.log(`    ${name}, ${kmh} км/ч: ${line.join('; ')}`);
    }
    console.log(`    ${name}: успокаивается за ${calm(rolling(spec, config, surface, 70))}`);
  }
  console.log('  Игрок на клавиатуре, 3,5 км, среднее по трём дорогам');
  for (const [where, title] of [['summer', 'лето'], ['winter', 'зима'], ['sea', 'море, 2 км'], ['city', 'город, 2 км']] as const) {
    for (const [pace, name] of [[0.7, 'спокойно'], [0.9, 'быстро']] as const) {
      console.log(`    ${title}, ${name}: ${trip(spec, config, where, pace)}`);
    }
  }
}

/** Every car, and every car with the change, is measured in its own process. */
export function parts([id = 'all', json = '']: string[]): string[][] {
  const ids = id === 'all' ? CARS.map((c) => c.id) : [id];
  return ids.flatMap((one) => (json ? [[one], [one, json]] : [[one]]));
}

export function main([id, json = '']: string[]): number {
  const spec = CARS.find((c) => c.id === id);
  if (!spec) {
    console.error(`Нет машины «${id}». Есть: ${CARS.map((c) => c.id).join(', ')}`);
    return 1;
  }
  const change = (json ? JSON.parse(json) : {}) as Partial<CarConfig>;
  const wrong = Object.keys(change).filter((k) => !(k in spec.config));
  if (wrong.length > 0) {
    console.error(`Нет такого параметра: ${wrong.join(', ')}. Список в src/physics/carConfig.ts`);
    return 1;
  }
  report(json ? `${spec.name}, с изменением ${json}` : `${spec.name}, как сейчас`, spec, { ...spec.config, ...change });
  return 0;
}
