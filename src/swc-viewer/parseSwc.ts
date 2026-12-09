/**
 * Pure SWC text parser: nodes, edges, soma proxies, and local QA metrics.
 * No Three.js dependency — safe for tests and headless use.
 */

import type { ParsedSwc, SomaProxy, SwcEdge, SwcNode } from "./types.ts";

/** Options for {@link parseSwc}. */
export interface ParseSwcOptions {
  /** Clamp radii below this value (µm). Default 0.15. */
  minRadiusUm?: number;
}

/**
 * Parse SWC / CNG.swc text into a graph plus integrity metrics.
 *
 * @param text - Full file contents (comments with `#` are skipped).
 * @param options - Radius clamp and future parse knobs.
 * @returns Nodes map, renderable edges, soma sphere nodes, and {@link SwcQaReport}.
 */
export function parseSwc(text: string, options: ParseSwcOptions = {}): ParsedSwc {
  const minRadiusUm = options.minRadiusUm ?? 0.15;
  const nodes = new Map<number, SwcNode>();
  let malformedLineCount = 0;
  let clampedRadiusCount = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const parts = line.split(/\s+/);
    if (parts.length < 7) {
      malformedLineCount += 1;
      continue;
    }

    const id = Number(parts[0]);
    const type = Number(parts[1]);
    const x = Number(parts[2]);
    const y = Number(parts[3]);
    const z = Number(parts[4]);
    const rawR = Number(parts[5]);
    const parent = Number(parts[6]);

    if (
      !Number.isInteger(id) ||
      !Number.isInteger(type) ||
      !Number.isInteger(parent) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(rawR)
    ) {
      malformedLineCount += 1;
      continue;
    }

    let r = rawR;
    if (r < minRadiusUm) {
      r = minRadiusUm;
      clampedRadiusCount += 1;
    }

    nodes.set(id, { id, type, x, y, z, r, parent });
  }

  const edges: SwcEdge[] = [];
  const type1SomaNodes: SwcNode[] = [];
  const rootNodes: SwcNode[] = [];
  const typesSet = new Set<number>();

  let missingParentCount = 0;
  let selfParentCount = 0;
  let totalLengthUm = 0;

  for (const child of nodes.values()) {
    typesSet.add(child.type);
    if (child.type === 1) type1SomaNodes.push(child);

    if (child.parent === -1) {
      rootNodes.push(child);
      continue;
    }
    if (child.parent === child.id) {
      selfParentCount += 1;
      continue;
    }

    const parent = nodes.get(child.parent);
    if (!parent) {
      missingParentCount += 1;
      continue;
    }

    const dx = child.x - parent.x;
    const dy = child.y - parent.y;
    const dz = child.z - parent.z;
    totalLengthUm += Math.hypot(dx, dy, dz);

    // Skip soma-to-soma chords when rendering branches; soma spheres cover type 1.
    if (parent.type === 1 && child.type === 1) continue;

    edges.push({ parent, child, type: child.type });
  }

  const somaProxy: SomaProxy = type1SomaNodes.length > 0 ? "type1" : "root";
  const somaNodes = somaProxy === "type1" ? type1SomaNodes : rootNodes;

  return {
    nodes,
    edges,
    somaNodes,
    qa: {
      nodeCount: nodes.size,
      edgeCount: edges.length,
      rootCount: rootNodes.length,
      somaNodeCount: somaNodes.length,
      somaProxy,
      missingParentCount,
      selfParentCount,
      clampedRadiusCount,
      malformedLineCount,
      totalLengthUm,
      typesPresent: Array.from(typesSet).sort((a, b) => a - b),
    },
  };
}
