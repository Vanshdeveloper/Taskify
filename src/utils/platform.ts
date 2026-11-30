import { Capacitor } from '@capacitor/core';

/**
 * Returns true only on desktop environments (non-native Capacitor, width >= 768px, fine pointer).
 * Prevents entry/search modals from triggering soft keyboards automatically on phones until
 * the user explicitly taps an input field.
 */
export function isDesktopPointerEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return false;
  const isWideViewport = window.innerWidth >= 768;
  const isCoarseOnly =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    !window.matchMedia('(pointer: fine)').matches;
  return isWideViewport && !isCoarseOnly;
}
