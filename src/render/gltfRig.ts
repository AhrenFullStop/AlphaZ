import { warmupCharacterArtTextures } from './characterArt';

/**
 * ALPHA Z 7.0: Replaces the old Soldier.glb (sci-fi Halo marine) override with
 * immediate texture warmup for our bespoke PSX-noir stylized character suite.
 */
export function preloadCharacterModels(): void {
  warmupCharacterArtTextures();
}
