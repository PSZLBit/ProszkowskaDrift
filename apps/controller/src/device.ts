import type { Orientation } from '@pd/protocol';

/** Phone features the shell uses; every call is a silent no-op where unsupported. */
export type Device = {
  /** Called from the "Tap to join" gesture. */
  enterFullscreen(): void;
  lockOrientation(orientation: Orientation): void;
  /** Lifts a lock from an earlier layout game (custom controllers choose their own). */
  unlockOrientation(): void;
  keepAwake(): void;
  vibrate(pattern: number | number[]): void;
};

type OrientationLock = { lock?: (orientation: string) => Promise<void>; unlock?: () => void };
type WakeLockApi = { request(type: 'screen'): Promise<{ release(): Promise<void> }> };

export function browserDevice(): Device {
  let wakeLockWanted = false;
  const requestWakeLock = () => {
    const wakeLock = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    wakeLock?.request('screen').catch(() => {});
  };
  document.addEventListener('visibilitychange', () => {
    // The browser releases the wake lock whenever the page is hidden.
    if (wakeLockWanted && document.visibilityState === 'visible') {
      requestWakeLock();
    }
  });
  return {
    enterFullscreen() {
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    },
    lockOrientation(orientation) {
      (screen.orientation as OrientationLock | undefined)?.lock?.(orientation)?.catch(() => {});
    },
    unlockOrientation() {
      try {
        (screen.orientation as OrientationLock | undefined)?.unlock?.();
      } catch {
        // Not locked or not supported.
      }
    },
    keepAwake() {
      wakeLockWanted = true;
      requestWakeLock();
    },
    vibrate(pattern) {
      navigator.vibrate?.(pattern);
    },
  };
}
