import { clamp, lerp, smoothstep } from '../../core/rng';
import type { Car } from '../../physics/car';
import { shoreRadius, type Lake } from '../../world/land';
import { STRETCH, TILE } from '../../world/props';
import { ROAD_STEP } from '../../world/road';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import type { NatureVoice } from '../../audio/natureVoices';
import type { Animal } from './animals';
import { ALARM, TAKEOFF } from './calls';
import { ANTICS } from './antics';
import type { Species, SpeciesName } from './species';

/**
 * What somebody does all day: feeds, lies about, walks around with the young ones, swims, sits on a trunk or in a nest,
 * stands upright beside its hole, stands in the shallows, warms itself on a stone, runs along with the car, drinks, dances for the ladies,
 * sits on a fence; the rare ones watch from a rock, sprint, dig, search a bin and leap (see antics.ts).
 */
export type Act = 'graze' | 'rest' | 'roam' | 'swim' | 'climb' | 'perch' | 'sentry' | 'stalk' | 'bask' | 'race' | 'drink' | 'dance' | 'sit' | 'lookout' | 'dash' | 'forage' | 'rummage' | 'hop';

/** A way over the road, for a family or a whole herd: they set out when a car is still far enough away to be waited for. */
export interface Crossing {
  /** Metres along the road. */
  s: number;
  pace: number;
  state: 'wait' | 'go';
}

/** A path over the water, shared by a family. */
export interface Cruise {
  lake: Lake;
  /** Where the first of them is: direction seen from the middle of the lake, and share of the way to the shore. */
  angle: number;
  share: number;
  /** Metres per second, minus = the other way round. */
  speed: number;
  /** Time of the frame in which it was moved last. */
  moved: number;
}

/** A herd that runs beside the car for a while. */
export interface Race {
  side: number;
  /** Metres along the road: where the first one is, and where they have had enough. */
  s: number;
  end: number;
  v: number;
  state: 'wait' | 'run' | 'over';
  moved: number;
}

export interface Habit {
  act: Act;
  /** Nobody strays far from here. */
  home: { x: number; z: number };
  /** Whom it follows, and its place: metres to the left of and behind the other one. */
  lead?: Animal;
  left?: number;
  back?: number;
  /** Young ones who cannot walk straight. */
  playful?: boolean;
  den?: { x: number; z: number };
  crossing?: Crossing;
  /** Where the way over the road ends for this one, and how many seconds later than the first it sets out. */
  to?: { x: number; z: number };
  late?: number;
  /** Sleeps standing or on the water: head down or under a wing. */
  asleep?: boolean;
  /** Seconds it will still hold its head up to the sky and sing. */
  howl?: number;
  /** A dog with a house to look after: the side of the road where it stands. It runs along with every car and tells it what it thinks. */
  guard?: number;
  /** Sits on something high, and only leaves it when somebody comes straight for it. */
  high?: boolean;
  /** Has warned the others already. */
  warned?: boolean;
  cruise?: Cruise;
  trunk?: { x: number; z: number; y: number; r: number; low: number; high: number; around: number; up: number; goalAround: number; goalUp: number; wait: number };
  race?: Race;
  /** Moves by which it goes around what stands in the way. */
  veer?: number;
  check?: number;
  /** Metres a runner has moved over because of a tree. */
  over?: number;
  /** Now: how far the head is bent and turned, 1 = lies, how far the body is raised, metres sunk into a hole. */
  bow: number;
  look: number;
  lying: number;
  rear: number;
  /** 1 = sits on its hind legs. */
  sit: number;
  sunk: number;
  /** Seconds in the air, 0 = on the ground, and the speed there. */
  up: number;
  vx: number;
  vy: number;
  vz: number;
  /** For those with tricks of their own: another shape for now, metres off the ground, the body tipped, how each limb and the tail are held, wings half open. */
  form?: SpeciesName;
  lift?: number;
  tilt?: number;
  limbs?: number[];
  wag?: number;
  open?: number;
  /** A clock of its own. */
  t?: number;
}

/** Everything that is the same for all of them in one frame. */
export interface Moment {
  world: World;
  car: Car;
  dt: number;
  time: number;
  /** Speed of the car, its direction, and where it is on the road. */
  speed: number;
  dx: number;
  dz: number;
  s: number;
  winter: number;
  /** Somebody raises its voice. */
  cry(voice: NatureVoice, a: Animal, level?: number): void;
}

