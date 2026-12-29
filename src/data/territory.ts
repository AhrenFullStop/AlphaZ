import type { OutpostModifierId, RadiantEventKind, StrongholdRecord } from '../types';

export interface TerritoryDominoSpec {
  sourceLevelId: string;
  label: string;
  shortEffect: string;
  color: string;
  /** Target level names affected */
  affectsLabel: string;
}

export const TERRITORY_DOMINOES: TerritoryDominoSpec[] = [
  {
    sourceLevelId: 'r1_s1_oakridge',
    label: 'Rebel Lookout',
    shortEffect: '+20% Recon Reveal',
    color: '#4ade80',
    affectsLabel: 'All Outposts',
  },
  {
    sourceLevelId: 'r1_s2_strip_mall',
    label: 'Supply Hijack',
    shortEffect: '+1 Ammo • -20% Armor',
    color: '#38bdf8',
    affectsLabel: 'Sector 1 & 2',
  },
  {
    sourceLevelId: 'r1_s3_pinecrest_hoa',
    label: 'Comms Jammer',
    shortEffect: '+3s Radio Call Delay',
    color: '#facc15',
    affectsLabel: 'Comms Officers',
  },
  {
    sourceLevelId: 'r2_s4_substation',
    label: 'Grid Tap',
    shortEffect: 'Towers Start Dimmed',
    color: '#a78bfa',
    affectsLabel: 'Freight & Civic HQ',
  },
  {
    sourceLevelId: 'r2_s5_freight_yard',
    label: 'Roadblock',
    shortEffect: 'No Truck Backup',
    color: '#f97316',
    affectsLabel: 'Civic HQ',
  },
];

export interface ActiveTerritoryBuffs {
  extraFogReveal: boolean;
  bonusAmmo: number;
  heavyHpMult: number;
  officerRadioDelaySec: number;
  towersDimmed: boolean;
  trucksBlockedAtHq: boolean;
  activeSpecs: TerritoryDominoSpec[];
}

export function getActiveTerritoryBuffs(
  records: Record<string, StrongholdRecord>
): ActiveTerritoryBuffs {
  const cleared = (id: string) => Boolean(records[id]?.cleared);
  const activeSpecs = TERRITORY_DOMINOES.filter((d) => cleared(d.sourceLevelId));
  return {
    extraFogReveal: cleared('r1_s1_oakridge'),
    bonusAmmo: cleared('r1_s2_strip_mall') ? 1 : 0,
    heavyHpMult: cleared('r1_s2_strip_mall') ? 0.8 : 1.0,
    officerRadioDelaySec: cleared('r1_s3_pinecrest_hoa') ? 3.0 : 0,
    towersDimmed: cleared('r2_s4_substation'),
    trucksBlockedAtHq: cleared('r2_s5_freight_yard'),
    activeSpecs,
  };
}

export interface OutpostModifierSpec {
  id: OutpostModifierId;
  label: string;
  shortDesc: string;
  rewardMult: number;
}

export const OUTPOST_MODIFIERS: OutpostModifierSpec[] = [
  {
    id: 'one_life',
    label: 'ONE LIFE',
    shortDesc: 'No regen • +40% payout',
    rewardMult: 0.4,
  },
  {
    id: 'total_blackout',
    label: 'BLACKOUT',
    shortDesc: 'All lamps off • +25% payout',
    rewardMult: 0.25,
  },
  {
    id: 'ironman_no_alarm',
    label: 'ZERO ALARM',
    shortDesc: 'Alarm = defeat • +50% payout',
    rewardMult: 0.5,
  },
];

export interface RadiantEventSpec {
  kind: RadiantEventKind;
  title: string;
  shortTag: string;
  bonusSupplies: number;
  bonusMutagen: number;
  spawnsRaiders: boolean;
}

