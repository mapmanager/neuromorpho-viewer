/** Counts of processes and branch points outward from the soma. */

import type { Soma } from "./soma.ts";
import type { Morphology } from "./swc.ts";

/** Branching of one tracing. A primary process leaves the soma. Each fork adds one order. */
export interface Branching {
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

/** Follow every process from the soma to its tips. */
export function countBranching(morphology: Morphology, soma: Soma): Branching {
  const processesByOrder = [soma.processStarts.length, 0, 0];
  let branchPoints = 0;
  let tips = 0;
  let somaZoneForks = 0;
  const orders = new Map(soma.processStarts.map(node => [node.id, 0]));
  // Parents precede children, so each order is known before it is needed.
  for (const node of morphology.nodes) {
    const children = (morphology.children.get(node.id) ?? []).filter(child => child.type !== 1);
    if (soma.nodeIds.has(node.id)) {
      if (soma.kind === "none" && children.length > 1) somaZoneForks++;
      continue;
    }
    const isFork = children.length > 1;
    if (isFork) branchPoints++;
    if (!children.length) tips++;
    const order = orders.get(node.id)! + (isFork ? 1 : 0);
    if (isFork && order < processesByOrder.length) processesByOrder[order] += children.length;
    for (const child of children) orders.set(child.id, order);
  }
  const [primaryProcesses, firstOrderProcesses, secondOrderProcesses] = processesByOrder;
  return { primaryProcesses, firstOrderProcesses, secondOrderProcesses, branchPoints, tips, somaZoneForks };
}