const g = newSample();
const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One moment in the life of an animal. Nobody is ever run over: whoever is in the way of the car notices it in time. */
export function live(a: Animal, h: Habit, sp: Species, m: Moment, d: number) {
  const { dt, time, world, car } = m;
  const before = a.fear;
  a.fear = Math.max(0, a.fear - dt);
  if (h.howl) h.howl = Math.max(0, h.howl - dt);
  const own = ANTICS[h.act];
  if (own) return own(a, h, sp, m, d);
  if (h.up > 0) return fly(a, h, m);
  // Ahead of the car, and to the left of its path.
  const [px, pz] = [a.x - car.position.x, a.z - car.position.z];
  const ahead = px * m.dx + pz * m.dz;
  const aside = px * m.dz - pz * m.dx;
  const threatened = m.speed > 2 && ahead > -3 && ahead < 8 + m.speed * 1.8 && Math.abs(aside) < 3.4;
  if (sp.shy > 0 && (threatened || (!h.guard && !h.high && m.speed > 2 && d < sp.shy + m.speed * 0.32))) a.fear = Math.max(a.fear, threatened ? 1.6 : 3.2);
  if (before === 0 && a.fear > 0 && (h.crossing || h.lead?.habit?.crossing)) {
    // Whoever has crossed the road runs away from it on the other side.
    world.locate(a.x, a.z, g);
    if (g.d < 60) a.out = world.terrain.road.at(world.terrain.road.heading, g.s) + (Math.sign(g.u) * Math.PI) / 2;
  }
  switch (h.act) {
    case 'perch': return perch(a, h, m);
    case 'climb': return climb(a, h, m);
    case 'swim': return swim(a, h, sp, m);
    case 'race': if (race(a, h, m)) return;
  }
  // A hedgehog has its own answer to everything, as long as nobody drives straight at it.
  const ball = a.kind === 'hedgehog' && a.fear > 0 && !threatened;
  const scared = a.fear > 0 && !ball;
  if (scared && sp.wing && !a.tame) {
    h.up = 0.01;
    // Owls are the only ones nobody hears.
    if (a.kind !== 'snowowl') m.cry(TAKEOFF[a.kind] ?? 'flutter', a);
    const away = a.out + Math.sin(a.mood * 7) * 0.9;
    const v = 7 + (a.mood % 3);
    [h.vx, h.vy, h.vz] = [Math.sin(away) * v, 3.4 + (a.mood % 1.6), Math.cos(away) * v];
    a.heading = away;
    return;
  }
  // Heads go up long before anybody runs.
  const wary = !scared && m.speed > 3 && d < sp.shy * 1.6 + 26;
  const away = h.guard ? Math.hypot(h.home.x - a.x, h.home.z - a.z) : 0;
  const barks = h.guard !== undefined && !scared && !h.asleep && m.speed > 3 && d < 30;
  const calm = !scared && !wary && !ball;
  if (wary && h.act === 'sentry' && !h.warned) {
    // The first one who sees the car tells the whole town.
    h.warned = true;
    m.cry(ALARM[a.kind] ?? 'whistle', a);
  }
  let wanted = 0;
  let goal = a.heading;
  const cross = scared || ball ? null : crossing(a, h, m);
  if (cross !== null) [wanted, goal] = [h.crossing!.pace, cross];
  else if (barks || away > 2.5) {
    // Beside the car as far as the garden goes, and then home again, having won.
    const { road } = world.terrain;
    const s = m.s + 5;
    const u = h.guard! * (road.at(road.halfWidth, s) + 2.5);
    const [x, z] = barks ? [road.at(road.x, s) + Math.cos(road.at(road.heading, s)) * u - a.x, road.at(road.z, s) - Math.sin(road.at(road.heading, s)) * u - a.z] : [h.home.x - a.x, h.home.z - a.z];
    const far = Math.hypot(x, z);
    if (barks) m.cry('dog', a, 0.95);
    if (h.lying < 0.35 && far > 1.2 && !(barks && away > 24)) [wanted, goal] = [barks ? Math.min(sp.run, far * 1.3) : 1.7, Math.atan2(x, z)];
  }
  else if (ball) wanted = 0;
  else if (scared && h.lying < 0.35) {
    // Those with short legs find out how fast they can be.
    wanted = threatened ? Math.max(sp.run, 3.2) : sp.run;
    goal = threatened && Math.abs(aside) < 3.4 ? Math.atan2(m.dz * Math.sign(aside || 1), -m.dx * Math.sign(aside || 1)) : a.out + Math.sin(a.mood) * 0.35;
    if (h.den) {
      const [hx, hz] = [h.den.x - a.x, h.den.z - a.z];
      if (Math.hypot(hx, hz) < 0.35) {
        // Down it goes.
        wanted = 0;
        h.sunk += dt * 2.6;
        if (h.sunk > 0.7) a.gone = true;
      } else goal = Math.atan2(hx, hz);
    }
  } else if (h.lead && !h.lead.gone) {
    const { lead } = h;
    const [left, back] = h.playful && lead.pace < 0.3 && calm ? [Math.sin(time * 0.9 + a.mood) * 2.1, Math.cos(time * 0.9 + a.mood) * 1.9 - 0.4] : [h.left ?? 0, h.back ?? 1];
    const [sin, cos] = [Math.sin(lead.heading), Math.cos(lead.heading)];
    const [tx, tz] = [lead.x + cos * left - sin * back - a.x, lead.z - sin * left - cos * back - a.z];
    const far = Math.hypot(tx, tz);
    if (far > 0.35) {
      wanted = Math.min(sp.run * 0.8, far * 1.1 + lead.pace * 0.6);
      goal = Math.atan2(tx, tz);
    } else goal = lead.pace > 0.2 ? lead.heading : a.heading;
  } else if (!scared && h.lying < 0.1 && !h.asleep && h.act !== 'drink' && h.act !== 'dance' && h.act !== 'sit') {
    // Some steps, a long stop, some steps again; a walker walks more than it stops.
    const rhythm = Math.sin(time * (h.act === 'roam' ? 0.24 : 0.19) + a.mood * 3);
    const share = h.act === 'roam' ? -0.25 : h.act === 'stalk' ? 0.86 : h.act === 'graze' ? 0.7 : 2;
    if (rhythm > share && (calm || h.act === 'roam')) {
      wanted = h.act === 'roam' ? Math.min(1.25, sp.run * 0.16 + 0.25) : 0.35;
      const [hx, hz] = [h.home.x - a.x, h.home.z - a.z];
      goal = Math.hypot(hx, hz) > (h.act === 'roam' ? 11 : 4) ? Math.atan2(hx, hz) : a.heading + Math.sin(time * 0.31 + a.mood * 5) * 0.9;
    }
  }
  if (wanted > 0.05) {
    h.check = (h.check ?? 0) - dt;
    if (h.check <= 0) {
      h.check = 0.15;
      h.veer = around(a, goal, wanted, sp, m, scared || cross !== null || (h.lead?.habit?.crossing?.state === 'go' && !scared));
    }
    if (h.veer === undefined) wanted = 0;
    else goal += h.veer;
  }
  const quick = scared ? 7 : wanted > 1.5 ? 4 : 1.8;
  if (wanted > 0.05) a.heading += clamp(turned(goal - a.heading), -quick * dt, quick * dt);
  a.pace += (wanted - a.pace) * Math.min(1, dt * (scared ? 6 : 3));
  if (a.pace > 0.04 && walled(a, m)) a.pace = 0;
  if (a.pace > 0.04) {
    a.x += Math.sin(a.heading) * a.pace * dt;
    a.z += Math.cos(a.heading) * a.pace * dt;
    // From a stone one jumps down, a hill one climbs.
    a.y = Math.max(world.height(a.x, a.z), a.y - 5 * dt);
    a.gait += dt * (a.pace > 2 ? 9 + a.pace * 0.5 : 3 + a.pace * 2.4);
  }
  if (h.act === 'dance' && calm) a.heading += dt * 0.9 * Math.sin(time * 0.35 + a.mood);
  dodge(a, car);

  const down = sp.head?.down ?? 0;
  const mood = Math.sin(time * 0.33 + a.mood * 5);
  let bow = scared ? -0.12 : 0;
  let look = 0;
  if (ball) bow = 1.5;
  else if (h.howl) bow = -1.15;
  else if (h.asleep && !scared) [bow, look] = wary ? [0.1, 0] : sp.hips.length === 2 ? [0.45, 2.9] : [down * 0.42, 0];
  else if (wary) look = clamp(turned(Math.atan2(car.position.x - a.x, car.position.z - a.z) - a.heading), -1.1, 1.1);
  else if (calm) {
    if (h.act === 'graze' || h.act === 'race') {
      bow = mood > -0.45 ? down * (1 + 0.05 * Math.sin(time * 5 + a.mood)) : 0;
      // In winter the food lies under the snow, and a big head is a good shovel.
      if (a.kind === 'bison' && m.winter > 0.5 && bow > 0) look = Math.sin(time * 2.6 + a.mood) * 0.55;
    } else if (h.act === 'drink') bow = mood > -0.6 ? down * (1.06 + 0.02 * Math.sin(time * 3 + a.mood)) : -0.05;
    else if (h.act === 'dance') bow = -0.35 + 0.1 * Math.sin(time * 9 + a.mood);
    else if (h.act === 'bask' && a.kind === 'lizard') bow = -0.25 * Math.max(0, Math.sin(time * 4 + a.mood)) * (Math.sin(time * 0.4 + a.mood) > 0.5 ? 1 : 0);
    else if (h.act === 'rest' && h.lying > 0.8) bow = a.mood > 4 ? 0.55 : 0;
    else if (h.act === 'roam') bow = a.pace > 0.3 ? 0.12 : mood > -0.2 ? down : 0;
    else if (h.act === 'stalk') {
      // Motionless, and then too quick to be seen.
      const strike = (time * 0.13 + a.mood) % 1;
      bow = strike > 0.94 ? down * Math.sin(((strike - 0.94) / 0.06) * Math.PI) : 0.14;
    }
    // To cool down it lies there with an open mouth.
    if (a.kind === 'crocodile' && a.mood > 3.5) bow = -0.55;
    if (h.act === 'rest' && h.lying > 0.8 && a.mood > 4) look = 0.8;
    else if (bow < 0.2) look = Math.sin(time * 0.5 + a.mood * 2) * 0.7;
  }
  // On a fence it stays even when a car is loud, as long as it does not come for it.
  h.sit += clamp((h.act === 'sit' && !scared && !barks && away < 2.5 ? 1 : 0) - h.sit, -4 * dt, 2 * dt);
  settle(h, dt, bow, look, ball ? 0.8 : h.act === 'rest' && !scared && !barks && away < 2.5 ? 1 : 0, h.act === 'sentry' && !scared && a.pace < 0.2 && (wary || Math.sin(time * 0.2 + a.mood * 4) > -0.5) ? 1 : h.playful && calm && a.pace < 0.5 && Math.sin(time * 0.7 + a.mood * 3) > 0.6 ? 0.75 : 0);
}

