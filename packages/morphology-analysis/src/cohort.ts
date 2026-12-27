/** Read, check and measure a group of SWC files with the same settings. */

import {
  bifurcationAngles, cellMorphology, radialCableLength, resolveRadialGrid, shollCrossings, terminalPathLengths,
} from "./analyses.ts";
import { cohortCompartments, neuriteCodes, type CompartmentCodes } from "./compartments.ts";
import type { AnalysisTable, TableId } from "./schema.ts";
import { checkSwc, type SwcCheck } from "./soma.ts";
import { parseSwc, type Morphology } from "./swc.ts";

/** One SWC file waiting to be read. */
export interface CellInput<Metadata> {
  /** Identity written to every row. */
  readonly cellId: string;
  /** Name used in error messages. */
  readonly name: string;
  readonly text: string;
  /** The host's own description of the cell, returned untouched. */
  readonly metadata: Metadata;
}

/** Settings shared by every cell. */
export interface CohortSettings {
  somaZoneUm: number;
  radialStepUm: number;
}

/** A readable file and what was found in it. */
export interface CheckedCell<Metadata> { metadata: Metadata; check: SwcCheck }

/** A checked file with every table. */
export interface AnalyzedCell<Metadata> extends CheckedCell<Metadata> { tables: Record<TableId, AnalysisTable> }

/** A file that could not be read. */
export interface SkippedCell<Metadata> { metadata: Metadata; reason: string }

/**
 * Called before each cell, and with an empty message after the last one.
 * Resolving to false cancels the work. A host can pause here to stay responsive.
 */
export type Progress = (message: string) => boolean | Promise<boolean>;

/** Visit items in order. Resolves to false if cancelled. */
async function visit<T>(items: readonly T[], verb: string, progress: Progress, work: (item: T) => void): Promise<boolean> {
  for (const [index, item] of items.entries()) {
    if (!await progress(`${verb} ${index + 1} of ${items.length}…`)) return false;
    work(item);
  }
  return progress("");
}

async function readCells<Metadata>(inputs: readonly CellInput<Metadata>[], progress: Progress) {
  const cells: (CheckedCell<Metadata> & { cellId: string; name: string; tree: Morphology })[] = [];
  const skipped: SkippedCell<Metadata>[] = [];
  const finished = await visit(inputs, "Reading SWC", progress, ({ cellId, name, metadata, text }) => {
    let tree: Morphology;
    try {
      tree = parseSwc(text);
    } catch (error) {
      skipped.push({ metadata, reason: (error as Error).message });
      return;
    }
    cells.push({ cellId, name, metadata, tree, check: checkSwc(tree) });
  });
  return finished ? { cells, skipped } : null;
}

/** Describe SWC files without measuring them. Resolves to null if cancelled. */
export async function checkCohort<Metadata>(
  inputs: readonly CellInput<Metadata>[], progress: Progress = () => true,
): Promise<{ cells: CheckedCell<Metadata>[]; skipped: SkippedCell<Metadata>[] } | null> {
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
 * Resolves to null if cancelled.
 * @throws If no file is readable or an analysis fails, naming the cell.
 */
export async function analyzeCohort<Metadata>(
  inputs: readonly CellInput<Metadata>[], settings: CohortSettings, progress: Progress = () => true,
): Promise<{ cells: AnalyzedCell<Metadata>[]; skipped: SkippedCell<Metadata>[] } | null> {
  const read = await readCells(inputs, progress);
  if (!read) return null;
  if (!read.cells.length) throw new Error(`No readable SWC files. ${read.skipped[0]?.reason ?? ""}`);
  const { somaZoneUm, radialStepUm } = settings;
  const radiiUm = resolveRadialGrid(read.cells.map(cell => cell.tree), { radialStepUm });
  const compartments = cohortCompartments(read.cells.map(cell => cell.tree));
  const cells: AnalyzedCell<Metadata>[] = [];
  const finished = await visit(read.cells, "Analyzing SWC", progress, ({ cellId, name, metadata, check, tree }) => {
    const present = neuriteCodes(tree);
    const measured = compartments.filter(codes => !codes || codes.some(code => present.includes(code)));
    const measure = (analysis: (compartmentCodes: CompartmentCodes) => AnalysisTable) => joinTables(measured.map(analysis));
    try {
      cells.push({ metadata, check, tables: {
        cell_morphology: measure(compartmentCodes => cellMorphology(tree, cellId, { somaZoneUm, compartmentCodes })),
        sholl_crossings: measure(compartmentCodes => shollCrossings(tree, cellId, { radiiUm, compartmentCodes })),
        radial_cable_length: measure(compartmentCodes => radialCableLength(tree, cellId, { shellEdgesUm: [0, ...radiiUm], compartmentCodes })),
        terminal_path_lengths: measure(compartmentCodes => terminalPathLengths(tree, cellId, { compartmentCodes })),
        bifurcation_angles: measure(compartmentCodes => bifurcationAngles(tree, cellId, { somaZoneUm, compartmentCodes })),
      } });
    } catch (error) {
      throw new Error(`${name}: ${(error as Error).message}`);
    }
  });
  return finished ? { cells, skipped: read.skipped } : null;
}
