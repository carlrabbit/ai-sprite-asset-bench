# FRESH — planner–implementer design

**Status:** implemented for M0010, awaiting ordinary PR review. See [ready milestone](../../../docs/milestones/M0010-fresh-planner-implementer.md) and the execution ledger.
**Framework/library baseline:** `134988a788215febf5c835c2ab1ce75ae393825d` (M0008). Independent of M0009 implementation and results.

## Agreed architectural direction

A compact, established 10 × 8 m neighborhood grocery, contemporarily refurbished, commercially maintained and slightly weathered. Warm mineral plaster, dark green branding, darker plinth, metal window frames, restrained commercial floor and timber produce displays. Preserve the historical FRESH identity and general scope, not its geometry or source formats. Front pavement and rear delivery apron; no street scene.

The authoritative structural design is [model.json](model.json). Ground at Y=0, centered building origin, storefront +Z. All structural invocations are on the 10 cm grid; detailed components can use their own 10 or 1 cm grid. The building envelope, real openings, separated stockroom, supported fixture allocation regions, circulation and threshold reservations, roof deck opening and parapets are present. Geometry and allocated space are different things; the named aisle/access regions are explicit design reservations, not automatically enforced collisions. Use them as appropriate when configuring placement and checking assembly.

Main entrance: 200 × 250 cm construction opening; preserve 180 cm clear width, no raised obstruction across the threshold. Rear delivery: 140 × 240 cm construction opening, 120 cm clear width. Stockroom access: 110 × 230 cm construction opening, 100 cm clear width. These are intended static open passages; door/frame geometry must preserve the authored threshold volumes. The stockroom has independent rear access and a connected route to the sales floor.

Reserve two 180 × 110 cm gondola runs, each proposed as two 90 cm bays, 280 cm central aisle between them, 100 cm cross-aisles, perimeter fixtures, front produce and checkout, rear refrigeration and stockroom racks. Allocation dimensions are maximum physical extents, not a requirement to fill every centimeter. Stockroom and checkout access space is reserved independently of fixtures. Merchandise and fixture contracts, row placement and compartment populations are now authored.

Roof deck 330–360 cm, parapets 360–400 cm, actual 160 × 200 cm skylight opening; rooftop equipment region supported at Y=360 cm, separate from skylight. Roof, skylight and ceiling lights belong to roof; condensers and vents belong to roof_equipment, independently removable. Interior and facade should remain when both are omitted. Final partitions are site (0), floor (1), shell (2), fixtures (3), stock (4), roof (5), roof_equipment (6).

The source-owned [common profile](../profiles/fresh.voxel) is fixed: 45° orthographic elevation, 32 px/m, four cardinal views, shared world lighting, depth −30..30 m, color and depth.

## Source organization

The authoritative [model.json](model.json) contains the metric assembly, placement requests and appearance operations. The shared [profile](../profiles/fresh.voxel) supplies the fixed camera and depth settings. The contract directories remain immutable planning provenance. The active manifests live under `library/model/fresh_*` and reference the model-specific implementations in [fresh.ts](../../../library/impl/fresh.ts). The generated catalog is authoritative for discovery.

The 38 additions cover the 11 architecture and services contracts, five fixtures, five exterior props and 17 merchandise families. The existing `construction.shelving`, `model.shelf.standard` and `model.goods.crate` remain in use. The manifests preserve the planned IDs, categories, parameter contracts and mounting or support interfaces. Merchandise colors are independently configurable. Geometry is empty of stock until the authored population pass.

The seven partitions are site (0), floor (1), shell (2), fixtures (3), stock (4), roof (5) and roof_equipment (6). Roof removal omits roof and roof_equipment together. Stock can be omitted independently.

## Reproduction

From the repository root, with the documented Bun and installed Blockbench prerequisites

```powershell
bun install --frozen-lockfile
bun run asset -- catalog generate
bun run asset -- catalog check
bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/planner-implementer/model.json --name fresh --profile-source productions/fresh/profiles/fresh.voxel
bun run asset -- inspect --workspace productions/fresh --spec productions/fresh/planner-implementer/model.json --name fresh --profile-source productions/fresh/profiles/fresh.voxel --region fresh/gondola_west_row.0:front_0 --profile workspace/profiles/fresh.voxel#fresh_game
bun run build
```