/** Which way to go to get over the road now; null while it waits, or when it has no such plans. */
function crossing(a: Animal, h: Habit, m: Moment): number | null {
  const c = h.crossing;
  if (!c || !h.to) return null;
  const gap = c.s - m.s;
  if (c.state === 'wait' && m.speed > 3 && gap > 22 + m.speed * 2.4 && gap < 70 + m.speed * 5.5) c.state = 'go';
  if (c.state === 'wait') return null;
  if ((h.late ?? 0) > 0) {
    h.late! -= m.dt;
    return null;
  }
  const [x, z] = [h.to.x - a.x, h.to.z - a.z];
  if (Math.hypot(x, z) < 1.2) {
    // Over there life goes on.
    h.home = { x: h.to.x, z: h.to.z };
    h.to = undefined;
    a.out += Math.PI;
    return null;
  }
  // Still at the edge, and the car is close: after you.
  if (gap > -4 && gap < 14 + m.speed * 1.5 && m.speed > 2) {
    m.world.locate(a.x, a.z, g);
    if (g.d > g.halfWidth + 0.5) return null;
  }
  return Math.atan2(x, z);
}

export function settle(h: Habit, dt: number, bow: number, look: number, lying: number, rear: number) {
  h.bow += (bow - h.bow) * Math.min(1, dt * 4.5);
  h.look += (look - h.look) * Math.min(1, dt * 4);
  h.lying += clamp(lying - h.lying, -2.6 * dt, 0.8 * dt);
  h.rear += clamp(rear - h.rear, -4 * dt, 3 * dt);
}

