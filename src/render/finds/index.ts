import type { PropKind } from '../../world/props';
import type { LiveDesign } from '../life/living';
import type { Part } from '../propShapes';
import * as faraway from './faraway';
import * as homelands from './homelands';
import * as old from './old';
import * as playground from './playground';
import * as prides from './prides';
import * as tales from './tales';

export { festoonParts, findSign, tunnelParts } from './common';

const FILES = [old, homelands, faraway, playground, tales, prides];

/** What never moves of every find. */
export const findParts = (): Part[] => FILES.flatMap((f) => f.parts());

/** What moves or shines, of finds and of what villages are proud of. */
export const LIVE: Partial<Record<PropKind, LiveDesign>> = Object.assign({}, ...FILES.map((f) => f.live));
