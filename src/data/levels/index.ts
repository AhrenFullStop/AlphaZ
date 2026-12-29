import type { LevelDef } from '../../types';
import { ESCAPE_LEVEL } from './escape';
import { SECTOR1_LEVELS } from './sector1';
import { SECTOR2_LEVELS } from './sector2';
import { STRAGGLER_HUNTS } from './hunts';

export { ESCAPE_LEVEL } from './escape';
export { SECTOR1_LEVELS } from './sector1';
export { SECTOR2_LEVELS } from './sector2';
export { STRAGGLER_HUNTS } from './hunts';
export { buildRoomWalls } from './roomBuilder';

export const CAMPAIGN_LEVELS: LevelDef[] = [
  ESCAPE_LEVEL,
  ...SECTOR1_LEVELS,
  ...SECTOR2_LEVELS,
];

export const ALL_LEVELS: LevelDef[] = [...CAMPAIGN_LEVELS, ...STRAGGLER_HUNTS];

export function getLevelById(id: string): LevelDef | undefined {
  return ALL_LEVELS.find((lvl) => lvl.id === id);
}