/**
 * How much to turn so as not to run into anything: trees, houses, water, a gorge, the road when there is no need to cross it.
 * undefined = there is no way, better stand still.
 */
function around(a: Animal, goal: number, pace: number, sp: Species, m: Moment, scared: boolean): number | undefined {
  const { world } = m;
  const { city, crossings, canyon } = world.terrain;
  const s = world.routeAt(a.z);
  const reach = 1.2 + pace * 0.35 + a.size * 0.8;
  for (const turn of [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2]) {
    const [x, z] = [a.x + Math.sin(goal + turn) * reach, a.z + Math.cos(goal + turn) * reach];
    if (city.taken(x, z, s, 0.6) || (crossings?.gorgeAt(x, z, s, 2) && !crossings.gorgeAt(a.x, a.z, s, -8))) continue;
    world.locate(x, z, g);
    if (g.water > g.y + 0.12 && !world.frozen(z)) continue;
    // Back over the road only when the car is in the way anyway.
    if (!scared && g.d < g.halfWidth + 1.4) continue;
    if (g.d < 60 && canyon.barren(x, z, g.s, g.d)) continue;
    if (Math.abs(g.y - a.y) > reach * 1.1 + 0.5) continue;
    if (inTheWay(world, x, z, sp.hips[0][0] + 0.25)) continue;
    return turn;
  }
  return undefined;
}

