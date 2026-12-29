import type { BiomeTheme, WeatherTimeId } from '../types';

export interface WeatherPreset {
  id: WeatherTimeId;
  label: string;
  shortLabel: string;
  icon: string;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  moonColor: number;
  moonDir: [number, number, number];
  moonInt: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  bounceColor: number;
  bounceInt: number;
  fogColor: number;
  fogDensity: number;
  rainColor: number;
  rainOpacity: number;
  starStrength: number;
  sunSize: number;
  cloudCoverage: number;
  /** Multiplier on guard vision distance */
  visionMult: number;
  /** Multiplier on guard hearing radius (rain masks footsteps!) */
  hearingMult: number;
  /** Extra concealment reduction inside shadows */
  shadowConcealBonus: number;
  gameplayHint: string;
  accentHex: string;
}

export const WEATHER_ORDER: WeatherTimeId[] = [
  'golden_hour',
  'amber_fog',
  'neon_rain',
  'blackout_night',
];

export const WEATHER_PRESETS: Record<WeatherTimeId, WeatherPreset> = {
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour Dusk',
    shortLabel: 'DUSK',
    icon: 'sun',
    skyZenith: 0x1d2b57,
    skyMid: 0x6b3a5f,
    skyHorizon: 0xf48c50,
    moonColor: 0xffd08a,
    moonDir: [-0.62, 0.24, -0.74],
    moonInt: 2.35,
    hemiSky: 0xffbe8a,
    hemiGround: 0x3b2c3b,
    hemiInt: 1.55,
    bounceColor: 0xff7b47,
    bounceInt: 0.72,
    fogColor: 0x9b5a55,
    fogDensity: 0.0056,
    rainColor: 0xffd7b5,
    rainOpacity: 0.04,
    starStrength: 0.08,
    sunSize: 1.85,
    cloudCoverage: 0.42,
    visionMult: 1.08,
    hearingMult: 1.0,
    shadowConcealBonus: 0.0,
    gameplayHint: '+8% enemy sight • crystal long-range headshots',
    accentHex: '#fb923c',
  },
  amber_fog: {
    id: 'amber_fog',
    label: 'Amber Dawn Fog',
    shortLabel: 'FOG',
    icon: 'eye',
    skyZenith: 0x2c3b4c,
    skyMid: 0x697370,
    skyHorizon: 0xc9a87c,
    moonColor: 0xffe4b5,
    moonDir: [0.48, 0.30, -0.82],
    moonInt: 1.65,
    hemiSky: 0xdccaa6,
    hemiGround: 0x3b403c,
    hemiInt: 1.62,
    bounceColor: 0xd9b178,
    bounceInt: 0.56,
    fogColor: 0x948973,
    fogDensity: 0.0145,
    rainColor: 0xe6dac5,
    rainOpacity: 0.06,
    starStrength: 0.0,
    sunSize: 1.35,
    cloudCoverage: 0.68,
    visionMult: 0.72,
    hearingMult: 1.0,
    shadowConcealBonus: 0.14,
    gameplayHint: '-28% enemy sight • ideal for silent stealth bites',
    accentHex: '#eab308',
  },
  neon_rain: {
    id: 'neon_rain',
    label: 'Neon Rainstorm',
    shortLabel: 'RAIN',
    icon: 'zap',
    skyZenith: 0x0d1228,
    skyMid: 0x241d46,
    skyHorizon: 0x5c2f6e,
    moonColor: 0xb2e3ff,
    moonDir: [-0.38, 0.52, -0.76],
    moonInt: 1.85,
    hemiSky: 0x7ab4f5,
    hemiGround: 0x302145,
    hemiInt: 1.54,
    bounceColor: 0xf472b6,
    bounceInt: 0.78,
    fogColor: 0x2b234a,
    fogDensity: 0.0086,
    rainColor: 0xd8eeff,
    rainOpacity: 0.42,
    starStrength: 0.12,
    sunSize: 0.75,
    cloudCoverage: 0.74,
    visionMult: 0.88,
    hearingMult: 0.55,
    shadowConcealBonus: 0.12,
    gameplayHint: '-45% footsteps & gun noise • loud breach cover',
    accentHex: '#38bdf8',
  },
  blackout_night: {
    id: 'blackout_night',
    label: 'Blackout Midnight',
    shortLabel: 'NIGHT',
    icon: 'skull',
    skyZenith: 0x060b18,
    skyMid: 0x101c33,
    skyHorizon: 0x1b304d,
    moonColor: 0xcbe2ff,
    moonDir: [-0.46, 0.58, -0.66],
    moonInt: 1.72,
    hemiSky: 0x6ea0de,
    hemiGround: 0x1c2838,
    hemiInt: 1.38,
    bounceColor: 0x4ade80,
    bounceInt: 0.42,
    fogColor: 0x142238,
    fogDensity: 0.0074,
    rainColor: 0xbae6fd,
    rainOpacity: 0.18,
    starStrength: 0.92,
    sunSize: 1.0,
    cloudCoverage: 0.46,
    visionMult: 0.78,
    hearingMult: 0.92,
    shadowConcealBonus: 0.24,
    gameplayHint: '-22% enemy sight • deep shadows hide crouch runs',
    accentHex: '#a78bfa',
  },
};

export function getDefaultWeatherForBiome(biome?: BiomeTheme): WeatherTimeId {
  switch (biome) {
    case 'lumberyard':
      return 'amber_fog';
    case 'strip_mall':
      return 'neon_rain';
    case 'suburban':
      return 'golden_hour';
    case 'substation':
      return 'neon_rain';
    case 'industrial':
      return 'golden_hour';
    case 'detention':
    default:
      return 'blackout_night';
  }
}
