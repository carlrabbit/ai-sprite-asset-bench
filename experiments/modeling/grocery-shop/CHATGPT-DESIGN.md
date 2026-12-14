# MOSS Market — independent ChatGPT design

An original corner-neighborhood grocery in a warm masonry shell with a dark moss-green fascia, a custom leaf mark and hand-authored MOSS lettering, a recessed glazed double entrance, two display windows, a side delivery door, a flat parapet roof and visible mechanical ventilation. This design does not use any geometry, image or texture from the external reference.

## Physical layout

- Ground origin: center of 10 x 8 m building footprint, front +Z. Foundation/floor Y=0..0.25; clear interior 3.25 m to underside at 3.5. Roof parapet reaches 4 m; equipment reaches 4.625 m. Roof overhang 0.125 m. Canopy extends to Z=5. Pavement is an independent asset spanning Z=4..6 in the scene.
- Customer opening 1.5 x 2.25 m. Two 3 x 1.75 m display openings. East-side delivery door 1.25 x 2.25 m. West and rear windows admit visual detail; glazing is deliberately opaque.
- Rear-left stockroom with a real partition opening; two central stocked shelf rows, checkout front-right, refrigeration along rear wall, stock crates, exterior bin and crate. Scale person exactly 1.75 m; static and intentionally simple.
- Architecture uses 8 voxels/m for massing and 16 for detailed openings, signage, equipment and furniture. Volume extents are tightly bounded by each authored group. Materials are original named RGB colors.
- One static root per asset. Building partitions: structure, openings, facade, customer doors, service door, roof and roof equipment. Roof-off appearance removes roof and equipment without changing the root/footprint. Doors are separate static layers, not animated. Fixtures/props and pavement are independent assets instantiated in compositions. Fridge stock is stylized opaque facade detail, not individually interactable goods.

## Preview candidates

Open the workspace rooted at `models/`; list all five .voxel documents explicitly and compile `scene.voxel` as entry. Qualified targets: `scene.voxel#shop_closed`, `#shop_cutaway`, `#shop_with_person`, `#shop_cutaway_with_person` (same document); `architecture.voxel#moss_market` for standard orientation. Include scene entry for the profiles; use `scene.voxel#oblique_16` etc. Start with orientation, then 45-degree 8/16/32 px/m and 30/60/90-degree 16 px/m, compare cutaway at same camera/settings, optionally 48 px/m inspection. See OBSERVATIONS.md for actual evidence status.

The design choices here are authored hypotheses, not a claim of artistic quality before visual inspection.
