import { RARE } from './climate';
import type { LandName } from './lands';

/** Places off the road that go into the album. The first ten are the old ones: their order in every road must not change. */
export const FINDS = [
  'oldBus', 'stones', 'beacon', 'biplane', 'treeHouse', 'piano', 'giant', 'door', 'oldTrain', 'chair',
  'legHut', 'circles', 'floater', 'meteor', 'goldCart', 'whale', 'temple', 'paintings', 'submarine', 'sodaMachine', 'termiteCastle', 'phoneBox', 'chess', 'robot', 'driveIn', 'carousel',
  'satellite', 'clock', 'scarecrow', 'dragonEgg', 'sword', 'shipBottle', 'bathtub', 'television',
] as const;
export type FindKind = (typeof FINDS)[number];

/** These stand only in their own country. All the others are general and take turns. */
export const NATIVE: Partial<Record<FindKind, LandName>> = {
  legHut: 'forest', circles: 'steppe', floater: 'lakes', meteor: 'taiga', goldCart: 'red', whale: 'desert', temple: 'jungle', paintings: 'canyon', submarine: 'sea', sodaMachine: 'city', termiteCastle: 'savanna',
};

/** Radius of the level place a find stands on, metres. */
export const PAD_USUAL = 6.5;
export const PAD: Partial<Record<FindKind, number>> = {
  circles: 15, floater: 9, meteor: 10, goldCart: 8, whale: 11, temple: 10, paintings: 4.5, submarine: 9, sodaMachine: 3.5, driveIn: 10, chess: 8, carousel: 8, shipBottle: 7.5,
};

/**
 * Finds that need a free view from the road: half width of what is kept clear of trees and tall things along the path, and
 * from how many metres back along the road one sees it. The driver looks at it askew, so the path alone is not enough.
 */
export const PATH_CLEAR: Partial<Record<FindKind, [wide: number, back: number]>> = { temple: [6, 36], sodaMachine: [6, 20] };

/** Rise of the level place away from the road, metres per metre: flattened grass shows itself only from above. */
export const TILT: Partial<Record<FindKind, number>> = { circles: 0.23 };

/** So far around the middle nothing grows or lies: flattened grass, water, scorched and trampled earth. */
export const MOWN: Partial<Record<FindKind, number>> = { legHut: 8.5, circles: 13.2, floater: 7.6, meteor: 5.6 };

/** The pattern of the circles, in the coordinates of the find (+z = towards the road): radius of the field, rings and little circles (angle, distance, radius). */
export const FIELD = 13;
export const RINGS: [r: number, half: number][] = [[5.4, 1.25], [10.2, 0.95]];
export const MOONS: [a: number, r: number, size: number][] = [[Math.PI, 10.2, 2.7], [Math.PI / 3, 10.2, 2.25], [-Math.PI / 3, 10.2, 2.25], [Math.PI * 0.67, 9.2, 1.25], [-Math.PI * 0.67, 9.2, 1.25]];

/** Below zero where the grass lies flat. */
export function flattened(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let d = r - 2.9;
  for (const [at, half] of RINGS) d = Math.min(d, Math.abs(r - at) - half);
  for (const [a, far, size] of MOONS) {
    const [mx, mz] = [Math.sin(a) * far, Math.cos(a) * far];
    d = Math.min(d, Math.hypot(x - mx, z - mz) - size);
    // A straight lane from the great ring to each of them.
    const along = Math.min(1, Math.max(RINGS[0][0] / far, (x * mx + z * mz) / (far * far)));
    d = Math.min(d, Math.hypot(x - mx * along, z - mz * along) - 0.5);
  }
  // The way in from the road.
  return Math.min(d, Math.hypot(x, z - Math.min(FIELD + 1, Math.max(RINGS[0][0], z))) - 0.95);
}

/** Metres between two finds, on average as rare as everything in the album. */
export const FIND_GAP: [number, number] = [1000 * RARE, 2100 * RARE];

