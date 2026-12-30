import { Color } from 'three';
import { hashInts, lerp, mulberry32 } from '../../core/rng';
import { STRETCH, type Prop, type PropKind } from '../../world/props';

import { settlementAt, type Plan } from '../../world/settlement';
import { newSample } from '../../world/terrain';
import type { Animal } from './animals';
import { inTheWay } from './habits';
import { season4, settler, type Settling } from './settler';
import type { SpeciesName } from './species';

const GOSLING = new Color(1, 0.86, 0.42);
/** Houses somebody lives in. */
const HOMES = new Set<PropKind>(['izba', 'house', 'cottage', 'dacha', 'farmhouse', 'stilt', 'chalet', 'barrack', 'saloon', 'adobe', 'domed', 'hut', 'rondavel', 'shop', 'module']);
/** Who is kept in each kind of place: chances for a dog, for hens and for a cat at every house, and for geese on the road. */
const KEPT: Record<Plan, [dog: number, hens: number, cat: number, geese: number]> = {
  street: [0.35, 0.5, 0.3, 0.6], dachas: [0.16, 0.2, 0.3, 0.2], fair: [0.2, 0.25, 0.3, 0.35], farm: [0.8, 1, 0.6, 0.9], harbour: [0.2, 0.18, 0.5, 0.75], lumber: [0.4, 0.15, 0.25, 0.1], resort: [0.6, 0, 0.35, 0],
  mine: [0.25, 0.25, 0.25, 0], kasbah: [0.08, 0.18, 0.45, 0], huts: [0.25, 0.45, 0.1, 0], kraal: [0.25, 0.4, 0, 0], station: [0.55, 0, 0, 0],
};

