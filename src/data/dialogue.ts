// Grounded, dry, deadpan dark comedy dialogue (Shaun of the Dead / Hot Fuzz tone).
// Humor comes from mundane human denial, petty bureaucracy, and Alpha Z's exhausted professionalism.

export const GUARD_SUSPICIOUS_BARKS: string[] = [
  "Hey—night shift? You're supposed to be wearing the reflective lanyard.",
  "Hold it. If that's Greg from maintenance, you're twenty minutes late.",
  "Who's out by the dumpsters? Don't make me walk over there in these boots.",
  "Excuse me, sir, the cul-de-sac is closed past eight. We put up a laminated sign.",
  "Did someone leave the side gate ajar again? I specifically put that in the memo.",
  "Alright, step into the beam. I'm not filling out another incident form over a raccoon.",
  "Hey. Stop crouching behind the hedge. I can see your jacket.",
];

export const GUARD_ALERT_BARKS: string[] = [
  "Yeah, dispatch—we've got one inside the perimeter. No, it's moving way too sensibly.",
  "Contact! That is definitely not Dave from accounting!",
  "Perimeter breach! Lock the inner gate and wake up the reserve shift!",
  "We've got an infected in the yard—and it's wearing a parka like it pays rent!",
  "All stations, eyes up! Something just cut across the west lane!",
  "Dispatch, confirm—there's a smart one out here. Tell the tower to sweep the fences!",
  "Drop the clipboard and grab the shotgun, we have company!",
];

export const GUARD_LURE_BARKS: string[] = [
  "What was that—sounded like gravel off the gutter. Checking it now.",
  "If another teenager is chucking pebbles over the fence, I'm calling the committee.",
  "Hold on, I hear something down the alley. Probably just a loose bin lid.",
  "Christ, what is that noise? Sounds like the boiler pipe screaming again.",
  "Going to take a quick look by the fence line. Stay on channel two.",
  "That's either a stray dog or somebody's car alarm dying. Give me thirty seconds.",
];

export const DALE_VANCE_BARKS: {
  intro: string;
  alerted: string;
  escaping: string;
  returnFinale: string;
} = {
  intro:
    "Attention unauthorized pedestrians: Pinecrest Estates is a deed-restricted safe zone. Failure to vacate the cul-de-sac will result in a fifty-dollar fine and immediate warning fire.",
  alerted:
    "I knew it! Nobody respects the perimeter schedule! Lock the main gate—and somebody move my truck before they scratch the paint!",
  escaping:
    "This is an absolute shambles! I am filing an emergency variance with Municipal HQ—hold them at the fence while I reverse!",
  returnFinale:
    "You ruined my hedge line and voided my warranty, pal. Lieutenant Kess gave me steel plating and a floodlight rack—let's see your committee get through this.",
};

export const MARA_KESS_BARKS: {
  radioIntro: string;
  alerted: string;
  finale: string;
} = {
  radioIntro:
    "All county checkpoints, this is Lieutenant Kess. Stop calling it a rabid pack—we are dealing with one organized subject coordinating dead weight. Read the after-action notes and lock your generators.",
  alerted:
    "Confirmed visual on the coordinator. Rotate to backup patrol patterns immediately—do not bunch up in the alleys.",
  finale:
    "Civic HQ, tighten the inner courtyard. He's been dismantling our grid all week, and I'm not losing the last working coffee machine in the county to a former logistics manager.",
};

export const ALPHA_DEBRIEF_LINES: Record<'S' | 'A' | 'B' | 'C', string[]> = {
  S: [
    "Clean entry, zero drama, and nobody tried to eat a traffic cone. Almost feels like a functioning department.",
    "Textbook execution. Frankly, my old warehouse crew never hit a deadline this cleanly.",
    "Not a wasted body in the lot. I'd hand out bonuses if they understood currency.",
  ],
  A: [
    "Solid result. Minor collateral embarrassment, major territorial gain.",
    "Mostly according to plan, give or take one Shambler getting personally offended by a recycling bin.",
    "Efficient enough. The neighborhood watch can file their complaints with the new management.",
  ],
  B: [
    "Messy in the middle, acceptable at the finish. Story of every shift I've ever supervised.",
    "We got the compound, though I'll be scraping drywall off the Brute until Thursday.",
    "Not pretty, not quiet, still ours. Could have used fewer heroic detours.",
  ],
  C: [
    "Technically a victory, in the same way surviving a fender-bender is arriving on time.",
    "The paperwork on those losses would take all night if anyone here could read.",
    "We took the yard, mostly by exhausting their ammunition budget. Let's not make it a habit.",
  ],
};

export const SOLO_DEBRIEF_LINE =
  "Zero undead deployed, zero upkeep wasted, zero idiots wandering into floodlights. Honestly, delegation is overrated.";

export const RETREAT_DEBRIEF_LINES: string[] = [
  "Tactical withdrawal. Better to regroup at the garage than let the committee frame my parka.",
  "Not ideal. We pull back, lick the shrapnel out, and try again when they aren't aiming at the door.",
  "Calling it early. Even an undead workforce deserves a mildly better survival rate than that.",
];

export const DEFEAT_DEBRIEF_LINES: string[] = [
  "Woke up back in the storm drain with three new holes in my coat. Partial immunity has limits.",
  "Well, that's what happens when you underestimate suburban retirees with surplus hardware.",
  "Regenerated in the garage. Next time we scout the floodlights before walking into them.",
];

export function pickRandom<T>(arr: T[]): T {
  if (arr.length === 0) {
    throw new Error('pickRandom called with an empty array');
  }
  return arr[Math.floor(Math.random() * arr.length)];
}
