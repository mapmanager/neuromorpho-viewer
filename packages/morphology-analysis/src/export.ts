/** Turn a measured group of cells into files, for the command-line tool and other hosts. */

import type { AnalyzedCell, CohortSettings, SkippedCell } from "./cohort.ts";
import type { TableId, TableValue } from "./schema.ts";

type Row = Readonly<Record<string, TableValue>>;

/** Columns and rows, ready to be written as text. */
export interface ExportTable { columns: readonly string[]; rows: readonly Row[] }

/** Identity of a cell, followed by any columns the host wants to add to its rows. */
export type CellLabels = Readonly<{ cell_id: string } & Record<string, TableValue>>;

/** Write a table as CSV, or as tab-separated text for pasting into a spreadsheet. Nulls are empty. */
export function toDelimitedText({ columns, rows }: ExportTable, delimiter: "," | "\t" = ","): string {
  const field = (value: TableValue) => {
    const text = value === null ? "" : String(value);
    return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const line = (values: readonly TableValue[]) => `${values.map(field).join(delimiter)}\n`;
  return line(columns) + rows.map(row => line(columns.map(name => row[name]))).join("");
}

/**
 * Join one table of every cell. The host's columns come last.
 * Row IDs are left out: they are long keys for plotting hosts, and repeat the other columns.
 */
export function cohortTable<Metadata>(
  cells: readonly AnalyzedCell<Metadata>[], id: TableId, labels: (metadata: Metadata) => CellLabels,
): ExportTable {
  const { columns, row_id_column } = cells[0].tables[id];
  const names = columns.map(({ name }) => name).filter(name => name !== row_id_column);
  const added = Object.keys(labels(cells[0].metadata)).filter(name => name !== "cell_id");
  return { columns: [...names, ...added], rows: cells.flatMap(({ metadata, tables }) => {
    const cell = labels(metadata);
    return tables[id].rows.map(row => ({ ...cell, ...row }));
  }) };
}

/** One row per file: how it writes its soma and its warnings, or why it was skipped. */
function filesTable<Metadata>(
  cells: readonly AnalyzedCell<Metadata>[], skipped: readonly SkippedCell<Metadata>[],
  labels: (metadata: Metadata) => CellLabels,
): ExportTable {
  const added = Object.keys(labels(cells[0].metadata)).filter(name => name !== "cell_id");
  return {
    columns: ["cell_id", "status", "soma_kind", "soma_x_um", "soma_y_um", "soma_z_um", "notes", ...added],
    rows: [
      ...cells.map(({ metadata, check, tables }) => {
        const [x, y, z] = tables.cell_morphology.parameters.somaCenterUm as readonly number[];
        return { ...labels(metadata), status: "measured", soma_kind: check.somaKind, soma_x_um: x, soma_y_um: y, soma_z_um: z,
          notes: check.warnings.map(({ message }) => message).join("; ") };
      }),
      ...skipped.map(({ metadata, reason }) => ({ ...labels(metadata), status: "skipped",
        soma_kind: null, soma_x_um: null, soma_y_um: null, soma_z_um: null, notes: reason })),
    ],
  };
}

/** Every result file: one CSV per table, files.csv describing each input, and settings.json. */
export function cohortFiles<Metadata>(
  { cells, skipped }: { cells: readonly AnalyzedCell<Metadata>[]; skipped: readonly SkippedCell<Metadata>[] },
  settings: CohortSettings, labels: (metadata: Metadata) => CellLabels,
): { name: string; text: string }[] {
  const { tables } = cells[0];
  const { algorithm_version, parameter_schema_version } = tables.cell_morphology;
  return [
    ...(Object.keys(tables) as TableId[]).map(id =>
      ({ name: `${id}.csv`, text: toDelimitedText(cohortTable(cells, id, labels)) })),
    { name: "files.csv", text: toDelimitedText(filesTable(cells, skipped, labels)) },
    { name: "settings.json", text: `${JSON.stringify({ settings, algorithm_version, parameter_schema_version }, null, 2)}\n` },
  ];
}