/** The last word: whatever its legs want, nobody goes through a wall or over the edge of a gorge. */
function walled(a: Animal, { world }: Moment): boolean {
  const { city, crossings } = world.terrain;
  const s = world.routeAt(a.z);
  const [x, z] = [a.x + Math.sin(a.heading) * 0.5, a.z + Math.cos(a.heading) * 0.5];
  return (city.share(s) > 0 && city.taken(x, z, s, 0.25)) || (crossings !== null && crossings.gorgeAt(x, z, s, 0) !== null && crossings.gorgeAt(a.x, a.z, s, -1) === null);
}

/** Does a trunk, a stone or a wall stand here? */
export function inTheWay(world: World, x: number, z: number, room: number): boolean {
  for (const p of world.tileProps(Math.floor(x / TILE), Math.floor(z / TILE))) if (p.type === 'solid' && Math.abs(p.x - x) < room + p.radius && Math.abs(p.z - z) < room + p.radius) return true;
  const stretch = Math.floor(world.terrain.road.indexAtZ(z) / STRETCH);
  for (const k of [stretch - 1, stretch, stretch + 1]) if (k >= 0) for (const p of world.stretchProps(k)) if (p.type !== 'soft' && Math.abs(p.x - x) < room + p.radius && Math.abs(p.z - z) < room + p.radius) return true;
  return false;
}

/** Last resort: nobody ever stands inside the car. */
export function dodge(a: Animal, car: Car) {
  const [px, pz] = [a.x - car.position.x, a.z - car.position.z];
  if (Math.abs(px) > 5 || Math.abs(pz) > 5) return;
  const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
  const ahead = px * sin + pz * cos;
  const aside = px * cos - pz * sin;
  if (Math.abs(ahead) > 3.3 || Math.abs(aside) > 1.85) return;
  const out = (aside < 0 ? -1.85 : 1.85) - aside;
  a.x += cos * out;
  a.z -= sin * out;
}

function fly(a: Animal, h: Habit, { dt, world }: Moment) {
  h.up += dt;
  h.vy += (1.7 - h.vy) * dt * 0.5;
  a.x += h.vx * dt;
  a.y = Math.max(a.y + h.vy * dt, world.height(a.x, a.z) + 0.5);
  a.z += h.vz * dt;
  a.pace = 0;
  settle(h, dt, 0.25, 0, 0, 0);
  // Long gone: by then it is further away than one can see.
  if (h.up > 45) a.gone = true;
}

/** Storks have nothing to fear up there. Now and then one throws its head back and rattles. */
function perch(a: Animal, h: Habit, { dt, time, cry }: Moment) {
  const t = (time * 0.05 + a.mood) % 1;
  const greets = t > 0.86 && !h.asleep;
  if (greets && !h.warned) cry('clatter', a);
  h.warned = greets;
  settle(h, dt, greets ? -1.5 + 0.12 * Math.sin(time * 32) : t < 0.25 ? 1.0 : 0.05, greets ? 0 : h.asleep ? 2.7 : Math.sin(time * 0.4 + a.mood) * 0.9, a.mood > 5 || h.asleep ? 1 : 0, 0);
}

