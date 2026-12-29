/** The five analyses. Each measures one parsed cell and returns one table. */

import type { Morphology, SwcNode } from "./swc.ts";
import {
  type AnalysisTable, type Diagnostic, type RadialOptions, type ShellOptions, type ShollOptions,
  type SomaZoneOptions, type TerminalOptions, table, validateOptions,
} from "./schema.ts";
import {
  BOUNDARY_TOLERANCE_UM, distanceAt, incidentSide, interiorCrossings, norm,
  openingAngle, radialSegment, subtract,
} from "./geometry.ts";
import { measureBranching } from "./branching.ts";
import { compartmentFilter } from "./compartments.ts";
import { convexHull, maxDiameter, projectedAreaXY } from "./hull.ts";
import { rootAngles } from "./root-angles.ts";
import { DEFAULT_SOMA_ZONE_UM, cableLength, neuriteEdges, processArea, resolveSoma } from "./soma.ts";

/**
 * Summarize branching and size of a cell, or of one compartment, in one row.
 * The hull covers every neurite sample plus the soma center, so the way a file
 * writes its soma does not change the result. 3D hull values are null when flat.
 * @throws If options violate the parameter schema.
 */
export function cellMorphology(morphology: Morphology, cellId: string, options: SomaZoneOptions = {}): AnalysisTable {
  validateOptions("cell_morphology", options);
  const somaZoneUm = options.somaZoneUm ?? DEFAULT_SOMA_ZONE_UM;
  const codes = options.compartmentCodes ?? null;
  const soma = resolveSoma(morphology, somaZoneUm);
  const neurites = morphology.nodes.filter(compartmentFilter(codes)).map(node => node.point);
  const points = [...neurites, soma.center];
  const hull = convexHull(points);
  const extent = (axis: 0 | 1 | 2) => {
    let low = Infinity;
    let high = -Infinity;
    for (const point of points) {
      low = Math.min(low, point[axis]);
      high = Math.max(high, point[axis]);
    }
    return high - low;
  };
  const branching = measureBranching(morphology, soma, codes);
  const cable = cableLength(morphology, codes);
  const angles = rootAngles(neuriteEdges(morphology, codes)
    .flatMap(({ parent, child }) => radialSegment(parent.point, child.point, soma.center) ?? []));
  return table("cell_morphology", cellId, codes, {
    somaZoneUm, somaKind: soma.kind, somaCenterUm: [...soma.center],
  }, [{ key: [], values: {
    primary_process_count: branching.primaryProcesses,
    branch_point_count: branching.branchPoints,
    first_order_process_count: branching.firstOrderProcesses,
    second_order_process_count: branching.secondOrderProcesses,
    branch_points_per_primary: branching.primaryProcesses ? branching.branchPoints / branching.primaryProcesses : null,
    max_branch_order: branching.maxOrder,
    mean_branch_length_um: branching.meanBranchLengthUm,
    mean_tortuosity: branching.meanTortuosity,
    partition_asymmetry: branching.partitionAsymmetry,
    cable_length_per_primary_um: branching.primaryProcesses ? cable / branching.primaryProcesses : null,
    tip_count: branching.tips,
    soma_zone_fork_count: branching.somaZoneForks,
    cable_length_um: cable,
    process_area_um2: processArea(morphology, codes),
    hull_volume_um3: hull?.volume ?? null,
    hull_area_um2: hull?.area ?? null,
    hull_sphericity: hull && Math.cbrt(Math.PI) * Math.cbrt(6 * hull.volume) ** 2 / hull.area,
    projected_area_um2: projectedAreaXY(points),
    max_diameter_um: maxDiameter(hull ? hull.triangles.flat() : points),
    extent_x_um: extent(0), extent_y_um: extent(1), extent_z_um: extent(2),
    centroid_distance_um: hull && norm(subtract(hull.centroid, soma.center)),
    // 1 µm of cable per µm³ is 1e6 mm per mm³.
    cable_density_mm_per_mm3: hull && cable / hull.volume * 1e6,
    mean_root_angle_rad: angles?.meanRad ?? null,
    centripetal_bias: angles?.centripetalBias ?? null,
  } }]);
}

function radialInput(morphology: Morphology, options: RadialOptions) {
  const soma = resolveSoma(morphology);
  const center = options.centerUm ?? soma.center;
  const codes = options.compartmentCodes ?? null;
  const segments = neuriteEdges(morphology, codes).flatMap(({ parent, child }) => {
    const segment = radialSegment(parent.point, child.point, center);
    return segment ? [{ ...segment, parentId: parent.id, childId: child.id }] : [];
  });
  return { segments, codes, center,
    centerSource: options.centerUm ? "explicit" : soma.kind === "none" ? "swc_root" : "soma_mean" };
}

function radialExtent(segments: ReturnType<typeof radialInput>["segments"]): number {
  let extent = 0;
  for (const { start, end } of segments) extent = Math.max(extent, norm(start), norm(end));
  return extent;
}

// End beyond the farthest included endpoint and bound the grid size for extreme extents.
function defaultRadialGrid(extent: number, requestedStep = 10): number[] {
  const step = requestedStep * Math.max(1, Math.ceil(extent / (requestedStep * 1000)));
  const count = Math.floor(extent / step) + 1;
  if (!Number.isFinite(step) || !Number.isFinite(count * step)) {
    throw new RangeError("Cable extent is too large to generate an automatic radial grid.");
  }
  return Array.from({ length: count }, (_, index) => (index + 1) * step);
}

/**
 * Resolve one radial grid for a cohort before measuring any cell.
 * It spans the farthest selected cable endpoint across all morphologies, using
 * the same center rule for each. Use the radii for Sholl, and with a leading
 * zero as shell boundaries.
 * @throws If options violate the radial parameter schema.
 */
