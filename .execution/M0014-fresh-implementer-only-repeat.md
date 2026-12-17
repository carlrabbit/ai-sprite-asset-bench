# Execution Obligation Ledger — M0014

> Completeness inventory; milestone remains authoritative.

**Milestone:** docs/milestones/M0014-fresh-implementer-only-repeat.md
**Updated:** 2026-12-16 (technical delivery executed; awaiting planner review)

| ID | Material outcome | Status | Brief result |
|---|---|---|---|
| AC-01 | New complete FRESH physical design and shell/interior/exterior assembly matching the brief, with actual functional openings and circulation. | done | 10×8 m store with sales floor, connected stockroom, goods access, roof, facade and pavement; nine sampled ground-level routes are clear. |
| AC-02 | Maintainable, intrinsically detailed reusable and production-local models with deliberate metadata, configuration, geometry/appearance separation and dependency ownership. | done | 22 new library models plus one shared face helper; store-specific assembly stays under the variant. |
| AC-03 | Resolved spatial composition, actual fit/support and deterministic stocked fixtures; intentional population and independent scoped render partitions. | done | 730 of 730 requested items placed; no unsupported or interpenetrating stock; nine partitions, roof and roof plant independent. |
| AC-04 | Shared source-owned TypeScript production profile and actual applicable static, metadata and focused local/integrated verification. | done, with a recorded pre-existing lint finding | Typecheck and catalog check pass; lint reports only findings in files this work did not change. |
| AC-05 | Actual four-direction registered color/depth publication on the owned native host; inspectable full/roof-off and representative reusable detail evidence. | done | 36 color and 36 depth files from an owned Blockbench host; full, roof-off and detail images retained. |
| AC-06 | Concise factual completion/verification evidence, material decisions, deviations, friction and limitations; execution ledger reconciled. | done | Completion note below. |
| DOC-01 | Planner-owned independent source and output review, disposition and any necessary project prose/index synchronization after technical delivery. | pending | Planner-owned after technical delivery. |

## Completion evidence

**Executor:** one Claude Code implementer, no subagents, no planner during execution. The model identifier is left out of repository artifacts by session policy. **Source commit:** `99df7c878c6cf86b6c134b081c564a866d9064d8`, from planning revision `38c2bcf`. PRs #12/#13 and the planner–implementer variant were not inspected.

### Delivered source

