# ALPHA Z — Game Design Document (GDD)

> **Status:** Living Draft — Section-by-Section Review  
> **Target Release:** Compact High-Polish Indie Gem (2–3 Hours, Friends-Only Mobile Web PWA)  
> **Engine & Hosting:** TypeScript + Three.js (WebGL2/WebGPU) Static PWA — \$0 Hosting

---

## 1. High Concept, Fantasy & Core Pillars

### 1.1 Elevator Pitch
**Alpha Z** is a darkly comedic, **First-Person** stealth-heist and horde-tactics game where **you are the zombie**. Thanks to a freak mutation of partial immunity, you kept your intellect, sarcasm, and superhuman healing—while every other infected human became a shambling, brain-dead liability. Sneak through moonlit human strongholds in true First-Person (with infected claws, suppressed `.22` pistol, trench shotgun, and C4 clacker) to map their defenses, pull up into a paused **Top-Down Heist Blueprint** to choreograph synchronized multi-class breaches, and drop back into the chaos to trigger **Go-Codes**, improvise in slow-motion, and bite your way to total human takeover.

*Think **Hitman + Door Kickers** meets **Stubbs the Zombie + Shaun of the Dead**, built to feel like a console indie gem in the palm of your hand.*

### 1.2 Core Player Fantasy
- **The Evil Mastermind in the Trenches:** You aren't a passive menu commander—you are physically peeking over fences, dodging flashlight beams, sabotaging floodlights, and lunging out of bushes to turn a straggler into fresh cannon fodder.
- **Herding Lovable Idiots:** Your zombies are expendable, easily distracted, and wildly specialized. Winning feels like pulling off an *Ocean's Eleven* heist with a crew that has a combined IQ of 14.
- **Outsmarting Humans Who Push Back:** Humans aren't static target dummies. If they spot you scouting, they panic and reshuffle; if you abuse one zombie class, future strongholds adapt; if a named Human Commander escapes, they come back with a grudge and counter-gear.

### 1.3 The Four Design Pillars
1. **Scout Smart (or Pay the Price)**  
   Every stronghold is a readable puzzle-box. Physically scouting in 3rd-person reveals guards, patrol loops, power boxes, weak walls, and vents on your blueprint. You *can* attack blind and gung-ho—but you'll walk straight into unseen floodlights, shotguns, and locked gates.
2. **The Horde Is a Precision Tool — With an Upkeep Cost**  
   Zombies aren't an undifferentiated blob, and "bigger" isn't automatically better. Each of the 5 classes solves a distinct tactical problem (soaking fire, pulling aggro, smashing barriers, unlocking gates, or redirecting patrols). **Some strongholds can be solved completely solo** by a skilled Alpha Z—while biting humans during raids swells your army. Because a larger horde consumes more **Supplies / Upkeep** between missions, you constantly balance running a lean, high-skill operation against fielding a heavy multi-class swarm.
3. **Choreographed Heist → Chaotic Improvisation**  
   Inspired by **Option B (Heist Choreographer)**: planning is crisp, paused, and strategic; execution is visceral, real-time 3rd-person action with on-demand slow-mo tactical pause when chaos erupts.
4. **Humans Learn**  
   Three interlocking adaptation layers (mission-local scouting alerts, campaign-wide counter-tactics, and recurring Nemesis Commanders) guarantee no single cheese strategy works twice and fuel the game's dark comedy.

### 1.4 Tone & Dialogue Voice Rule
- **Grounded, dry, deadpan dark comedy** (*Shaun of the Dead*, *Hot Fuzz*, *What We Do in the Shadows*)—**never** random internet quips or slapstick cartoon jokes.
- Humor comes from contrast: mundane human denial, petty neighborhood/office bureaucracy during an apocalypse, and Alpha Z's exhausted professionalism while managing incompetent undead coworkers.

