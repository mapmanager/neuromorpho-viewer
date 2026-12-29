/** Centerline geometry shared by radial profiles and branching measurements. */

import type { Point } from "./swc.ts";

/** Vector difference. */
export const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Three-dimensional dot product. */
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Three-dimensional cross product. */
export const cross = (a: Point, b: Point): Point =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Euclidean length. */
export const norm = (p: Point): number => Math.hypot(...p);

/** Absolute positional tolerance for shell/vertex ownership, in µm. */
export const BOUNDARY_TOLERANCE_UM = 1e-9;

/**
 * Straight segment relative to a center, usually the soma. All distances are in µm.
 * `along` and `offset` locate the center from the segment's own line, so the distance from
 * the center at position `t` along the segment is hypot(along + t, offset).
 */
export interface RadialSegment {
  start: Point;
  end: Point;
  /** Unit vector from start to end. */
  direction: Point;
  length: number;
  /** Position of the start along the line, from the line's nearest point to the center. Negative means the segment first approaches the center. */
  along: number;
  /** Distance from the center to the line, extended beyond the segment if needed. */
  offset: number;
}

/** Describe an edge relative to a center. Null for an edge without length, which has no direction. */
export function radialSegment(a: Point, b: Point, center: Point): RadialSegment | null {
  const delta = subtract(b, a);
  const length = norm(delta);
  if (length === 0) return null;
  const direction: Point = [delta[0] / length, delta[1] / length, delta[2] / length];
  const start = subtract(a, center);
  return { start, end: subtract(b, center), direction, length,
    along: dot(start, direction), offset: norm(cross(start, direction)) };
}

/**
 * Positions along a segment where it crosses a sphere, up to two of them.
 * Crossings within the tolerance of either end are left out, because the caller counts
 * shared points once. A line that only touches the sphere does not cross it.
 */
export function interiorCrossings(segment: RadialSegment, radius: number, tolerance: number): number[] {
  if (radius <= segment.offset) return [];
  // sqrt(radius² - offset²), factored to stay accurate when the two are nearly equal.
  const halfChord = Math.sqrt(radius - segment.offset) * Math.sqrt(radius + segment.offset);
  return [-segment.along - halfChord, -segment.along + halfChord]
    .filter(distance => distance > tolerance && distance < segment.length - tolerance);
}

/** Distance from the sphere center at a position along an edge. */
export function distanceAt(segment: RadialSegment, distance: number): number {
  const { start, direction } = segment;
  return Math.hypot(start[0] + distance * direction[0],
    start[1] + distance * direction[1], start[2] + distance * direction[2]);
}

/**
 * Side of a sphere that an edge lies on, for an edge with one end on the sphere.
 * @param reverse - True when the edge ends at the point, so it is followed backward.
 * @returns 1 for inside or 2 for outside. A shared point crosses the sphere when its edges
 * give both, which the caller finds as 1 | 2 = 3.
 */
export function incidentSide(point: Point, direction: Point, reverse: boolean): number {
  const slope = dot(point, direction) * (reverse ? -1 : 1);
  return slope < -BOUNDARY_TOLERANCE_UM ? 1 : 2;
}

/** Return the angle in radians, or null for a zero-length direction. */
export function openingAngle(origin: Point, first: Point, second: Point): number | null {
  const a = subtract(first, origin);
  const b = subtract(second, origin);
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return null;
  const u: Point = [a[0] / na, a[1] / na, a[2] / na];
  const v: Point = [b[0] / nb, b[1] / nb, b[2] / nb];
  return Math.atan2(norm(cross(u, v)), dot(u, v));
}