For native publication follow the [owned startup seed](../../../docs/milestones/seeds/fresh-owned-host-startup.md). Copy its disposable wrapper to `.tmp/fresh-owned-host.test.ts`, set `$env:FRESH_VARIANT='planner-implementer'` and run `bun test ./.tmp/fresh-owned-host.test.ts`. The wrapper uses the isolated profile, narrow permission, authenticated ephemeral bridge and direct CLI. It realizes, produces with the qualified `workspace/profiles/fresh.voxel#fresh_game` profile, copies the package to a unique ignored folder, releases its own key and shuts down the owned host. No MCP or GUI modeling is involved. Delete the disposable wrapper after use.

## Verification and review

Codex, GPT-6, implemented this production. The final native package was retained locally at `.tmp/fresh-package-h9sIYo/package`. Its manifest SHA-256 is `2F0919EC066E09A75C6094CA42D41C4186CFBF9F5C5B24E7A8C60E1651020F17`. Package folders are ignored and may be regenerated with the procedure above.

Catalog generation and check passed with 70 records. Full detailed resolution passed with 6,507 pieces, 19 fixtures, 616 stock instances including the three delivery cartons, seven partitions and zero diagnostics. The 93 interior compartments retain 86 stocked and seven empty domains. Actual threshold checks found zero occupied intersections at the entry, delivery and stockroom clear openings. All 616 stock bounds were checked against fixture pieces with zero positive-volume intersections. Representative opposite gondola faces have products at Y=12, with the rear facing reversed. The independently resolved 230 × 210 × 20 cm window and 90 × 160 × 110 cm gondola matched their bounds. Two bottle color configurations retained 8 × 27 × 8 cm bounds and changed the body material. The model-specific TypeScript passed strict checking. The repository Biome configuration excludes library files, so a temporary included copy was formatted and linted separately. Focused lint returned six warnings and ten informational suggestions, chiefly assertions and template literals.

The actual appearance report has 47 patches. The fascia wordmark and emblem use a 1 cm face with 6,118 marked cells of 54,000. Roof membrane uses 10 cm patches. The localized pavement pieces use 1 cm patches of 16,800 and 14,400 cells. Coarse wall and plinth effects use 10 cm steps. No appearance diagnostics were reported. M0008 framework evidence was reused without running the whole suite.

Native realization, production and release passed. Owned shutdown was graceful with zero cleanup failures. The package contains one static frame, four cardinal directions and 28 nonempty color/depth pairs. All pairs passed dimension, binary-alpha, matching coverage, RG16 depth and uncovered-zero checks. The profile uses 45° elevation, 32 px/m and depth −30..30 m. The [roof-on](previews/roof-on.png) and [roof-off](previews/roof-off.png) images come from the front view of that package. Both use the same origin-relative crop [−160, −182, 320, 323]. Recomposition used the manifest offsets, maximum RG16 depth, layer priority and layer ID for ties. Omitting exactly roof and roof_equipment revealed 34,083 changed interior pixels. All pixels outside the winning roof coverage remained unchanged.

## Technical decisions and limitations

The planter support frame uses 70 × 40 × 65 cm in region coordinates, with 40 cm horizontal depth and 65 cm vertical clearance. The initial 40 cm vertical clearance rejected the 55 cm shrubs. The corrected domain keeps the soil footprint inside the walls. Geometry keys are renumbered after face subdivision because deleting and replacing label pieces initially produced duplicate keys rejected by the generated DSL. Window transoms are placed in front of the glass, and produce dividers stay outside the supported footprints. The condenser has recessed grilles and top fan slats within its envelope.

Glazing is opaque and refrigerated cases are open as designed. Fine appearance patches cover their whole touching physical faces at the finest step, including the split paving pieces. No framework change was needed. No material product redesign was made. Visual acceptance remains with the planner and owner through ordinary PR review.
