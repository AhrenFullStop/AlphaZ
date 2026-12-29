// Declarative tag-team & emergent outpost combo definitions (ALPHA Z 9.0+).

export type TagComboId = 'cage_chaos' | 'blackout_ambush' | 'wallbreach_flank' | 'bait_blast';

export interface TagComboSpec {
  id: TagComboId;
  title: string;
  defaultSubtitle: string;
  xp: number;
  color: string;
  cooldownSec: number;
}

export const TAG_COMBOS: Record<TagComboId, TagComboSpec> = {
  cage_chaos: {
    id: 'cage_chaos',
    title: 'CAGE CHAOS',
    defaultSubtitle: '+30 XP • FERAL AMBUSH',
    xp: 30,
    color: '#4ade80',
    cooldownSec: 6.0,
  },
  blackout_ambush: {
    id: 'blackout_ambush',
    title: 'BLACKOUT AMBUSH',
    defaultSubtitle: '+30 XP • DARKNESS TAKEDOWN',
    xp: 30,
    color: '#38bdf8',
    cooldownSec: 6.0,
  },
  wallbreach_flank: {
    id: 'wallbreach_flank',
    title: 'WALLBREACH FLANK',
    defaultSubtitle: '+30 XP • BREACH & BITE',
    xp: 30,
    color: '#f97316',
    cooldownSec: 6.0,
  },
  bait_blast: {
    id: 'bait_blast',
    title: 'BAIT & BLAST',
    defaultSubtitle: '+25 XP • LURED INTO TRAP',
    xp: 25,
    color: '#facc15',
    cooldownSec: 6.0,
  },
};
