import { lerp } from '../../core/rng';
import { CRAG } from '../../world/dens';
import { STRETCH } from '../../world/props';
import { ROAD_STEP } from '../../world/road';
import { newSample } from '../../world/terrain';
import { inTheWay, type Race } from './habits';
import { season4, settler, type Settling } from './settler';

/**
 * The rare ones who came last: an eagle on its rock in a canyon, jerboas in the steppe at night, a roadrunner and an
 * armadillo among red rocks and cacti, raccoons at the bins of an empty town. Each throws its own dice.
 */
export function settleNewcomers(o: Settling) {
  const { world, k } = o;
  const { terrain } = world;
  const { road, lands } = terrain;
  const first = k * STRETCH;
  const middle = (first + STRETCH / 2) * ROAD_STEP;
  const t = season4(o);
  const { night, winter, rain } = t;
  const g = newSample();
  const land = lands.at(middle);
  const open = terrain.sea.share(middle) < 0.1 && terrain.canyon.share(middle) < 0.2 && terrain.city.share(middle) < 0.2;
  const village = terrain.land.plot(k, 1) === 'village' || terrain.land.plot(k, -1) === 'village';
  const spot = (rng: () => number) => first + 8 + Math.floor(rng() * (STRETCH - 16));
  const sideways = (i: number, side: number) => road.heading[i] + (side * Math.PI) / 2;

  if (terrain.canyon.share(middle) === 1) {
    const { rng, push } = settler(o, t, 862);
    for (const p of world.stretchProps(k)) {
      if (p.kind !== 'crag') continue;
      const at = world.locate(p.x, p.z, g);
      const toRoad = Math.atan2(road.at(road.x, at.s) - p.x, road.at(road.z, at.s) - p.z);
      // Half sideways to the road: that shows the beak and the whole back.
      const a = push('eagle', 'lookout', p, toRoad + Math.PI, rng, { y: p.y - 0.06 + CRAG * p.scale, heading: toRoad + (rng() < 0.5 ? 0.8 : -0.8), size: lerp(1.5, 1.65, rng()), tame: true, asleep: night });
      a.mood = rng() * 10;
    }
  }

  if (terrain.city.share(middle) === 1 && !winter) {
    const { rng, push } = settler(o, t, 864);
    for (const p of world.stretchProps(k)) {
      if (p.kind !== 'bin') continue;
      const [roll, size] = [rng(), rng()];
      const at = world.locate(p.x, p.z, g);
      const out = sideways(Math.round(at.s / ROAD_STEP), Math.sign(at.u));
      // Behind the bin, seen from the road: its eyes come up over the rim.
      const behind = { x: p.x + Math.sin(out) * 0.45, z: p.z + Math.cos(out) * 0.45 };
      if (night ? roll < (rain ? 0.35 : 0.8) : roll < 0.07) {
        if (terrain.city.taken(behind.x, behind.z, at.s, 0.3)) continue;
        if (night) push('raccoon', 'rummage', behind, out, rng, { heading: out + Math.PI, size: lerp(1.2, 1.32, size) });
        // By day, seldom: asleep in the shade of its bin.
        else push('raccoon', 'rest', { x: p.x + Math.sin(out) * 0.75, z: p.z + Math.cos(out) * 0.75 }, out, rng, { heading: out + 1.6, size: lerp(1.2, 1.32, size), asleep: true });
      }
    }
  }

  if (k < 3 || !open || village) return;
  const free = (plot: string) => plot === 'wild' || plot === 'meadow';

  if (land === 'steppe' && night && !winter && !t.late && !rain) {
    const { rng, ground } = settler(o, t, 865);
    const [roll, at, side, many] = [rng(), spot(rng), rng() < 0.5 ? 1 : -1, rng()];
    if (roll < 0.6) for (let n = 0; n < 2 + Math.floor(many * 2); n++) ground('jerboa', 'hop', at + n * 3, n % 2 ? -side : side, 1 + rng() * 2.5, { size: lerp(1.8, 2.05, rng()) }, 0.8);
  }

  const cacti = land === 'desert' && lands.look(middle).desert === 'cacti';
  if (land !== 'red' && !cacti) return;
  const cold = winter || world.climate.seasonAt(middle) === 'winter';

  if (!night && !cold && !rain) {
    const { rng, push } = settler(o, t, 866);
    const [roll, at, side] = [rng(), spot(rng), rng() < 0.5 ? 1 : -1];
    // As far as the roadside stays clear; near sharp bends or water there is no race.
    let end = at;
    road.ensureLength((at + 130) * ROAD_STEP);
    for (; end < at + 110; end += 3) {
      const across = side * (road.halfWidth[end] + 2.3);
      const [x, z] = [road.x[end] + Math.cos(road.heading[end]) * across, road.z[end] - Math.sin(road.heading[end]) * across];
      world.locate(x, z, g);
      const plot = terrain.land.plot(Math.floor(end / STRETCH), side);
      if (plot === 'village' || plot === 'pasture' || Math.abs(road.curvature[end]) > 1 / 50 || g.water > g.y - 0.3 || g.d < g.halfWidth + 0.8 || terrain.crossings?.busy(end * ROAD_STEP, end * ROAD_STEP + 6) || inTheWay(world, x, z, 0.3)) break;
    }
    const place = o.place(at, side * (road.halfWidth[at] + 2.3), 0.8);
    if (roll < 0.4 && end > at + 36 && place.ok) {
      const race: Race = { side, s: at * ROAD_STEP, end: end * ROAD_STEP, v: 0, state: 'wait', moved: -1 };
      push('roadrunner', 'dash', place, sideways(at, side), rng, { race, heading: road.heading[at] + side * 1.5, size: lerp(1.7, 1.85, rng()) });
    }
  }

  // In winter it sleeps under the ground.
  if (!cold) {
    const { rng, ground } = settler(o, t, 867);
    const [roll, at, side, u] = [rng(), spot(rng), rng() < 0.5 ? 1 : -1, rng()];
    if (roll < 0.22 && free(terrain.land.plot(k, side))) ground('armadillo', 'forage', at, side, 1.6 + u * 3.5, { size: lerp(1.6, 1.8, u) }, 1.2);
  }
}