### 1.5 Target Experience & Constraints
| Dimension | Target |
| :--- | :--- |
| **Audience** | Creator + friends (single-player campaign; friends compare raid ranks, funny Nemesis stories, and clear times) |
| **Platform** | Mobile-first landscape PWA (iOS Safari / Android Chrome + desktop mouse/keyboard & gamepad support) |
| **Campaign Length** | 2–3 hours of zero-filler, handcrafted content (2 Regions, 6 Strongholds, 2 Recurring Nemesis Commanders) |
| **Visual Bar** | Top-tier stylized 3D indie console aesthetic (*Tunic / Firewatch / Dredge* clarity) with real-time dynamic PBR lighting at 60fps on phones |
| **Budget / Hosting** | \$0/month static hosting (GitHub Pages / Cloudflare Pages); zero App Store fees; built & playtested rapidly inside Antigravity |

---

## 2. Core Game Loop, Hub Flow, Split Camera & Mobile Controls

### 2.1 The Macro & Micro Game Loop

```mermaid
flowchart LR
    M["Main Menu<br/>Live 3D Lair Diorama"] --> H["The Lair (Hub)<br/>War Table • Mutagen Bench • Roster/Upkeep"]
    H -->|"Pick Stronghold + Squad (or Solo)"| B["1. 3rd-Person Scout<br/>Sneak, Tag Intel, Sabotage"]
    H -->|"Army Wiped? Rebuild"| S["Straggler Hunt<br/>Quick 60s Ambush to Recruit"]
    S --> H
    B -->|"Spotted! Humans Shuffle"| B
    B -->|"Pull Up Map"| C["2. Top-Down Blueprint<br/>Stage Classes, Draw Paths, Set Go-Codes A/B"]
    C -->|"Execute Heist"| D["3. 3rd-Person Raid<br/>Half-Crane Go-Codes, Bite/Shoot, Slow-Mo Re-Route"]
    D -->|"Compound Fallen / Retreat"| E["4. Collect & Upkeep<br/>Keep Turned Zombies, Pay Horde Upkeep, Humans Adapt"]
    E --> H
```

### 2.2 Front-End Flow: Main Menu, The Lair & Entering Strongholds

#### Main Menu (Live 3D Diorama)
- Launches straight into a moody, moonlit 3D view of **Alpha Z's Lair** (an abandoned suburban auto-garage / storm-drain hideout lit by a buzzing work lamp and streetlamp spill), with your actual current zombie roster awkwardly loitering in the background.
- Minimal floating UI: **`CONTINUE`**, **`NEW CAMPAIGN`**, **`RAID ARCHIVE`** (replay cleared strongholds for S-Ranks or Solo challenges), and **`SETTINGS`**.
- Pressing **`CONTINUE`** glides the camera seamlessly into the Lair—no sterile menu screens.

#### The Lair (Diegetic Hub & Upgrade Screen)
Between raids, you manage everything from three instant-tap tabs (no tedious walking around a hub on mobile) while the 3D camera pans smoothly between stations in your garage:
1. **War Table (World Map & Base Discovery):**
   - A physical regional road map pinned with polaroids, red string, and glowing markers.
   - **Strongholds:** Handcrafted human bases that unlock progressively as you conquer territories (each shows a dossier card: region flavor, scouted status, active human counter-tactics, and whether a Nemesis Commander is stationed there).
   - **Straggler Sightings (Optional Micro-Encounters):** Quick 60–90 second roadside/alleyway ambushes (lone scavengers, broken-down vans, lost patrols). Always available if your horde gets wiped and you need fresh bodies—or if you want low-risk supplies.
2. **Haven Creek Market (`MARKET` — Upgrades, C4 & Gear):**
   - Run by friendly shopkeeper **Mags** (with talking-head portrait), sharing the bench with **Evolve Zombies** (turn basic Normies into legless Crawlers or Brutes).
   - Buy **`+1 C4`** charges (`15 Supplies`), enhance Alpha Z partial-immunity traits (Quiet Stride, Rapid Clotting, Tactical Optics), and equip/unlock **Salvaged Firearms** (Suppressed Pistol, Trench Shotgun).
