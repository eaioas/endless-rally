import { clamp } from '../../core/rng';
import { newSample } from '../../world/terrain';
import { ROAD_STEP } from '../../world/road';
import { STRETCH } from '../../world/props';
import type { Animal } from './animals';
import { dodge, inTheWay, settle, type Act, type Habit, type Moment } from './habits';
import type { Species } from './species';

/** The tricks of the rare ones: the eagle on its rock, the runner of the roadside, the armadillo, the raccoon at its bin and the leaping jerboa. */
type Antic = (a: Animal, h: Habit, sp: Species, m: Moment, d: number) => void;

const g = newSample();
const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const toCar = (a: Animal, m: Moment) => Math.atan2(m.car.position.x - a.x, m.car.position.z - a.z);

/** Where the car is going to be: true when it is coming straight for this one. */
function inPath(a: Animal, m: Moment, reach: number, wide: number) {
  const [px, pz] = [a.x - m.car.position.x, a.z - m.car.position.z];
  const ahead = px * m.dx + pz * m.dz;
  return m.speed > 2 && ahead > -3 && ahead < reach && Math.abs(px * m.dz - pz * m.dx) < wide;
}

/** A few steps towards `goal`, unless something stands there. */
function step(a: Animal, m: Moment, goal: number, pace: number, quick: number) {
  a.heading += clamp(turned(goal - a.heading), -quick * m.dt, quick * m.dt);
  a.pace += (pace - a.pace) * Math.min(1, m.dt * 6);
  if (a.pace < 0.04) return false;
  const [x, z] = [a.x + Math.sin(a.heading) * a.pace * m.dt, a.z + Math.cos(a.heading) * a.pace * m.dt];
  const { city } = m.world.terrain;
  const s = m.world.routeAt(z);
  if (city.share(s) > 0 && city.taken(x, z, s, 0.25)) {
    a.pace = 0;
    return false;
  }
  [a.x, a.z] = [x, z];
  a.y = m.world.height(x, z);
  a.gait += m.dt * (3 + a.pace * (a.pace > 2 ? 4 : 5));
  return true;
}

/** Golden eagle: looks over the road, cleans its feathers, shows its wings; off along the wall when somebody comes too near. */
const lookout: Antic = (a, h, sp, m, d) => {
  const { dt, time } = m;
  if (h.up > 0) {
    h.up += dt;
    h.open = 0;
    h.vy += ((h.up < 3 ? 2.6 : 0.7) - h.vy) * dt * 0.8;
    // It leans out over the road first and then follows the wall.
    const { road } = m.world.terrain;
    const way = road.at(road.heading, m.world.routeAt(a.z)) + (h.vx < 0 ? Math.PI : 0);
    a.heading += clamp(turned(way - a.heading), -0.9 * dt, 0.9 * dt);
    const v = Math.min(12, 4 + h.up * 3);
    a.x += Math.sin(a.heading) * v * dt;
    a.z += Math.cos(a.heading) * v * dt;
    a.y += h.vy * dt;
    a.pace = 0;
    h.tilt = 0.12;
    settle(h, dt, 0.35, 0, 0, 0);
    if (h.up > 40) a.gone = true;
    return;
  }
  // At night it sleeps up there and lets the lights pass.
  if (!h.asleep && m.speed > 3 && d < sp.shy + m.speed * 0.9) {
    h.up = 0.01;
    h.vy = 1.5;
    // vx only remembers the way: on with the car, so that one sees it go.
    const { road } = m.world.terrain;
    const heading = road.at(road.heading, m.world.routeAt(a.z));
    h.vx = Math.cos(heading) * m.dz + Math.sin(heading) * m.dx >= 0 ? 1 : -1;
    a.heading = toCar(a, m) + Math.PI * 0.6;
    m.cry('eagle', a);
    return;
  }
  const t = (time * 0.055 + a.mood) % 1;
  const sleeps = h.asleep;
  const preens = !sleeps && t > 0.55 && t < 0.75;
  const shows = !sleeps && (t > 0.84 && t < 0.97);
  h.open = clamp((h.open ?? 0) + (shows ? 2.2 : -2.2) * dt, 0, 1);
  const watching = !sleeps && m.speed > 3 && d < 80;
  const look = sleeps ? 2.6 : preens ? 2.5 + Math.sin(time * 1.3) * 0.3 : watching ? clamp(turned(toCar(a, m) - a.heading), -1.6, 1.6) : Math.sin(Math.floor(time * 0.45 + a.mood) * 2.3) * 1.3;
  // Short quick pecks into its own feathers.
  const bow = sleeps ? 0.45 : preens ? 0.75 + Math.abs(Math.sin(time * 9)) * 0.22 : 0;
  settle(h, dt, bow, look, 0, 0);
};

