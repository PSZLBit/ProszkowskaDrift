/**
 * Overlap test between the oriented car rectangle and axis-aligned obstacles.
 * Separating axis theorem with the car's two local axes and the world axes.
 * Edges that only touch do not overlap, so a car can sit flush against a wall.
 */
import { rotate, type Rect, type Size, type Vec2 } from '../geometry/geometry';

const OVERLAP_EPSILON = 1e-9;

function corners(center: Vec2, rotation: number, size: Size): Vec2[] {
  const hx = size.width / 2;
  const hy = size.height / 2;
  return [
    { x: -hx, y: -hy },
    { x: hx, y: -hy },
    { x: hx, y: hy },
    { x: -hx, y: hy },
  ].map((p) => {
    const r = rotate(p, rotation);
    return { x: center.x + r.x, y: center.y + r.y };
  });
}

function project(points: readonly Vec2[], axis: Vec2): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const d = p.x * axis.x + p.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

export function carOverlapsRect(center: Vec2, rotation: number, size: Size, rect: Rect): boolean {
  const car = corners(center, rotation, size);
  const box: Vec2[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
  const axes: Vec2[] = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: Math.cos(rotation), y: Math.sin(rotation) },
    { x: -Math.sin(rotation), y: Math.cos(rotation) },
  ];
  for (const axis of axes) {
    const [aMin, aMax] = project(car, axis);
    const [bMin, bMax] = project(box, axis);
    if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= OVERLAP_EPSILON) {
      return false;
    }
  }
  return true;
}

export function carOverlapsAny(center: Vec2, rotation: number, size: Size, rects: readonly Rect[]): boolean {
  return rects.some((rect) => carOverlapsRect(center, rotation, size, rect));
}
