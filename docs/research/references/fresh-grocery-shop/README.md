# FRESH grocery shop — preserved modeling reference

Research material only. Source: Claude Code, self-reported model `claude-sonnet-5-5`, [experimental PR #7](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/7), original commit [cfbbe845](https://github.com/carlrabbit/ai-sprite-asset-bench/commit/cfbbe845a982da1001d2091e309388c02eacaab0), authored 2026-12-14. The source and native PNGs below are byte-identical copies of the original committed Git blobs. They are retained here so future planning is not dependent on the disposable experiment branch. No redesign, conversion or promotion to the production library has been performed.

## Visual reference

**Exterior — 45° elevation, 32 px/m**

![Original FRESH exterior preview rendered by the native Blockbench plugin](previews/final/roof-on-e45-p32.png)

**Interior — roof removed, 45° elevation, 32 px/m**

![Original FRESH interior preview rendered by the native Blockbench plugin](previews/final/roof-off-e45-p32.png)

These are original offscreen-rendered previews, not screenshots or images regenerated for the research PR. See [original observations](OBSERVATIONS.md) for the author-reported settings, process and limitations, [final render job](jobs/final.json) for the requests, and [profiles.voxel](models/profiles.voxel) for production profiles. Only these two PNGs are preserved; other paths and execution commands in the original observations/job refer to the original experiment. The historical runner and large render logs are deliberately not copied. This is a reference snapshot, not a standalone runnable experiment or a new golden-image regression fixture.

## Physical inventory

The 10 × 8 m neighborhood grocery has 3.25 m clear interior height, flush floor/pavement tops at Y=0, parapet to 4 m, roof equipment to approximately 4.95 m, and 2 m deep front pavement. The original structural and detail densities are 8 and 16 voxels/m respectively (12.5 and 6.25 cm); the blockout uses 4/m. The author reports 67 geometry declarations, 114,520 occupied cells, 2,934 native cubes for the full shop and 57 textures. These are historical author-reported figures, not a fresh benchmark or a target for future geometry budgets.

| Original source | Actual contents | Questions to guide with this component |
|---|---|---|
| [blockout.voxel](models/blockout.voxel) | Building massing | Metric grid, envelopes vs final solids, coarse-to-fine refinement |
| [shell.voxel](models/shell.voxel) | Slab, checkerboard floor, four walls with openings, storeroom partitions, pavement and service apron | Parametric construction, voids, semantic regions, material patterns |
| [openings.voxel](models/openings.voxel) | Windows, door frames/leaves, louvres | Reusable parametric components, exact attachments and fit |
| [facade.voxel](models/facade.voxel) | Sign, apple emblem, striped awning, sills, downpipe, fixtures | Reusable lettering, geometry/material patterns and mounting |
| [roof.voxel](models/roof.voxel) | Roof, parapet, skylight, ceiling lights, condensers and vents | Placement volumes, independent equipment, removable layers |
| [interior.voxel](models/interior.voxel) | Gondola and wall bays, refrigeration, checkout, produce table, storage and baskets | Independent base assets, nested placement regions, stock selection, aisle arrangement |
| [props.voxel](models/props.voxel) | Produce stand, crate, bench, bins, hand truck, pallet, planter | Catalog categories, physical compatibility and composition |
| [materials.voxel](models/materials.voxel) | Named materials and palette | Shared palettes, visual vocabulary and material applicability |
| [library.voxel](models/library.voxel) | Parametric box and static rig | Reusable contracts and organization |
| [person.voxel](models/person.voxel) | 1.75 m reference person | Scale consistency |
| [shop.voxel](models/shop.voxel) | Assembled shop, nested layers, roof-off and cutaway appearances, scene compositions | Hierarchy, variants, transforms, layer ownership |
| [profiles.voxel](models/profiles.voxel) | Elevation and resolution profiles | Pixel-space projection, registration, depth and publication |

## Concrete nested placement case

The original double-sided `gondola_bay` in [interior.voxel](models/interior.voxel) is a 12 × 26 × 20 cell volume at 16 voxels/m (X/Y/Z: 0.75 × 1.625 × 1.25 m), open toward ±X. It contains the base, central backing, shelves and colored products in the same geometry. The author uses fill, repeat, mirror and material replacement. The single-sided `wall_bay` likewise combines shelving and product rows. [shop.voxel](models/shop.voxel) places six copies of the gondola in two runs of three using explicit physical coordinates; it also places wall bays and refrigeration manually. This is direct evidence of repeated low-level construction and arrangement, not a defect in the current compiler.

For discussion, consider decomposing this into an empty reusable shelf with bounded 3D compartments, independently discoverable product assets, a deterministic population operation and a larger placement operation for the shelving runs in the shop. The empty and stocked shelf may be variants of a reusable model. This allows physical fit (including shelf height), selection by category/design profile, resolution composition and projected metadata to be discussed together. Candidate catalog descriptors might be shelf / metal / plain / industrial and canned food / metal, but no classification, algorithm, schema, exact dimensions or API is established by these examples.

The original dimensions and placement coordinates do not all align to proposed 1 m / 10 cm / 1 cm grids. Preserve the historical design unchanged; explicitly decide what snapping, resizing, grid ownership and precision mean for a new reconstruction rather than silently rounding or introducing arbitrary offsets. The existing authoring density is not a proposed future scale contract.

## Use in later planning

Work through the actual reference from large physical envelopes to small details: massing and grids; construction and refinement; reusable components; nested placement (roof equipment, furniture rows); population and discovery (shelf compartments and products); detailing (pavement, plaster, signs and awning); variants; publication. The shelf is a focused vertical slice across several of these topics, not a commitment to implement it first or to design every capability around retail.

An eventual reconstruction could compare the original workflow with the new framework on similar physical scope, intended appearance and output profiles. Retain the original as baseline; do not make exact pixels or native cube counts a mandatory acceptance criterion. Compare visual usefulness, reuse, agent effort and amount of image analysis, with actual per-agent usage evidence where available. No reconstruction experiment or implementation is authorized by this note.

Return to [physical modeling and reusable library research](../../physical-modeling-and-reusable-library.md).
