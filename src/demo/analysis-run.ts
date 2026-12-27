/** Run the analysis package on catalog cells, keeping the page responsive. No DOM access. */
import {
  analyzeCohort, checkCohort,
  type AnalyzedCell, type CheckedCell, type CohortSettings, type SkippedCell,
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
export type AnalysisSettings = CohortSettings;

/** Readable files with their descriptions, and the files that could not be read. */
export type CheckResult = {
  cells: CheckedCell<AnalysisCellMetadata>[];
  skipped: SkippedCell<AnalysisCellMetadata>[];
};

/** Every table for every readable cell. Structured-clone safe. */
export type AnalysisRun = {
  /** Null for local files, which cannot be saved. */
  pmid: string | null;
  scope: "selected" | "cohort";
  label: string;
  created_at: string;
  settings: AnalysisSettings;
  cells: AnalyzedCell<AnalysisCellMetadata>[];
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

/** Let the page respond between short bursts of work. */
function keepResponsive(progress: Progress): (message: string) => Promise<boolean> {
  let lastPause = -Infinity;
  return async message => {
    if (message && performance.now() - lastPause < 12) return true;
    if (!progress(message)) return false;
    if (message) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastPause = performance.now();
    }
    return true;
  };
}

const cohortInputs = (inputs: readonly CellInput[]) => inputs.map(({ metadata, text }) =>
  ({ cellId: String(metadata.neuron_id), name: metadata.neuron_name, metadata, text }));

/** Describe SWC files without measuring them. Returns null if cancelled. */
export function checkCells(inputs: readonly CellInput[], progress: Progress): Promise<CheckResult | null> {
  return checkCohort(cohortInputs(inputs), keepResponsive(progress));
}

/**
 * Run every analysis on the readable files. Returns null if cancelled.
 * @throws If no file is readable or an analysis fails, naming the cell.
 */
export function analyzeCells(
  inputs: readonly CellInput[], settings: AnalysisSettings, progress: Progress,
): Promise<Pick<AnalysisRun, "cells" | "skipped"> | null> {
  return analyzeCohort(cohortInputs(inputs), settings, keepResponsive(progress));
}
