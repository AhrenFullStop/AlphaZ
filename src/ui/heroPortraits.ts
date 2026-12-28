import type { ZombieClass } from '../types';

export const HERO_PORTRAIT_URLS: Record<ZombieClass, string> = {
  normie: './art/portrait_hound.jpg',
  crawler: './art/portrait_vent.jpg',
  skittish: './art/portrait_twitch.jpg',
  brute: './art/portrait_bruce.jpg',
  kamikaze: './art/portrait_fuse.jpg',
};

let preloaded = false;
export function preloadHeroPortraits(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const url of Object.values(HERO_PORTRAIT_URLS)) {
    const img = new Image();
    img.src = url;
  }
  const mapImg = new Image();
  mapImg.src = './art/haven_valley_map.jpg';
}

/**
 * Hand-painted graphic-novel specimen portraits for all 5 Hero Zombies
 * (matching Cole Mercer's dark inked portrait style).
 */
export function heroPortraitSvg(cls: ZombieClass, size = 44): string {
  const url = HERO_PORTRAIT_URLS[cls];
  return `<img class="az-hero-portrait-img" src="${url}" width="${size}" height="${size}" alt="" draggable="false" />`;
}
