/** Serializable result and editable analysis parameter contracts. */

import { compartmentName, type CompartmentCodes } from "./compartments.ts";
import { DEFAULT_SOMA_ZONE_UM } from "./soma.ts";
import type { Point } from "./swc.ts";

/** Input shared by every analysis. */
export interface CompartmentOptions {
  /** Measure only these SWC type codes, as if other neurites were absent. Defaults to all neurites. */
  compartmentCodes?: CompartmentCodes;
}

/** Input shared by the two radial analyses. */
export interface RadialOptions extends CompartmentOptions {
  /** Explicit center in µm. Defaults to the mean type-1 sample, or the tracing root without one. */
  centerUm?: Point | null;
  /** Spacing of the automatic radial grid in µm. Defaults to 10. Ignored with explicit radii. */
  radialStepUm?: number;
}

/** Settings for exact 3D Sholl crossings. */
export interface ShollOptions extends RadialOptions {
  /** Strictly increasing positive radii in µm. Omit for an automatic grid. */
  radiiUm?: readonly number[] | null;
}

/** Settings for clipped radial-shell cable lengths. */
export interface ShellOptions extends RadialOptions {
  /** Strictly increasing nonnegative shell boundaries in µm. Omit for automatic shells. */
  shellEdgesUm?: readonly number[] | null;
}

/** Settings for anatomical terminal path lengths. Paths always run back to the soma. */
export type TerminalOptions = CompartmentOptions;

/** Settings for per-cell branching and size, and for bifurcation angles. */
export interface SomaZoneOptions extends CompartmentOptions {
  /** Soma zone radius in µm for tracings without type-1 samples. Forks inside belong to the soma. Defaults to 5. */
  somaZoneUm?: number;
}

/** Editable parameter metadata for a thin host. A null default can mean automatic resolution. */
export interface ParameterSchema {
  readonly key: string;
  readonly type: "number[]" | "integer[]" | "number";
  readonly label: string;
  readonly description: string;
  readonly units: string | null;
  readonly required: boolean;
  readonly default?: number | null;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly strictlyIncreasing?: boolean;
}

const center = {
  key: "centerUm", type: "number[]", label: "Center",
  description: "Explicit XYZ center. Leave unset to use the soma, or the tracing root without one.",
  units: "µm", required: false, default: null, minItems: 3, maxItems: 3,
} as const;
const compartment = {
  key: "compartmentCodes", type: "integer[]", label: "Compartment",
  description: "SWC type codes measured together, ascending. Leave unset to include all neurites.",
  units: null, required: false, default: null, minItems: 1, minimum: 0, strictlyIncreasing: true,
} as const;

const radialStep = {
  key: "radialStepUm", type: "number", label: "Radial step",
  description: "Spacing of Sholl radii and cable shells (wider for very large extents).",
  units: "µm", required: false, default: 10, exclusiveMinimum: 0,
} as const;
const somaZone = {
  key: "somaZoneUm", type: "number", label: "Soma zone",
  description: "Used only for files without soma points. Forks this close to the root belong to the soma.",
  units: "µm", required: false, default: DEFAULT_SOMA_ZONE_UM, minimum: 0,
} as const;

/** Parameter schema version stored with effective settings. */
export const PARAMETER_SCHEMA_VERSION = 4;
/** Version of the analysis method, stored in every result. Agree before changing it. */
export const ALGORITHM_VERSION = "0.4.0";

/** Ordered editable inputs keyed by analysis table ID. */
export const parameterSchemas = {
  cell_morphology: [somaZone, compartment],
  sholl_crossings: [
    { key: "radiiUm", type: "number[]", label: "Sholl radii",
      description: "Explicit radii. Leave unset to step through the cable extent.",
      units: "µm", required: false, default: null, minItems: 1, exclusiveMinimum: 0, strictlyIncreasing: true },
    radialStep, center, compartment,
  ],
  radial_cable_length: [
    { key: "shellEdgesUm", type: "number[]", label: "Shell boundaries",
      description: "Explicit boundaries. Leave unset to step from zero through the cable extent.",
      units: "µm", required: false, default: null, minItems: 2, minimum: 0, strictlyIncreasing: true },
    radialStep, center, compartment,
  ],
  terminal_path_lengths: [
    { ...compartment, description: "Include only tips of these SWC type codes. The full upstream path is measured." },
  ],
  bifurcation_angles: [somaZone, compartment],
} as const satisfies Record<string, readonly ParameterSchema[]>;

/** Stable identifier of an analysis and its table. */
export type TableId = keyof typeof parameterSchemas;

/** Accepted values in rectangular table rows. */
export type TableValue = string | number | boolean | null;

/** Column metadata shared by export and plotting hosts. */
export interface ColumnSchema {
  readonly name: string;
  readonly type: "number" | "string" | "boolean";
  readonly nullable: boolean;
  readonly description: string;
  readonly units: string | null;
  readonly axis_label: string;
  readonly category: string;
  readonly categorical: boolean;
  readonly show_in_gui: boolean;
}

