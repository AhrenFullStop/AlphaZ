// Safe tactile haptic feedback utility for mobile landscape controls (no-op on desktop/unsupported)

export type HapticKind = 'tick' | 'stance' | 'lock' | 'bite' | 'heavy' | 'combo';

let hapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function triggerHaptic(kind: HapticKind): void {
  if (!hapticsEnabled) return;
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    switch (kind) {
      case 'tick':
        navigator.vibrate(10);
        break;
      case 'stance':
        navigator.vibrate(18);
        break;
      case 'lock':
        navigator.vibrate([12, 24, 16]);
        break;
      case 'bite':
        navigator.vibrate([32, 18, 22]);
        break;
      case 'heavy':
        navigator.vibrate([45, 22, 55]);
        break;
      case 'combo':
        navigator.vibrate([20, 20, 20, 20, 42]);
        break;
    }
  } catch {
    // Ignore blocked/unsupported vibration API calls
  }
}
