/** Check SWC files and run every analysis on them. No DOM access. */
import {
  bifurcationAngles, cellMorphology, checkSwc, cohortCompartments, neuriteCodes, parseSwc, radialCableLength, resolveRadialGrid, shollCrossings, terminalPathLengths,
  type AnalysisTable, type CompartmentCodes, type Morphology, type SwcCheck, type TableId,
} from "../../packages/morphology-analysis/src/index.ts";
import { cholinergicLabel, hasCholinergicLabels } from "../neuromorpho/cholinergic.ts";
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";

/** Catalog fields supplied by the host and attached to each source row. */
export type AnalysisCellMetadata = {
  neuron_id: number;
  neuron_name: string;
  /** Null for local files, which have a folder instead. */
  archive: string | null;
  species: string | null;
  strain: string | null;
  /** Region names from general to specific, joined as in the neuron table. */
  brain_region: string | null;
  /** Cell type names, joined as in the neuron table. */
  cell_type: string | null;
  /** Only set for PMID 39576005. See src/neuromorpho/cholinergic.ts. */
  "Ch+/Ch-": string | null;
  /** Folder of a local file. Null for catalog cells. */
  folder: string | null;
};

/** One SWC file waiting to be read. */
export type CellInput = { metadata: AnalysisCellMetadata; text: string };

/** User settings shared by all analyses in a run. */
export type AnalysisSettings = { somaZoneUm: number; radialStepUm: number };

/** Readable files with their descriptions, and the files that could not be read. */
export type CheckResult = {
  cells: { metadata: AnalysisCellMetadata; check: SwcCheck }[];
  skipped: { metadata: AnalysisCellMetadata; reason: string }[];
};

/** Every table for every readable cell. Structured-clone safe. */
export type AnalysisRun = {
  /** Null for local files, which cannot be saved. */
  pmid: string | null;
  scope: "selected" | "cohort";
  label: string;
  created_at: string;
  settings: AnalysisSettings;
  cells: (CheckResult["cells"][number] & { tables: Record<TableId, AnalysisTable> })[];
  skipped: CheckResult["skipped"];
};

/** Reports progress. Returning false cancels the work. */
export type Progress = (message: string) => boolean;

/**
 * Describe one catalog cell to the analysis.
 * @param pmid - PMID of its collection, or null for local files, whose `archive` is their folder.
 */
export function catalogCell(neuron: NeuroMorphoNeuron, text: string, pmid: string | null): CellInput {
  return {
    metadata: {
      neuron_id: neuron.neuron_id,
      neuron_name: neuron.neuron_name,
      archive: pmid === null ? null : neuron.archive,
      species: neuron.species?.trim() || null,
      strain: neuron.strain?.trim() || null,
      brain_region: neuron.brain_region?.join(", ") || null,
      cell_type: neuron.cell_type?.join(", ") || null,
      folder: pmid === null ? neuron.archive : null,
      "Ch+/Ch-": hasCholinergicLabels(pmid) ? cholinergicLabel(neuron) : null,
    },
    text,
  };
}

/** Message for a thrown value. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Visit items in order, letting the page respond between short bursts. Returns false if cancelled. */
async function visit<T>(items: readonly T[], verb: string, progress: Progress, work: (item: T) => void): Promise<boolean> {
  let lastPause = -Infinity;
  for (const [index, item] of items.entries()) {
    if (performance.now() - lastPause >= 12) {
      if (!progress(`${verb} ${index + 1} of ${items.length}…`)) return false;
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastPause = performance.now();
    }
    work(item);
  }
  return progress("");
}

async function readCells(inputs: readonly CellInput[], progress: Progress) {
  const cells: (CheckResult["cells"][number] & { tree: Morphology })[] = [];
  const skipped: CheckResult["skipped"] = [];
  const finished = await visit(inputs, "Reading SWC", progress, ({ metadata, text }) => {
    let tree: Morphology;
    try {
      tree = parseSwc(text);
    } catch (error) {
      skipped.push({ metadata, reason: errorMessage(error) });
      return;
    }
    cells.push({ metadata, tree, check: checkSwc(tree) });
  });
  return finished ? { cells, skipped } : null;
}

/** Describe SWC files without measuring them. Returns null if cancelled. */
export async function checkCells(inputs: readonly CellInput[], progress: Progress): Promise<CheckResult | null> {
  const read = await readCells(inputs, progress);
  return read && { cells: read.cells.map(({ metadata, check }) => ({ metadata, check })), skipped: read.skipped };
}

/** Join one analysis of a cell, measured for several compartments. The rows name their compartment. */
function joinTables(tables: readonly AnalysisTable[]): AnalysisTable {
  const { compartmentCodes: _, ...parameters } = tables[0].parameters;
  return { ...tables[0], parameters, rows: tables.flatMap(table => table.rows) };
}

/**
 * Run every analysis on the readable files, using one radial grid for all cells.
 * Files with several neurite types are measured whole and by compartment. A cell gets no
 * rows for a compartment it lacks, because the file cannot tell absent from not traced.
 * Returns null if cancelled.
 * @throws If no file is readable or an analysis fails, naming the cell.
 */
export async function analyzeCells(
  inputs: readonly CellInput[], settings: AnalysisSettings, progress: Progress,
): Promise<Pick<AnalysisRun, "cells" | "skipped"> | null> {
  const read = await readCells(inputs, progress);
  if (!read) return null;
  if (!read.cells.length) throw new Error(`No readable SWC files. ${read.skipped[0]?.reason ?? ""}`);
  const { somaZoneUm, radialStepUm } = settings;
  const radiiUm = resolveRadialGrid(read.cells.map(cell => cell.tree), { radialStepUm });
  const compartments = cohortCompartments(read.cells.map(cell => cell.tree));
  const cells: AnalysisRun["cells"] = [];
  const finished = await visit(read.cells, "Analyzing SWC", progress, ({ metadata, check, tree }) => {
    const id = String(metadata.neuron_id);
    const present = neuriteCodes(tree);
    const measured = compartments.filter(codes => !codes || codes.some(code => present.includes(code)));
    const measure = (analysis: (compartmentCodes: CompartmentCodes) => AnalysisTable) => joinTables(measured.map(analysis));
    try {
      cells.push({ metadata, check, tables: {
        cell_morphology: measure(compartmentCodes => cellMorphology(tree, id, { somaZoneUm, compartmentCodes })),
        sholl_crossings: measure(compartmentCodes => shollCrossings(tree, id, { radiiUm, compartmentCodes })),
        radial_cable_length: measure(compartmentCodes => radialCableLength(tree, id, { shellEdgesUm: [0, ...radiiUm], compartmentCodes })),
        terminal_path_lengths: measure(compartmentCodes => terminalPathLengths(tree, id, { compartmentCodes })),
        bifurcation_angles: measure(compartmentCodes => bifurcationAngles(tree, id, { somaZoneUm, compartmentCodes })),
      } });
    } catch (error) {
      throw new Error(`${metadata.neuron_name}: ${errorMessage(error)}`);
    }
  });
  return finished ? { cells, skipped: read.skipped } : null;
}
