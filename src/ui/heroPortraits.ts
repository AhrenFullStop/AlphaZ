import type { ZombieClass } from '../types';

/**
 * Illustrated graphic-novel specimen portraits for all 5 Hero Zombies.
 * Used inside the mobile A/B companion buttons, Hero Lab specimen cards,
 * Route World Map roster strip, and The Pit Colosseum Battle HUD.
 */
export function heroPortraitSvg(cls: ZombieClass, size = 44): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 64 64"`;
  switch (cls) {
    case 'normie':
      // HOUND — Torn olive hoodie, jagged predator grin, feral acid-green eyes
      return `<svg ${s} aria-hidden="true">
        <defs>
          <radialGradient id="hp-bg-n" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stop-color="#1e3a28"/>
            <stop offset="100%" stop-color="#09120d"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="32" fill="url(#hp-bg-n)"/>
        <path d="M11 62 C13 44 21 38 32 38 C43 38 51 44 53 62 Z" fill="#3a4a35" stroke="#0d140f" stroke-width="2"/>
        <path d="M16 29 C16 13 23 8 32 8 C41 8 48 13 48 29 C48 39 43 45 32 45 C21 45 16 39 16 29 Z" fill="#475940" stroke="#0c120d" stroke-width="2.2"/>
        <path d="M21 28 C21 18 26 14 32 14 C38 14 43 18 43 28 C43 36 39 42 32 42 C25 42 21 36 21 28 Z" fill="#899e84"/>
        <path d="M23 23 L29 25 L24 27 Z M41 23 L35 25 L40 27 Z" fill="#0d140f"/>
        <circle cx="26.5" cy="25.2" r="2.1" fill="#4ade80"/>
        <circle cx="37.5" cy="25.2" r="2.1" fill="#4ade80"/>
        <path d="M24 33 Q32 39 40 33 L38 38 Q32 41 26 38 Z" fill="#1b0d10"/>
        <path d="M26 34 L28 36.5 L30 34.5 L32 37 L34 34.5 L36 36.5 L38 34" fill="none" stroke="#e2e8f0" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M22 17 L27 21 M40 16 L36 20" stroke="#7f1d1d" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'crawler':
      // VENT — Pale hospital-scrub ambush crawler, tattered bandage, glowing cyan slits
      return `<svg ${s} aria-hidden="true">
        <defs>
          <radialGradient id="hp-bg-c" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stop-color="#133349"/>
            <stop offset="100%" stop-color="#071018"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="32" fill="url(#hp-bg-c)"/>
        <path d="M12 62 C15 47 22 43 32 43 C42 43 49 47 52 62 Z" fill="#2b556b" stroke="#08121a" stroke-width="2"/>
        <ellipse cx="32" cy="30" rx="13.5" ry="15" fill="#9fb0bd" stroke="#08121a" stroke-width="2.2"/>
        <path d="M19 23 Q32 16 45 22 L44 27 Q32 21 20 27 Z" fill="#d8e3ec" stroke="#475569" stroke-width="1.2"/>
        <path d="M22 29 L29 30.5 L23 32 Z M42 29 L35 30.5 L41 32 Z" fill="#07121b"/>
        <circle cx="26" cy="30.5" r="2.2" fill="#38bdf8"/>
        <circle cx="38" cy="30.5" r="2.2" fill="#38bdf8"/>
        <path d="M26 38 Q32 42 38 38" fill="none" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M16 47 L22 40 M48 47 L42 40" stroke="#9fb0bd" stroke-width="3.2" stroke-linecap="round"/>
      </svg>`;
    case 'skittish':
      // TWITCH — Violet storm poncho hood, tri-optic glint, crackling EMP arcs
      return `<svg ${s} aria-hidden="true">
        <defs>
          <radialGradient id="hp-bg-s" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stop-color="#2c1d4c"/>
            <stop offset="100%" stop-color="#0b0816"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="32" fill="url(#hp-bg-s)"/>
        <path d="M8 62 L18 35 L32 39 L46 35 L56 62 Z" fill="#372959" stroke="#0e0a1a" stroke-width="2"/>
        <path d="M16 33 L21 12 Q32 6 43 12 L48 33 Q32 40 16 33 Z" fill="#44336e" stroke="#0e0a1a" stroke-width="2.2"/>
        <ellipse cx="32" cy="28" rx="10" ry="11" fill="#171126"/>
        <circle cx="27" cy="27" r="2.5" fill="#c084fc"/>
        <circle cx="37" cy="27" r="2.5" fill="#c084fc"/>
        <circle cx="32" cy="21" r="1.8" fill="#38bdf8"/>
        <path d="M14 22 L19 18 L16 25 M50 22 L45 18 L48 25" fill="none" stroke="#c084fc" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'brute':
      // BRUCE — Towering iron-jawed juggernaut, riveted riot pauldron, furnace orange eyes
      return `<svg ${s} aria-hidden="true">
        <defs>
          <radialGradient id="hp-bg-b" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stop-color="#4a2110"/>
            <stop offset="100%" stop-color="#140905"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="32" fill="url(#hp-bg-b)"/>
        <path d="M6 62 C8 40 18 34 32 34 C46 34 56 40 58 62 Z" fill="#2d3748" stroke="#0b0f17" stroke-width="2.2"/>
        <path d="M10 44 L24 38 L22 52 L10 54 Z" fill="#475569" stroke="#0b0f17" stroke-width="1.6"/>
        <rect x="20" y="13" width="24" height="27" rx="8" fill="#8b7e76" stroke="#0f1218" stroke-width="2.3"/>
        <path d="M19 30 L45 30 L43 41 Q32 45 21 41 Z" fill="#334155" stroke="#0f1218" stroke-width="2"/>
        <path d="M23 34 L41 34 M23 38 L41 38" stroke="#94a3b8" stroke-width="1.6"/>
        <path d="M21 21 L30 24 L22 26 Z M43 21 L34 24 L42 26 Z" fill="#0f1218"/>
        <circle cx="25.5" cy="24" r="2.3" fill="#fb923c"/>
        <circle cx="38.5" cy="24" r="2.3" fill="#fb923c"/>
        <path d="M18 46 L46 46" stroke="#f97316" stroke-width="3.2"/>
      </svg>`;
    case 'kamikaze':
      // BOOMER — Blistered glowing crimson skull, pressurized fuel canisters, molten eyes
      return `<svg ${s} aria-hidden="true">
        <defs>
          <radialGradient id="hp-bg-k" cx="50%" cy="40%" r="65%">
            <stop offset="0%" stop-color="#5c1313"/>
            <stop offset="100%" stop-color="#170505"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="32" fill="url(#hp-bg-k)"/>
        <rect x="10" y="24" width="9" height="26" rx="4" fill="#dc2626" stroke="#1a0505" stroke-width="1.8"/>
        <rect x="45" y="24" width="9" height="26" rx="4" fill="#dc2626" stroke="#1a0505" stroke-width="1.8"/>
        <path d="M13 62 C15 44 22 40 32 40 C42 40 49 44 51 62 Z" fill="#7f1d1d" stroke="#1a0505" stroke-width="2"/>
        <ellipse cx="32" cy="28" rx="14" ry="15" fill="#9c5e5e" stroke="#1a0505" stroke-width="2.2"/>
        <circle cx="23" cy="21" r="3.5" fill="#fca5a5" opacity="0.8"/>
        <circle cx="41" cy="33" r="3" fill="#ef4444"/>
        <circle cx="26.5" cy="26.5" r="2.8" fill="#fef08a"/>
        <circle cx="37.5" cy="26.5" r="2.8" fill="#fef08a"/>
        <ellipse cx="32" cy="36" rx="6.5" ry="4.5" fill="#2b0707"/>
        <path d="M27 34 L29 37 L32 34 L35 37 L37 34" fill="none" stroke="#fde047" stroke-width="1.4"/>
      </svg>`;
  }
}
