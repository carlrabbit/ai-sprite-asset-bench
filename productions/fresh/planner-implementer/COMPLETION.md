# M0015 implementation completion record

**Date:** 2026-12-16  
**Branch:** `planning/M0015-fresh-planner-led-repeat`  
**Accepted planning revision:** `646cfd4dfe32ac342a75aef37ea2647073c6e659`  
**Framework baseline:** `b79b5028b9bd727f27ee2eee7708832f64f00f0f`  
**Selected model:** Not available in the execution context.

## Delivered

Authored the complete FRESH static grocery at the planner's coordinate origin, with floor/site, shell and facade, real openings, parked leaves, connected service/stockroom apertures, sales fixtures, checkout, produce, refrigeration, merchandise, reserve cartons/cases, removable roof and independently grouped rooftop equipment. Added cataloged reusable double-sided gondola, shaped/parameterized market bottle and stepped market produce. Production-specific site, fixtures, facade, sign and exact `fresh_game` source profile remain local to `productions/fresh`.

The final pure resolve reports 1,007 occupied pieces, zero diagnostics and six stable groups (`site`, `shell`, `fixtures`, `stock`, `roof`, `rooftop_equipment`). Reserve cases/cartons resolve into `stock`; none resolve into `fixtures`. Supported placement resolves 322 display goods (160 gondola, 54 chilled, 28 produce and 80 wall-shelf) plus 12 reserve units. Roof and rooftop equipment remove independently while retaining common bounds and registration.

## Technical decisions and verification

- Large exact-height wall fields use the supported 10 cm grid plus a thin 1 cm remainder for odd heights. This preserves the 325 cm clear height without fine-gridding whole walls.
- Occupied-geometry clearance passes include the front entry (140 cm clear width), rear delivery opening (159 cm between jambs), east through lane (100 cm), west shelf aisle, gondola access aisle, checkout customer approach, cold-case cross aisle and stockroom staff aisle. The final tested boxes were checked against all resolved piece AABBs with floor contact excluded; all returned zero intersections. A preliminary broad stockroom sweep overlapped stored cases; narrowing it to the designated staff aisle (behind the stock row) passed. This was a check-volume correction, not a model change.
- Window frame parameters change the actual frame and opening: a configured 180×120 cm frame resolves to a 170×110×10 cm opening. The facade's larger built-in display windows are separate local construction.
- The configured 220×155 gondola fits its 220×155×90 cm allocation and resolves eight matching supported shelf regions. Population was inspected against actual interfaces; gondola goods face opposite sides.
- `model.container.market_bottle` has independently configured body, cap, label and mark over its shaped 8×18×8 cm body. Isolated native evidence shows two materially distinct configurations. Catalog describe confirms typed parameters and 4 pieces; produce has independent skin/stem configuration and separate apple/pear/citrus silhouettes.
- An initial profile-mode preview rejected the CLI pixel-density override. The common profile stayed unchanged; isolated detail used a task-local temporary review profile at higher density, then the temporary sources and runner were removed.

Commands/outcomes:

- `bun scripts/asset.ts resolve --spec productions/fresh/planner-implementer/model.ts --workspace . --profile-source productions/fresh/profiles/fresh.ts --library library --detail` — passed; zero diagnostics, 1,007 pieces.
- `bun scripts/asset.ts compatible model.grocery.gondola --param width_cm=220 --param height_cm=155 --fits 220,155,90 --region storage_volume:2 --library library` — compatible; occupied size matched and eight regions available.
- `bun scripts/asset.ts resolve --use model.window.frame --param width_cm=180 --param height_cm=120 --library library` — passed; actual 170×110×10 opening.
- `bun run typecheck` — passed.
- `bunx biome check` on the nine changed maintained TypeScript files (production, profile and library) — passed.
- `bun run asset -- catalog check` — passed; 37 records.
- `bun run lint` — reports two existing warnings in `integration/groups/mcp.ts` and a formatting error in the unchanged root `tsconfig.json`. No unrelated file was reformatted; targeted Biome on changed maintained source passes.
- `bun run check:git-eol` — passed earlier in this execution; effective Windows checkout line endings follow repository policy.
- `bun test tests/owned-m0015-production.test.ts` — temporary, removed after use; one pass. Direct CLI realize/produce/preview/release ran under the authorized owned-host route.

## Native publication and retained evidence

Final package: `.tmp/m0015-retained-1ArUpQ/package` (ignored local directory; retained unmodified native package). Host-generated evidence: `.tmp/m0015-retained-1ArUpQ/evidence`.

Published `authoring#fresh` using `workspace/profiles/fresh.ts#fresh_game` in Blockbench Desktop 5.2.4. The manifest contains the unchanged 32 pixels/m, 45° elevation, four ordered azimuths (front 0°, left 90°, back 180°, right 270°), one static sample at t=0, 16-bit encoded depth, and paired nonempty color/depth sprites for all six groups in all views. Pair dimensions, offsets, covered-pixel masks and uncovered depth zeros were checked across all 24 sprites.

The tracked evidence folder `productions/fresh/planner-implementer/evidence/` contains the copied manifest and publication check, native front/left profile preview, full front/back compositions, separately roof-off front/back compositions, equipment-off front/back controls, and isolated bottle-variant detail. Full and excluded images share each direction's full canvas registration; front/back roof and equipment exclusions independently produce pixel changes. Composition used only native published layers, their registered offsets and depth/priority tie handling, with no resizing.

The owned host released the full production and isolated detail models, stopped its loopback bridge, and exited gracefully in 3,788 ms. The host-owned disposable profile was verified removed. No normal profile or persistent host settings were changed. Temporary runner and composer source were removed.

## Limitations and remaining review

Only static opaque/cutout authoring and native color/depth output were required; transparency blending, animation, atlas/runtime/game-engine behavior and platform release qualification are outside this milestone. The complete package resides in the ignored local `.tmp` path above; tracked review evidence is the accessible PR-sized subset. No planner/owner review or acceptance is claimed. Project explanatory prose was not synchronized. PR #18 remains draft; the milestone remains open for its owner to review and close.
