/** Groups of SWC type codes that can be measured separately, such as the axon or all dendrites. */

import type { Morphology, SwcNode } from "./swc.ts";

/** SWC type codes measured together, ascending. Null means every neurite. */
export type CompartmentCodes = readonly number[] | null;

/** Basal and apical dendrites, measured as one tree. */
export const DENDRITE_CODES: readonly number[] = [3, 4];

const NAMES: Readonly<Record<string, string>> = {
  0: "Undefined", 2: "Axon", 3: "Basal", 4: "Apical", 5: "Custom",
  6: "Unspecified", 7: "Glia", "3,4": "Dendrites",
};

/** Short readable name of a group, as written in the `compartment` column. */
export function compartmentName(codes: CompartmentCodes): string {
  if (!codes) return "All";
  return NAMES[codes.join()] ?? codes.map(code => NAMES[code] ?? `Type ${code}`).join(" + ");
}

/** Test for the neurite samples of a group. Soma samples never belong to one. */
export function compartmentFilter(codes: CompartmentCodes): (node: SwcNode) => boolean {
  return node => node.type !== 1 && (!codes || codes.includes(node.type));
}

/** Neurite type codes in one tracing, ascending. */
export function neuriteCodes(morphology: Morphology): number[] {
  return [...new Set(morphology.nodes.map(node => node.type))].filter(code => code !== 1).sort((a, b) => a - b);
}

/**
 * Groups worth measuring in a cohort: everything, then each neurite type, then all
 * dendrites when both kinds occur. With fewer than two types, only everything.
 */
export function cohortCompartments(morphologies: Iterable<Morphology>): CompartmentCodes[] {
  const found = new Set<number>();
  for (const morphology of morphologies) for (const code of neuriteCodes(morphology)) found.add(code);
  if (found.size < 2) return [null];
  const each = [...found].sort((a, b) => a - b).map(code => [code]);
  return [null, ...each, ...(DENDRITE_CODES.every(code => found.has(code)) ? [DENDRITE_CODES] : [])];
}
