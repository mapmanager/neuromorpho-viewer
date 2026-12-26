/** Public API for headless neuronal morphology measurements. */

import type { Morphology, SwcNode } from "./swc.ts";
import {
  type AnalysisTable, type AngleOptions, type Diagnostic, type RadialOptions,
  type ShellOptions, type ShollOptions, type TerminalOptions, table, validateOptions,
} from "./schema.ts";
import {
  BOUNDARY_TOLERANCE_UM, distanceAt, incidentSide, interiorCrossings, norm,
  openingAngle, radialSegment, subtract,
} from "./geometry.ts";

export { parseSwc, type Morphology, type Point, type SwcNode } from "./swc.ts";
export { parameterSchemas, PARAMETER_SCHEMA_VERSION } from "./schema.ts";
export type {
  AnalysisTable, AngleOptions, ColumnSchema, Diagnostic, ParameterSchema, RadialOptions,
  ShellOptions, ShollOptions, TableId, TableValue, TerminalOptions,
} from "./schema.ts";

function radialInput(morphology: Morphology, options: RadialOptions) {
  const center = options.centerUm ?? morphology.root.point;
  const code = options.compartmentCode ?? null;
  const segments = morphology.nodes.slice(1).flatMap(child => {
    if (child.type === 1 || (code !== null && child.type !== code)) return [];
    const parent = morphology.byId.get(child.parentId)!;
    const segment = radialSegment(parent.point, child.point, center);
    return segment ? [{ ...segment, parentId: parent.id, childId: child.id }] : [];
  });
  return { segments, code, center, centerSource: options.centerUm ? "explicit" : "swc_root" };
}

function radialExtent(segments: ReturnType<typeof radialInput>["segments"]): number {
  let extent = 0;
  for (const { start, end } of segments) extent = Math.max(extent, norm(start), norm(end));
  return extent;
}

// End beyond the farthest included endpoint and bound the grid size for extreme extents.
function defaultRadialGrid(extent: number): number[] {
  const step = Math.max(10, Math.ceil(extent / 10_000) * 10);
  const count = Math.floor(extent / step) + 1;
  if (!Number.isFinite(step) || !Number.isFinite(count * step)) {
    throw new RangeError("Cable extent is too large to generate an automatic radial grid.");
  }
  return Array.from({ length: count }, (_, index) => (index + 1) * step);
}

/**
 * Resolve a common Sholl grid for a cohort before measuring any crossings.
 * An explicit grid is retained. Otherwise the grid spans the farthest selected
 * cable endpoint across all morphologies, using the same center rule for each.
 * @throws If options violate the Sholl parameter schema.
 */
export function resolveShollRadii(morphologies: Iterable<Morphology>, options: ShollOptions = {}): number[] {
  validateOptions("sholl_crossings", options);
  if (options.radiiUm) return [...options.radiiUm];
  let extent = 0;
  for (const morphology of morphologies) {
    extent = Math.max(extent, radialExtent(radialInput(morphology, options).segments));
  }
  return defaultRadialGrid(extent);
}

/**
 * Count exact centerline crossings at positive radii.
 * A shared SWC node counts once when selected incident cable occupies both sides.
 * Omit the radii to generate a grid from the selected cable extent.
 * @throws If options violate the Sholl parameter schema.
 */
export function shollCrossings(morphology: Morphology, cellId: string, options: ShollOptions = {}): AnalysisTable {
  validateOptions("sholl_crossings", options);
  const { segments, code, center, centerSource } = radialInput(morphology, options);
  const radii = options.radiiUm ? [...options.radiiUm] : defaultRadialGrid(radialExtent(segments));
  const observations = radii.map(radius => {
    let count = 0;
    const sides = new Map<number, number>();
    for (const segment of segments) {
      count += interiorCrossings(segment, radius, BOUNDARY_TOLERANCE_UM).length;
      if (Math.abs(norm(segment.start) - radius) <= BOUNDARY_TOLERANCE_UM) {
        sides.set(segment.parentId, (sides.get(segment.parentId) ?? 0)
          | incidentSide(segment.start, segment.direction, false));
      }
      if (Math.abs(norm(segment.end) - radius) <= BOUNDARY_TOLERANCE_UM) {
        sides.set(segment.childId, (sides.get(segment.childId) ?? 0)
          | incidentSide(segment.end, segment.direction, true));
      }
    }
    for (const side of sides.values()) if (side === 3) count++;
    return { key: [code, radius], values: { compartment_code: code, radius_um: radius, crossing_count: count } };
  });
  return table("sholl_crossings", cellId, {
    radiiUm: radii, centerUm: [...center], centerSource, compartmentCode: code,
    boundaryToleranceUm: BOUNDARY_TOLERANCE_UM,
  }, observations);
}

/**
 * Measure centerline cable length in half-open shells bounded by supplied or automatic radii.
 * Automatic shells start at zero and cover the selected cable extent.
 * @throws If options violate the shell parameter schema.
 */