/** Roadrunner: beside the car at the very edge of the road, head low and tail straight; then it stops short and looks after you. */
const dash: Antic = (a, h, sp, m, d) => {
  const r = h.race!;
  const { road } = m.world.terrain;
  const { dt, time } = m;
  if (r.state === 'wait' && m.speed > 5 && m.s > r.s - 42 && m.s < r.s + 8) {
    r.state = 'run';
    r.v = 3;
  }
  if (r.state === 'run') {
    const want = clamp(m.speed + (m.s + 13 - r.s) * 0.5, 0, 13.5);
    r.v += clamp(want - r.v, -8 * dt, 8 * dt);
    r.s += r.v * dt;
    // The car has left it behind, or the road ran out, or the race was long enough.
    if (r.s > r.end || m.s > r.s + 9 || m.speed < 2) r.state = 'over';
    // A car that leaves the road makes it swerve outwards.
    const near = inPath(a, m, 6 + m.speed * 0.8, 2.2);
    h.over = clamp((h.over ?? 0) + (near ? 7 : -1.5) * dt, 0, 6);
    const s = r.s;
    const heading = road.at(road.heading, s);
    const u = r.side * (road.at(road.halfWidth, s) + 2.3 + h.over);
    const [x, z] = [road.at(road.x, s) + Math.cos(heading) * u, road.at(road.z, s) - Math.sin(heading) * u];
    const far = Math.hypot(x - a.x, z - a.z);
    const k = Math.min(1, (Math.max(4, r.v * 1.4 + 3) * dt) / (far || 1));
    if (far > 0.01) a.heading += clamp(turned(Math.atan2(x - a.x, z - a.z) - a.heading), -7 * dt, 7 * dt);
    a.x += (x - a.x) * k;
    a.z += (z - a.z) * k;
    a.y = m.world.height(a.x, a.z);
    a.pace = r.v;
    a.gait += dt * (14 + r.v);
    a.stretch = Math.max(a.stretch, Math.floor(s / ROAD_STEP / STRETCH));
    h.tilt = 0.12;
    h.wag = -0.02;
    settle(h, dt, 1.05, 0, 0, 0);
    return;
  }
  const scared = r.state === 'over' && (inPath(a, m, 8 + m.speed * 1.6, 3) || (m.speed > 2 && d < sp.shy && (h.t ?? 0) > 2));
  if (r.state === 'over') h.t = (h.t ?? 0) + dt;
  if (scared) a.fear = 2.2;
  let pace = 0;
  let goal = a.heading;
  if (a.fear > 0) [pace, goal] = [sp.run, a.out + Math.sin(a.mood) * 0.4];
  else if (r.state === 'over') goal = toCar(a, m);
  else if (Math.sin(time * 0.6 + a.mood * 4) > 0.7) [pace, goal] = [0.5, a.heading + Math.sin(time * 0.3 + a.mood) * 0.8];
  if (pace > 0 || r.state === 'over') step(a, m, goal, pace, 6);
  else a.pace = 0;
  dodge(a, m.car);
  const stopped = r.state === 'over' && a.fear === 0;
  // Stopped short: the tail stands up, and it nods it now and then.
  h.wag = a.pace > 2 ? 0 : stopped ? 1.15 + Math.sin(time * 2.4) * 0.15 : 0.45 + Math.sin(time * 1.5 + a.mood) * 0.2;
  h.tilt = a.pace > 2 ? 0.1 : -0.12;
  const peck = r.state === 'wait' && Math.sin(time * 1.1 + a.mood * 3) > 0.3;
  settle(h, dt, a.pace > 2 ? 0.9 : peck ? 1.1 + Math.sin(time * 11) * 0.15 : -0.05, stopped ? Math.sin(time * 0.9) * 0.3 : Math.sin(time * 0.7 + a.mood) * 0.8, 0, 0);
};

