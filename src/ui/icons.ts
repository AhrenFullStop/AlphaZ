import type { StoryBeat, ZombieClass } from '../types';

export type IconName =
  | 'normie'
  | 'crawler'
  | 'skittish'
  | 'brute'
  | 'kamikaze'
  | 'bite'
  | 'shoot'
  | 'eye'
  | 'crouch'
  | 'stand'
  | 'sprint'
  | 'dive'
  | 'scan'
  | 'lure'
  | 'sabotage'
  | 'gate'
  | 'door_open'
  | 'cache'
  | 'propane'
  | 'alarm'
  | 'armory'
  | 'campfire'
  | 'ladder'
  | 'c4'
  | 'detonate'
  | 'civilian'
  | 'weak_wall'
  | 'vent'
  | 'sniper'
  | 'roof'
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
  | 'close'
  | 'mic'
  | 'mic_off'
  | 'ping'
  | 'meat'
  | 'revive'
  | 'coop';

const SVG_PATHS: Record<IconName, string> = {
  normie:
    '<circle cx="12" cy="5.5" r="2.6" fill="currentColor"/><path d="M8.5 10.2c0-1.1.9-2 2-2h3c1.1 0 2 .9 2 2l.7 4.2-1.8.4-.5-3.1v4.3l1.3 5h-2.1l-1.1-3.8-1.1 3.8H8.8l1.3-5v-4.1l-.9 2.9-1.7-.5 1-4.1z" fill="currentColor"/>',

  crawler:
    '<circle cx="17.5" cy="9.5" r="2.4" fill="currentColor"/><path d="M4 16.5c2.2-.3 4.4-1.2 6.8-2.4l3.5-1.6c1.2-.5 2.5.1 2.9 1.3l.9 2.7h2.4v2h-3.8l-1-2.5-2.1 1.1 1.2 2.4h-2.3l-1.5-2.5-2.4.9C6.8 18.6 5.2 18.5 3.5 18L4 16.5z" fill="currentColor"/>',

  skittish:
    '<circle cx="14.5" cy="6.8" r="2.2" fill="currentColor"/><path d="M12.5 9.8l-3.8 1.9c-1.1.6-1.5 1.9-1 3l.7 1.6-2.9 1.9 1.1 1.8 4.4-2.5c.8-.5 1.2-1.4.9-2.3l-.5-1.4 2.2-.8 1.5 2.7 3 .6.4-2-2.2-.5-1.7-3.1c-.4-.7-1.3-1.2-2.1-.9z" fill="currentColor"/><path d="M4 5.5l2.5 2.5-1.5 1.5L7.5 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',

  brute:
    '<circle cx="12" cy="4.8" r="2.3" fill="currentColor"/><path d="M5.2 8.2C6 7.4 7.5 7 9.2 7h5.6c1.7 0 3.2.4 4 1.2l1.4 4.8-2.5.8-.9-3.2v5.4l.8 5h-3.2l-.9-4h-3l-.9 4H6.4l.8-5v-5.4l-.9 3.2-2.5-.8 1.4-4.8z" fill="currentColor"/><path d="M9.6 8.4L12 12l2.4-3.6" fill="none" stroke="#0b1224" stroke-width="1.4" stroke-linecap="round"/>',

  kamikaze:
    '<circle cx="12" cy="13.5" r="6.2" fill="currentColor"/><path d="M12 7.3V4.5M16.5 8.8l2-2M7.5 8.8l-2-2M12 2.5l1.2 1.8L12 5.2l-1.2-.9L12 2.5z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="12.8" r="1.1" fill="#0b1224"/><circle cx="14" cy="12.8" r="1.1" fill="#0b1224"/><path d="M9.5 16h5" stroke="#0b1224" stroke-width="1.6" stroke-linecap="round"/>',

  bite:
    '<path d="M4 9.5C6.5 6.8 9.2 6 12 6s5.5.8 8 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7.2 8.2l1.6 5.4 1.6-4.6M16.8 8.2l-1.6 5.4-1.6-4.6" fill="currentColor"/><path d="M5.5 15.8C7.6 17.6 9.8 18.2 12 18.2s4.4-.6 6.5-2.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  shoot:
    '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',

  eye:
    '<path d="M2.2 12s3.6-6 9.8-6 9.8 6 9.8 6-3.6 6-9.8 6-9.8-6-9.8-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',

  crouch:
    '<circle cx="15.2" cy="7.2" r="2.2" fill="currentColor"/><path d="M13.5 10.2l-4.2 1.8c-1.1.5-1.6 1.7-1.1 2.8l.9 2-3.4 1.8 1 1.9 4.9-2.2c.8-.4 1.2-1.3.9-2.1l-.6-1.5 2.4-.9 1.6 2.8 3.5.7.4-2-2.6-.6-1.9-3.4c-.3-.7-1.1-1.3-1.8-1.1z" fill="currentColor"/>',

  stand:
    '<circle cx="12" cy="5.2" r="2.2" fill="currentColor"/><path d="M9.5 9.2h5l.8 5.2-1.7.3-.4-3v9.3h-2.1v-5.2h-.2V21H8.8v-9.3l-.4 3-1.7-.3.8-5.2z" fill="currentColor"/>',

  // Forward leaning sprinting runner
  sprint:
    '<circle cx="16.2" cy="5.2" r="2.1" fill="currentColor"/><path d="M13.8 8.2l-3.8 1.5-2.6 2.4 1.4 1.5 2-1.8 1.9-.6-1.6 4.2-4.6 1.6.7 2 5.6-1.9 1.8-3.6 2.2 2.4-.8 4.4 2.1.4 1.1-5.6-3.1-3.3 1.5-1.4 2.6 1.1.8-1.8-3.5-1.5c-.6-.3-1.2-.3-1.7 0z" fill="currentColor"/><path d="M3 9h3.5M2 12.5h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>',

  // MGSV horizontal crouch-dive silhouette
  dive:
    '<circle cx="18.2" cy="9.2" r="2.1" fill="currentColor"/><path d="M15.6 10.6l-6.4 1.6-5.2 2.4.9 1.9 5.1-2.1 4.4-.7 3.6 2.2 2.5-1.1-3.1-2.1 1.6-.7c-.5-.9-1.7-1.7-3.4-1.4z" fill="currentColor"/><path d="M3 10.5h4M4.5 18.5h15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>',

  scan:
    '<circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 1 8.4 0M16.2 16.2a6 6 0 0 1-8.4 0M4.8 4.8a10.2 10.2 0 0 1 14.4 0M19.2 19.2a10.2 10.2 0 0 1-14.4 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

  lure:
    '<circle cx="12" cy="13.5" r="2.1" fill="currentColor"/><ellipse cx="12" cy="15.5" rx="6.5" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><ellipse cx="12" cy="15.5" rx="9.8" ry="4.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.5"/>',

  sabotage:
    '<path d="M13.5 2.5L5.5 13h5.2l-1.2 8.5L18.5 11h-5.3l.3-8.5z" fill="currentColor"/>',

  gate:
    '<rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor"/>',

  door_open:
    '<path d="M4 20h16M6 20V5a1 1 0 0 1 1-1h8v16M15 6h3v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12.2" cy="12.2" r="1.1" fill="currentColor"/>',

  cache:
    '<path d="M4 8.5L12 4l8 4.5v7L12 20l-8-4.5v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 8.5L12 13l8-4.5M12 13v7" fill="none" stroke="currentColor" stroke-width="1.8"/>',

  propane:
    '<path d="M12.5 3c.6 3.2-2.2 4.9-2.2 7.4 0 1.4 1.1 2.4 2.2 2.4 1.2 0 2.1-.9 2.3-2.2 1.8 1.5 2.9 3.6 2.9 5.7A5.7 5.7 0 0 1 12 22a5.7 5.7 0 0 1-5.7-5.7c0-3.4 2.4-6.4 4.2-8.7.7-.9 1.5-2.6 2-4.6z" fill="currentColor"/>',

  // Alarm bell / loudspeaker post
  alarm:
    '<path d="M18 14.5V10a6 6 0 1 0-12 0v4.5L4 17v1h16v-1l-2-2.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.8 18.5a2.2 2.2 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 7.5a9.5 9.5 0 0 1 2.4-3M20 7.5a9.5 9.5 0 0 0-2.4-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

  // Armory locker / weapons cache
  armory:
    '<rect x="3.5" y="6" width="17" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 11.5h8.5v2.2H11l-.8 2.3H8l.7-2.3H7v-2.2z" fill="currentColor"/><rect x="15.5" y="11.9" width="2.2" height="1.4" fill="currentColor"/>',

  // Campfire logs + flame
  campfire:
    '<path d="M12.2 3.5c.5 2.4-1.7 3.8-1.7 5.6 0 1.1.8 1.8 1.8 1.8.9 0 1.6-.7 1.8-1.6 1.3 1.1 2.1 2.6 2.1 4.2a4.2 4.2 0 0 1-8.4 0c0-2.5 1.8-4.7 3.1-6.5.6-.8 1-2 1.3-3.5z" fill="currentColor"/><path d="M4.5 20.5l15-3.2M4.5 17.3l15 3.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // Climbable ladder
  ladder:
    '<path d="M8 3v18M16 3v18M8 6.5h8M8 10.5h8M8 14.5h8M8 18.5h8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',

  // C4 explosive charge block
  c4:
    '<rect x="4" y="6.5" width="16" height="11.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 6.5V18M15.5 6.5V18" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="11.5" r="1.8" fill="#ef4444"/><path d="M12 4v2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // Detonator / explosion burst
  detonate:
    '<path d="M12 2.5l2.1 5.1 5.4-1.6-2.8 4.8 4.8 2.8-5.4 1.2 1.2 5.7-5.3-3.1-5.3 3.1 1.2-5.7-5.4-1.2 4.8-2.8-2.8-4.8 5.4 1.6L12 2.5z" fill="currentColor"/>',

  // Unarmed civilian silhouette
  civilian:
    '<circle cx="12" cy="5.8" r="2.5" fill="currentColor"/><path d="M7.5 19.5v-5.2c0-2.1 1.7-3.8 3.8-3.8h1.4c2.1 0 3.8 1.7 3.8 3.8v5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // Weak wooden wall cracks
  weak_wall:
    '<rect x="3.5" y="5" width="17" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 5v14M15.5 5v14M11 8l2 3.5-2.5 2.5 2 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',

  // Air duct / crawl vent
  vent:
    '<rect x="3.5" y="5.5" width="17" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 9.5h10M7 12h10M7 14.5h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

  // Sniper scope
  sniper:
    '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M9.5 12h5M12 9.5v5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',

  // Rooftop elevation indicator
  roof:
    '<path d="M3 13l9-7 9 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 11v9M9 14l3-3 3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',

  map:
    '<path d="M3.5 6.2L9 4l6 2.2L20.5 4v13.8L15 20l-6-2.2L3.5 20V6.2z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 4v13.8M15 6.2V20" stroke="currentColor" stroke-width="1.6"/>',

  pause:
    '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/>',

  play: '<path d="M7 4.8L19.5 12 7 19.2V4.8z" fill="currentColor"/>',

  crate:
    '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 9.5h16M4 14.5h16M9.5 9.5v5M14.5 9.5v5" stroke="currentColor" stroke-width="1.6"/>',

  flask:
    '<path d="M9 3h6M10 3v4.5L5.5 16a3 3 0 0 0 2.6 4.5h7.8a3 3 0 0 0 2.6-4.5L14 7.5V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 14.5h9l1.2 2.2a1.2 1.2 0 0 1-1.1 1.8H7.4a1.2 1.2 0 0 1-1.1-1.8l1.2-2.2z" fill="currentColor" opacity="0.8"/>',

  skull:
    '<path d="M12 3.5c-4.4 0-7.5 3-7.5 6.8 0 2.2 1 4 2.5 5.1v2.6c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-2.6c1.5-1.1 2.5-2.9 2.5-5.1 0-3.8-3.1-6.8-7.5-6.8z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="9.2" cy="11" r="1.4" fill="currentColor"/><circle cx="14.8" cy="11" r="1.4" fill="currentColor"/><path d="M10.5 16.5v2.5M13.5 16.5v2.5" stroke="currentColor" stroke-width="1.7"/>',

  pistol:
    '<path d="M3 9.5h12.5v3.5H10l-1.5 6H5.2l1.4-6H3V9.5z" fill="currentColor"/><rect x="15.5" y="10" width="5.8" height="2.4" rx="0.8" fill="currentColor"/>',

  shotgun:
    '<path d="M2.5 13.5l4-1.5h15v2.4H12l-1.5 1.2H8.2L4 17.8l-1.5-1.5v-2.8z" fill="currentColor"/><rect x="10.5" y="14.2" width="5.2" height="1.8" rx="0.5" fill="currentColor"/>',

  gear:
    '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',

  auto:
    '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3z" fill="currentColor"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" fill="currentColor" opacity="0.85"/>',

  rally:
    '<path d="M6 3.5v17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 4.5h11.5l-2.6 4.2 2.6 4.3H6V4.5z" fill="currentColor"/>',

  charge:
    '<path d="M5.5 6.5L11.5 12l-6 5.5M12.5 6.5L18.5 12l-6 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',

  solo:
    '<path d="M12 3.5c-3.8 0-6.5 3.3-6.5 7.8V19l3-1.8 3.5 2.2 3.5-2.2 3 1.8v-7.7c0-4.5-2.7-7.8-6.5-7.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="9.8" cy="10.8" r="1.2" fill="currentColor"/><circle cx="14.2" cy="10.8" r="1.2" fill="currentColor"/>',

  back:
    '<path d="M15.5 5.5L8.5 12l7 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

  menu:
    '<path d="M4.5 7h15M4.5 12h15M4.5 17h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',

  archive:
    '<path d="M3.5 6.5a2 2 0 0 1 2-2h4.2l2 2.2H18.5a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',

  horde:
    '<circle cx="12" cy="6.5" r="2.4" fill="currentColor"/><circle cx="6.2" cy="8.5" r="1.9" fill="currentColor" opacity="0.75"/><circle cx="17.8" cy="8.5" r="1.9" fill="currentColor" opacity="0.75"/><path d="M8.5 18.5v-5a3.5 3.5 0 0 1 7 0v5h-7z" fill="currentColor"/><path d="M3.5 18.5v-3.5a2.6 2.6 0 0 1 4-2.2M20.5 18.5v-3.5a2.6 2.6 0 0 0-4-2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  bench:
    '<path d="M3.5 11.5h17M6 11.5v8M18 11.5v8M6 16h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.5 4.5h3v4l1.5 3H9l1.5-3v-4z" fill="currentColor"/>',

  building:
    '<path d="M3.5 10.5L12 4l8.5 6.5V20h-17v-9.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="10" y="13.5" width="4" height="6.5" fill="currentColor"/>',

  rotatePhone:
    '<rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 18h.01M21 12a9 9 0 0 0-3-6.7M21 7v5h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

  alert:
    '<path d="M12 3.5L21 19.5H3L12 3.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16.8" r="1.1" fill="currentColor"/>',

  radio:
    '<circle cx="12" cy="14" r="2" fill="currentColor"/><path d="M8.5 10.5a5 5 0 0 1 7 0M5.8 7.8a8.8 8.8 0 0 1 12.4 0M12 16v4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

  preview:
    '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M10 8.5L16 12l-6 3.5V8.5z" fill="currentColor"/>',

  close:
    '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',

  mic:
    '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  mic_off:
    '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" opacity="0.45"/><path d="M5.5 11.5a6.5 6.5 0 0 0 10.6 5M12 18v3.5M8.5 21.5h7M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  ping:
    '<circle cx="12" cy="10" r="3" fill="currentColor"/><path d="M12 2.5C7.8 2.5 4.5 5.8 4.5 10c0 5.2 7.5 11.5 7.5 11.5S19.5 15.2 19.5 10c0-4.2-3.3-7.5-7.5-7.5z" fill="none" stroke="currentColor" stroke-width="2"/>',

  meat:
    '<path d="M18.2 5.8c-2.2-2.2-6-1.8-8.6.8L5.4 10.8c-1.8 1.8-1.8 4.7 0 6.5l1.3 1.3c1.8 1.8 4.7 1.8 6.5 0l4.2-4.2c2.6-2.6 3-6.4.8-8.6z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="14.5" cy="9.5" r="2.1" fill="currentColor"/>',

  revive:
    '<path d="M12 4.5v15M4.5 12h15" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2.5"/>',

  coop:
    '<circle cx="8.5" cy="7.5" r="2.6" fill="currentColor"/><circle cx="15.8" cy="8.5" r="2.3" fill="currentColor" opacity="0.85"/><path d="M3.5 18.5v-2.2c0-2.1 1.7-3.8 3.8-3.8h2.4c2.1 0 3.8 1.7 3.8 3.8v2.2M13.5 18.5v-1.8c0-1.6 1.3-3 3-3h1.2c1.6 0 2.8 1.3 2.8 3v1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

export function iconSvg(name: IconName, size = 18, className = ''): string {
  const cls = className ? ` class="${className}"` : '';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="display:block;flex-shrink:0;">${SVG_PATHS[name]}</svg>`;
}

export const CLASS_COLOR: Record<ZombieClass, string> = {
  normie: '#4ade80',
  crawler: '#38bdf8',
  skittish: '#a78bfa',
  brute: '#f97316',
  kamikaze: '#ef4444',
};

export const CLASS_NAME: Record<ZombieClass, string> = {
  normie: 'Hound',
  crawler: 'Vent',
  skittish: 'Twitch',
  brute: 'Bruce',
  kamikaze: 'Boomer',
};

export const CLASS_TAG: Record<ZombieClass, string> = {
  normie: 'STRIKER',
  crawler: 'STEALTH',
  skittish: 'SABOTEUR',
  brute: 'BREACHER',
  kamikaze: 'VOLATILE',
};

export function classIcon(cls: ZombieClass, size = 18, className = ''): string {
  return iconSvg(cls, size, className);
}

/**
 * Stylized expressive indie-console SVG character portraits for StoryUI beats.
 */
export function portraitSvg(portrait: StoryBeat['portrait']): string {
  switch (portrait) {
    case 'cole':
      // Alpha Z (Cole Mercer): olive tactical hood, weathered shadow, luminous emerald eyes
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <defs>
          <radialGradient id="p-cole-bg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#1c2f27"/>
            <stop offset="100%" stop-color="#091018"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#p-cole-bg)"/>
        <path d="M12 64c2-14 8-22 20-22s18 8 20 22z" fill="#3a4c36"/>
        <path d="M16 42c-1-16 4-28 16-28s17 12 16 28c-4-4-9-6-16-6s-12 2-16 6z" fill="#475c40"/>
        <ellipse cx="32" cy="31" rx="10.5" ry="12" fill="#18222a"/>
        <path d="M23 28c2-6 16-6 18 0v6c0 5-4 9-9 9s-9-4-9-9v-6z" fill="#6b7d72" opacity="0.88"/>
        <path d="M24 30h16v3H24z" fill="#101820" opacity="0.65"/>
        <ellipse cx="27.8" cy="31.3" rx="2.1" ry="1.1" fill="#4ade80"/>
        <ellipse cx="36.2" cy="31.3" rx="2.1" ry="1.1" fill="#4ade80"/>
        <path d="M28 38.5h8" stroke="#1e2b27" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;

    case 'elena':
      // Elena: warm amber coat, crisp silhouette, headset comm
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <defs>
          <radialGradient id="p-elena-bg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#36271d"/>
            <stop offset="100%" stop-color="#0b1019"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#p-elena-bg)"/>
        <path d="M13 64c2-13 8-20 19-20s17 7 19 20z" fill="#8b4d2b"/>
        <path d="M22 45l10 7 10-7" fill="none" stroke="#d97706" stroke-width="2.2"/>
        <path d="M20 32c0-10 5-17 12-17s12 7 12 17c0 6-2 10-4 12H24c-2-2-4-6-4-12z" fill="#2c1d18"/>
        <ellipse cx="32" cy="31" rx="9" ry="10.5" fill="#d8a88c"/>
        <path d="M23 27c3-5 15-6 18 0" fill="#2c1d18"/>
        <circle cx="28.5" cy="31.5" r="1.2" fill="#1c1917"/>
        <circle cx="35.5" cy="31.5" r="1.2" fill="#1c1917"/>
        <path d="M29 36.8c2 1.2 4 1.2 6 0" fill="none" stroke="#7c3e2e" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M41 31c1.5 0 2.5 1.5 2.5 3.5S41 38 37 38" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;

    case 'dale':
      // Dale Vance: neighborhood watch cap, beard, hi-vis orange vest
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <defs>
          <radialGradient id="p-dale-bg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#3b2214"/>
            <stop offset="100%" stop-color="#0b1019"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#p-dale-bg)"/>
        <path d="M10 64c2-14 9-21 22-21s20 7 22 21z" fill="#334155"/>
        <path d="M18 44l6 20h16l6-20-6-2-8 10-8-10z" fill="#ea580c"/>
        <path d="M21 51h22" stroke="#fde047" stroke-width="2.5"/>
        <ellipse cx="32" cy="31" rx="9.8" ry="11" fill="#c99476"/>
        <path d="M22.5 33c1.2 6 4.8 9.2 9.5 9.2s8.3-3.2 9.5-9.2l-3.2 1.5-6.3-1.2-6.3 1.2z" fill="#3f2b22"/>
        <path d="M21 24.5c2-6.5 20-6.5 22 0z" fill="#1e293b"/>
        <rect x="20" y="23.5" width="26" height="3.2" rx="1.4" fill="#0f172a"/>
        <rect x="26.5" y="29" width="3.6" height="1.5" rx="0.6" fill="#1e293b"/>
        <rect x="33.9" y="29" width="3.6" height="1.5" rx="0.6" fill="#1e293b"/>
      </svg>`;

    case 'mara':
      // Lt. Mara Kess: dark tactical collar, beret/visor, sharp red optic glint
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <defs>
          <radialGradient id="p-mara-bg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#3c161e"/>
            <stop offset="100%" stop-color="#0a0e17"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#p-mara-bg)"/>
        <path d="M11 64c2-14 8-21 21-21s19 7 21 21z" fill="#1e293b"/>
        <path d="M21 44l11 9 11-9" fill="none" stroke="#ef4444" stroke-width="2.4"/>
        <ellipse cx="32" cy="31.5" rx="9.2" ry="10.8" fill="#c79b84"/>
        <path d="M20 25c2-8 21-10 25-2l-3 3H22z" fill="#7f1d1d"/>
        <rect x="23" y="28.2" width="18" height="4.2" rx="1.6" fill="#0f172a"/>
        <rect x="25" y="29.5" width="14" height="1.6" rx="0.8" fill="#ef4444"/>
        <path d="M28.5 37.5h7" stroke="#5c362c" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;

    case 'radio':
    default:
      // Emergency Valley Radio waveform
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <rect width="64" height="64" fill="#0b1320"/>
        <circle cx="32" cy="32" r="22" fill="none" stroke="rgba(245,158,11,0.22)" stroke-width="1.5"/>
        <circle cx="32" cy="32" r="13" fill="none" stroke="rgba(245,158,11,0.42)" stroke-width="1.5"/>
        <path d="M10 34h8l4-10 5 18 5-22 4 16 4-6h14" fill="none" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
}
