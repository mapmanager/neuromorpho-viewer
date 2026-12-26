/** Strict SWC ingestion and topology for scientific measurements. */

/** A position or vector in SWC coordinate space, in micrometers for positions. */
export type Point = readonly [number, number, number];

/** Original SWC sample, with its raw compartment code and radius. */
export interface SwcNode {
  readonly id: number;
  readonly type: number;
  readonly point: Point;
  readonly radiusUm: number;
  readonly parentId: number;
}

/** Validated, connected morphology in parent-before-child traversal order. */
export interface Morphology {
  readonly root: SwcNode;
  readonly nodes: readonly SwcNode[];
  readonly byId: ReadonlyMap<number, SwcNode>;
  readonly children: ReadonlyMap<number, readonly SwcNode[]>;
}

/**
 * Parse standard seven-column SWC text, preserving original coordinates and radii.
 * @throws On malformed rows, duplicate IDs, missing parents or invalid tree topology.
 */
export function parseSwc(text: string): Morphology {
  const byId = new Map<number, SwcNode>();
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.split("#", 1)[0].trim();
    if (!line) continue;
    const fields = line.split(/\s+/);
    const [id, type, x, y, z, radiusUm, parentId] = fields.map(Number);
    if (fields.length !== 7 || ![id, type, parentId].every(Number.isSafeInteger)
      || id < 1 || type < 0 || (parentId !== -1 && parentId < 1)
      || ![x, y, z, radiusUm].every(Number.isFinite) || radiusUm < 0) {
      throw new Error(`Invalid SWC row at line ${index + 1}`);
    }
    if (byId.has(id)) throw new Error(`Duplicate SWC node ID ${id}`);
    byId.set(id, { id, type, point: [x, y, z], radiusUm, parentId });
  }

  const roots = Array.from(byId.values()).filter(node => node.parentId === -1);
  if (roots.length !== 1) throw new Error(`Expected one SWC root, found ${roots.length}`);
  const children = new Map<number, SwcNode[]>();
  for (const node of byId.values()) {
    if (node.parentId === -1) continue;
    if (!byId.has(node.parentId)) throw new Error(`Missing parent ${node.parentId} for node ${node.id}`);
    const siblings = children.get(node.parentId);
    if (siblings) siblings.push(node);
    else children.set(node.parentId, [node]);
  }

  const root = roots[0];
  const nodes = [root];
  for (let index = 0; index < nodes.length; index++) {
    for (const child of children.get(nodes[index].id) ?? []) nodes.push(child);
  }
  if (nodes.length !== byId.size) throw new Error("SWC contains a cycle disconnected from the root");
  return { root, nodes, byId, children };
}
