export type SwcCompartment = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** How soma spheres are chosen for rendering. */
export type SomaProxy = "type1" | "root";

export interface SwcNode {
  id: number;
  type: number;
  x: number;
  y: number;
  z: number;
  r: number;
  parent: number;
}

export interface SwcEdge {
  parent: SwcNode;
  child: SwcNode;
  type: number;
}

export interface SwcQaReport {
  nodeCount: number;
  edgeCount: number;
  rootCount: number;
  somaNodeCount: number;
  /** `type1` when SWC has soma compartments; `root` for CNG-style trees with only type 6. */
  somaProxy: SomaProxy;
  missingParentCount: number;
  selfParentCount: number;
  clampedRadiusCount: number;
  malformedLineCount: number;
  totalLengthUm: number;
  typesPresent: number[];
}

export interface ParsedSwc {
  nodes: Map<number, SwcNode>;
  edges: SwcEdge[];
  /** Nodes drawn as soma spheres (type-1 somas, or roots when none exist). */
  somaNodes: SwcNode[];
  qa: SwcQaReport;
}

export type RenderMode = "frusta" | "lines";

export interface SwcViewerOptions {
  background?: number;
  renderMode?: RenderMode;
  minRadiusUm?: number;
  radialSegments?: number;
  colors?: Partial<Record<number, number>>;
}

export const DEFAULT_COMPARTMENT_COLORS: Record<number, number> = {
  0: 0x94a3b8, // undefined
  1: 0xf59e0b, // soma
  2: 0x38bdf8, // axon
  3: 0xf43f5e, // basal dendrite
  4: 0xa855f7, // apical dendrite
  5: 0x10b981, // custom
  6: 0xeab308, // neurite (CNG)
  7: 0xec4899, // glia
};

export const COMPARTMENT_LABELS: Record<number, string> = {
  0: "Undefined",
  1: "Soma",
  2: "Axon",
  3: "Basal dendrite",
  4: "Apical dendrite",
  5: "Custom (5)",
  6: "Neurite (CNG)",
  7: "Custom (7)",
};
