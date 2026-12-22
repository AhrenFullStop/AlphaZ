# ALPHA Z — Visual Bible & Starter Asset Manifest

> **Purpose:** Guiding look-and-feel specification and modular 3D asset plan derived from our 4 approved look-dev concept frames, engineered to deliver a **top-tier indie console aesthetic at 60fps on mobile WebGL2 (Three.js)**.

---

## 1. Guiding Look-Dev Reference Frames
All four concept frames live in `assets/concept/`:

1. **`assets/concept/01_scout_lighting_keyart.jpg`** — *3rd-Person Stealth & Lighting Benchmark*  
   Rain-slick suburban asphalt, cool indigo moonlight fill, crisp volumetric amber guard flashlights, watchtower floodlight bounce, and Alpha Z's subtle pale-emerald eyes reading immediately in shadow.
2. **`assets/concept/02_heist_blueprint_view.jpg`** — *Top-Down Blueprint & Fog-of-War Benchmark*  
   Live 3D miniature compound from directly above — NOT a flat 2D schematic. Uses selective emissive edge highlights (amber weak walls, cyan gate/security booths, violet sonic radius) and rolling dark charcoal-indigo fog-of-war over unscouted wings.
3. **`assets/concept/03_zombie_class_lineup.jpg`** — *Character Silhouette & Readability Sheet*  
   Six distinct shapes readable even on a 6" phone screen: upright Alpha Z (olive parka + emerald eyes), slouched Shambler (sweater), forward-leaning Runner (track jacket), hulking Brute (orange hi-vis vest), **legless Crawler** (infected humans who lost their legs to explosions or severe raid trauma, dragging themselves swiftly on their arms in dark coveralls to slip under gates & vents), and gaunt Screamer (security windbreaker + violet throat glow).
4. **`assets/concept/04_lair_hub_diorama.jpg`** — *Main Menu & Lair Hub Benchmark*  
   Abandoned auto-garage diorama anchored by warm-vs-cool contrast: hanging amber work lamp over the War Table map, cool blue moonlight spilling under the half-open roll-up door, emerald mutagen jars + suppressed pistol on the right workbench, and Shamblers lounging awkwardly in the shadows.

---

## 2. Color Palette & Signal Language
Every color has a **gameplay meaning** so players read threats and class synergies in milliseconds without text clutter:

| Role | Hex | Usage in 3D World & Blueprint |
| :--- | :--- | :--- |
| **Moonlit Shadow Base** | `#0F172A` / `#1E293B` | Nocturnal sky, unscouted fog-of-war, cool ambient hemisphere fill |
| **Moonlight Rim / Spill** | `#7DD3FC` | Directional moon rim-light separating silhouettes from dark alleys |
| **Human Threat / Flashlights** | `#FDE047` → `#F59E0B` | Volumetric guard flashlights, watchtower floodlights, warm garage work lamp |
| **Alert / Spotted / Danger** | `#EF4444` | Guard spotted cone shift, alarm beacons, patrol-shuffle warning stamps |
| **Alpha Z / Mutagen** | `#22C55E` / `#4ADE80` | Alpha Z's glowing eyes, mutagen jars, heal/bite feedback, Shambler tactical markers |
| **Brute / Destructible Wall** | `#F97316` | Brute hi-vis construction vest, cracked wooden wall outlines, `[GO-B]` heavy breach |
| **Crawler / Gates & Vents** | `#38BDF8` | Security gate booths, latches, vents, `[GO-A]` infiltration path |
| **Screamer / Sonic Lure** | `#C084FC` | Screamer throat glow, sonic ring radius in blueprint & raids |
| **Runner / Bait & Aggro** | `#FACC15` | High-speed flank/decoy arrows and Runner sprint trails |

---

## 3. Built-In Dynamic Lighting Architecture (Mobile 60fps Three.js)
To hit the look in our concept frames on mobile GPUs without melting batteries:

