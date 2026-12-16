# M0015 — FRESH physical design and execution seed

Planner-authored at the exact M0013 A1 baseline. This is a new design, not a reconstruction or an implementation. Read the primary milestone for authority. Use the historical physical inventory only for comparable functional scope. Dimensions below are intended physical allocations in cm, not measured output; derive exact transforms, lattice decisions, supports, native geometry, selection/fit and evidence in implementation. Preserve the functional constraints and art direction; adapt incidental dimensions where justified. Do not inspect the previous independent productions.

## Physical and artistic design

**Identity:** a compact, independent neighborhood grocery, cream rendered masonry with a charcoal/forest-green storefront, muted terracotta kick panels, warm pale floor and dark green awning with cream bands. Cream FRESH lettering on a deep green raised signboard, simple leaf/produce emblem with a real shape or localized surface motif. Use restrained teal/orange packaging accents, varied produce greens/reds/yellows, neutral steel refrigerators and warm wood or painted shelf faces. Clean but lived-in: localized pavement seams/cracks, entry wear, subtle masonry variation, labels, shelf edge strips, ventilation grilles. A few coherent accents rather than indiscriminate random noise. Interior and exterior readable from four views at common scale. This is a static shop, not a pristine empty showroom. No people/vehicles, animation, lighting simulation or transparency pipeline required.

**Coordinate contract:** +Y up, +Z storefront; X increases across the front toward camera-right in front view. Root origin at rear-left floor corner (0,0,0); no origin change with optional groups. Building envelope X=[0,1000], Z=[0,800]. Floor/pavement tops Y=0, nominal exterior walls 20 cm, interior clear to Y=325. Floor slab below zero. Roof slab around Y=325–350; parapet to ~395; equipment to ~490. Front pavement extends to Z=1000, rear service apron to Z=-150; keep ground clear through both thresholds. Dimensions are grid-compatible integer cm; 100/10/1 cm cells where appropriate, not a uniform cell size. Structural coordinates below are bounding allocations, not mandatory individual piece minima.

### Floor plan (top view, front at +Z)

| Area | Intended occupied allocation or opening (X/Z cm) | Intent |
|---|---|---|
| Front wall | Z 780–800; entrance aperture X 780–940, height ~230; two display-window apertures X 90–330 and 390–630, sill ~85, height ~150 | Real clear passage at least 120 cm wide and 210 cm high; doors parked outside it, flush sill. Opaque/cutout representable glazing treatment, not promised transparency. |
| Back/service wall | Z 0–20; delivery aperture X 750–920, height ~230 | Clear delivery opening at least 120×210 cm; visible service door leaf/frame, open/parked safely. |
| Stockroom | X 20–980, Z 20–200; divider at Z 200–220 | Distinct connected room; divider door aperture around X 760–920, clear ≥100×210 cm. Leave east transport lane unoccupied. |
| Refrigeration | X 60–600, Z 220–300, height ~200 | Rear sales-floor cold cases front +Z, access from front; distinct chilled stock and case structure. |
| West wall shelves | X 20–65, Z 350–600, height ~190 | Face +X into aisle; compartment dimensions from actual configured shelf. |
| Gondola A | X 245–335, Z 400–620, height ~155 | Double-sided shelves facing ±X, repeated bays, base/spine, supported compartments. |
| Gondola B | X 470–560, Z 400–620, height ~155 | Distinct assortment, same aisle logic; both sides usable. |
| Produce display | X 20–140, Z 650–755, height ~95 plus goods | Front-left welcoming display, visible produce bins with supported goods and open access. |
| Checkout | X 665–735, Z 470–575; counter ~95 high | Operator access west, customer east, register/scanner, bagging zone, queue/exit without blocking east lane. |
| Stockroom racks | X 30–360, Z 20–65; reserve pallets/crates at X 450–570 and 590–710, Z 20–100 | Store actual boxed/reserve stock; preserve east delivery lane and usable approach to racks. Adjust positions for clearance. |
| Roof | Full building above 325; parapet on perimeter, roof access hatch/low skylight treatment and mount positions | Independently removable structural cover; no equipment in roof group. Ceiling-mounted light fixtures can belong to roof for unobstructed roof-off evidence. |
| Rooftop equipment | Within roof perimeter, e.g. rear-left condenser plus vent(s) | Feet rest on actual roof top, away from parapet/hatch; separate group. |
| Exterior | Front pavement and rear apron, props beside—not within—door/route | Planter, bench, bin, delivery hand truck/pallet as appropriate; visible signage, awning, sill, drain/downpipe and entry fixture. |

