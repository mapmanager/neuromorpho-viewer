/** Counts of processes and branch points outward from the soma. */

import { compartmentFilter, type CompartmentCodes } from "./compartments.ts";
import type { Soma } from "./soma.ts";
import type { Morphology } from "./swc.ts";

/** Branching of one tracing, or of one compartment in it. Each fork adds one order. */
export interface Branching {
  /** Processes leaving the soma. In a compartment, also those leaving another compartment. */
  readonly primaryProcesses: number;
  /** Processes after one fork. */
  readonly firstOrderProcesses: number;
  /** Processes after two forks. */
  readonly secondOrderProcesses: number;
  /** Forks outside the soma. A fork into three or more counts once. */
  readonly branchPoints: number;
  readonly tips: number;
  /** Forks inside the soma zone of a tracing without soma samples. */
  readonly somaZoneForks: number;
}

/**
 * Follow every process from its start to its tips.
 * A compartment is followed as if the others were absent, so a fork needs two
 * branches of that compartment. A tip is still a real ending of the tracing.
 */
export function countBranching(morphology: Morphology, soma: Soma, codes: CompartmentCodes = null): Branching {
  const included = compartmentFilter(codes);
  const processesByOrder = [0, 0, 0];
  let branchPoints = 0;
  let tips = 0;
  let somaZoneForks = 0;
  const orders = new Map<number, number>();
  // Parents precede children, so each order is known before it is needed.
  for (const node of morphology.nodes) {
    if (!included(node) && !soma.nodeIds.has(node.id)) continue;
    const neurites = (morphology.children.get(node.id) ?? []).filter(child => child.type !== 1);
    const children = neurites.filter(included);
    if (soma.nodeIds.has(node.id)) {
      if (soma.kind === "none" && children.length > 1) somaZoneForks++;
      continue;
    }
    // No order from its parent means the process starts here.
    if (!orders.has(node.id)) {
      orders.set(node.id, 0);
      processesByOrder[0]++;
    }
    const isFork = children.length > 1;
    if (isFork) branchPoints++;
    if (!neurites.length) tips++;
    const order = orders.get(node.id)! + (isFork ? 1 : 0);
    if (isFork && order < processesByOrder.length) processesByOrder[order] += children.length;
    for (const child of children) orders.set(child.id, order);
  }
  const [primaryProcesses, firstOrderProcesses, secondOrderProcesses] = processesByOrder;
  return { primaryProcesses, firstOrderProcesses, secondOrderProcesses, branchPoints, tips, somaZoneForks };
}