/** Machine-readable topology or measurement issue associated with an SWC node. */
export interface Diagnostic {
  readonly nodeId: number;
  readonly code: "multifurcation" | "undefined_local_angle" | "undefined_remote_angle";
}

/** JSON-compatible analysis table, including effective settings and provenance. */
export interface AnalysisTable {
  readonly table_id: TableId;
  readonly schema_version: 1;
  readonly parameter_schema_version: typeof PARAMETER_SCHEMA_VERSION;
  readonly algorithm_version: string;
  readonly cell_id: string;
  readonly row_grain: string;
  readonly row_id_column: "row_id";
  readonly columns: readonly ColumnSchema[];
  readonly rows: readonly Readonly<Record<string, TableValue>>[];
  readonly parameters: Readonly<Record<string, TableValue | readonly number[]>>;
  readonly diagnostics: readonly Diagnostic[];
}

function column(name: string, axis_label: string, description: string, units: string | null,
  category: string, type: ColumnSchema["type"] = "number",
  hints: Partial<Pick<ColumnSchema, "nullable" | "categorical" | "show_in_gui">> = {}): ColumnSchema {
  return { name, axis_label, description, units, category, type,
    nullable: false, categorical: false, show_in_gui: true, ...hints };
}

const identifiers = [
  column("row_id", "Row ID", "Stable identity within a table.", null, "Identity", "string", { show_in_gui: false }),
  column("cell_id", "Cell", "Host-supplied tracing identity.", null, "Identity", "string", { categorical: true }),
];
const compartmentColumn = column("compartment", "Compartment", "Part of the cell measured. All means every neurite.", null,
  "Anatomy", "string", { categorical: true });
const angle = { nullable: true };

const size = (name: string, label: string, units: string, description: string, nullable = false) =>
  column(name, `${label} (${units})`, description, units, "Size", "number", { nullable });
const count = (name: string, label: string, description: string, nullable = false) =>
  column(name, label, description, null, "Branching", "number", { nullable });

const tableDefinitions = {
  cell_morphology: { grain: "cell × compartment", columns: [
    count("primary_process_count", "Primary processes", "Processes leaving the soma."),
    count("branch_point_count", "Branch points", "Forks outside the soma. A fork into three or more counts once."),
    count("first_order_process_count", "First-order processes", "Processes after one fork."),
    count("second_order_process_count", "Second-order processes", "Processes after two forks."),
    count("branch_points_per_primary", "Branch points per primary", "Branch points divided by primary processes.", true),
    count("max_branch_order", "Maximum branch order", "Most forks between the soma and any tip.", true),
    column("mean_branch_length_um", "Mean branch length (µm)", "Mean cable length between forks, or from a fork to a tip.", "µm",
      "Branching", "number", { nullable: true }),
    count("mean_tortuosity", "Mean tortuosity", "Length of each branch divided by the straight line between its ends, averaged. One is straight.", true),
    count("partition_asymmetry", "Partition asymmetry",
      "How unevenly tips split at two-way forks, on average. Zero is even, one is a single tip against the rest.", true),
    column("cable_length_per_primary_um", "Cable length per primary (µm)", "Cable length divided by primary processes.", "µm",
      "Branching", "number", { nullable: true }),
    count("tip_count", "Tips", "Neurite endings outside the soma."),
    count("soma_zone_fork_count", "Soma zone forks", "Forks left out because they lie inside the soma zone."),
    size("cable_length_um", "Cable length", "µm", "Total neurite length without soma connecting lines."),
    size("process_area_um2", "Process area", "µm²", "Surface area of all neurites from their radii. Null when every radius is zero.", true),
    size("hull_volume_um3", "3D hull volume", "µm³", "Volume of the 3D convex hull. Null for a flat tracing.", true),
    size("hull_area_um2", "3D hull surface area", "µm²", "Surface area of the 3D convex hull.", true),
    column("hull_sphericity", "3D hull sphericity", "Surface area of a sphere of equal volume divided by hull area. One is a sphere.",
      null, "Size", "number", { nullable: true }),
    size("projected_area_um2", "2D hull area", "µm²", "Area of the 2D convex hull in XY, ignoring Z."),
    size("max_diameter_um", "Maximum diameter", "µm", "Largest distance between any two points."),
    size("extent_x_um", "X extent", "µm", "Size along X."),
    size("extent_y_um", "Y extent", "µm", "Size along Y."),
    size("extent_z_um", "Z extent", "µm", "Size along Z."),
    size("centroid_distance_um", "Soma to 3D hull centroid", "µm", "Distance from the soma to the hull's center of mass.", true),
    size("cable_density_mm_per_mm3", "Cable density", "mm/mm³", "Cable length divided by 3D hull volume.", true),
    column("mean_root_angle_rad", "Mean root angle (rad)",
      "Mean angle between the cable and the straight line out from the soma. Zero runs straight out.", "rad", "Angles", "number", angle),
    column("centripetal_bias", "Centripetal bias", "How closely root angles cluster around straight out. Larger is more direct.",
      null, "Angles", "number", angle)] },
  sholl_crossings: { grain: "cell × compartment × radius", columns: [
    column("radius_um", "Radius (µm)", "Distance from the configured center.", "µm", "Radial geometry"),
    column("crossing_count", "Sholl crossings", "Number of centerline crossings.", null, "Radial geometry")] },
  radial_cable_length: { grain: "cell × compartment × shell", columns: [
    column("inner_radius_um", "Inner radius (µm)", "Inner shell boundary.", "µm", "Radial geometry"),
    column("outer_radius_um", "Outer radius (µm)", "Outer shell boundary.", "µm", "Radial geometry"),
    column("cable_length_um", "Cable length (µm)", "Length of cable inside the shell.", "µm", "Radial geometry")] },
  terminal_path_lengths: { grain: "cell × compartment × tip", columns: [
    column("tip_node_id", "Tip node ID", "Original SWC terminal node ID.", null, "Identity", "number", { show_in_gui: false }),
    column("path_length_um", "Terminal path length (µm)", "Cable length along the upstream path to the tip.", "µm", "Path geometry")] },
  bifurcation_angles: { grain: "cell × compartment × binary fork", columns: [
    column("fork_node_id", "Fork node ID", "Original SWC fork node ID.", null, "Identity", "number", { show_in_gui: false }),
    column("daughter_a_id", "First daughter ID", "First daughter SWC node ID.", null, "Identity", "number", { show_in_gui: false }),
    column("daughter_b_id", "Second daughter ID", "Second daughter SWC node ID.", null, "Identity", "number", { show_in_gui: false }),
    column("daughter_a_code", "First daughter compartment", "Raw SWC type of the first daughter.", null, "Anatomy", "number", { categorical: true }),
    column("daughter_b_code", "Second daughter compartment", "Raw SWC type of the second daughter.", null, "Anatomy", "number", { categorical: true }),
    column("is_root_fork", "Root fork", "Whether the fork is the tracing root.", null, "Anatomy", "boolean", { categorical: true }),
    column("local_angle_rad", "Local angle (rad)", "Opening angle at the first noncoincident daughter points.", "rad", "Angles", "number", angle),
    column("remote_angle_rad", "Remote angle (rad)", "Opening angle at the last points of the daughter sections.", "rad", "Angles", "number", angle)] },
} satisfies Record<TableId, { grain: string; columns: ColumnSchema[] }>;

