// Ultra-tight, grounded, dry dark comedy (max 6-9 words per line).

export const GUARD_SUSPICIOUS_BARKS: string[] = [
  'Hey—night shift? Stop moving.',
  'Step into the light. Where is your lanyard?',
  'Who is behind the hedge? Show yourself.',
  'Curfew started at eight. Move along.',
  'Not filing paperwork over a raccoon.',
  'Hold it. You are not maintenance.',
];

export const GUARD_ALERT_BARKS: string[] = [
  "Someone's inside the fence. Calling it in.",
  'Contact! Lock the inner gate now!',
  'Smart one in the yard! Eyes up!',
  'Dispatch—breach at the perimeter. Send backup!',
  'Drop the clipboard! Grab the shotgun!',
  'Movement by the office! Sweep the doors!',
];

export const GUARD_LURE_BARKS: string[] = [
  'Heard gravel by the fence. Checking.',
  'Loose bin lid? Taking a quick look.',
  'Something moved down the alley. Standby.',
  'Stay on channel two. Checking the shed.',
];

export const DALE_VANCE_BARKS: {
  intro: string;
  alerted: string;
  escaping: string;
  returnFinale: string;
} = {
  intro: 'Keep off the lawn. HOA policy.',
  alerted: 'Lock the gate! Move my truck!',
  escaping: 'Filing a variance! Hold the fence!',
  returnFinale: 'Steel plates this time. Try me.',
};

export const MARA_KESS_BARKS: {
  radioIntro: string;
  alerted: string;
  finale: string;
} = {
  radioIntro: 'One smart one runs them. Lock breakers.',
  alerted: 'Visual on coordinator. Rotate patrols now.',
  finale: 'Hold Civic HQ. Keep the lights on.',
};

export const ALPHA_DEBRIEF_LINES: Record<'S' | 'A' | 'B' | 'C', string[]> = {
  S: [
    'Clean sweep. Barely lost anyone.',
    'Textbook raid. Zero wasted bodies.',
    'Quiet, tidy, ours. Good shift.',
  ],
  A: [
    'Solid takeover. Minor drywall damage.',
    'Mostly on schedule. New management installed.',
    'Efficient enough. Good haul inside.',
  ],
  B: [
    'Messy middle, solid finish. Classic shift.',
    'Got the yard. Brute broke extra furniture.',
    'Not quiet, still ours. Moving on.',
  ],
  C: [
    'Technically a win. Expensive staffing bill.',
    'Rough night. We survived their ammo.',
    'Took the compound. Keep losses lower.',
  ],
};

export const SOLO_DEBRIEF_LINE = 'Zero horde, zero upkeep. Delegation is overrated.';

export const RETREAT_DEBRIEF_LINES: string[] = [
  'Pulling back. Better odds next run.',
  'Tactical exit. Regroup at the garage.',
  'Calling it early. Save the roster.',
];

export const DEFEAT_DEBRIEF_LINES: string[] = [
  'Woke up back in the garage.',
  'Partial immunity has limits. Scout first.',
  'Too much lead. Check the floodlights.',
];

export function pickRandom<T>(arr: T[]): T {
  if (arr.length === 0) {
    throw new Error('pickRandom called with an empty array');
  }
  return arr[Math.floor(Math.random() * arr.length)];
}
