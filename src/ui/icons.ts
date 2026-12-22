import type { ZombieClass } from '../types';

export type IconName =
  | 'normie'
  | 'crawler'
  | 'brute'
  | 'bite'
  | 'shoot'
  | 'eye'
  | 'crouch'
  | 'stand'
  | 'scan'
  | 'lure'
  | 'sabotage'
  | 'gate'
  | 'cache'
  | 'propane'
  | 'map'
  | 'pause'
  | 'play'
  | 'crate'
  | 'flask'
  | 'skull'
  | 'pistol'
  | 'shotgun'
  | 'gear'
  | 'auto'
  | 'rally'
  | 'charge'
  | 'solo'
  | 'back'
  | 'menu'
  | 'archive'
  | 'horde'
  | 'bench'
  | 'building'
  | 'rotatePhone'
  | 'alert'
  | 'radio'
  | 'preview'
  | 'close';

const SVG_PATHS: Record<IconName, string> = {
  // Everyday upright/slouched infected silhouette
  normie:
    '<circle cx="12" cy="5.5" r="2.6" fill="currentColor"/><path d="M8.5 10.2c0-1.1.9-2 2-2h3c1.1 0 2 .9 2 2l.7 4.2-1.8.4-.5-3.1v4.3l1.3 5h-2.1l-1.1-3.8-1.1 3.8H8.8l1.3-5v-4.1l-.9 2.9-1.7-.5 1-4.1z" fill="currentColor"/>',

  // Unmistakable legless Crawler dragging low on arms
  crawler:
    '<circle cx="17.5" cy="9.5" r="2.4" fill="currentColor"/><path d="M4 16.5c2.2-.3 4.4-1.2 6.8-2.4l3.5-1.6c1.2-.5 2.5.1 2.9 1.3l.9 2.7h2.4v2h-3.8l-1-2.5-2.1 1.1 1.2 2.4h-2.3l-1.5-2.5-2.4.9C6.8 18.6 5.2 18.5 3.5 18L4 16.5z" fill="currentColor"/>',

  // Massive broad-shouldered Brute with construction hi-vis vest silhouette
  brute:
    '<circle cx="12" cy="4.8" r="2.3" fill="currentColor"/><path d="M5.2 8.2C6 7.4 7.5 7 9.2 7h5.6c1.7 0 3.2.4 4 1.2l1.4 4.8-2.5.8-.9-3.2v5.4l.8 5h-3.2l-.9-4h-3l-.9 4H6.4l.8-5v-5.4l-.9 3.2-2.5-.8 1.4-4.8z" fill="currentColor"/><path d="M9.6 8.4L12 12l2.4-3.6" fill="none" stroke="#0b1224" stroke-width="1.4" stroke-linecap="round"/>',

  // Alpha Z fangs / bite
  bite:
    '<path d="M4 9.5C6.5 6.8 9.2 6 12 6s5.5.8 8 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7.2 8.2l1.6 5.4 1.6-4.6M16.8 8.2l-1.6 5.4-1.6-4.6" fill="currentColor"/><path d="M5.5 15.8C7.6 17.6 9.8 18.2 12 18.2s4.4-.6 6.5-2.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // Tactical crosshair
  shoot:
    '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',

  // Stealth Eye
  eye:
    '<path d="M2.2 12s3.6-6 9.8-6 9.8 6 9.8 6-3.6 6-9.8 6-9.8-6-9.8-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',

  // Crouched sneaking figure (matches 01_scout_lighting_keyart)
  crouch:
    '<circle cx="15.2" cy="7.2" r="2.2" fill="currentColor"/><path d="M13.5 10.2l-4.2 1.8c-1.1.5-1.6 1.7-1.1 2.8l.9 2-3.4 1.8 1 1.9 4.9-2.2c.8-.4 1.2-1.3.9-2.1l-.6-1.5 2.4-.9 1.6 2.8 3.5.7.4-2-2.6-.6-1.9-3.4c-.3-.7-1.1-1.3-1.8-1.1z" fill="currentColor"/>',

  // Upright standing figure
  stand:
    '<circle cx="12" cy="5.2" r="2.2" fill="currentColor"/><path d="M9.5 9.2h5l.8 5.2-1.7.3-.4-3v9.3h-2.1v-5.2h-.2V21H8.8v-9.3l-.4 3-1.7-.3.8-5.2z" fill="currentColor"/>',

  // Radar pulse / Scan
  scan:
    '<circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 1 8.4 0M16.2 16.2a6 6 0 0 1-8.4 0M4.8 4.8a10.2 10.2 0 0 1 14.4 0M19.2 19.2a10.2 10.2 0 0 1-14.4 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

  // Pebble / sonic lure ripple
  lure:
    '<circle cx="12" cy="13.5" r="2.1" fill="currentColor"/><ellipse cx="12" cy="15.5" rx="6.5" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><ellipse cx="12" cy="15.5" rx="9.8" ry="4.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.5"/>',

  // Lightning bolt (generator / sabotage)
  sabotage:
    '<path d="M13.5 2.5L5.5 13h5.2l-1.2 8.5L18.5 11h-5.3l.3-8.5z" fill="currentColor"/>',

  // Padlock / Gate latch
  gate:
    '<rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor"/>',

  // Supply cache loot
  cache:
    '<path d="M4 8.5L12 4l8 4.5v7L12 20l-8-4.5v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 8.5L12 13l8-4.5M12 13v7" fill="none" stroke="currentColor" stroke-width="1.8"/>',

  // Propane / Flame
  propane:
    '<path d="M12.5 3c.6 3.2-2.2 4.9-2.2 7.4 0 1.4 1.1 2.4 2.2 2.4 1.2 0 2.1-.9 2.3-2.2 1.8 1.5 2.9 3.6 2.9 5.7A5.7 5.7 0 0 1 12 22a5.7 5.7 0 0 1-5.7-5.7c0-3.4 2.4-6.4 4.2-8.7.7-.9 1.5-2.6 2-4.6z" fill="currentColor"/>',

  // Folded Blueprint Map
  map:
    '<path d="M3.5 6.2L9 4l6 2.2L20.5 4v13.8L15 20l-6-2.2L3.5 20V6.2z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 4v13.8M15 6.2V20" stroke="currentColor" stroke-width="1.6"/>',

  // Pause
  pause:
    '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/>',

  // Play arrow
  play: '<path d="M7 4.8L19.5 12 7 19.2V4.8z" fill="currentColor"/>',

  // Supplies Crate
  crate:
    '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 9.5h16M4 14.5h16M9.5 9.5v5M14.5 9.5v5" stroke="currentColor" stroke-width="1.6"/>',

  // Glowing Mutagen Jar (matches 04_lair_hub_diorama)
  flask:
    '<path d="M9 3h6M10 3v4.5L5.5 16a3 3 0 0 0 2.6 4.5h7.8a3 3 0 0 0 2.6-4.5L14 7.5V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 14.5h9l1.2 2.2a1.2 1.2 0 0 1-1.1 1.8H7.4a1.2 1.2 0 0 1-1.1-1.8l1.2-2.2z" fill="currentColor" opacity="0.8"/>',

  // Human / Skull
  skull:
    '<path d="M12 3.5c-4.4 0-7.5 3-7.5 6.8 0 2.2 1 4 2.5 5.1v2.6c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-2.6c1.5-1.1 2.5-2.9 2.5-5.1 0-3.8-3.1-6.8-7.5-6.8z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="9.2" cy="11" r="1.4" fill="currentColor"/><circle cx="14.8" cy="11" r="1.4" fill="currentColor"/><path d="M10.5 16.5v2.5M13.5 16.5v2.5" stroke="currentColor" stroke-width="1.7"/>',

  // Suppressed Pistol
  pistol:
    '<path d="M3 9.5h12.5v3.5H10l-1.5 6H5.2l1.4-6H3V9.5z" fill="currentColor"/><rect x="15.5" y="10" width="5.8" height="2.4" rx="0.8" fill="currentColor"/>',

  // Trench Shotgun
  shotgun:
    '<path d="M2.5 13.5l4-1.5h15v2.4H12l-1.5 1.2H8.2L4 17.8l-1.5-1.5v-2.8z" fill="currentColor"/><rect x="10.5" y="14.2" width="5.2" height="1.8" rx="0.5" fill="currentColor"/>',

  // Settings Gear
  gear:
    '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',

  // Auto-plan sparkle wand
  auto:
    '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3z" fill="currentColor"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" fill="currentColor" opacity="0.85"/>',

  // Rally Flag
  rally:
    '<path d="M6 3.5v17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 4.5h11.5l-2.6 4.2 2.6 4.3H6V4.5z" fill="currentColor"/>',

  // Charge double-chevron
  charge:
    '<path d="M5.5 6.5L11.5 12l-6 5.5M12.5 6.5L18.5 12l-6 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',

  // Solo Ghost Hood
  solo:
    '<path d="M12 3.5c-3.8 0-6.5 3.3-6.5 7.8V19l3-1.8 3.5 2.2 3.5-2.2 3 1.8v-7.7c0-4.5-2.7-7.8-6.5-7.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="9.8" cy="10.8" r="1.2" fill="currentColor"/><circle cx="14.2" cy="10.8" r="1.2" fill="currentColor"/>',

  // Back arrow
  back:
    '<path d="M15.5 5.5L8.5 12l7 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

  // Menu lines
  menu:
    '<path d="M4.5 7h15M4.5 12h15M4.5 17h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',

  // Archive folder
  archive:
    '<path d="M3.5 6.5a2 2 0 0 1 2-2h4.2l2 2.2H18.5a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',

  // Horde icon
  horde:
    '<circle cx="12" cy="6.5" r="2.4" fill="currentColor"/><circle cx="6.2" cy="8.5" r="1.9" fill="currentColor" opacity="0.75"/><circle cx="17.8" cy="8.5" r="1.9" fill="currentColor" opacity="0.75"/><path d="M8.5 18.5v-5a3.5 3.5 0 0 1 7 0v5h-7z" fill="currentColor"/><path d="M3.5 18.5v-3.5a2.6 2.6 0 0 1 4-2.2M20.5 18.5v-3.5a2.6 2.6 0 0 0-4-2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // Bench / Mutagen workbench
  bench:
    '<path d="M3.5 11.5h17M6 11.5v8M18 11.5v8M6 16h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.5 4.5h3v4l1.5 3H9l1.5-3v-4z" fill="currentColor"/>',

  // Enterable building cutaway icon
  building:
    '<path d="M3.5 10.5L12 4l8.5 6.5V20h-17v-9.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="10" y="13.5" width="4" height="6.5" fill="currentColor"/>',

  // Rotate phone icon
  rotatePhone:
    '<rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 18h.01M21 12a9 9 0 0 0-3-6.7M21 7v5h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

  // Alert exclamation triangle
  alert:
    '<path d="M12 3.5L21 19.5H3L12 3.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16.8" r="1.1" fill="currentColor"/>',

  // Radio wave
  radio:
    '<circle cx="12" cy="14" r="2" fill="currentColor"/><path d="M8.5 10.5a5 5 0 0 1 7 0M5.8 7.8a8.8 8.8 0 0 1 12.4 0M12 16v4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

  // 3s Preview eye-play
  preview:
    '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M10 8.5L16 12l-6 3.5V8.5z" fill="currentColor"/>',

  // Close X
  close:
    '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};

export function iconSvg(name: IconName, size = 18, className = ''): string {
  const cls = className ? ` class="${className}"` : '';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="display:block;flex-shrink:0;">${SVG_PATHS[name]}</svg>`;
}

export const CLASS_COLOR: Record<ZombieClass, string> = {
  normie: '#4ade80',
  crawler: '#38bdf8',
  brute: '#f97316',
};

export const CLASS_NAME: Record<ZombieClass, string> = {
  normie: 'Normie',
  crawler: 'Crawler',
  brute: 'Brute',
};

export const CLASS_TAG: Record<ZombieClass, string> = {
  normie: 'SWARM',
  crawler: 'VENTS',
  brute: 'BREACH',
};

export function classIcon(cls: ZombieClass, size = 18, className = ''): string {
  return iconSvg(cls, size, className);
}