/** Armadillo: trots with its nose on the ground and digs; a car near it, and it is a ball that rolls away from the road. */
const forage: Antic = (a, h, sp, m, d) => {
  const { dt, time, world, car } = m;
  if ((m.speed > 2 && d < sp.shy + m.speed * 0.6) || d < 3.2 || inPath(a, m, 8 + m.speed * 1.6, 3)) a.fear = Math.max(a.fear, 3.5);
  if (a.fear > 0) {
    if (h.form === undefined) {
      h.form = 'armadilloball';
      h.t = 0;
      h.wag = undefined;
      h.limbs = undefined;
    }
    h.t! += dt;
    // A short roll, away from the road, slower and slower.
    const v = 2.4 * Math.exp(-h.t! * 1.3);
    const [x, z] = [a.x + Math.sin(a.out) * v * dt, a.z + Math.cos(a.out) * v * dt];
    if (v > 0.12 && !inTheWay(world, x, z, 0.2) && world.locate(x, z, g).water < g.y) {
      [a.x, a.z] = [x, z];
      a.y = world.height(x, z);
      h.tilt = (h.tilt ?? 0) + (v * dt) / 0.17;
    } else h.tilt = (h.tilt ?? 0) + clamp(turned(Math.round((h.tilt ?? 0) / 6.2832) * 6.2832 - (h.tilt ?? 0)), -3 * dt, 3 * dt);
    h.lift = 0.165;
    a.heading = a.out;
    a.pace = 0;
    dodge(a, car);
    settle(h, dt, 0, 0, 0, 0);
    return;
  }
  if (h.form !== undefined) [h.form, h.lift, h.tilt] = [undefined, 0, 0];
  const beat = (time * 0.09 + a.mood) % 1;
  const digs = beat > 0.6;
  const [hx, hz] = [h.home.x - a.x, h.home.z - a.z];
  let moving = false;
  if (!digs) moving = step(a, m, Math.hypot(hx, hz) > 6 ? Math.atan2(hx, hz) : a.heading + Math.sin(time * 0.7 + a.mood * 5) * 0.9, 0.55, 2);
  else a.pace = 0;
  const scratch = Math.sin(time * 17);
  h.limbs = digs ? [-0.5 + scratch * 0.75, -0.5 - scratch * 0.75, 0.15, -0.15] : undefined;
  h.tilt = digs ? 0.2 : moving ? Math.sin(a.gait * 2) * 0.03 : 0;
  h.wag = digs ? 0.35 : 0.1;
  settle(h, dt, digs ? 0.75 + Math.sin(time * 8) * 0.12 : 0.5 + Math.sin(time * 5 + a.mood) * 0.12, digs ? 0 : Math.sin(time * 2.2) * 0.35, 0, 0);
};

/** Raccoon at its bin: pulls things out, washes them, looks over the rim with shining eyes; climbs down and trots off when one comes close. */
const rummage: Antic = (a, h, sp, m, d) => {
  const { dt, time, car } = m;
  const leave = (m.speed > 2 && d < sp.shy + m.speed * 0.45) || d < 4 || inPath(a, m, 8 + m.speed * 1.6, 3);
  if (leave && a.fear === 0) m.cry('raccoon', a);
  if (leave) a.fear = Math.max(a.fear, 4);
  if (a.fear > 0 || (h.t ?? 0) > 0) {
    // Once down it does not come back while one is here.
    h.t = (h.t ?? 0) + dt;
    [h.form, h.limbs, h.tilt, h.wag, h.lift] = [undefined, undefined, 0, undefined, Math.max(0, 0.3 - h.t * 0.8)];
    if (a.fear > 0) {
      step(a, m, a.out + Math.sin(a.mood) * 0.5, h.t < 0.35 ? 0 : sp.run, 6);
    } else step(a, m, toCar(a, m), 0, 2);
    dodge(a, car);
    settle(h, dt, a.pace > 1 ? 0.15 : -0.1, a.pace > 1 ? 0 : Math.sin(time * 0.7) * 0.6, 0, 0);
    return;
  }
  a.pace = 0;
  const watched = m.speed > 3 && d < 46;
  const t = (time * 0.075 + a.mood) % 1;
  const does = watched || t > 0.68 ? 'look' : t > 0.3 ? 'wash' : 'dig';
  // To wash it steps out beside the bin, where its hands can be seen.
  const aside = does === 'wash' ? 0.62 : 0;
  const [x, z] = [h.home.x + Math.cos(a.out) * aside - Math.sin(a.out) * aside * 0.45, h.home.z - Math.sin(a.out) * aside - Math.cos(a.out) * aside * 0.45];
  const k = Math.min(1, (0.9 * dt) / (Math.hypot(x - a.x, z - a.z) || 1));
  a.x += (x - a.x) * k;
  a.z += (z - a.z) * k;
  const reach = Math.sin(time * 6 + a.mood);
  if (does === 'dig') {
    h.form = 'raccoonup';
    h.limbs = [-0.75 + reach * 0.5, -0.75 - reach * 0.5, 0, 0];
    h.tilt = 0.28;
    settle(h, dt, 0.8 + reach * 0.12, Math.sin(time * 1.7) * 0.35, 0, 0);
  } else if (does === 'wash') {
    h.form = 'raccoonwash';
    h.limbs = [-1.05 + Math.sin(time * 13) * 0.16, -1.05 - Math.sin(time * 13) * 0.16, 0, 0];
    h.tilt = 0.03;
    settle(h, dt, 0.45, Math.sin(time * 2.1) * 0.2, 0, 0);
  } else {
    h.form = 'raccoonup';
    // Hands on the rim.
    h.limbs = [-1.45, -1.45, 0, 0];
    h.tilt = 0.06;
    settle(h, dt, -0.08, watched ? clamp(turned(toCar(a, m) - a.heading), -1.3, 1.3) : Math.sin(time * 0.9 + a.mood) * 0.9, 0, 0);
  }
  h.wag = -0.35 + Math.sin(time * 1.3) * 0.12;
};