3. **Horde Roster & Upkeep Ledger (`HORDE`):**
   - Displays every zombie currently under your command across the **3 focused classes (Normie, legless Crawler, Brute)** and your **Upkeep Cost per Raid** (food/supplies required to keep a large horde fed).
   - Lets you **trim / dismiss excess units** if you want to run lean and hoard supplies for upgrades.

#### Entering a Stronghold
- Tap a Stronghold on the War Table → inspect the **Briefing Card** → choose your **Deployment Squad** (load specific zombies from your roster—or deliberately deploy **`SOLO (0 ZOMBIES)`** for a zero-upkeep stealth run) → tap **`GO`**.
- Cuts cleanly to nightfall at the stronghold's **Perimeter Tree Line** behind Alpha Z in 3rd-person. Any zombies you brought crouch silently in the dark behind you, waiting for your Blueprint plan.

### 2.3 Raid Phase-by-Phase Breakdown

#### Phase 1: 3rd-Person Stealth Scout *(Real-Time)*
- **Perspective:** Tight AAA spring-arm 3rd-person follow camera behind Alpha Z's right shoulder (with smooth wall-collision pull-in, gentle auto-follow, crouch/sprint/dive framing, and vertical rooftop pull-back).
- **Goal:** Physically circle and infiltrate the perimeter under cover of darkness before committing your horde (or while plotting a solo takedown).
- **Diegetic Intel Tagging:** Anything Alpha Z observes directly (or holds **`[SCAN]`** on) gets sketched onto the Top-Down Blueprint:
  - Guard patrol loops & weapon silhouettes (Flashlight Batons, Shotguns, Sniper Towers with crimson laser sights)
  - Structural weakpoints (Cracked Wood Walls for Brutes, Gate Latches/Vents for Crawlers)
  - Power infrastructure (Floodlight Generators & Alarms Alpha Z can silently sabotage)
- **Risk vs. Reward (Getting Caught Scouting):**
  - If a guard's flashlight cone fills your **Suspicion Meter**, they bark a tense, grounded callout (*"Hey—night shift? Stop moving. ...Yeah, dispatch, we've got one inside the fence."*) and alert the compound.
  - Alpha Z can sprint/vanish into shadow to survive (superhuman healing recovers graze damage), **but the base enters ALERT**: guards reshuffle patrols, padlocks go on exposed gates, and one entry point may be reinforced before your raid starts.
- **Blind Gung-Ho Option:** Players can skip scouting entirely and open **Blueprint → Execute** immediately, attacking blind into fog-of-war.

#### Phase 2: Top-Down Heist Blueprint *(Paused — Option B Core)*
- **Perspective:** Smooth camera crane-up from Alpha Z's shoulder directly into an overhead nocturnal blueprint view with de-overlapped clickable intel pins.
- **Fog of War:** Only areas Alpha Z physically observed in Phase 1 are illuminated and labeled; unscouted interiors remain dark sketched fog with question marks.
- **Choreographing the Breach:**
  1. **360° Perimeter Drops:** Drop any zombie class (Normie, legless Crawler, Brute) from **any outer edge** around the compound.
  2. **Target Scanned Intel Pins:** Tap a tagged pin (*Alarm, Gate, Weak Wall, Vent, Generator, Propane, Sniper, Armory*) to assign your selected squad to it.
  3. **Wire Go-Codes (`[GO-A]` & `[GO-B]`):** Tag each squad to trigger immediately on Raid Start, on **`[GO-A]`**, or on **`[GO-B]`**.
  4. **3-Second Ghost Preview (Optional):** Watch dotted ghosts trace your opening 3 seconds before committing.

