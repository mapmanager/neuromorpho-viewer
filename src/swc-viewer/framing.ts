/** Camera framing for one gallery tile. Needs no renderer. */
import * as THREE from "three";
import type { SwcNode } from "./types.ts";

/** Vertical field of view of the gallery cameras, in degrees. */
export const FIELD_OF_VIEW = 45;

/** Sphere a camera has to show, in micrometers. */
export interface Framing {
  center: THREE.Vector3;
  radius: number;
}

/**
 * Sphere around the bounding box of a tracing, including node radii.
 * @param nodes - At least one node.
 */
export function framingOf(nodes: Iterable<SwcNode>): Framing {
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const { x, y, z, r } of nodes) {
    bounds.expandByPoint(point.set(x - r, y - r, z - r));
    bounds.expandByPoint(point.set(x + r, y + r, z + r));
  }
  return {
    center: bounds.getCenter(new THREE.Vector3()),
    radius: Math.max(bounds.getSize(point).length() / 2, 10),
  };
}

/**
 * Camera distance that shows a sphere with a small margin, in micrometers.
 * Tiles of one size at one distance have the same scale.
 * @param radius - Sphere radius in micrometers.
 * @param aspect - Width of the view divided by its height.
 */
export function fitDistance(radius: number, aspect: number): number {
  const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)) * Math.min(aspect, 1));
  return 1.15 * radius / Math.sin(halfAngle);
}