**Circulation is functional, not a drawn line.** Preserve an east through route from storefront to stockroom door and rear delivery (nominal X 780–900, Z 0–800), width at least 100 cm inside, with contiguous clear door crossings as above. Keep customer aisles between both gondolas and between western shelf and gondola, and cross-aisle along the refrigerator fronts (nominal Z 300–400); target ≥100 cm clear for main aisles. Ensure actual access to both gondola faces, cold cases, checkout customer and operator sides, produce and reserve racks; provide usable front cross connection (nominal Z 620–780, route around produce). The stockroom has a connected 100 cm deep staff/stock path along Z 100–200 from the east lane to the rack and pallet faces; keep that strip unobstructed. The produce allocation leaves X 140–245 for the west aisle connection. Adapt incidental allocations if actual trim or goods consume clear space. Verify actual occupied geometry including trims, parked doors, shelf overhangs, stock, awning supports and props. The design is not a building-code certification or generalized collision system. The clearance targets are functional design values, not counts/quotas. Geometry may touch at intended supports; distinguish contact from penetration. Static doors must actually be open, not only have an opening metadata label.

## Reusable capability selection and contracts

Repository-only discovery at the pinned catalog found the following actual capabilities. Relevant source is local to each manifest; check configured facts with CLI. Do not rebuild existing useful components. No new vocabulary or universal family config; no mandated library-addition count.

| Existing capability | Use and limits |
|---|---|
| `construction.slab`, `model.block` | Floor, support/top boards, pavement, simple solids. Use solid material boundaries, printed patterns as effects. |
| `construction.wall`, `model.wall.plain` | Disjoint wall pieces, through openings and exterior/interior regions. Derive named frame anchors at aperture faces where actual attachment needs them; verify transformed openings after corner joins. Do not infer traversability from opening metadata. |
| `model.window.frame`, `construction.frame` | Window frame is configurable width 60–300, height 40–300, profile 1–20, depth 1–40 cm, actual opening derived from size/profile. Reuse for 240×150 storefront frame where appropriate, add production-local opaque/cutout pane treatment or general window assembly only where justified. Frame alone is not glazed. Door differs: through opening + real parked leaf; use frame construction or appropriate new reusable with derived clear opening. |
| `model.shelf.standard`, `construction.shelving` | Standard open shelf with back/side/boards and `compartment_N`, `support_N`; accepts width/depth/height/tiers/material. Construction also supports explicit board heights, side/back/board thickness. Use it for wall/reserve shelves, compose back-to-back or build real shared spine for double-sided gondola, verify actual compartment normals and no overlap. Do not assume model.standard is double-sided. |
| `construction.enclosure` | Useful for case bodies, cold-case chassis and cabinets where open faces express the form; don't fill occupied goods/access opening. |
| `model.container.drink_can` | Real 9×12×9 cm stepped geometry, body/metal slots, label and back maker mark effects. Use actual `body_color`, `metal_color`, `label_color`, `mark` parameters. Preserve intrinsic label and geometry; configure contrasting beverage assortments. |
| `model.goods.crate` | Small 20×15×10 cm retail crate; not a delivery pallet or a whole case. Reuse where physical fit and intended shape match. |
| `placement.supported_population`, `placement.linear`, `placement.grid`, `placement.boundary`, `placement.seeded_distribution`; `selection.uniform/weighted/grouped` | Named supported compartment/volume, actual candidate footprint/height and explicit seeds; choose grouped stock or linear fixture placement when meaningful. Don't independently calculate every can position or silently resize a candidate. Fixed scene allocations may use direct child placement. |
| `detailing.pattern`, `detailing.text`, `detailing.variation`, `detailing.wear`, `detailing.crack` | Face-local color/print/patterns, lettering, localized variation and wear. Use actual target faces/normal and physical step; no physical subdivision solely for printing. |
| `assembly.shop.miniature` and `examples/shelf_display/display.ts` | Existing examples of wall opening, sign text, supported crate/can placements and partition collapse; study approach, not the miniature as the whole store. |