/** Up, down and around a trunk in short dashes; from a car always to its far side. */
function climb(a: Animal, h: Habit, { dt, time, car }: Moment) {
  const t = h.trunk!;
  t.wait -= dt;
  if (a.fear > 0) {
    t.goalAround = Math.atan2(t.x - car.position.x, t.z - car.position.z);
    t.goalUp = t.high;
  } else if (t.wait < 0) {
    const roll = Math.sin(time * 12.9898 + a.mood * 78.233) * 43758.5453;
    const dice = roll - Math.floor(roll);
    t.wait = (0.8 + dice * 2.6) / (a.kind === 'squirrel' ? 1 : 0.3);
    t.goalUp = lerp(t.low, t.high, (dice * 7) % 1);
    t.goalAround = t.around + ((dice * 13) % 1) * 2.4 - 1.2;
  }
  const quick = a.kind === 'squirrel' ? 1 : 0.35;
  const up = clamp(t.goalUp - t.up, -2.4 * quick * dt, 2.4 * quick * dt);
  const side = clamp(turned(t.goalAround - t.around), -7 * quick * dt, 7 * quick * dt);
  t.up += up;
  t.around += side;
  if (Math.abs(up) > 1e-4) a.heading = Math.sign(up);
  a.pace = (Math.abs(up) + Math.abs(side) * t.r) / dt;
  if (a.pace > 0.1) a.gait += dt * 22;
  a.x = t.x + Math.sin(t.around) * t.r;
  a.z = t.z + Math.cos(t.around) * t.r;
  a.y = t.y + t.up;
  // Head up it bends to the bark with its ears to the sky, head down it looks out at the world.
  settle(h, dt, a.heading >= 0 ? 1.2 : -0.95, a.pace > 0.1 ? 0 : Math.sin(time * 1.3 + a.mood) * 0.8, 0, 0);
}

/** Along the shore in a line. Ducks take off when it gets loud, swans and those with children only swim away. */
function swim(a: Animal, h: Habit, sp: Species, m: Moment) {
  const c = h.cruise!;
  const { dt, time } = m;
  if (a.fear > 0 && sp.wing && !h.lead && !a.tame && a.mood > 5.5 && a.kind !== 'swan') {
    const away = Math.atan2(c.lake.x - m.car.position.x, c.lake.z - m.car.position.z) + Math.sin(a.mood * 7) * 0.5;
    h.up = 0.01;
    m.cry('quack', a);
    [h.vx, h.vy, h.vz] = [Math.sin(away) * 9, 3.6, Math.cos(away) * 9];
    a.heading = away;
    return;
  }
  if (a.kind === 'beaver' && a.fear > 0) {
    // One slap with the tail, and it is under water.
    if (!h.warned) m.cry('slap', a);
    h.warned = true;
    h.sunk += dt * 1.6;
    if (h.sunk > 0.8) a.gone = true;
  }
  if (c.moved !== time && !(h.asleep && a.fear <= 0)) {
    c.moved = time;
    c.angle += (c.speed * (a.fear > 0 ? 3 : 1) * dt) / (c.lake.radius * c.share);
    if (a.fear > 0) c.share = Math.max(0.35, c.share - dt * 0.03);
    // Near the road they turn back: over there it is nicer.
  }
  const way = Math.sign(c.speed);
  const angle = c.angle - (way * (h.back ?? 0)) / (c.lake.radius * c.share);
  const r = shoreRadius(c.lake, angle) * (c.share + 0.03 * Math.sin(time * 0.17 + a.mood)) + (h.left ?? 0);
  const [x, z] = [c.lake.x + Math.sin(angle) * r, c.lake.z + Math.cos(angle) * r];
  const goal = angle + (way * Math.PI) / 2;
  a.heading += clamp(turned(goal - a.heading), -2 * dt, 2 * dt);
  [a.x, a.z] = [x, z];
  a.y = c.lake.level - (sp.draught ?? sp.hips[0][1] * 0.94) * a.size + 0.015 * Math.sin(time * 1.6 + a.mood);
  a.pace = 0;
  // Heads under water, tails to the sky.
  const t = (time * 0.07 + a.mood) % 1;
  const sleeps = h.asleep && a.fear <= 0;
  const feeds = a.fear <= 0 && t > 0.72 && !sleeps && a.kind !== 'beaver';
  // Asleep: the head lies on the back.
  settle(h, dt, feeds ? (sp.head?.down ?? 0) : sleeps ? 0.45 : 0, sleeps ? 2.9 : feeds ? 0 : Math.sin(time * 0.6 + a.mood * 3) * 0.6, 0, feeds && (a.kind === 'duck' || a.kind === 'drake') && a.size > 0.7 ? -0.75 : 0);
}