- Entry: `productions/fresh/implementer-only/model.ts`. Local parts: `site.ts`, `shell.ts`, `roof.ts`, `facade.ts`, `interior.ts`, `stock.ts`. Profile: `productions/fresh/profiles/fresh.ts` (the milestone's common profile, unchanged).
- Library (`library/model/`): containers and goods (retail_carton, bottle, jar, shipping_carton, produce_crate, bread_loaf, pallet); fixtures (retail_bay, multideck, chest_freezer, checkout_counter, produce_stand, shopping_basket_stack); openings and envelope (sliding_entrance, hinged_door, glazed_window, awning, condenser_unit, roof_vent); street props (bench, planter, waste_bin); shared/faces.ts. `glazed_window` composes the existing window_frame.
- Evidence studies, not part of the store: `implementer-only/studies/reuse.ts`.

### Technical decisions

- **Shared vs local:** anything with a plausible second use (fixtures, goods, openings, plant, props) is a configurable library model. Ground, walls, roof, signage and stock families are production-local because their dimensions and branding belong to this store.
- **Geometry vs appearance:** silhouette, shelves, frames and passages are solids. Print, lettering, brick/tile/plaster variation, wear, cracks, glints and hazard stripes are face effects. Branding a carton does not change its occupancy.
- **Stock:** `placement.supported_population` with grouped, seeded selection and `requireAll` on every shelf, deck and pallet support region. One gondola shelf (`gondola_1_2`, front, tier 1) holds 2 items on purpose as a restocking gap.
- **Envelope:** clear height 325 cm, roof deck 325–340, parapet to 400. Roof and roof plant are separate components and partitions.
- **Simplifications:** round stock is voxel-faceted; glazing is opaque; doors are static (entrance open to a 112 cm clear passage, staff and goods doors open).
- **Changed during verification:** a stockroom floor pallet crossed the back wall into the goods route (replaced by three loose cartons); yard pallets overlapped (moved); window glints created a full-face layer per paint call, about 4.25 M cells (now one small patch per face, 2.88 M total); the goods-door sign read `DELIVERIES` too small to see at 32 px/m (now `GOODS`).

### Fit, appearance and configuration evidence

- Occupied bounds: min (-540, -10, -580) cm, size 1080 × 425 × 1180 cm; 1412 pieces; 0 resolve diagnostics.
- Clear routes (solid-intersection check to 200 cm height): entrance, inside entrance, goods route, three aisles, rear cross-aisle, front to aisles, clerk position. Fixtures and props have no solid clashes.
- Opposite-facing shelves: items on `gondola_0_0` `front_1` face +X and on `rear_1` face -X, both upright inside their 94 × 42 × 43 cm compartments with support normal +Y.
- Cartons printed two ways: all four views have identical registration, alpha coverage and depth; color differs on nearly every covered pixel.
- Windows at 120 and 220 cm: wall opening, frame, glass and mullion move together (orientation preview, 96 px/m).
- Representative `resolve --use … --detail` (retail_bay, glazed, retail_carton, sliding_entrance): ok, 0 diagnostics. All 22 new models resolved standalone with 0 warnings before the final glazed_window edit and formatting.

### Native publication

- Route: `docs/seeds/owned-native-production.md` with a temporary runner (removed afterwards): owned Blockbench with a disposable profile, loopback bridge, `realize` → `preview` → `produce` → `release`. A normal editor instance already running on the machine was not attached to or changed.
- Package: `.tmp/production-package-mZVvGJ/package` (ignored, not committed), about 290 KB. `manifest.json` schema 1, `authoring#fresh`, profile `workspace/profiles/fresh.ts#fresh_game`, 1 static frame, directions front/left/back/right, 9 layers with priorities 0–8 (ground, shell, openings, facade, fixtures, stock, props, roof, roof_plant), 36 sprites, none empty.
- Package check: color and depth sizes match the manifest, binary alpha, identical color/depth coverage, B = 0, uncovered depth zero.
- Recomposition from the actual partitions (decoded depth, priority then layer id on ties) in a common crop per view, also without roof + roof plant and without roof plant alone. Front crop 346 × 323.
- Retained images in `implementer-only/previews/`: `front-full.png` and `front-roof-off.png` (32 px/m, unscaled, recomposed from the package); `detail-bay-and-sign.png` (from `studies/reuse.ts#detail`, **orientation preview at elevation 0, 160 px/m**, not the production profile).
- Shutdown: graceful with 0 cleanup failures on the publication and study runs.
- Interrupted runs: one run was cut off by a faulty output filter in the executor's shell command, and one failed on an unsupported `preview --ppu` in profile mode. No owned profile directory remained after either.

### Static checks

- `bun run catalog` / `check:catalog`: 56 records, ok. `bun run typecheck`: ok. `bun run build`: ok.
- `bunx biome check library productions`: clean.
- `bun run lint`: **fails** with one format error in `tsconfig.json` (unchanged by this work) and the two known `noExplicitAny` warnings in `integration/groups/mcp.ts`. Not repaired (outside scope).
- Full framework, unit and native suites were not run, per the milestone.

### Limitations and remaining issues

- At 32 px/m the `LOCAL GROCERY` sign text, price rails and most package marks are not legible; they remain in the models.
- The 45° front view hides the checkout and produce stands behind the front wall even with the roof off; they show in the other views.
- Chiller end panels read as plain dark slabs in the side views.
- The manifest reports bounds but no footprint; none is declared.
- No animation, poses or interaction.

### Friction

- Profile previews cannot change scale, so isolated detail needed an orientation preview or another profile.
- Each effect call prepares a full-region layer; repeated small paints on large faces grow cell count and wire size quickly (16 MB for this store).
- Lettering and regions must land on whole cells, which needs manual rounding when centring text.