/** Hens, geese, dogs and cats: a village is not only houses. Only in a free drive. */
export function settleYards(o: Settling) {
  const { world, k } = o;
  const { terrain } = world;
  const { road, land } = terrain;
  if (land.plot(k, 1) !== 'village' && land.plot(k, -1) !== 'village') return;
  const t = season4(o);
  const { winter, night, season } = t;
  const young = season === 'spring' || season === 'summer';
  const { push, ground, family, open, crosses } = settler(o, t, 851);
  const rng = mulberry32(hashInts(world.seed, 850, k));
  const { plan } = settlementAt(terrain, k, STRETCH);
  const [dogs, hens, cats, geese] = KEPT[plan];
  const g = newSample();
  const props = world.stretchProps(k);
  const fences = props.filter((p) => p.kind === 'picket' || p.kind === 'fence');
  /** A fence is four metres long: is this point on it, or so near that somebody would stick in it? */
  const across = (f: Prop, x: number, z: number) => {
    const [dx, dz, sin, cos] = [x - f.x, z - f.z, Math.sin(f.turn), Math.cos(f.turn)];
    return Math.abs(dx * cos - dz * sin) < 0.75 && Math.abs(dx * sin + dz * cos) < 2.5;
  };
  /** A place beside a thing: metres to its left and in front of it. Null where something else stands, or on the road. */
  const beside = (p: Prop, left: number, ahead: number, room = 0.35) => {
    const [sin, cos] = [Math.sin(p.turn), Math.cos(p.turn)];
    const at = { x: p.x + cos * left + sin * ahead, z: p.z - sin * left + cos * ahead };
    world.locate(at.x, at.z, g);
    if (g.d < g.halfWidth + 1.6 || g.water > g.y - 0.1 || inTheWay(world, at.x, at.z, room) || fences.some((f) => across(f, at.x, at.z))) return null;
    return { ...at, out: road.at(road.heading, g.s) + (Math.sign(g.u) * Math.PI) / 2 };
  };
  let [flocks, sitting] = [0, 0];
  for (const p of props) {
    if (p.kind === 'picket' && !t.rain && sitting < 3 && rng() < cats * (winter ? 0.05 : 0.09)) {
      // On the fence, looking at who comes.
      const along = (rng() - 0.5) * 3;
      const at = { x: p.x + Math.sin(p.turn) * along, z: p.z + Math.cos(p.turn) * along };
      world.locate(at.x, at.z, g);
      const toRoad = road.at(road.heading, g.s) - (Math.sign(g.u) * Math.PI) / 2;
      sitting++;
      push('cat', rng() < 0.7 ? 'sit' : 'rest', at, toRoad + Math.PI, rng, { high: true, y: p.y + 0.9, heading: toRoad + (rng() - 0.5) * 0.8, tame: true, size: lerp(1.1, 1.3, rng()) });
      continue;
    }
    if (!HOMES.has(p.kind)) continue;
    const [bark, cluck, purr, way, many] = [rng(), rng(), rng(), rng() < 0.5 ? 1 : -1, rng()];
    if (bark < dogs) {
      const at = beside(p, way * (p.radius * 0.45 + 0.6), p.radius + 0.9);
      const kind: SpeciesName = plan === 'station' || ((plan === 'lumber' || plan === 'resort') && many < 0.6) ? 'husky' : 'dog';
      const hound = at && push(kind, night || many < 0.45 ? 'rest' : many < 0.8 ? 'sit' : 'roam', at, at.out, rng, { heading: at.out + Math.PI + (rng() - 0.5), tame: true, size: lerp(0.9, 1.15, rng()), guard: many < 0.75 && plan !== 'station' ? (Math.sign(g.u) || 1) : undefined, asleep: night && many < 0.5 });
      if (hound && young && plan !== 'station' && many > 0.3 && many < 0.62) for (let n = 0; n < 2 + Math.floor(rng() * 3); n++) {
        const pup = beside(p, way * (p.radius * 0.45 + 0.6) + (n - 1) * 0.6, p.radius + 2 + (n % 2) * 0.5);
        if (pup) push('dog', 'graze', pup, pup.out, rng, { size: lerp(0.4, 0.68, t.age), tame: true, playful: true, lead: hound, left: 0.6, back: -0.8 });
      }
      // On the ice there are never enough of them for one sledge.
      if (at && plan === 'station') for (let n = 0; n < 2 + Math.floor(many * 3); n++) {
        const more = beside(p, way * (p.radius * 0.45 - 1.1 - n * 1.3), p.radius + 1.2 + (n % 2) * 0.8);
        if (more) push('husky', n % 2 ? 'sit' : 'rest', more, more.out, rng, { heading: more.out + Math.PI + (rng() - 0.5) * 2, tame: true, size: lerp(0.9, 1.1, rng()) });
      }
    }
    // Hens go to bed with the sun, and in the frost they stay inside.
    if (cluck < hens && !night && !winter && !t.rain && flocks < 5) {
      const yard = beside(p, -way * (1 + many * 2.4), p.radius + 2 + many * 1.6, 0.8);
      if (yard) {
        flocks++;
        const flock = 3 + Math.floor(many * 4);
        for (let n = 0; n < flock; n++) {
          const at = { x: yard.x + (rng() - 0.5) * 3.6, z: yard.z + (rng() - 0.5) * 3.6 };
          if (inTheWay(world, at.x, at.z, 0.25) || fences.some((f) => across(f, at.x, at.z)) || world.locate(at.x, at.z, g).d < g.halfWidth + 1.2) continue;
          const bird: Animal = push(n === 0 && many > 0.35 ? 'rooster' : 'hen', 'graze', at, yard.out, rng, { size: lerp(1.05, 1.25, rng()) });
          if (n === 1 && young) for (let c = 1; c < 4 + Math.floor(many * 4); c++) push('chick', 'graze', { x: at.x - c * 0.16, z: at.z - (c % 2) * 0.2 }, yard.out, rng, { lead: bird, back: 0.25 + c * 0.17, left: (c % 2 ? 1 : -1) * 0.16, size: season === 'spring' ? 1.15 : 1.6, playful: c > 3 });
        }
      }
    }
    if (purr < cats * 0.4 && many > 0.3) {
      const at = beside(p, -way * (p.radius * 0.5 + 1), p.radius + 0.8);
      const cat = at && push('cat', night ? 'roam' : rng() < 0.5 ? 'sit' : 'rest', at, at.out, rng, { heading: at.out + Math.PI + (rng() - 0.5) * 2, tame: true, size: lerp(1.05, 1.25, rng()) });
      if (cat && young && !night && many > 0.6) family(cat, 'cat', 2 + Math.floor(rng() * 3), lerp(0.42, 0.75, t.age), 0.4, { playful: true, tame: true });
    }
  }
  if (rng() < geese && !night && !winter) {
    const [i, side] = [k * STRETCH + 10 + Math.floor(rng() * (STRETCH - 20)), rng() < 0.5 ? 1 : -1];
    const goes = open(i, road.halfWidth[i] + 3, side);
    // In a line along the road, as geese do.
    const gander = ground('whitegoose', 'roam', i, side, 2, { tame: true, size: 1.12, heading: road.heading[i] + (rng() < 0.5 ? 0 : Math.PI) }, 1.2);
    family(gander, 'whitegoose', 3 + Math.floor(rng() * 4), 1, 0.75, { tame: true });
    // Goslings go last, and in the evening they are counted.
    if (young) family(gander, 'whitegoose', 3 + Math.floor(rng() * 4), lerp(0.42, 0.8, t.age), 0.42, { tame: true, coat: GOSLING }, 4.6);
    if (goes) crosses([gander], i, side, 1.1, 0);
  }
}