/** Beside the car as long as there is room. Returns true while it runs. */
function race(a: Animal, h: Habit, m: Moment): boolean {
  const r = h.race!;
  const { road } = m.world.terrain;
  if (r.moved !== m.time) {
    r.moved = m.time;
    if (r.state === 'wait' && m.speed > 6 && m.s > r.s - 75 && m.s < r.s + 10) {
      r.state = 'run';
      r.v = 3;
    }
    if (r.state === 'run') {
      // A little ahead, where one can see them.
      const want = clamp(m.speed + (m.s + 17 - r.s) * 0.4, 0, 18.5);
      r.v += clamp(want - r.v, -6 * m.dt, 6.5 * m.dt);
      r.s += r.v * m.dt;
      if (r.s > r.end || m.s > r.s + 90) r.state = 'over';
    }
  }
  if (r.state !== 'run') {
    if (r.state === 'over') {
      // They have had enough and turn off into the open.
      h.act = 'graze';
      a.fear = 2.6 + (a.mood % 1.5);
      const i = m.world.routeAt(a.z);
      a.out = road.at(road.heading, i) + r.side * 0.9;
      h.home = { x: a.x + Math.sin(a.out) * 30, z: a.z + Math.cos(a.out) * 30 };
    }
    return false;
  }
  const s = Math.max(0, r.s - (h.back ?? 0) + Math.sin(m.time * 0.5 + a.mood) * 1.2);
  const heading = road.at(road.heading, s);
  h.check = (h.check ?? 0) - m.dt;
  if (h.check <= 0) {
    h.check = 0.12;
    h.veer = 0;
    // Around trees in good time: whoever has one ahead moves over.
    for (const far of [5, 10, 15]) {
      const q = road.at(road.heading, s + far);
      const u = r.side * (road.at(road.halfWidth, s + far) + (h.left ?? 10) + (h.over ?? 0));
      const [x, z] = [road.at(road.x, s + far) + Math.cos(q) * u, road.at(road.z, s + far) - Math.sin(q) * u];
      if (!inTheWay(m.world, x, z, 1.1)) continue;
      h.veer = a.mood % 1 > 0.5 || (h.left ?? 10) + (h.over ?? 0) < 6.5 ? 1 : -1;
      break;
    }
  }
  const over = h.over ?? 0;
  h.over = over + (h.veer ? h.veer * 4.5 * m.dt : -over * m.dt * 0.4);
  const u = r.side * (road.at(road.halfWidth, s) + (h.left ?? 10) + (h.over ?? 0));
  const [x, z] = [road.at(road.x, s) + Math.cos(heading) * u, road.at(road.z, s) - Math.sin(heading) * u];
  const [mx, mz] = [x - a.x, z - a.z];
  const step = Math.hypot(mx, mz);
  // From where it grazed it first has to find its place.
  const most = Math.max(4, r.v * 1.35 + 2) * m.dt;
  const k = step > most ? most / step : 1;
  a.x += mx * k;
  a.z += mz * k;
  a.y = m.world.height(a.x, a.z);
  if (step > 0.01) a.heading += clamp(turned(Math.atan2(mx, mz) - a.heading), -5 * m.dt, 5 * m.dt);
  a.pace = Math.min((step * k) / m.dt, 16);
  a.gait += m.dt * (8 + a.pace * 0.45);
  a.stretch = Math.max(a.stretch, Math.floor(s / ROAD_STEP / STRETCH));
  // The first one is loud enough for all of them.
  if (r.v > 6 && (h.back ?? 0) < 3) m.cry('hooves', a, clamp(r.v / 14, 0.4, 1));
  // Neck stretched forward.
  settle(h, m.dt, 0.3, 0, 0, 0);
  return true;
}

/** Those far away grow out of the haze instead of appearing. */
export const grown = (d: number) => smoothstep(300, 262, d);