/** Construct a result with a consistent schema and stable IDs. */
export function table(id: TableId, cellId: string, codes: CompartmentCodes, parameters: AnalysisTable["parameters"],
  observations: readonly { key: readonly TableValue[]; values: Record<string, TableValue> }[],
  diagnostics: readonly Diagnostic[] = []): AnalysisTable {
  if (typeof cellId !== "string" || !cellId.trim()) throw new Error("cellId must be nonempty");
  const definition = tableDefinitions[id];
  const compartment = compartmentName(codes);
  return {
    table_id: id, schema_version: 1, parameter_schema_version: PARAMETER_SCHEMA_VERSION,
    algorithm_version: ALGORITHM_VERSION, cell_id: cellId, row_grain: definition.grain, row_id_column: "row_id",
    columns: [...identifiers, compartmentColumn, ...definition.columns],
    rows: observations.map(({ key, values }) => ({
      row_id: JSON.stringify([cellId, id, compartment, ...key]), cell_id: cellId, compartment, ...values,
    })),
    parameters: { ...parameters, compartmentCodes: codes && [...codes] }, diagnostics,
  };
}

/** Validate editable input using the same schema that the host reads. */
export function validateOptions(id: TableId, options: object): void {
  const fields: readonly ParameterSchema[] = parameterSchemas[id];
  const values = options as Record<string, unknown>;
  for (const key of Object.keys(values)) {
    if (!fields.some(field => field.key === key)) throw new Error(`Unknown parameter ${key}`);
  }
  for (const field of fields) {
    const value = values[field.key];
    if (value === undefined && !field.required) continue;
    if (value === null && field.default === null) continue;
    const numberOk = (item: unknown): item is number =>
      typeof item === "number" && (field.type === "integer[]" ? Number.isSafeInteger(item) : Number.isFinite(item))
      && (field.minimum === undefined || item >= field.minimum)
      && (field.exclusiveMinimum === undefined || item > field.exclusiveMinimum);
    let valid: boolean;
    if (field.type !== "number") {
      valid = Array.isArray(value)
        && value.length >= (field.minItems ?? 0) && value.length <= (field.maxItems ?? Infinity)
        && Array.from(value).every((item, index) => numberOk(item)
          && (!field.strictlyIncreasing || index === 0 || item > value[index - 1]));
    } else valid = numberOk(value);
    if (!valid) throw new Error(`Invalid parameter ${field.key}: ${field.description}`);
  }
}