Sources: [library catalog](../../../library/catalog.jsonl), [discovery guide](../../../library/README.md), [window](../../../library/model/window_frame/model.ts), [can](../../../library/model/drink_can/model.ts), [shelf](../../../library/model/shelf_standard/model.ts), [miniature](../../../library/model/shop_miniature/model.ts), [shelf display](../../../examples/shelf_display/display.ts). Source APIs/parameters are authoritative.

### Missing models / intended contracts

These are design contracts, not mandatory IDs or parameter names. Search actual library before adding; existing baseline inventory has no full-sized door, double-sided gondola, produce display, refrigeration, checkout, roof equipment or corresponding diverse merchandise definitions. Implement meaningful reusable physical models where they are independently useful; keep single-use layouts/branding local. Each independent family owns its configuration, geometry, appearance and local helpers together, promotion to a shared folder only when real common intent exists. Keep fixed dimensions fixed where variation is not meaningful. Classify using active vocabulary and record accurate metadata, not inferred tags or a second schema.

| Family | Physical intent and interface promise | Appearance intent / configuration |
|---|---|---|
| Entrance/service door assembly | Parameterize intended outer width/height/profile or design separate door types. Opening frame and passable open state with leaf parked outside clear opening; named mounting frame and opening extents derived from geometry. Static pose only. | Frame and panel/handle slots; door finish independent of dimensions. No fake transparent full aperture. |
| Gondola / stocked shelf | Real usable bays ~90 cm total depth, height ~155, repeated lengths compatible with layout. Both sides accessible; expose per-side supported volumes, board tops and facing fronts; ensure central spine not in compartments. Empty reusable fixture independent of stock composition. | Steel/wood structure and shelf edge strip, configurable material where meaningful; printed strip not geometry. Preserve local `structure` vs `contents` when stocked. |
| Cold case | Chassis, recessed open-facing display, shelf boards, plinth/grille, trim; allocated envelope ~540×80×200 for multiple bays, not one mandatory monolith. Actual supported goods volumes face aisle; case does not cover goods with opaque solid front. | Steel/painted roles, meaningful grille/control/price strips via effects; genuine raised controls/handles as geometry. |
| Produce stand and bins | Waist-height inclined look via stepped physical bins or level shelf supports, visible open tops, stable supported volumes for fruit/veg; no support on imaginary sloped plane. | Wood/green trim, price label independent of bin geometry; fruit silhouettes and colors vary. |
| Checkout | Counter, operator side, customer side, belt or worktop, register/scanner and bagging ledge; actual support/mounting region for register and exposed access. | Counter/edge/steel/terminal distinct roles, localized keypad/display motif rather than many colored cubes. |
| Merchandise | Cans plus meaningful distinct cartons/boxes, bottles or jars, produce and reserve packages. Sizes fit actual compartments; intrinsic recognizability at isolated scale (e.g. bottle neck/cap, carton seams and printed panels, produce shape, crate handles/opening when appropriate). | Independent configurable body/label/mark or relevant finish, with surface effects separate from shape. Do not design each SKU as unrelated source or remove label because it is tiny in the store. |
| Roof equipment and exterior props | Condenser with casing/feet, vent, bin/planter/bench/hand truck as appropriate; actual base support/attachment, fixture geometry not merely colored blocks. | Vent grille/panel markings as localized detail; raised hardware where real. Generic equipment remains FRESH-independent; store sign/awning identity local. |

Use model-local dimensions/parameters and actual regions. An occupied box and a reserved storage volume are not interchangeable. On a supported horizontal region local W points +Y and its front follows the fixture; use named frames for exact mounting, support-relative placement defaults, and explicit orientation when required. For paired fixtures, verify opposite actual fronts, not a guessed quarter-turn. Attach windows/doors, signs, rooftop units or register to meaningful frame anchors where appropriate; frame regions are required by `attach`, not box openings. Expose relevant named interfaces from children if the parent needs them. Use source-derived dimensions rather than copied coordinates. Don't create a global part registry or generic multi-family generator to author simple local geometry.