export function resolveRadialGrid(morphologies: Iterable<Morphology>, options: RadialOptions = {}): number[] {
  validateOptions("sholl_crossings", options);
  let extent = 0;
  for (const morphology of morphologies) {
    extent = Math.max(extent, radialExtent(radialInput(morphology, options).segments));
  }
  return defaultRadialGrid(extent, options.radialStepUm);
}

/** Index of the first value at or above a limit in an ascending list. */
function firstAtLeast(values: readonly number[], limit: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[middle] < limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Count exact centerline crossings at positive radii.
 * A shared SWC node counts once when selected incident cable occupies both sides.
 * Omit the radii to generate a grid from the selected cable extent.
 * @throws If options violate the Sholl parameter schema.
 */
export function shollCrossings(morphology: Morphology, cellId: string, options: ShollOptions = {}): AnalysisTable {
  validateOptions("sholl_crossings", options);
  const { segments, codes, center, centerSource } = radialInput(morphology, options);
  const radii = options.radiiUm ? [...options.radiiUm] : defaultRadialGrid(radialExtent(segments), options.radialStepUm);
  const counts = radii.map(() => 0);
  /** For each radius, the sides (1 inside, 2 outside, 3 both) with cable at each sample lying on the sphere. */
  const sides = radii.map(() => new Map<number, number>());
  for (const segment of segments) {
    const startRadius = norm(segment.start);
    const endRadius = norm(segment.end);
    const farthest = Math.max(startRadius, endRadius) + BOUNDARY_TOLERANCE_UM;
    // Only visit radii between the edge's nearest and farthest points. The line's
    // closest approach counts only when it falls within the edge.
    const closestApproach = -segment.along;
    const nearest = (closestApproach > 0 && closestApproach < segment.length
      ? segment.offset : Math.min(startRadius, endRadius)) - BOUNDARY_TOLERANCE_UM;
    for (let index = firstAtLeast(radii, nearest); index < radii.length && radii[index] <= farthest; index++) {
      const radius = radii[index];
      counts[index] += interiorCrossings(segment, radius, BOUNDARY_TOLERANCE_UM).length;
      const touch = (nodeId: number, side: number) =>
        sides[index].set(nodeId, (sides[index].get(nodeId) ?? 0) | side);
      if (Math.abs(startRadius - radius) <= BOUNDARY_TOLERANCE_UM) {
        touch(segment.parentId, incidentSide(segment.start, segment.direction, false));
      }
      if (Math.abs(endRadius - radius) <= BOUNDARY_TOLERANCE_UM) {
        touch(segment.childId, incidentSide(segment.end, segment.direction, true));
      }
    }
  }
  const observations = radii.map((radius, index) => {
    let count = counts[index];
    for (const side of sides[index].values()) if (side === 3) count++;
    return { key: [radius], values: { radius_um: radius, crossing_count: count } };
  });
  return table("sholl_crossings", cellId, codes, {
    radiiUm: radii, radialStepUm: options.radiiUm ? null : options.radialStepUm ?? 10, centerUm: [...center], centerSource,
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
  const { segments, codes, center, centerSource } = radialInput(morphology, options);
  const bounds = options.shellEdgesUm ? [...options.shellEdgesUm] : [0, ...defaultRadialGrid(radialExtent(segments), options.radialStepUm)];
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
  return table("radial_cable_length", cellId, codes, {
    shellEdgesUm: bounds, radialStepUm: options.shellEdgesUm ? null : options.radialStepUm ?? 10, centerUm: [...center], centerSource,
  }, lengths.map((length, index) => ({
    key: [bounds[index], bounds[index + 1]],
    values: { inner_radius_um: bounds[index],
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
  const codes = options.compartmentCodes ?? null;
  const included = compartmentFilter(codes);
  const distance = new Map<number, number>([[morphology.root.id, 0]]);
  const tips = [];
  for (const node of morphology.nodes.slice(1)) {
    const parent = morphology.byId.get(node.parentId)!;
    const length = node.type === 1 || parent.type === 1
      ? 0 : distance.get(parent.id)! + norm(subtract(node.point, parent.point));
    distance.set(node.id, length);
    if (included(node) && !morphology.children.has(node.id)) {
      tips.push({ key: [node.id],
        values: { tip_node_id: node.id, path_length_um: length } });
    }
  }
  return table("terminal_path_lengths", cellId, codes, {
    pathOrigin: "tracing_root_or_first_non_soma_point",
  }, tips);
}

/**
 * First point away from a fork along one branch, and the branch's last point.
 * It ends at the next fork, a tip or a change of SWC type. Branch length in `branching.ts`
 * continues through a change of type.
 */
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
 * Forks inside the soma are skipped. In a compartment, only its own branches count
 * towards a fork. Reports unsupported multifurcations and undefined vectors as diagnostics.
 * @throws If options violate the angle parameter schema.
 */
export function bifurcationAngles(morphology: Morphology, cellId: string,
  options: SomaZoneOptions = {}): AnalysisTable {
  validateOptions("bifurcation_angles", options);
  const somaZoneUm = options.somaZoneUm ?? DEFAULT_SOMA_ZONE_UM;
  const codes = options.compartmentCodes ?? null;
  const included = compartmentFilter(codes);
  const soma = resolveSoma(morphology, somaZoneUm);
  const diagnostics: Diagnostic[] = [];
  const observations = [];
  for (const fork of morphology.nodes) {
    const isRoot = fork.id === morphology.root.id;
    if (soma.nodeIds.has(fork.id) || !included(fork)) continue;
    const children = (morphology.children.get(fork.id) ?? []).filter(child => !codes || included(child));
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
  return table("bifurcation_angles", cellId, codes, { somaZoneUm, somaKind: soma.kind }, observations, diagnostics);
}
