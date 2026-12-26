/** Convex hull geometry. Three.js finds the faces and this module measures them. */

import { Vector3 } from "three";
import { ConvexHull } from "three/addons/math/ConvexHull.js";
import { cross, dot, norm, subtract } from "./geometry.ts";
import type { Point } from "./swc.ts";

/** Points thinner than this fraction of their length count as flat. */
const FLAT_TOLERANCE = 1e-9;

/** Convex hull of a 3D point set, in µm. Triangles can be drawn as they are. */
export interface Hull {
  readonly triangles: readonly (readonly [Point, Point, Point])[];
  readonly volume: number;
  readonly area: number;
  /** Center of mass of the solid hull. */
  readonly centroid: Point;
}

/** Largest distance between any two points. */
export function maxDiameter(points: readonly Point[]): number {
  let largest = 0;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[i][0] - points[j][0];
      const dy = points[i][1] - points[j][1];
      const dz = points[i][2] - points[j][2];
      largest = Math.max(largest, dx * dx + dy * dy + dz * dz);
    }
  }
  return Math.sqrt(largest);
}

/** Whether the points all lie at one place, on one line or in one plane. */
function isFlat(points: readonly Point[]): boolean {
  const farthest = (distance: (offset: Point) => number) => {
    let best: Point = [0, 0, 0];
    for (const point of points) {
      const offset = subtract(point, points[0]);
      if (distance(offset) > distance(best)) best = offset;
    }
    return best;
  };
  const along = farthest(norm);
  const length = norm(along);
  if (length === 0) return true;
  const awayFromLine = (offset: Point) => norm(cross(along, offset)) / length;
  const across = farthest(awayFromLine);
  if (awayFromLine(across) <= FLAT_TOLERANCE * length) return true;
  const normal = cross(along, across);
  const awayFromPlane = (offset: Point) => Math.abs(dot(normal, offset)) / norm(normal);
  return awayFromPlane(farthest(awayFromPlane)) <= FLAT_TOLERANCE * length;
}

/** Convex hull of the points, or null when they are flat. */
export function convexHull(points: readonly Point[]): Hull | null {
  if (isFlat(points)) return null; // Three.js fails on flat input.
  const { faces } = new ConvexHull().setFromPoints(points.map(point => new Vector3(...point)));
  const triangles: [Point, Point, Point][] = [];
  for (const face of faces) {
    const corners: Point[] = [];
    let edge = face.edge;
    do {
      const { x, y, z } = edge.head().point;
      corners.push([x, y, z]);
      edge = edge.next;
    } while (edge !== face.edge);
    for (let index = 2; index < corners.length; index++) {
      triangles.push([corners[0], corners[index - 1], corners[index]]);
    }
  }

  // Sum signed tetrahedra from one hull corner, which avoids large coordinate offsets.
  const origin = triangles[0][0];
  let volume = 0;
  let area = 0;
  const moment = [0, 0, 0];
  for (const [a, b, c] of triangles) {
    const [u, v, w] = [subtract(a, origin), subtract(b, origin), subtract(c, origin)];
    const part = dot(u, cross(v, w)) / 6;
    volume += part;
    area += norm(cross(subtract(b, a), subtract(c, a))) / 2;
    for (const axis of [0, 1, 2]) moment[axis] += part * (u[axis] + v[axis] + w[axis]) / 4;
  }
  return { triangles, volume, area,
    centroid: [origin[0] + moment[0] / volume, origin[1] + moment[1] / volume, origin[2] + moment[2] / volume] };
}

/** Area of the convex outline of the points seen along Z. */
export function projectedAreaXY(points: readonly Point[]): number {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  // Andrew's monotone chain: build the lower side, then the upper side.
  const side = (ordered: readonly Point[]) => {
    const chain: Point[] = [];
    for (const point of ordered) {
      while (chain.length > 1 && turn(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  const outline = [...side(sorted), ...side(sorted.reverse())];
  let twiceArea = 0;
  for (let index = 2; index < outline.length; index++) twiceArea += turn(outline[0], outline[index - 1], outline[index]);
  return twiceArea / 2;
}
