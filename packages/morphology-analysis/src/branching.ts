/** Processes, forks and the branches between them, followed outward from the soma. */

import { compartmentFilter, type CompartmentCodes } from "./compartments.ts";
import { norm, subtract } from "./geometry.ts";
import { isSomaConnectingLine, type Soma } from "./soma.ts";
import type { Morphology, Point, SwcNode } from "./swc.ts";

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
  /** Most forks between the soma and any tip, so a process that never forks is 0. Null without processes. */
  readonly maxOrder: number | null;
  /** Mean length of the branches between forks, each counted equally. Null without cable. */
  readonly meanBranchLengthUm: number | null;
  /** Mean length of those branches divided by the straight line between their ends. */
  readonly meanTortuosity: number | null;
  /** How unevenly endings split at two-way forks: 0 is even, 1 is one ending against the rest. Null without such forks. */
  readonly partitionAsymmetry: number | null;
}

/** One stretch of cable between forks, or from the last fork to a tip. */
interface Branch {
  readonly lengthUm: number;
  /** Straight-line distance between its ends. */
  readonly spanUm: number;
}

/** Mean of some values, or null when there are none. */
function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/**
 * Follow every process from its start to its tips.
 * A compartment is followed as if the others were absent, so a fork needs two
 * branches of that compartment. A tip is still a real ending of the tracing.
 */
export function measureBranching(morphology: Morphology, soma: Soma, codes: CompartmentCodes = null): Branching {
  const included = compartmentFilter(codes);
  const processesByOrder = [0, 0, 0];
  let branchPoints = 0;
  let tips = 0;
  let somaZoneForks = 0;
  let maxOrder: number | null = null;
  const branches: Branch[] = [];
  /** Children of every sample outside the soma, for {@link meanAsymmetry}. */
  const childrenOutsideSoma = new Map<number, readonly SwcNode[]>();
  /** Order of the branch reaching a sample, where that branch began, and its length up to the parent. */
  const reaching = new Map<number, { order: number; from: Point; lengthUm: number }>();
  // Parents precede children, so each branch is known before it is needed.
  for (const node of morphology.nodes) {
    if (!included(node) && !soma.nodeIds.has(node.id)) continue;
    const neurites = (morphology.children.get(node.id) ?? []).filter(child => child.type !== 1);
    const children = neurites.filter(included);
    if (soma.nodeIds.has(node.id)) {
      if (soma.kind === "none" && children.length > 1) somaZoneForks++;
      continue;
    }
    const parent = morphology.byId.get(node.parentId);
    // Not reached from its parent means the process starts here. It includes the
    // line from its parent when that is real cable.
    const hasNoLine = !parent || isSomaConnectingLine(parent, node);
    let branch = reaching.get(node.id);
    if (!branch) {
      branch = { order: 0, from: hasNoLine ? node.point : parent.point, lengthUm: 0 };
      processesByOrder[0]++;
    }
    const lengthUm = branch.lengthUm + (hasNoLine ? 0 : norm(subtract(node.point, parent.point)));
    const isFork = children.length > 1;
    if (isFork) branchPoints++;
    if (!neurites.length) tips++;
    if (children.length !== 1) branches.push({ lengthUm, spanUm: norm(subtract(node.point, branch.from)) });
    const order = branch.order + (isFork ? 1 : 0);
    maxOrder = Math.max(maxOrder ?? 0, order);
    if (isFork && order < processesByOrder.length) processesByOrder[order] += children.length;
    const next = isFork ? { order, from: node.point, lengthUm: 0 } : { order, from: branch.from, lengthUm };
    for (const child of children) reaching.set(child.id, next);
    childrenOutsideSoma.set(node.id, children);
  }
  const [primaryProcesses, firstOrderProcesses, secondOrderProcesses] = processesByOrder;
  return {
    primaryProcesses, firstOrderProcesses, secondOrderProcesses, branchPoints, tips, somaZoneForks, maxOrder,
    // A process that forks at its first sample has no length. A closed loop has no span.
    meanBranchLengthUm: mean(branches.map(branch => branch.lengthUm).filter(length => length > 0)),
    meanTortuosity: mean(branches.filter(branch => branch.spanUm > 0).map(branch => branch.lengthUm / branch.spanUm)),
    partitionAsymmetry: meanAsymmetry(childrenOutsideSoma),
  };
}

/**
 * Mean partition asymmetry over forks into exactly two branches (Van Pelt et al., 1992):
 * |a - b| / (a + b - 2) for a and b endings beyond each branch, or 0 when both are 1.
 * NeuroM calls this `uylings`. Its default counts sections instead of endings.
 * In a compartment, an ending is where the compartment stops, even if the tracing goes on.
 * Counting only real tips could leave a branch with none.
 * @param children - Children of each sample, with parents before children.
 */
function meanAsymmetry(children: ReadonlyMap<number, readonly SwcNode[]>): number | null {
  const endings = new Map<number, number>();
  const asymmetries: number[] = [];
  for (const [id, following] of [...children].reverse()) {
    const counts = following.map(child => endings.get(child.id)!);
    endings.set(id, counts.length ? counts.reduce((sum, count) => sum + count, 0) : 1);
    if (counts.length !== 2) continue;
    const [a, b] = counts;
    asymmetries.push(a === b ? 0 : Math.abs(a - b) / (a + b - 2));
  }
  return mean(asymmetries);
}
