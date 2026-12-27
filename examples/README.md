# Example data

`39576005.json.gzip` holds the catalog entries and `.CNG.swc` files of the 136 cells
of PMID 39576005, downloaded from NeuroMorpho.Org in December 2026. The files are
packed together and otherwise unchanged. The site build analyzes them, so the
example's results always match the current code.

To download and pack them again:

```bash
uv run fetch_neuromorpho.py
node examples/pack.mjs tmp/nmo_39576005
```

## Credit

NeuroMorpho.Org (RRID:SCR_002145) shares these data under the
[Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0/).
When you use them, please cite:

- Luo F, Jiang L, Desai NS, et al. (2024). Comparative Physiology and Morphology of
  BLA-Projecting NBM/SI Cholinergic Neurons in Mouse and Macaque. *Journal of
  Comparative Neurology* 532(11), e70001.
  [doi:10.1002/cne.70001](https://doi.org/10.1002/cne.70001)
- Tecuatl C, Ljungquist B, Ascoli GA (2024). Accelerating the continuous community
  sharing of digital neuromorphology data. *FASEB BioAdvances* 6(7), 207–221.
  [doi:10.1096/fba.2024-00048](https://doi.org/10.1096/fba.2024-00048)
