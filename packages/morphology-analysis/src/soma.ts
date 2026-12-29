/**
 * Soma rules shared by every measurement, and the pre-analysis SWC check.
 *
 * SWC files describe the soma in different ways. Type-1 samples always win. With
 * none, the tracing root marks the soma location and forks close to it are
 * treated as part of the soma.
 */

import { compartmentFilter, type CompartmentCodes } from "./compartments.ts";
import { norm, subtract } from "./geometry.ts";
import type { Morphology, Point, SwcNode } from "./swc.ts";

/**
 * Default soma zone radius for tracings without type-1 samples, in µm. A practical choice:
 * smaller counts branches meeting at the soma as forks, larger misses real forks near it.
 */
export const DEFAULT_SOMA_ZONE_UM = 5;

/** How a file encodes its soma. `three_point` is the NeuroMorpho.Org cylinder. */
export type SomaKind = "none" | "one_point" | "three_point" | "multi_point";

/** Soma location and extent resolved for one tracing. */
export interface Soma {
  readonly kind: SomaKind;
  /** Mean of the type-1 samples, or the tracing root when there are none. */
  readonly center: Point;
  /** Samples inside the soma: type-1 samples, or those connected to the root within the zone. */
  readonly nodeIds: ReadonlySet<number>;
  /** First sample of each process leaving the soma. */
  readonly processStarts: readonly SwcNode[];
}

function somaKind(morphology: Morphology, samples: readonly SwcNode[]): SomaKind {
  if (samples.length === 0) return "none";
  if (samples.length === 1) return "one_point";
  const { root } = morphology;
  const others = samples.filter(node => node !== root);
  if (samples.length !== 3 || others.length !== 2 || others.some(node => node.parentId !== root.id)) return "multi_point";
  // Two samples one radius from the center on opposite sides, allowing for rounded coordinates.
  const tolerance = 0.05 * root.radiusUm + 0.02;
  const [a, b] = others.map(node => subtract(node.point, root.point));
  const opposite = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]) <= 2 * tolerance;
  return opposite && [a, b].every(offset => Math.abs(norm(offset) - root.radiusUm) <= tolerance)
    ? "three_point" : "multi_point";
}

/**
 * Resolve the soma of one tracing.
 * @param somaZoneUm - Zone radius used only without type-1 samples. Zero disables
 * the zone, so the root counts as an ordinary sample of a single process.
 */
export function resolveSoma(morphology: Morphology, somaZoneUm = DEFAULT_SOMA_ZONE_UM): Soma {
  const { root, nodes } = morphology;
  const samples = nodes.filter(node => node.type === 1);
  const nodeIds = new Set(samples.map(node => node.id));
  let center = root.point;
  if (samples.length) {
    const mean = (axis: 0 | 1 | 2) => samples.reduce((sum, node) => sum + node.point[axis], 0) / samples.length;
    center = [mean(0), mean(1), mean(2)];
  } else if (somaZoneUm > 0) {
    // Parents precede children, so one pass follows the zone outward from the root.
    // A branch that leaves the zone and returns stays outside the soma.
    nodeIds.add(root.id);
    for (const node of nodes) {
      if (nodeIds.has(node.parentId) && norm(subtract(node.point, root.point)) <= somaZoneUm) nodeIds.add(node.id);
    }
  }
  const processStarts = nodes.filter(node => !nodeIds.has(node.id) && (node === root || nodeIds.has(node.parentId)));
  return { kind: somaKind(morphology, samples), center, nodeIds, processStarts };
}

/** Whether an edge only links a type-1 soma sample to a neurite, so it is not real cable. */
export function isSomaConnectingLine(parent: SwcNode, child: SwcNode): boolean {
  return parent.type === 1 && child.type !== 1;
}

/**
 * Neurite edges as parent/child pairs, without soma edges or soma connecting lines.
 * An edge belongs to the compartment of its child.
 */
export function neuriteEdges(morphology: Morphology, codes: CompartmentCodes = null): { parent: SwcNode; child: SwcNode }[] {
  const included = compartmentFilter(codes);
  return morphology.nodes.slice(1).flatMap(child => {
    const parent = morphology.byId.get(child.parentId)!;
    return !included(child) || isSomaConnectingLine(parent, child) ? [] : [{ parent, child }];
  });
}

/** Total neurite centerline length in µm. */
export function cableLength(morphology: Morphology, codes: CompartmentCodes = null): number {
  return neuriteEdges(morphology, codes)
    .reduce((sum, { parent, child }) => sum + norm(subtract(child.point, parent.point)), 0);
}

/**
 * Total neurite surface area in µm², with each edge as a tapered tube without its ends.
 * Covers the same edges as {@link cableLength}.
 * @returns Null when every radius is zero, so thickness was not recorded.
 */