export const RADIANT_EVENTS: Record<RadiantEventKind, RadiantEventSpec> = {
  downed_chopper: {
    kind: 'downed_chopper',
    title: 'Downed Supply Chopper',
    shortTag: 'CHOPPER DROP',
    bonusSupplies: 35,
    bonusMutagen: 15,
    spawnsRaiders: true,
  },
  specimen_convoy: {
    kind: 'specimen_convoy',
    title: 'High-Value Convoy',
    shortTag: 'CONVOY',
    bonusSupplies: 30,
    bonusMutagen: 20,
    spawnsRaiders: false,
  },
  bio_hunters: {
    kind: 'bio_hunters',
    title: 'Scavenger Bio-Hunters',
    shortTag: '3-WAY FIGHT',
    bonusSupplies: 25,
    bonusMutagen: 25,
    spawnsRaiders: true,
  },
};

export const RADIANT_EVENT_POOL: RadiantEventKind[] = [
  'specimen_convoy',
  'downed_chopper',
  'bio_hunters',
];

export interface LoreLogSpec {
  id: string;
  levelId: string;
  title: string;
  author: string;
  body: string;
  mutagenReward: number;
}

export const LORE_LOGS: LoreLogSpec[] = [
  {
    id: 'log_block_b',
    levelId: 'r0_escape_pen',
    title: 'Subject 00 Intake Clipboard',
    author: 'Dr. Elena Mercer',
    body: 'Pulse near zero, frontal cortex intact. Halcyon suppressed pain receptors instead of scrambling memory. Keep Cole away from Kess.',
    mutagenReward: 8,
  },
  {
    id: 'log_oakridge',
    levelId: 'r1_s1_oakridge',
    title: 'Highway 9 Checkpoint Log',
    author: 'Sgt. Miller',
    body: 'Fog rolls off the pine ridge at 0500. Half the squad sleeps in the shed while the tower sniper stares at shadows.',
    mutagenReward: 10,
  },
  {
    id: 'log_strip_mall',
    levelId: 'r1_s2_strip_mall',
    title: 'Millbrook Armory Manifest',
    author: 'Q-Master Ruiz',
    body: 'Moved the suppressed .22 crates behind Dry Cleaners. If someone opens that feral cage during rain, we lose the lot.',
    mutagenReward: 12,
  },
  {
    id: 'log_pinecrest',
    levelId: 'r1_s3_pinecrest_hoa',
    title: 'Form 12-B: Requisition Denial',
    author: 'Capt. Dale Vance',
    body: 'Denied backup spotlight request. Also, stop calling the specimen "Mercer"—he still owes me three rifle slips.',
    mutagenReward: 14,
  },
  {
    id: 'log_substation',
    levelId: 'r2_s4_substation',
    title: 'Grid Load Transfer Note',
    author: 'Tech Ramos',
    body: 'Both Substation 4 breakers feed the backup lines at Freight Yard and Civic HQ. Cut them here and the valley goes dark.',
    mutagenReward: 16,
  },
  {
    id: 'log_freight',
    levelId: 'r2_s5_freight_yard',
    title: 'Convoy Dispatch Sheet',
    author: 'Maj. Mara Kess',
    body: 'Reserve guntrucks deploy from Rail Bay 3 whenever Civic alarms trip. Seal the yard and HQ is completely cut off.',
    mutagenReward: 18,
  },
  {
    id: 'log_civic_hq',
    levelId: 'r2_s6_civic_hq',
    title: 'Project Halcyon Synthesis',
    author: 'Dr. Elena Mercer',
    body: 'The cure works if we keep the specimen strains contained—or we can amplify them and let the valley burn clean.',
    mutagenReward: 25,
  },
  {
    id: 'log_gas_station',
    levelId: 'hunt_gas_station',
    title: 'Scavenger Radio Transcript',
    author: 'Unknown Raider',
    body: 'Neither military nor dead gets the fuel drums. Shoot the slick if either side pushes past the pumps.',
    mutagenReward: 10,
  },
];

export function getLoreLogById(id: string): LoreLogSpec | undefined {
  return LORE_LOGS.find((l) => l.id === id);
}