1. **Three-Point Nocturnal Base Rig (Always Cheap):**
   - `HemisphereLight` (cool slate-blue `#3b5998` sky / dark asphalt `#111827` ground) for readable dark areas—never pitch-black mud.
   - 1 primary `DirectionalLight` (soft pale moonlight `#9ec5fe`) casting crisp low-res PCF soft shadows (`1024x1024` shadow map centered on the camera frustum).
   - **Rim Fresnel / Emissive Eyes:** Subtle rim shader or lightweight emissive eye meshes on Alpha Z & zombies so characters pop cleanly out of shadow.
2. **Real-Time Guard Flashlights & Watchtower Floodlights:**
   - Each active guard carries a **custom volumetric cone mesh** (additive soft depth-faded shader — super cheap!) paired with a pooled `SpotLight` (max 3–4 dynamic shadow-casting/non-shadow `SpotLight`s nearest to camera, dynamically reassigned as you move!).
   - **Gameplay = Visuals:** The volumetric flashlight cone *is* the exact stealth detection cone—zero mismatch between what looks lit and what gets you spotted!
3. **Rain-Slick Asphalt & Specular Bounce:**
   - Painted roughness maps on ground tiles (puddle masks with `roughness: 0.12` vs damp concrete `roughness: 0.78`) make watchtower floodlights and flashlights shimmer dynamically across wet pavement for almost zero GPU cost.
4. **Selective Bloom & Color Grading:**
   - Lightweight half-res post-processing bloom (`threshold: 0.85`) targeting only emissive eyes, mutagen jars, tactical blueprint arrows, and muzzle flashes.

---

## 4. Starter Modular Asset Kit (Kickoff Pipeline for Slice 1 → Full Game)
Rather than building one-off bloated meshes, every stronghold is assembled from a **reusable stylized low-poly PBR modular kit** (targeting **~800–2,500 triangles per character** and **~100–600 triangles per prop**, shared trim-sheet/palette materials, `.glb` format with Draco compression):

### Tier 1 — Needed Immediately for Slice 1 (Stealth Scout + Blueprint Camera MVP)
| Category | Starter Assets | Notes / Source Strategy |
| :--- | :--- | :--- |
| **Characters** | `alpha_z.glb` (rigged: idle, crouch-sneak, jog, vault, bite) + `guard_basic.glb` (rigged: walk, flashlight sweep, alert-radio) | Stylized proportions matching `03_zombie_class_lineup.jpg`; procedural/Mixamo-retargeted starter rig in Slice 1, polished custom mesh later |
| **Perimeter Kit** | Chain-link fence (2m/4m), cracked wooden barricade (destructible), metal security gate + guard booth, concrete jersey barrier, sandbag stack, watchtower | Snaps to a 2m world grid so building all 6 strongholds + Straggler Ambush maps is super fast |
| **Cover & Props** | Suburban hedge segment, steel dumpster, oil drum, wooden crate, power generator box (sabotageable), suburban house facade blockout | Wet roughness shader + crisp silhouettes |
| **Lighting & VFX** | Volumetric flashlight cone shader, watchtower spotlight cone, light rain particle streaks, fog-of-war cloud plane, glowing blueprint arrow ribbon & outline shader | Pure procedural Three.js shaders — tiny bundle size, huge visual impact |

### Tier 2 — Added in Slice 2 (5-Class Horde Breach Sandbox)
- Rigged models for **Shambler**, **Runner**, **Brute**, **Crawler**, and **Screamer** matching `03_zombie_class_lineup.jpg`.
- Destructible plank shatter particles, Screamer sonic ring VFX, Bite conversion burst.

### Tier 3 — Added in Slice 3 (Lair Hub, Firearms & Nemesis)
- **The Lair Garage Diorama** (`04_lair_hub_diorama.jpg`): War Table + interactive map pins, Mutagen Bench + glowing jars, roll-up door moonlight shafts.
- Salvaged firearms (Suppressed Pistol, Scavenged Shotgun) + muzzle flash point-light pulse.
- 2 distinct **Nemesis Human Commanders** + specialized human counters (Shotgunner, Floodlight Operator, Sniper).
