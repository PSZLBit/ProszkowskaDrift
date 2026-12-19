/** Pointer helpers shared by the control components (multi-touch via Pointer Events). */
export type Point = { x: number; y: number };

export function center(element: Element): Point {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Keeps the finger's events on this control even when it slides off it. */
export function capture(element: Element, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Some browsers refuse capture for synthetic or already-released pointers.
  }
}