export function processArea(morphology: Morphology, codes: CompartmentCodes = null): number | null {
  const edges = neuriteEdges(morphology, codes);
  if (edges.length && edges.every(({ parent, child }) => parent.radiusUm === 0 && child.radiusUm === 0)) return null;
  return edges.reduce((sum, { parent, child }) => {
    const slant = Math.hypot(norm(subtract(child.point, parent.point)), child.radiusUm - parent.radiusUm);
    return sum + Math.PI * (parent.radiusUm + child.radiusUm) * slant;
  }, 0);
}

/** Something about a file that may affect its measurements. */
export interface SwcWarning {
  readonly code: "distant_process" | "separate_somas" | "root_outside_soma" | "no_neurites"
    | "flat" | "zero_length_segments" | "zero_radii" | "repeated_radius";
  readonly message: string;
}

/** Description of one readable SWC file. It never changes the data. */
export interface SwcCheck {
  readonly somaKind: SomaKind;
  readonly somaPointCount: number;
  /** Largest type-1 radius, or null without type-1 samples. */
  readonly somaRadiusUm: number | null;
  readonly nodeCount: number;
  readonly cableLengthUm: number;
  /** Raw SWC type codes in the file, ascending. */
  readonly types: readonly number[];
  readonly warnings: readonly SwcWarning[];
}

/** A process starting beyond this many soma radii is reported. */
const DISTANT_PROCESS_RADII = 3;

/** One radius on more than this share of the neurite samples is reported, as a likely tracing default. Our own cutoff. */
const REPEATED_RADIUS_SHARE = 0.5;
/** Shorter tracings can repeat a radius by chance. */
const REPEATED_RADIUS_MIN_SAMPLES = 10;

/** The most common nonzero radius and how many samples have it. */
function commonRadius(samples: readonly SwcNode[]): { radiusUm: number; count: number } {
  const counts = new Map<number, number>();
  let common = { radiusUm: 0, count: 0 };
  for (const { radiusUm } of samples) {
    if (radiusUm === 0) continue;
    const count = (counts.get(radiusUm) ?? 0) + 1;
    counts.set(radiusUm, count);
    if (count > common.count) common = { radiusUm, count };
  }
  return common;
}

/** Describe how a file encodes its soma and list anything worth a look before analysis. */
export function checkSwc(morphology: Morphology): SwcCheck {
  const { root, nodes, byId } = morphology;
  const somaNodes = nodes.filter(node => node.type === 1);
  const neurites = nodes.filter(node => node.type !== 1);
  const edges = neuriteEdges(morphology);
  const warnings: SwcWarning[] = [];
  const warn = (code: SwcWarning["code"], message: string) => warnings.push({ code, message });

  if (!neurites.length) warn("no_neurites", "No neurite samples.");
  if (somaNodes.length) {
    if (root.type !== 1) warn("root_outside_soma", "The tracing starts outside its soma, so branch orders are unreliable.");
    const groups = somaNodes.filter(node => byId.get(node.parentId)?.type !== 1).length;
    if (groups > 1) warn("separate_somas", `${groups} separate groups of soma points. All are treated as one soma.`);
    const distances = neurites.flatMap(node => {
      const parent = byId.get(node.parentId);
      if (parent?.type !== 1 || parent.radiusUm === 0) return [];
      const distance = norm(subtract(node.point, parent.point));
      return distance > DISTANT_PROCESS_RADII * parent.radiusUm ? [distance] : [];
    });
    if (distances.length) {
      warn("distant_process", `${distances.length} process(es) start more than ${DISTANT_PROCESS_RADII} soma radii away, up to ${Math.max(...distances).toFixed(1)} µm.`);
    }
  }
  if (neurites.length > 1 && neurites.every(node => node.point[2] === neurites[0].point[2])) {
    warn("flat", "Flat tracing (no Z extent). 3D hull measurements are left empty.");
  }
  const zeroLength = edges.filter(({ parent, child }) => norm(subtract(child.point, parent.point)) === 0).length;
  if (zeroLength) warn("zero_length_segments", `${zeroLength} zero-length segment(s).`);
  const zeroRadii = nodes.filter(node => node.radiusUm === 0).length;
  if (zeroRadii) warn("zero_radii", `${zeroRadii} sample(s) with zero radius.`);
  const { radiusUm, count } = commonRadius(neurites);
  if (neurites.length >= REPEATED_RADIUS_MIN_SAMPLES && count > REPEATED_RADIUS_SHARE * neurites.length) {
    warn("repeated_radius", `${Math.round(100 * count / neurites.length)}% of points share one radius (${Number(radiusUm.toPrecision(3))} µm). Process area may be unreliable.`);
  }

  return {
    somaKind: somaKind(morphology, somaNodes),
    somaPointCount: somaNodes.length,
    somaRadiusUm: somaNodes.length ? somaNodes.reduce((max, node) => Math.max(max, node.radiusUm), 0) : null,
    nodeCount: nodes.length,
    cableLengthUm: cableLength(morphology),
    types: [...new Set(nodes.map(node => node.type))].sort((a, b) => a - b),
    warnings,
  };
}
