import type { ZombieClass } from '../../types';

export const UNLOCK_LABELS: Record<ZombieClass, string> = {
  normie: 'ESCAPE BLOCK B',
  crawler: 'CAPTURE OUTPOST ZERO',
  skittish: 'CAPTURE MILLBROOK',
  brute: 'CAPTURE PINECREST',
  kamikaze: 'CAPTURE SUBSTATION',
};

export function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
