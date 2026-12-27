/**
 * Public entry for the reusable SWC viewer library.
 *
 * Import from here in demos and other apps. See repo `AGENTS.md` for the
 * stable vs advanced export contract.
 */

export { parseSwc } from "./parseSwc.ts";
export type { ParseSwcOptions } from "./parseSwc.ts";
export { buildNeuronSceneGroup } from "./geometry.ts";
export type { BuildNeuronSceneOptions } from "./geometry.ts";
export { SwcViewer } from "./SwcViewer.ts";
export {
  COMPARTMENT_LABELS,
  DEFAULT_COMPARTMENT_COLORS,
  type ParsedSwc,
  type RenderMode,
  type SwcDisplay,
  type SomaProxy,
  type SwcEdge,
  type SwcGridDisplay,
  type SwcNode,
  type SwcQaReport,
  type SwcViewerOptions,
} from "./types.ts";

export { SwcGrid, type SwcGridPlacement } from "./SwcGrid.ts";
