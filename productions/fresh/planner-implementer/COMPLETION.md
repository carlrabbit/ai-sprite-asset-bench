# M0015 A1 implementation completion record

**Delivery status:** Awaiting human review; all implementation obligations are delivered and factually reconciled. The milestone remains open.
**Date:** 2026-12-16
**Branch:** `planning/M0015-fresh-planner-led-repeat`
**Amended planning revision:** `c0ccde28038a60ec172fcc1c1b1e7a016802aecc`
**Framework baseline:** `b79b5028b9bd727f27ee2eee7708832f64f00f0f`
**Draft PR:** #18 (kept draft; not merged or closed)
**Selected model:** Not recorded by the authorized local authoring/publication route.

## Delivered result

Substantially rebuilt the FRESH grocery rather than retaining the A1-rejected blockout appearance. The source now composes a paved site, warm tiled floor, cream running-bond masonry and continuous terracotta plinth, true front display-window openings with frame/mullions, full-size paired 80 cm parked slider leaves at the 160 cm public/service/staff passages, a large framed FRESH sign, phase-aligned striped canopy surfaces with attachment braces, a connected west gutter/downpipe, occupied street furniture, complete display fixtures and stock, and an independently removable roof with rooftop service equipment and interior lights.

The sales floor includes two double-sided populated gondolas, an open produce stand, three populated refrigeration bays, two library-backed wall shelf bays, checkout/register/scanner/bagging elements, a stocked reserve rack and cased reserve goods on a slatted pallet with fork-entry runners. The final resolved `stock` partition owns 581 placed sale/reserve units: 288 gondola goods, 135 chilled goods, 80 wall-shelf goods, 36 produce units, 36 reserve-rack cartons and 6 pallet cases. There are zero resolve diagnostics.

Rebuilt the reusable grocery gondola support contract and fruit silhouettes. Added `model.container.grocery_carton` with independent dimensions, body/label colors and printed mark; two configured instances were inspected together in native offscreen detail. Production-specific storefront, furnishing, sign, site, roof, partitions and the common `fresh_game` profile remain local to the production.

## Corrective technical decisions and verification

- The configured 220 × 155 × 90 cm gondola resolves to its exact allocation and eight shelf support regions. Minimum 90 × 120 × 90 and maximum 400 × 200 × 90 configurations also match their allocations and expose all eight regions. At the configured orientation, the west region faces `-z` and east `+z`, with `+y` support normals. The 212 × 37 × 30 cm support boxes exclude the spine, shelf lips and end uprights. Shelf Ys and positive clear heights derive from the configured overall height.
- The 120 × 40 × 180 cm standard shelf resolves 116 × 38 × 43 cm first compartment and a real `+y` shelf-support face. The 240 × 150 cm storefront windows retain 230 × 140 cm clear apertures. All three door openings are 160 × 230 cm; paired 80 cm leaves park exactly within the 10 m front, rear and divider walls. Resolved leaf bounds stay within wall extents, with split plinth caps preserving full-height openings. The final occupied-geometry sweep caught and corrected both a threshold-cap collision and panel overhangs.
- Reserve rack cases begin at Y=5 cm directly on the 5 cm shelf boards. Pallet cases begin at Y=14 cm on the 14 cm pallet deck. The three delivery openings/passage regions and seven corridor volumes (front entry, rear delivery-to-stockroom route, customer route to entry, gondola center aisle, west gondola access, cold-case approach and checkout approach) were checked against all resolved piece AABBs. Every volume had zero intersections.
- The apple and citrus configurations resolve distinct 10 × 14 × 10 and 10 × 9 × 10 cm occupied silhouettes. The configured carton detail shows separate tan/cream `R` and green/gold `T` cartons; geometry is shared while body, label and mark differ.
- Final pure resolve using the current production and exact profile source reports 2,300 occupied pieces, 609 components, 1,189 regions and the six intended root partitions: site, shell, fixtures, stock, roof and rooftop equipment. Partition origin counts are site 1, shell 19, fixtures 5, stock 581, roof 1 and rooftop equipment 1.
- Exterior wall fields use the supported 10 cm construction grid and only small 1 cm remainder caps where needed to preserve the 325 cm clear height. Roof surface stripes were changed to the roof’s actual 10 cm effect grid after the authoring resolver rejected the earlier finer width. The west-side gutter and downpipe now meet at the building edge. These are geometry/effect adaptations to actual API and resolved surface constraints; the agreed look and functional openings remain intact.

Checks run:

- `bun run build` — passed; matching plugin bundle built once. Framework/plugin sources were not changed.
- `bun run typecheck` — passed after final maintained source changes.
- `bunx biome check` on the 10 maintained TypeScript sources (production model and four submodels, the source profile, and reusable model sources; the profile was checked and remains unchanged) — passed.
- `bun run asset -- catalog check` — passed; 38 records. The new carton appears under `containers.rigid_container.carton`.
- `bun run asset -- resolve --spec productions/fresh/planner-implementer/model.ts#default --workspace productions/fresh --profile-source productions/fresh/profiles/fresh.ts --library library --detail` — passed; zero diagnostics.
- Focused `compatible` and `inspect` calls verified gondola allocation extremes/support counts, shelf support orientation and dimensions, and actual entry/delivery/staff opening corners and dimensions.
- A one-off manifest/pixel validation checked all 24 registered color/depth pairs, dimensions, nonempty alpha masks, identical channel coverage, packed-depth channels and zero uncovered depth. Registered full and roof-off front/back evidence was composited from the native sprites with manifest offsets, nearest depth and semantic layer priorities; roof-only and rooftop-equipment-only removals each produce visible pixel changes.

## Native publication, evidence and cleanup

The final native package was produced from `authoring#fresh` using the unchanged `workspace/profiles/fresh.ts#fresh_game` profile: orthographic 32 px/m; elevation 45°; ordered azimuths 0°, 90°, 180° and 270°; one static t=0 sample; color and packed depth; world lighting, ambient 0.6 and the source light `[0.55, 0.75, 0.45]`. The package manifest contains six source-owned layers and correct priorities. It has 49 files: one manifest, 24 color PNGs and 24 depth PNGs. Final package retained locally at `.tmp/m0015-a1-final-run7/package/`.

Updated tracked review artifacts are in `evidence/`: `native-manifest.json`, `publication-check.txt`, `full-front.png`, `full-back.png`, `roof-off-front.png`, `roof-off-back.png`, `carton-variants.png` and `interior-review.png`. The four registered compositions use a shared 692 × 565 canvas and origin registration. The carton image is a native 320 px/m front preview of two independently configured reusable cartons. The temporary 75°/64 px/m roof-off interior inspection shows fixture layout and stock where the common 45° roof-on view naturally emphasizes the removable roof; it did not alter the common publication profile.

The authorized direct CLI route ran against Blockbench Desktop 5.2.4 in a fresh owned disposable profile. The final run realized and published the complete source, generated both temporary reviews, released all three realized models, stopped the loopback bridge and shut the host down gracefully. The existing host helper reported zero cleanup failures and verified removal of the disposable profile. The temporary runners, interior-review source and one-off sprite compositor are not retained as project infrastructure. No GUI, screenshots, MCP, alternate renderer, persistent host changes or framework development were used.

**Limitations / review state:** This is the static opaque/cutout sprite production requested. Runtime/game-engine behavior, transparency blending, animation, atlas generation and platform release qualification remain outside M0015. The native package is retained in the ignored local `.tmp` directory; the tracked review subset is in production evidence. Owner/planner review and acceptance are not claimed. PR #18 remains draft; the milestone is not closed. Project explanatory prose was not synchronized.