## High-level composition seed (TypeScript, planning-only)

This root composition is intentionally concrete about source ownership and partition mapping. Names of the new modules below are recommended local file/export boundaries, not files that already exist. Implement the modules with the actual current API, evaluate and adapt the seed to source/fit; do not commit it until it is real and typechecked. Each local assembly uses its own relative origin; site, shell and furnishings share root floor datum. Roof is relative to its underside; its named `equipment_mount` frame is on the physical roof top, and roofEquipment defines an appropriate matching `base` frame (derive both, don't guess from bounds). Its local equipment arrangement includes actual supported/attached units. Furnishings declares `structure` as its default and `contents` for actual goods/reserved stock, explicitly maps or collapses nested groups so it exposes only these groups. Site, shell, roof and rooftop equipment are intentionally collapsed at root. This is a chosen render topology, not a quota; avoid accidental per-item partitions or merging roof and equipment.

```ts
import { model } from "ai-sprite-asset-bench/author";
import { site } from "./site";
import { shell } from "./shell";
import { furnishings } from "./furnishings";
import { roof, roofEquipment } from "./roof";

export default model({
  key: "fresh",
  partitions: [
    { name: "site", priority: 0 },
    { name: "shell", priority: 10 },
    { name: "fixtures", priority: 20 },
    { name: "stock", priority: 30 },
    { name: "roof", priority: 40 },
    { name: "rooftop_equipment", priority: 50 },
  ],
  partition: "site",
  children: [
    { key: "site", use: site, partition: "site" },
    { key: "shell", use: shell, partition: "shell" },
    {
      key: "furnishings", use: furnishings,
      partitionMap: { structure: "fixtures", contents: "stock" },
    },
    { key: "roof", use: roof, positionCm: [0, 325, 0], partition: "roof" },
    {
      key: "equipment", use: roofEquipment,
      attach: { to: "roof:equipment_mount", frame: "base" },
      partition: "rooftop_equipment",
    },
  ],
});
```

Site owns slab, exterior pavement, loose exterior props, not exterior walls. Shell owns all walls, door/window assemblies, sign/awning/sills/downpipe and divider. Fixtures owns furnishings including register, cold-case chassis, gondola structure, produce bins and storage racks. Stock owns actual merch, produce, reserve goods (not allocated regions). Roof owns slab/parapet/hatch and roof-attached ceiling lights. Equipment owns condenser/vents and related supports above slab. Full, roof-off and roof-without-equipment use the same source geometry/origin/profile; removal changes only selected output groups. Keep actual final group IDs/priority in the manifest; lowerer may encode names. Higher semantic priority only breaks equal depth, not painter's ordering.

Example of concrete supported stock composition, adapted from the maintained shelf display and miniature (source-reviewed, not evaluated here). Use an earlier child with real region; width and height are intended fixture config, count/seed illustrate one candidate population and are not mandated scene counts. For a populated shelf component, collapse fixture into local `structure` and goods into `contents`. Repeat purposefully across actual shelf compartments with varied configured assortment; inspect the resolved result.

```ts
export const beverageBay = model({
  key: "beverage_bay",
  partitions: [
    { name: "structure", priority: 0 },
    { name: "contents", priority: 1 },
  ],
  partition: "structure",
  children: [
    {
      key: "shelf",
      use: "model.shelf.standard",
      parameters: { width_cm: 100, depth_cm: 40, height_cm: 155, tiers: 4 },
      partition: "structure",
    },
    {
      key: "drinks",
      place: {
        use: "placement.supported_population",
        region: "shelf:compartment_1",
        candidates: [
          { use: "model.container.drink_can", parameters: { label_color: "#D98D38", mark: "O" } },
          { use: "model.container.drink_can", parameters: { label_color: "#287B61", mark: "G" } },
        ],
        count: 8,
        options: { gap_cm: 1 },
        select: { use: "selection.grouped", options: { seed: 35, group_size: 4 } },
      },
      partition: "contents",
    },
  ],
});
```

For facade sign use a physically mounted board and target planar region facing +Z with 1 cm cells; text "FRESH" at a meaningful scale inside actual sign bounds using `detailing.text` (5×7 glyphs, gaps); no letter geometry for print. Local stripes/checker and variation use the appropriate region grid, crack/wear only where desired; consult actual parameter source and runnable miniature. Do not apply a fine grid to a whole scene merely to print a local detail. For stepped fixed irregular packaging start from the can's readable spatial map; for dimensional fittings use local arithmetic and derived interfaces. No second authoring language, no syntactic mandates.

## Exact publication profile and source layout

Implement `productions/fresh/planner-implementer/model.ts` as root entry (default export), adjacent local modules and assets as needed; use `productions/fresh/profiles/fresh.ts` for the supplied common profile. Do not change settings or add profile-dependent shape shortcuts. Root name `fresh`; workspace `productions/fresh` keeps both modules inside the bounded source root. No other variant source. The planner leaves actual maintained production source to the implementer.

```typescript
import { production } from "ai-sprite-asset-bench/author";

export const freshGame = production({
  key: "fresh_game",
  elevation: 45,
  views: [
    { name: "front", azimuth: 0 },
    { name: "left", azimuth: 90 },
    { name: "back", azimuth: 180 },
    { name: "right", azimuth: 270 },
  ],
  pixelsPerUnit: 32,
  fps: 1,
  depthRange: [-30, 30],
  lightingSpace: "world",
  ambient: 0.6,
  lights: [
    { direction: [0.55, 0.75, 0.45], intensity: 0.5 },
  ],
  channels: ["color", "depth"],
});
```

Use a separate temporary or production-local review profile only when needed for isolated detail, not for modifying the common profile. `preview --mode profile --profile ... --views front --ppu ...` is supported by the actual CLI; prefer a suitable isolated model/source or an authorized review profile at meaningful density. Verify actual CLI behavior rather than assuming options alter the common profile. Never use an independently auto-fit/scale view as common-registered evidence. No persistent alternate renderer.

## Focused verification

Use actual source and resolved facts; suggested tests are discriminators, not an exhaustive case matrix or a new test harness. Temporary scripts may inspect actual geometry using existing APIs and PNGs; remove when done. Reuse valid evidence and run focused commands when changes warrant.

1. **Discovery and source ownership:** `bun run asset -- discover`, `describe model.container.drink_can`, `describe model.window.frame`, relevant manifest/operation sources; actual `compatible` checks for representative candidate/region. Inspect selected new reusable dependencies, schemas, classifications and meaningful source-local shape/effects. Contrast can label configurations (different appearance, same occupied geometry and, if rendered under identical view, depth/coverage); verify at least one newly authored comparable configuration independently if intended. Contrast two meaningful window/frame widths and actual opening extents, not a redundant metadata value. No need to review every source cell or render every SKU. Verify actual materials/effects target intended faces and don't physically subdivide a solid just for print. Representative isolated native evidence should show label and meaningful silhouette at a relevant detail density, plus a high-risk new reusable if useful.
2. **Pure integrated resolution:** from repository root run `bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/planner-implementer/model.ts --name fresh --profile-source productions/fresh/profiles/fresh.ts --detail`. Inspect actual component paths, selected profile, region/support frames, material/effect bindings, warnings and per-placement requested/placed results. Use `inspect` with that same source selection and real `--component` / `--region` paths discovered from resolution. Compare actual occupied geometry (resolved pieces/voxel occupancy, not just outer bounds), transformed supports, clearances and passages against the design seed. A nominal opening obstructed by a door leaf or display is a failing discriminator. Independently define contiguous clearance corridors from the design, check their swept clearance boxes against occupied pieces with floor contact excluded, including actual entrances/door frames and fixture access. Check floor/pavement top Y=0, ceiling height and all door transitions. Contrast allocated shelf volume with actual merchandise; support contact, height, no penetration and correct front orientation; check opposite-facing gondola bays and rear delivery route, population completeness and no stock outside intended volumes. Verify no empty decorative substitute for required merch, reserved stock, fixtures or exterior props. No hard historical count or pixel target. Inspect exact partitions and contributing component paths; default and mapped child groups must be intentional.
3. **Static checks:** root `tsconfig.json` includes productions and `biome.json` includes productions/**/*.ts at baseline. Format/check changed maintained TS with existing Biome, run `bun run typecheck`, `bun run lint`, `bun run asset -- catalog generate` only if library metadata changed, then `bun run check:catalog`; check actual inclusion of root and profile modules. Preserve native EOL, avoid touching unrelated files. Do not rerun unrelated framework unit/integration suites merely for a production; actual native publication is the real boundary. Build matching plugin once for native host.
4. **Native:** use the existing [owned-native-production seed](../../seeds/owned-native-production.md), with ASSET_WORKSPACE=productions/fresh, ASSET_SPEC=productions/fresh/planner-implementer/model.ts, ASSET_PROFILE_SOURCE=productions/fresh/profiles/fresh.ts, ASSET_PROFILE=workspace/profiles/fresh.ts#fresh_game, ASSET_NAME=fresh. Authorized only task-owned loopback bridge and disposable profile artifact folder, retained output in a fresh ignored .tmp child; no persistent installs, normal profile or new runner in tracked source. Actual realize and produce via CLI with success/exit checks. On uncertain mutation unwind through withHost cleanup, never blindly retry. If request/response transport or memory fails, inspect exact diagnostic/representation (including bridge framing and serialization); choose supported source/locality improvements that preserve fidelity, not framework changes, arbitrary new limits or alternate pipelines. If genuinely blocked, report exact unmet operation, evidence, remedies and needed authorization; continue independent work. On success copy package before release/stop/verified teardown; remove temporary orchestration.
5. **Actual package and evidence:** inspect `manifest.json` and actual referenced color/depth PNGs. Confirm exact selected profile settings and view order, one sample at t=0, stable nonempty groups for all required partitions, no unexpected default/per-item groups, matching color/depth dimensions/offsets and coverage, valid RG depth encoding and depth range, no missing paths. Check at least a known projected root/anchor and a roof/base position via existing `inspect --project` under the profile; verify registered offsets (not a common crop assumption). Inspect actual files rather than only counts. For full-store and roof-off evidence use a common canvas per representative view from the union of **full** published layer offsets/extents, integer offset placement at native pixel size. Decode actual PNGs with existing repository helpers or a disposable local verification script using available libraries; choose covered pixel with greatest encoded q=256R+G, equal q uses higher semantic priority then ascending qualified layer id, per [sprite contract](../../specs/sprite-production.md). Full includes all; roof-off excludes roof and rooftop_equipment; also verify equipment-only exclusion preserves roof and all other registration. No resizing, independent normalization, painter order, new product compositor or alternative render pipeline. This is a diagnostic reconstruction of the actual native-produced sprites, not substituted production. Front plus a complementary direction that reveals service/interior is a useful representative choice; choose based on actual occlusion, not a visual-analysis loop. A full native profile preview can corroborate color; do not require exact pixel equivalence where quantized ties differ. Keep small representative full and roof-off PNGs, isolated detail PNG(s), manifest copy labeled as evidence and compact factual commands/results in the PR branch under `productions/fresh/planner-implementer/evidence/` (or equivalent accessible PR attachment if actually available); keep the entire unmodified package in the retained .tmp directory and report its exact local path. Evidence copy of manifest is not a standalone package. Do not track a huge generated project or temporary runner. Native publication remains required even if evidence images are generated by assembling its existing layers. Report any limitations truthfully.
6. **Completion:** reconcile all ledger IDs against actual outcomes; report native release/stop and verified process/profile cleanup (including failure cases). Do not mark COMPLETE with incomplete publication or unverified cleanup. Record deviations in existing completion note; no project prose updates or merge.

The planner inspected the baseline source and docs (including CLI help, partition lowering, sprite contract, actual catalog and representative models, TS/Biome inclusion) but has no local runnable native host; none of the illustrative allocations, composition calls, fit checks or publication outputs are asserted as executed or measured. The equipped implementer owns executable resolution and delivery. The approved framework is unchanged.