#### Phase 3: 3rd-Person Raid & Tactical Improvisation *(Real-Time + Slow-Mo Pause)*
- **Perspective:** Camera swoops back down to Alpha Z's 3rd-person shoulder as you infiltrate inside (or lead the charge).
- **Dramatic Half-Crane Go-Code Trigger:**
  - Move freely as Alpha Z while tapping **`[GO-A]`** or **`[GO-B]`** at the exact dramatic moment.
  - **Camera Emphasis:** Triggering a Go-Code performs a snappy **1.2-second half-crane zoom-out toward the breach zone** (briefly slowing time around Alpha Z so you're never cheaply shot mid-cut), showing the Brute smash the wall or the Crawler pop the gate as your squad pours in, before smoothly zooming back onto Alpha Z's shoulder. *(Can be tapped to instant-skip for fast replays.)*
- **Mid-Raid Tactical Pause / Slow-Mo Re-Route:**
  - Tap **`[PAUSE]`** to freeze/slow time to **10%**, pull up the tactical overlay, and tap to re-route surviving squads before snapping back into 3rd-person.
- **Direct Alpha Z Combat: Infect-on-Capture Biting vs. FPS Scope Firearms:**
  - **Bite (Core from Mission 1):** Flank distracted humans and tap **`[BITE]`** for a snappy takedown that **heals Alpha Z** and **downs the human as visibly infected** (tracked in the HUD `+N` counter). Surviving infected humans **rise into your horde when the outpost is captured**—so crossfire bullets, propane tanks, and C4 blasts can kill downed recruits before capture!
  - **FPS Scope Auto-Fire (Suppressed Pistol / Trench Shotgun):** Toggle **`[AIM]`** to zoom over-the-shoulder with a clean scope reticle that tracks lock-on progress (`--az-lock`) and **auto-fires when locked on target** (auto-exiting scope at 0 ammo). Shooting gives safe range and utility, but killed humans do NOT convert into zombies.
- **Win, Post-Capture Free-Roam & Recovery Conditions:**
  - **Capture & Free-Roam (`captured` phase):** When the last defender/civilian falls, alarms silence, a **zoomed-out crane sweep** showcases your surviving infected rising into the horde (skippable on drag/move), unlooted armories & supply caches highlight in emerald, and **you freely roam and loot the captured outpost** (including rooftops & interiors) until tapping **`EXTRACT ▶`** (or pressing `Tab`/`M`).
  - **Horde Wiped (Persistent Consequence, Not Game Over):** It is completely possible to lose every single soldier during a botched raid. If Alpha Z escapes (or retreats to the perimeter), **you continue with 0 zombies**—attempt solo or **hunt straggling survivors** on the War Table to rebuild.
  - **Alpha Z Downed:** Instant choice to **Retry from Blueprint**, **Retry from Scout**, or **Regenerate at Lair** (keeping any surviving zombies and returning to the War Table).

#### Phase 4: Collect, Upkeep & World Reaction
- **Spoils vs. Upkeep:** Saved **once** on `EXTRACT ▶`. Every surviving infected recruit joins your persistent Horde Roster; captured strongholds and looted caches drop **Supplies & Mutagen**. Your total roster deducts its **Upkeep** from your Supplies—rewarding lean, smart squads (or solo ghost runs).
- **Raid Rank & World Ticker:** Awarded a grade (`S` through `C`, plus bonus badges like **`SOLO GHOST`** or **`LOOTED`**), a dry debrief line from Alpha Z, and a regional radio broadcast hinting at how humans are adapting for the next stronghold.

### 2.4 Mobile Landscape Control Scheme (Two-Thumb Ergonomics)
Designed specifically so phones never feel cramped, with **zero 4-finger claw grips** required:

| Input Area | 3rd-Person Scout | Top-Down Blueprint | 3rd-Person Raid |
| :--- | :--- | :--- | :--- |
| **Left Thumb** | Virtual Move Stick (light push = crouch-sneak, full push = jog; auto-crouch near cover) | 1-finger pan (pinch to zoom) | Virtual Move Stick + edge tap/double-flick for Dodge/Vault |
| **Right Screen Drag** | Smooth camera orbit (gentle auto-align behind Alpha Z while moving) | Draw squad breach path / tap nodes to assign `[A]` or `[B]` | Smooth camera orbit + soft aim assist toward nearest biteable or shootable target |
| **Right Thumb Primary** | **`[SCAN]`** (hold to tag patrol loops & power lines) | **`[EXECUTE HEIST]`** | **`[BITE]`** (silent stealth bite, mid-fight lunge, or sabotage) |
| **Right Thumb Secondary** | **`[SABOTAGE / LURE]`** (cut wire, toss pebble, vault fence) | Toggle `[GO-A]` / `[GO-B]` stamp | **`[GO-A]`** & **`[GO-B]`** triggers (after firing, morph into **`[RALLY]`** & **`[CHARGE]`**); plus **`[SHOOT / AIM]`** button once firearms unlock mid-campaign (with light slow-mo snap-aim on touch) |
| **Top-Right Corner** | **`[BLUEPRINT ⤢]`** (switch cleanly to Phase 2) | **`[BACK TO SCOUT]`** | **`[TACTICAL PAUSE ⤢]`** (freeze/slow-mo to re-route squads mid-raid) |

*Desktop / Gamepad Bonus:* Full WASD + Mouse + Right-Click (Aim/Shoot) + Spacebar (Tactical Pause) + `1`/`2` (Go-Codes A/B) support comes nearly for free in Three.js, making both phone play and Antigravity browser playtesting feel native.

---

## 3. The Horde (3 Focused Zombie Classes), Upkeep Economy & Alpha Z Kit

### 3.1 The 3 Zombie Classes ("Stupid, Expendable & Specialized")
Trimmed to 3 high-contrast, immediately readable classes so mobile tactics stay fast, clean, and legible without UI clutter:

| Class | Silhouette & Origin | Primary Role | Upkeep / Raid | Evolution Cost (from Normie) |
| :--- | :--- | :--- | :---: | :---: |
| **Normie** | Slouched suburban sweater & jeans, uneven shuffle | **Meat Shield & Swarm.** Soaks shotgun fire, pins guards, recruited live whenever Alpha Z bites a healthy human. | `1 Supply` | Base (recruited via Bite) |
| **Crawler** | **Legless** infected human (lost legs to blasts or severe raid trauma), dragging swiftly by both arms in dark coveralls | **Infiltrator & Gate Opener.** Zero-profile silhouette slips under chain-link gaps and vents unseen to unlatch gates, flank inside buildings, and ambush guards. *(Biting blast-injured humans converts them straight into legless Crawlers!)* | `2 Supplies` | `20 Mutagen` |
| **Brute** | Hulking industrial hi-vis orange vest, massive shoulders | **Wall Breaker & Heavy.** Shatters cracked wooden barricades, interior doors, and fortifications; absorbs heavy fire. | `3 Supplies` | `30 Mutagen` |

### 3.2 Expanded Strongholds & Explorable Building Interiors
Every stronghold spans a spacious tactical layout (`92×74m` to `114×88m`, hunts `56×46m`) framed by sodium streetlamps, concrete Jersey barriers, and **enterable buildings** (guardhouses, strip-mall backrooms, HOA clubhouses, power control rooms, freight warehouses) featuring **real opaque interior ceilings in First-Person** and **strict 3D roof-slab LOS occlusion** (so rooftop/watchtower guards can never see or shoot targets inside buildings). Roofs dissolve smoothly only when switching to Top-Down Blueprint or Tactical Pause.

### 3.2 Horde Upkeep & Solo Tradeoff Math
- **Upkeep Rule:** At the end of every raid, your persistent roster consumes Supplies equal to total roster Upkeep (capped cleanly so upkeep creates meaningful pressure without soft-locking—if Supplies hit `0`, unfed excess Shamblers wander off into the woods until Upkeep is covered, while evolved elites stay loyal).
- **Solo Viability:** Strongholds 1, 2, 4, and all Straggler Hunts contain clean **Solo Ghost paths** (power-box sabotage, vent/fence vaults, silent bites, and later suppressed pistol shots). Completing a stronghold with `0` deployed zombies awards the **`SOLO GHOST`** badge and `+25%` Supply bonus.
- **Trimming the Herd:** On the Lair Roster Ledger, you can **Dismiss** excess Shamblers before paying upkeep if you want to hoard Supplies for Alpha Z gear.

### 3.3 Alpha Z Kit, Partial-Immunity Upgrades & Mid-Campaign Firearms
Alpha Z starts as a fast, cunning stealth predator and evolves into a terrifying tactical operative:
- **Core Baseline:** Crouch-sneak, vault low cover, **`[SCAN]`** tagging, **`[LURE]`** pebble toss, **`[SABOTAGE]`** power generators, **`[BITE]`** takedown (heals `+35 HP` + converts target to Shambler, or **Legless Crawler** if blast-injured), and **Superhuman Regen** (slow passive heal out of combat/shadow).
- **Mutagen Bench Upgrades (Alpha Z):**
  1. *Quiet Stride* (faster crouch movement + 35% smaller noise radius)
  2. *Rapid Clotting* (faster passive shadow regen + higher max HP)
  3. *Tactical Optics* (wider `[SCAN]` cone + reveals power wires through walls)
  4. *Salvaged Firearms — Suppressed .22 Pistol* *(Unlocks after Stronghold 2)*: Silent ranged shot. Pops floodlights, detonates propane tanks, and drops isolated guards from cover—**but killed humans do NOT convert into zombies.**
  5. *Salvaged Firearms — Trench Shotgun* *(Unlocks after Stronghold 4)*: Loud, devastating close-range breach tool. Tears through armored Shotgunners and blast-cripples guards, instantly alerting the compound.

---

## 4. The "Humans Learn" System & Enemy Roster

### 4.1 Human Defender Archetypes
1. **Watch Guard (Flashlight + Baton/Sidearm):** Sweeps volumetric cones, investigates lures, calls in radio alerts if suspicious.
2. **Shotgunner (Armored Vest):** Guards chokepoints & inner courtyards; blasts Shambler packs back—needs flank, Brute soak, or Screamer pull.
3. **Watchtower Sniper / Spotlight Operator:** Sweeps wide high-intensity yellow floodlight beam; neutralized by sabotaging the tower's ground **Power Generator** or shooting out the bulb.
4. **Pyro / Demo Tech (Region 2):** Tosses flares & guards propane reserves—shooting their fuel tank injures nearby guards (prime legless Crawler conversion!).

### 4.2 The Three Layers of "Humans Learn"
1. **Layer 1 — Mission-Local Scouting Reactions:** Getting spotted during Phase 1 immediately switches the stronghold to **ALERT**: guards swap patrol routes, exposed gates get padlocked (forcing a Crawler or Brute instead of walking in), and a red `PATROLS SHUFFLED` stamp appears on your Blueprint.
2. **Layer 2 — Campaign-Wide Counter-Tactics:** The save state tracks how frequently you deploy each zombie class across completed strongholds:
   - *Overuse Brutes* → Later bases swap some wooden walls for steel plates + extra Shotgunners.
   - *Overuse Crawlers* → Later bases point floodlights directly over crawl vents.
   - *Overuse Screamers* → Later bases equip inner guards with noise-dampening headsets (shorter lure radius).
   - *Overuse Solo Stealth* → Later bases add overlapping patrol cones and extra floodlight generators.
3. **Layer 3 — Two Recurring Nemesis Commanders:**
   - **Dale Vance (Oakridge Neighborhood Watch Captain):** Over-prepared suburban bureaucrat obsessed with HOA bylaws and perimeter floodlights. First encountered in Stronghold 3; if he escapes (or gets routed), he returns in Stronghold 6 driving a fortified pickup rig with counter-gear tailored to your most-used class.
   - **Lt. Mara Kess (Municipal Containment Chief):** Exhausted, razor-sharp civil defense officer who actually reads your raid after-action reports. Debuts over radio in Region 1, leads Region 2's adaptive defenses, and commands the finale at Civic Emergency HQ.

---

## 5. Storyline, 6-Stronghold Campaign & Dialogue Voice

### 5.1 Premise & Backstory (Grounded Dark Comedy + Personal Stakes)
**Sgt. Cole Mercer ("Alpha Z")** is a former 4th Recon NCO who took a bite holding the valley evacuation gate—and kept his mind thanks to partial immunity. His wife, virologist **Dr. Elena Mercer**, was pulled onto the last military transport out of Sector 1. Now the quarantine outposts standing between Cole and Civic Emergency HQ are commanded by his own former officers:
- **Capt. Dale Vance** *(Region 1 Nemesis)* — Petty ex-supply officer who treats martial law like an HOA clipboard empire and runs the suburban checkpoints.
- **Maj. Mara Kess** *(Region 2 Nemesis & Finale)* — Cole's cold, methodical ex-Recon XO who holds the evacuation manifest on the Civic HQ rooftop.

The tone stays dry, deadpan military dark comedy—minimal text, icon-first UI, and short punchy story beats that unlock features progressively rather than dumping menus on turn one.

### 5.2 Progressive Onboarding & Far Cry 3 Outpost Sandbox
- **Brand-New Save Flow:** Clean main menu (`START STORY ▶`) → 5-beat illustrated opening story → drops straight into **Mission 1: Outpost Zero (Oakridge)** **solo** (0 starting zombies) with no Lair or Blueprint clutter yet.
- **Mission 1 Loop:** Avoid guard patrols, sneak up on civilians warming hands by glowing campfires, bite them to turn them into your first Normies, climb ladders to rooftops/sniper posts, cut the alarm post, loot the armory, and plant C4 on weak walls.
- **Sequential Unlocks:** Clearing Mission 1 unlocks **The Lair Hub** + **360° Clash-of-Clans Blueprint Drops** (drop zombies from any perimeter side onto scanned map pins with A* pathfinding); clearing Mission 2 unlocks the **Mutagen Bench** + **Suppressed Pistol**; clearing Mission 3 opens **Region 2**.
- **Movement & Combat:** Mobile-first crouch toggle, sprint toggle / full-stick sprint, MGSV-style **crouch-dive** (crouch while sprinting), crisp 3D bite reticle with hitstop/lunge/camera punch, persistent scanned intel pins (alarms, armories, weak walls, ladders, gates), interactive gates, and remote-detonated C4.

### 5.3 Campaign Map (2 Regions • 6 Handcrafted Strongholds + 3 Straggler Hunts)
- **Region 1 — Suburban Quarantine Zone**
  1. **Outpost Zero — Oakridge Checkpoint** *(Forced Solo Intro)* — Campfires & civilians to bite into your first squad, 2 climbable ladders (Watch House roof & sniper tower), alarm post, armory, and 1 starting C4 charge.
  2. **Millbrook Strip Mall Depot** — Unlocks 360° Blueprint drops, locked security gate + legless Crawler vents, rooftop overwatch, and **Suppressed Pistol**.
  3. **Pinecrest Watch Compound** *(Nemesis Debut: Capt. Dale Vance)* — Layered yard with floodlight tower, alarm posts, propane tanks, and Vance barking regulations over a megaphone.
- **Region 2 — Municipal Containment Sector**
  4. **Substation 4 Power Yard** *(Solo-Friendly / High Lighting Payoff)* — Rainstorm yard with heavy searchlights, climbable catwalks/roofs, and breaker sabotage. Unlocks **Trench Shotgun**.
  5. **County Supply Freight Yard** — Multi-entry industrial puzzle-box with armored Shotgunners, explosive fuel pallets, and active Layer-2 counter-tactics.
  6. **Civic Emergency HQ** *(Campaign Finale — Maj. Mara Kess)* — Full 3-class heist climax combining synchronized `[GO-A]` / `[GO-B]` 360° breaches, rooftop sniper duels, firearms, and the rooftop reunion with Dr. Elena Mercer.
- **Always-Available Straggler Hunts (Rebuild Loop):**
  - *Highway 9 Overpass*, *Dead-End Gas Station*, *Canal Footbridge* — 60-second stealth-bite vignettes to recruit fresh Normies/Crawlers and scavenge Supplies whenever your horde takes heavy losses.

---

## 6. Art Direction, Dynamic Lighting & Audio Design
*(Full specs and color palette live in [`VISUAL_BIBLE.md`](./VISUAL_BIBLE.md) and `assets/concept/`.)*
- **Mature PSX Tactical Character Rigs:** Realistic-proportion rigged Mixamo `public/models/Soldier.glb` characters rendered with nearest-neighbor PSX texture grit, distinct silhouette accessories (Cole's olive rucksack, Brute iron pauldrons, guard rifles/shotguns), high-contrast warm civilian jackets vs. dark tactical defenders, and legless Crawlers (leg bones collapsed).
- **Grounded Nighttime Environments, Sky Dome & Lighting:** Procedural `NightSkyDome` (drifting fBm clouds, moon halo, stars, sodium horizon glow, occasional distant sheet lightning), sodium `lamp_pole` streetlamps, concrete Jersey `barrier` cover, taut barbed-wire fencing, warm-tinted guard booth glass, crimson/ochre propane hazards, grounded vehicles, crimson sniper laser sights, cool indigo moonlight + soft shadows, pooled `SpotLight`s + volumetric cones, directional damage arcs, crouch vignette, and hitmarkers.
- **Glitch-Free Story Portraits & B-Roll:** Optimized Nanobanana-generated illustrated portraits (`<40KB`) and Ken Burns B-roll illustrations (`<200KB`) in `public/art/`, preloaded/decoded at boot and crossfaded smoothly through persistent double-buffered `<img>` slots (defaulting mission intros to `valley_outpost`).
- **Procedural Web Audio Soundscape:** Zero bulky MP3 downloads—real-time Web Audio API synthesis for rain ambience, crouch/walk footsteps, stealth suspicion pulse, radio Go-Code chirp, wood-wall shatter, legless Crawler scrape, bite crunch, suppressed pistol *thwip*, and shotgun boom.

---

## 7. Technical Architecture, \$0 Hosting & Playtest Deployment

### 7.1 Stack (Optimised for Antigravity + Mobile Phones + \$0 Cost)
- **Runtime:** TypeScript + **Vite 6** + **Three.js** (WebGL2 PBR + procedural textures/shaders + custom mobile-safe shadow/light pooling).
- **PWA & Distribution:** Static build deployed via **GitHub Actions → GitHub Pages** (`https://ahrenfullstop.github.io/AlphaZ/`) at **\$0/month**, installable via iOS/Android *Add to Home Screen* with landscape lock hint and local `localStorage` save persistence.
- **Clean Modular Codebase:**
  - `src/types.ts` — Shared immutable interfaces for levels, units, save state, and HUD callbacks.
  - `src/render/` — PSX-styled `Soldier.glb` rigged loader (`gltfRig.ts`), procedural depth-cleared FP viewmodel (`fpsViewmodel.ts`), procedural `NightSkyDome` (`skyDome.ts`), grounded compound/prop models (`models.ts`), dynamic PBR lighting (`lighting.ts`), Lair diorama, and Web Audio synth (`audio.ts`).
  - `src/data/` & `src/state/` — 6 expanded handcrafted strongholds + 3 straggler hunts (`levels.ts`), dry dark-comedy dialogue, upgrades, and persistent upkeep/adaptation save store (`alpha_z_save_v3`).
  - `src/engine/` — First-Person camera rig (`CameraRig.ts`: FP standing/crouch/dive/ADS ↔ Top-Down Blueprint ↔ 1.2s Half-Crane Go-Code ↔ Capture Crane Sweep), strict 3D roof-slab LOS occlusion, stealth vision/alert shuffle, 360° Blueprint choreographer with A* pathfinding, 3-class horde AI, infect-on-capture + blast risk, firearms, touch aim-assist, and 3-layer adaptive Human AI.
  - `src/ui/` — Mobile-first two-thumb multi-touch HUD (idle `MOVE` ring, 200ms auto-sprint hold that auto-uncrouches, drag-to-look on `BITE`/`SHOOT`, desktop pointer-lock + drag fallback, center FP crosshair/hitmarker/bite brackets/damage arc/crouch vignette), Military Operations Progression Map (`LairHubUI.ts` w/ topo contours, Valley River, Quarantine Fence, Haven Creek badge, locked silhouettes, color-coded routes, compact target recon micro-badges, zero scrollbars on `844×390` & `667×375`), Main Menu, double-buffered `StoryUI.ts`, Blueprint HUD, and Debrief screen.

