/** Subset of NeuroMorpho neuron resources used by the demo catalog UI. */
export interface NeuroMorphoNeuron {
  neuron_id: number;
  neuron_name: string;
  archive: string;
  species?: string | null;
  strain?: string | null;
  domain?: string | null;
  physical_Integrity?: string | null;
  reconstruction_software?: string | null;
  brain_region?: string[] | null;
  cell_type?: string[] | null;
  reference_pmid?: string[] | null;
  reference_doi?: string[] | null;
  [key: string]: unknown;
}

export interface NeuroMorphoSelectPage {
  size?: number;
  totalElements?: number;
  totalPages?: number;
  number?: number;
}

export interface NeuroMorphoSelectResponse {
  _embedded?: {
    neuronResources?: NeuroMorphoNeuron[];
  };
  page?: NeuroMorphoSelectPage;
}

/** Payload from `/api/morphometry/id/{neuron_id}` (Measurements). */
export interface NeuroMorphoMorphometry {
  neuron_id?: number;
  neuron_name?: string;
  soma_Surface?: number | null;
  n_stems?: number | null;
  n_bifs?: number | null;
  n_branch?: number | null;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
  diameter?: number | null;
  length?: number | null;
  surface?: number | null;
  volume?: number | null;
  eucDistance?: number | null;
  pathDistance?: number | null;
  branch_Order?: number | null;
  contraction?: number | null;
  fragmentation?: number | null;
  partition_asymmetry?: number | null;
  pk_classic?: number | null;
  bif_ampl_local?: number | null;
  bif_ampl_remote?: number | null;
  fractal_Dim?: number | null;
  [key: string]: unknown;
}