/** What one can run into at a find: left, forward (towards the road), radius, height. */
export const FIND_BODY: Record<FindKind, [number, number, number, number][]> = {
  oldBus: [[-2.9, 0, 1.3, 3], [-1, 0, 1.3, 3], [1, 0, 1.3, 3], [2.9, 0, 1.3, 3]],
  stones: Array.from({ length: 9 }, (_, i) => [Math.sin(i * 0.698) * 4.8, Math.cos(i * 0.698) * 4.8, 0.6, 3]),
  beacon: [[0, 0, 2, 13]],
  biplane: [[0, 0, 1.1, 2.4], [0, 2, 0.8, 2.4], [0, -2.4, 0.7, 2]],
  treeHouse: [[0, 0, 0.9, 8]],
  piano: [[0, 0, 1.1, 1.5]],
  giant: [[-1.8, 0, 1.7, 3], [0.6, 0, 1.9, 3], [2.8, 0, 1.2, 2]],
  door: [[-0.75, 0, 0.2, 2.6], [0.75, 0, 0.2, 2.6]],
  oldTrain: [[-3.2, 0, 1.3, 3], [-1, 0, 1.3, 3], [1.2, 0, 1.3, 3], [3.4, 0, 1.2, 3]],
  chair: [[-1.6, 1.6, 0.4, 7], [1.6, 1.6, 0.4, 7], [-1.6, -1.6, 0.4, 7], [1.6, -1.6, 0.4, 7]],
  // Under the house, the mortar and the chopping block.
  legHut: [[0, 0, 1.9, 5], [3.7, 2.3, 0.7, 1.3], [-3.8, 2.6, 0.45, 0.6]],
  circles: [],
  floater: [[0, 0, 1.9, 6]],
  meteor: [[-0.6, 0, 1.5, 2], [0.7, 0, 1.4, 2]],
  // The boulder, the trestle and the stop block.
  goldCart: [[-2.4, -4.2, 1.5, 3], [0, -4.4, 2.2, 5], [2.4, -4.2, 1.5, 3], [0, -1.2, 0.8, 1.2], [0, 0.5, 0.8, 1.2], [0, 2.3, 0.8, 1.6], [0, 4, 0.8, 1.6]],
  // Only the feet of the ribs, and one pair is missing: one may drive right through. Then the skull and the tail.
  whale: [
    ...[[-4.6, 3.3], [-0.4, 5], [1.8, 5.1], [3.9, 4.4]].flatMap(([x, h]): [number, number, number, number][] => [[x - 0.4, (1.9 + h * 0.24) * 0.84, 0.28, 2], [x - 0.4, -(1.9 + h * 0.24) * 0.84, 0.28, 2]]),
    [6.2, 0, 1.2, 2.3], [8.2, -0.3, 0.9, 1.5], [10, -0.5, 0.7, 1.2], [-7.6, 0.6, 0.6, 1],
  ],
  temple: [[-3.6, -1.9, 1.3, 6], [3.6, -1.9, 1.3, 6], [-1.3, -2.1, 1.5, 6], [1.3, -2.1, 1.5, 6], [-2.95, 1.5, 0.45, 1.3], [2.95, 1.5, 0.45, 1.3]],
  paintings: [[-3.6, -3.4, 1, 5], [-1.8, -3.4, 1, 5], [0, -3.4, 1, 5], [1.8, -3.4, 1, 5], [3.6, -3.4, 1, 5], [-4.7, -2.9, 0.8, 2], [4.7, -2.9, 0.8, 2]],
  submarine: [[-6.6, 0, 0.6, 2], [-4.4, 0, 1.6, 2], [-1.6, 0, 1.6, 4], [1.3, 0, 1.6, 4], [4.2, 0, 1.5, 2]],
  sodaMachine: [[0, 0, 0.75, 2.5], [-2.05, 0.1, 0.65, 1], [1.5, -0.05, 0.3, 0.7], [-1.02, -0.62, 0.1, 2.6], [1.02, -0.62, 0.1, 2.6]],
  termiteCastle: [[0, -0.3, 2.3, 7], [-2.3, 0.95, 0.5, 2], [2.3, 0.9, 0.5, 2]],
  phoneBox: [[0, 0, 0.72, 3], [-1.85, -0.3, 0.15, 4.5]],
  // The men that never move, and those who fell off the board.
  chess: [...[[3, 4.2], [-0.6, 4.2], [-4.2, 3], [-3, 3], [3, 3], [0.6, 0.6], [3, -4.2], [1.8, -3], [3, -3], [0.6, -0.6]].map(([x, z]): [number, number, number, number] => [x, z, 0.5, 2.2]), [6, -0.9, 0.8, 1], [-5.9, -1.2, 0.6, 1]],
  robot: [[0, -1.85, 1.2, 4], [0, -0.3, 1.1, 4], [-0.95, 1.8, 0.55, 1], [0.95, 1.8, 0.55, 1.2]],
  driveIn: [[-4.75, -7.3, 0.35, 7], [-1.6, -7.3, 0.35, 7], [1.6, -7.3, 0.35, 7], [4.75, -7.3, 0.35, 7], [6.5, -2.2, 1.5, 1.8], [-6.2, 3.4, 0.9, 2.6]],
  carousel: [[0, 0, 3.3, 5]],
  satellite: [[0, 0, 1.1, 2.4], [2.75, -0.45, 0.6, 3.6]],
  clock: [[0, 0, 1.05, 7]],
  scarecrow: [[0, 0, 0.4, 3]],
  dragonEgg: [[0, 0, 1.3, 2.4]],
  sword: [[0, 0, 1.55, 2.1]],
  shipBottle: [[-3, 0, 1.6, 3], [0, 0, 1.6, 3], [3, 0, 1.6, 3]],
  bathtub: [[-0.8, 0, 1.08, 1.35], [0.8, 0, 1.08, 1.35]],
  television: [[-1.15, 0, 1.12, 1.5], [1.15, 0, 1.12, 1.5]],
};
