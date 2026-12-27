/**
 * Shared types and compartment styling for the SWC viewer library.
 *
 * Units: SWC coordinates and radii are micrometers (µm). One world unit = 1 µm.
 */

/** Standard SWC compartment type codes (0–7) plus open numeric for custom. */
export type SwcCompartment = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * How soma spheres are chosen for rendering.
 *
 * - `type1`: nodes with SWC type 1 (true soma).
 * - `root`: CNG-style trees with no type-1 somas; use root nodes instead.
 */
export type SomaProxy = "type1" | "root";

/** One SWC sample point after parse. */
export interface SwcNode {
  id: number;
  type: number;
  x: number;
  y: number;
  z: number;
  /** Radius in µm (may be clamped to `minRadiusUm`). */
  r: number;
  parent: number;
}

/** Directed parent→child segment used for tubes / lines rendering. */
export interface SwcEdge {
  parent: SwcNode;
  child: SwcNode;
  /** Compartment type taken from the child node. */
  type: number;
}

/**
 * Local integrity / summary metrics computed while parsing SWC text.
 * Shown in the demo as “Local SWC Analysis”.
 */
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

/** Result of {@link parseSwc}: graph + QA. */
export interface ParsedSwc {
  nodes: Map<number, SwcNode>;
  edges: SwcEdge[];
  /** Nodes drawn as soma spheres (type-1 somas, or roots when none exist). */
  somaNodes: SwcNode[];
  qa: SwcQaReport;
}

/**
 * Mesh style for neurites.
 *
 * - `tubes`: tapered tubes (conical frusta) using SWC radii.
 * - `lines`: centerlines; thickness via {@link SwcViewerOptions.lineWidthPx}.
 */
export type RenderMode = "tubes" | "lines";

/** How tracings are drawn. */
export interface SwcDisplay {
  renderMode: RenderMode;
  /** Screen-space line width in CSS pixels, for lines mode. */
  lineWidthPx: number;
  scalebarVisible: boolean;
}

/** How a gallery of tracings is drawn. */
export interface SwcGridDisplay extends SwcDisplay {
  /** Show every tile at the scale that fits the largest tracing, instead of fitting each to its tile. */
  sameScale: boolean;
}

/**
 * Construction options for {@link SwcViewer}.
 *
 * @property background - Scene clear color (hex).
 * @property renderMode - Initial tubes vs lines.
 * @property minRadiusUm - Clamp tiny SWC radii (default 0.15).
 * @property radialSegments - Cylinder tessellation for tubes mode.
 * @property lineWidthPx - Screen-space line width in CSS pixels (lines mode).
 * @property scalebarVisible - Show µm scale bar overlay (default false).
 * @property chrome - Show in-viewer Options chrome (default true).
 * @property colors - Override default compartment hex colors by type id.
 */
export interface SwcViewerOptions {
  background?: number;
  renderMode?: RenderMode;
  minRadiusUm?: number;
  radialSegments?: number;
  /** Pixel linewidth for lines mode (`LineSegments2`). Default 2. */
  lineWidthPx?: number;
  /** When true, draw an HTML µm scale bar in the container. Default false. */
  scalebarVisible?: boolean;
  /**
   * When true (default), mount an Options dropdown for render mode, line
   * width, scale bar, fit, and screenshot actions.
   */
  chrome?: boolean;
  colors?: Partial<Record<number, number>>;
}

/** Default hex colors keyed by SWC compartment type. */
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

/** Human labels for standard SWC compartment types. */
export const COMPARTMENT_LABELS: Record<number, string> = {
  0: "Undefined",
  1: "Soma",
  2: "Axon",
  3: "Basal dendrite",
  4: "Apical dendrite",
  5: "Custom",
  6: "Unspecified neurite",
  7: "Glia processes",
};
