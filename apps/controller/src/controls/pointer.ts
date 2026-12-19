/** Pointer helpers shared by the control components (multi-touch via Pointer Events). */
export type Point = { x: number; y: number };

export function center(element: Element): Point {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Calls `listener` when the page loses focus or is hidden (notification shade,
 * app switch, system gesture). Browsers do not always send `pointerup` or
 * `pointercancel` then, so held controls must be released here.
 */
export function onPageHidden(listener: () => void): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      listener();
    }
  };
  window.addEventListener('blur', listener);
  window.addEventListener('pagehide', listener);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('blur', listener);
    window.removeEventListener('pagehide', listener);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/** Keeps the finger's events on this control even when it slides off it. */
export function capture(element: Element, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Some browsers refuse capture for synthetic or already-released pointers.
  }
}