/**
 * Jerboas: across the light of the headlights in long leaps, sitting up between them. They set out while the car is far enough
 * to be gone from its way long before it arrives.
 */
const hop: Antic = (a, h, sp, m) => {
  const { dt, time, world, car } = m;
  const { road } = world.terrain;
  world.locate(a.x, a.z, g);
  const gap = g.s - m.s;
  h.t = (h.t ?? a.mood * 0.3) - dt;
  const flee = inPath(a, m, 6 + m.speed * 0.9, 2.6);
  if (!h.to && h.t <= 0) {
    const inLight = gap > 12 + m.speed * 1.3 && gap < 30 + m.speed * 2.4;
    const stopped = m.speed < 1 && gap > 4 && gap < 30;
    // Across the road, or a few leaps around its own place.
    const across = inLight || (stopped && Math.sin(time * 0.9 + a.mood * 7) > 0.2);
    const s = g.s + Math.sin(time * 1.7 + a.mood * 3) * 3;
    const heading = road.at(road.heading, s);
    const half = road.at(road.halfWidth, s);
    const u = across ? -Math.sign(g.u || 1) * (half + 0.6 + (a.mood % 2.5)) : Math.sign(g.u || 1) * (half + 0.5 + Math.abs(Math.sin(time + a.mood)) * 3.5);
    h.to = { x: road.at(road.x, s) + Math.cos(heading) * u, z: road.at(road.z, s) - Math.sin(heading) * u };
    // Not into a puddle, a stone or a trunk.
    if (inTheWay(world, h.to.x, h.to.z, 0.3) || world.locate(h.to.x, h.to.z, g).water > g.y) [h.to, h.t] = [undefined, 0.6];
    world.locate(a.x, a.z, g);
  }
  if (flee) {
    // Out of the way on the side it is already on.
    const side = Math.sign(g.u || 1);
    const heading = road.at(road.heading, g.s);
    const u = side * (g.halfWidth + 2.5);
    h.to = { x: road.at(road.x, g.s) + Math.cos(heading) * u, z: road.at(road.z, g.s) - Math.sin(heading) * u };
  }
  const was = h.lift ?? 0;
  if (h.to) {
    const [x, z] = [h.to.x - a.x, h.to.z - a.z];
    const far = Math.hypot(x, z);
    if (far < 0.25) {
      h.to = undefined;
      h.t = 0.5 + Math.abs(Math.sin(time * 3 + a.mood)) * 1.8;
    } else {
      a.heading = Math.atan2(x, z);
      a.pace = Math.min(flee ? 9 : sp.run, far / dt);
      a.x += (x / far) * a.pace * dt;
      a.z += (z / far) * a.pace * dt;
      a.y = world.height(a.x, a.z);
      a.gait += dt * a.pace * 1.9;
    }
  }
  if (!h.to) a.pace = 0;
  const phase = Math.abs(Math.sin(a.gait));
  h.lift = a.pace > 0 ? phase * 0.36 : Math.max(0, was - dt * 2);
  const up = h.lift > 0.02;
  // Legs trail in the air and fold under it on the ground; it sits up between two leaps.
  h.limbs = [up ? 0.9 : 0, up ? 0.9 : 0];
  h.tilt = up ? -Math.cos(a.gait) * Math.sign(Math.sin(a.gait)) * 0.45 : a.pace === 0 && Math.sin(time * 1.2 + a.mood * 5) > -0.3 ? -0.55 : 0;
  h.wag = up ? 0.5 + Math.cos(a.gait) * 0.3 : -0.1;
  dodge(a, car);
  settle(h, dt, h.tilt < -0.3 && !up ? 0.45 : 0, a.pace > 0 ? 0 : Math.sin(time * 1.6 + a.mood * 4) * 0.9, 0, 0);
};

export const ANTICS: Partial<Record<Act, Antic>> = { lookout, dash, forage, rummage, hop };
