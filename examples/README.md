# Example data

Each file holds the catalog entries and `.CNG.swc` files of one paper's cells,
downloaded from NeuroMorpho.Org in December 2026:

| File | Cells |
| --- | --- |
| `27706253.json.gzip` | 41 rat pyramidal neurons, Staiger et al., 2016 |
| `39576005.json.gzip` | 136 mouse and monkey neurons, Luo et al., 2024 |

The SWC files are packed together and otherwise unchanged. The site build analyzes
them, so the results always match the current code.

To download and pack them again:

```bash
uv run fetch_neuromorpho.py 27706253
node examples/pack.mjs tmp/nmo_27706253
```

## Credit

NeuroMorpho.Org (RRID:SCR_002145) shares these data under the
[Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0/).
When you use them, please cite:

- Staiger JF, Loucif AJ, Schubert D, Möck M (2016). Morphological Characteristics of
  Electrophysiologically Characterized Layer Vb Pyramidal Cells in Rat Barrel Cortex.
  *PLoS ONE* 11(10), e0164004.
  [doi:10.1371/journal.pone.0164004](https://doi.org/10.1371/journal.pone.0164004)
- Luo F, Jiang L, Desai NS, et al. (2024). Comparative Physiology and Morphology of
  BLA-Projecting NBM/SI Cholinergic Neurons in Mouse and Macaque. *Journal of
  Comparative Neurology* 532(11), e70001.
  [doi:10.1002/cne.70001](https://doi.org/10.1002/cne.70001)
- Tecuatl C, Ljungquist B, Ascoli GA (2024). Accelerating the continuous community
  sharing of digital neuromorphology data. *FASEB BioAdvances* 6(7), 207–221.
  [doi:10.1096/fba.2024-00048](https://doi.org/10.1096/fba.2024-00048)
