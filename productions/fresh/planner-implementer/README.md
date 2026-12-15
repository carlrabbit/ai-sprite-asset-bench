# FRESH — planner–implementer design

**Status:** complete planner-authored production design; pending readiness review and implementation handoff.
**Framework/library baseline:** `134988a788215febf5c835c2ab1ce75ae393825d` (M0008). Independent of M0009 implementation and results.

## Agreed architectural direction

A compact, established 10 × 8 m neighborhood grocery, contemporarily refurbished, commercially maintained and slightly weathered. Warm mineral plaster, dark green branding, darker plinth, metal window frames, restrained commercial floor and timber produce displays. Preserve the historical FRESH identity and general scope, not its geometry or source formats. Front pavement and rear delivery apron; no street scene.

The authoritative structural design is [model.json](model.json). Ground at Y=0, centered building origin, storefront +Z. All structural invocations are on the 10 cm grid; detailed components can use their own 10 or 1 cm grid. The building envelope, real openings, separated stockroom, supported fixture allocation regions, circulation and threshold reservations, roof deck opening and parapets are present. Geometry and allocated space are different things; the named aisle/access regions are explicit design reservations, not automatically enforced collisions. Use them as appropriate when configuring placement and checking assembly.

Main entrance: 200 × 250 cm construction opening; preserve 180 cm clear width, no raised obstruction across the threshold. Rear delivery: 140 × 240 cm construction opening, 120 cm clear width. Stockroom access: 110 × 230 cm construction opening, 100 cm clear width. These are intended static open passages; door/frame geometry must preserve the authored threshold volumes. The stockroom has independent rear access and a connected route to the sales floor.

Reserve two 180 × 110 cm gondola runs, each proposed as two 90 cm bays, 280 cm central aisle between them, 100 cm cross-aisles, perimeter fixtures, front produce and checkout, rear refrigeration and stockroom racks. Allocation dimensions are maximum physical extents, not a requirement to fill every centimeter. Stockroom and checkout access space is reserved independently of fixtures. Merchandise and detailed fixtures will be designed in later planning steps.

Roof deck 330–360 cm, parapets 360–400 cm, actual 160 × 200 cm skylight opening; rooftop equipment region supported at Y=360 cm, separate from skylight. Roof, skylight and ceiling lights belong to roof; condensers and vents belong to roof_equipment, independently removable. Interior and facade should remain when both are omitted. No final partition list until assembly design is complete.

The source-owned [common profile](../profiles/fresh.voxel) is fixed: 45° orthographic elevation, 32 px/m, four cardinal views, shared world lighting, depth −30..30 m, color and depth.

## Native execution prerequisite for eventual implementation

Use the [authorized owned Blockbench startup seed](../../../docs/milestones/seeds/fresh-owned-host-startup.md) from the accepted M0008 framework. The eventual ready milestone must explicitly permit the existing isolated programmatic host lifecycle, scoped permissions within a fresh disposable profile, ephemeral authenticated bridge, direct authoring CLI and owned cleanup. No dependency on a running interactive bridge or owner-provided token; no MCP, screenshots, GUI modeling or computer use. This execution clarification is independent of store design and changes no modeling assignments. Perform a routine early host preflight when implementation begins. No implementation authorized on this intermediate planning branch.

## Current verification and next steps

The planner checked JSON syntax, construction dimensions and opening ranges on the 10 cm lattice, quarter-turn conventions against repository code, and non-intersection of reserved floor fixture footprints with circulation/access reservations (excluding the separately elevated roof equipment). No repository resolve/compile or native realization has been run; this is a source-authored structural intermediate, not a complete store or accepted production artifact.

Architectural infill, facade, roof and services now have actual mounting frames, exact assembly invocations, and [architectural reusable manifest seeds](contracts/architecture/README.md). These seeds are not installed in the active library and the assembly intentionally cannot fully resolve until missing models are implemented. The sign and canopy are directly authored; no new general operations. The [empty interior fixture contracts](contracts/interior/README.md) add five missing reusable model seeds. Actual fixture rows, exact counts, facing, and support allocations are authored in model.json. Existing construction.shelving and model.shelf.standard are reused for perimeter and back-room shelving. The [merchandise contracts](contracts/merchandise/README.md) define product geometry/appearance and classification; concrete stock populations, candidate colors, seeds and explicit supported placements are authored in model.json. The stock partition is independent of fixtures. The [exterior contracts](contracts/exterior/README.md) and [appearance intent](APPEARANCE.md) complete the planned environment. Actual prop attachments, supported populations and seeded effects are in model.json. Next: review the complete assembly and prepare the milestone, ledger and verification obligations. Do not start implementation on this intermediate design.