export function radialCableLength(morphology: Morphology, cellId: string, options: ShellOptions = {}): AnalysisTable {
  validateOptions("radial_cable_length", options);
  const { segments, code, center, centerSource } = radialInput(morphology, options);
  const bounds = options.shellEdgesUm ? [...options.shellEdgesUm] : [0, ...defaultRadialGrid(radialExtent(segments))];
  const lengths = bounds.slice(1).map(() => 0);
  for (const segment of segments) {
    const cuts = bounds.flatMap(radius => interiorCrossings(segment, radius, 0));
    cuts.sort((a, b) => a - b);
    cuts.push(segment.length);
    let start = 0;
    for (const end of cuts) {
      const radius = distanceAt(segment, start + (end - start) / 2);
      const boundary = bounds.findIndex(edge => edge > radius);
      if (boundary > 0) lengths[boundary - 1] += end - start;
      start = end;
    }
  }
  return table("radial_cable_length", cellId, {
    shellEdgesUm: bounds, centerUm: [...center], centerSource, compartmentCode: code,
  }, lengths.map((length, index) => ({
    key: [code, bounds[index], bounds[index + 1]],
    values: { compartment_code: code, inner_radius_um: bounds[index],
      outer_radius_um: bounds[index + 1], cable_length_um: length },
  })));
}

/**
 * Measure upstream path length for each original anatomical neurite tip.
 * Paths reset at type-1 soma nodes and exclude the soma-to-neurite edge.
 * @throws If options violate the terminal parameter schema.
 */
export function terminalPathLengths(morphology: Morphology, cellId: string,
  options: TerminalOptions = {}): AnalysisTable {
  validateOptions("terminal_path_lengths", options);
  const code = options.compartmentCode ?? null;
  const distance = new Map<number, number>([[morphology.root.id, 0]]);
  const tips = [];
  for (const node of morphology.nodes.slice(1)) {
    const parent = morphology.byId.get(node.parentId)!;
    const length = node.type === 1 || parent.type === 1
      ? 0 : distance.get(parent.id)! + norm(subtract(node.point, parent.point));
    distance.set(node.id, length);
    if (node.type !== 1 && !morphology.children.has(node.id) && (code === null || code === node.type)) {
      tips.push({ key: [node.id],
        values: { compartment_code: node.type, tip_node_id: node.id, path_length_um: length } });
    }
  }
  return table("terminal_path_lengths", cellId, {
    compartmentCode: code, pathOrigin: "tracing_root_or_first_non_soma_point",
  }, tips);
}

function daughterSection(morphology: Morphology, fork: SwcNode, daughter: SwcNode) {
  let last = daughter;
  let first = norm(subtract(daughter.point, fork.point)) > 0 ? daughter : undefined;
  while (true) {
    const children = morphology.children.get(last.id);
    if (children?.length !== 1 || children[0].type !== daughter.type) break;
    last = children[0];
    if (!first && norm(subtract(last.point, fork.point)) > 0) first = last;
  }
  return { first, last };
}

/**
 * Measure local and remote opening angles at binary neurite forks, in radians.
 * Reports unsupported multifurcations and undefined vectors as diagnostics.
 * @throws If options violate the angle parameter schema.
 */
export function bifurcationAngles(morphology: Morphology, cellId: string,
  options: AngleOptions = {}): AnalysisTable {
  validateOptions("bifurcation_angles", options);
  const includeRootFork = options.includeRootFork ?? true;
  const diagnostics: Diagnostic[] = [];
  const observations = [];
  for (const fork of morphology.nodes) {
    const isRoot = fork.id === morphology.root.id;
    if (fork.type === 1 || (isRoot && !includeRootFork)) continue;
    const children = morphology.children.get(fork.id) ?? [];
    if (children.length > 2) diagnostics.push({ nodeId: fork.id, code: "multifurcation" });
    if (children.length !== 2 || children.some(child => child.type === 1)) continue;
    const [a, b] = [...children].sort((left, right) => left.id - right.id);
    const first = daughterSection(morphology, fork, a);
    const second = daughterSection(morphology, fork, b);
    const local = first.first && second.first
      ? openingAngle(fork.point, first.first.point, second.first.point) : null;
    const remote = openingAngle(fork.point, first.last.point, second.last.point);
    if (local === null) diagnostics.push({ nodeId: fork.id, code: "undefined_local_angle" });
    if (remote === null) diagnostics.push({ nodeId: fork.id, code: "undefined_remote_angle" });
    observations.push({ key: [fork.id], values: {
      fork_node_id: fork.id, daughter_a_id: a.id, daughter_b_id: b.id,
      daughter_a_code: a.type, daughter_b_code: b.type,
      is_root_fork: isRoot, local_angle_rad: local, remote_angle_rad: remote,
    } });
  }
  return table("bifurcation_angles", cellId, { includeRootFork }, observations, diagnostics);
}
