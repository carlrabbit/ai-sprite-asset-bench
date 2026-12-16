# M0016 — A1 developed modeling handoff (2026-12-16)

These are planner-authored TypeScript **design seeds**, outside maintained production and test inputs. They materially deepen the initial physical design. The planner owns the artistic design; copy/adapt the sources into their intended local/reusable boundaries, validate and improve them using the actual framework. Do not copy the whole directory as a permanent multipurpose library module, and do not treat successful seed execution as artistic acceptance.

## Source index

| Seed | Developed content |
|---|---|
| [architecture.ts](architecture.ts) | Disjoint floor/site solids, paved surfaces, physical storefront openings, configured frames/glazing, parked sliding entry leaves, fascia lettering, stepped awning, service door/louvre, internal partitions, roof deck with actual skylight aperture, parapet and lights |
| [fixtures.ts](fixtures.ts) | Double-sided gondola, end promotion panels, wall shelf, refrigerated merchandiser, slatted display crate with optional raised insert, two-level produce table, outside display, register/belt/cabinet, bagging station, stock rack |
| [merchandise.ts](merchandise.ts) | Gable carton, shouldered bottle, printed cereal box, round apples/oranges, tapered carrots, potatoes, lettuce, loaf, chilled tray, printed shipping case; existing can in composition |
| [equipment.ts](equipment.ts) | Roof condenser, octagonal fan grille, tall vent, conduit, pallet, hand truck, bench, bin, planter, bollard, shopping basket |
| [composition.ts](composition.ts) | Complete root assembly, actual oriented bay positions, individual tier assortment and stocking counts, supported loaded crates, reserve rack/cases, independent roof and equipment variants |

Source-reviewed against baseline public types in src/author/physical.ts and values.ts, construction and placement code in src/authoring/ops, actual detailing schemas and effects, lower.ts, font, CLI main.ts, representative existing library models. The seed files are not compiled, resolved or rendered by the planner. TypeScript/resolve errors, actual fit, effect binding and renderer behavior are implementation-dependent. No new framework development is authorized; adapt seed syntax or technical representation if required. The exact publication profile remains in the milestone.

## Adopt into maintainable source boundaries

Recommended organization: production-local architecture/, layout/ or model.ts, assortment.ts and branding/site modules under productions/fresh/planner-implementer/. The shell, FRESH awning, fascia, store identity, site composition and assortment stay local. Extract meaningful portable models into individual library/model/<name>/ folders with model.ts and manifest.json, splitting geometry/appearance where that improves changeability. Existing window frame, drink can, construction.wall and supported_population retained; no needless clone. For commercial gondola/cooler/wall bay, derive support regions from configured width, and keep body material roles and edge/price treatments local. Produce crate's raised insert is a real optional physical component. Ordinary model code is allowed; do not make a universal fixture/goods factory. The file-grouping above is handoff convenience, not a recommended library dependency structure.

Suggested canonical primary categories, checked against baseline vocabulary (select actual asset category according to final intent):
- Gondola/wall bay/stock rack: furniture.shelving; checkout/bagging: furniture.service_furniture.counter; display table: furniture.table; refrigerated merchandiser: appliances.refrigeration.refrigerated_display.
- Empty crate/basket: containers.rigid_container.crate / containers.rigid_container.basket; generic bottle/carton: containers.rigid_container.bottle / containers.rigid_container.carton if modeled as containers; filled dairy/juice/food products choose corresponding goods category, not inherited from container. Cereal dry food: goods.food.preserved_food.dried_food; apples/oranges: goods.food.fresh_food.fruit; carrots/potatoes/lettuce: goods.food.fresh_food.vegetable; loaf: goods.food.prepared_food.bread; tray filled with meat: goods.food.fresh_food.meat; shipping case: containers.rigid_container.box.
- Condenser: appliances.climate_control.air_conditioner; ventilation unit: appliances.climate_control.ventilation_unit; pallet: containers.transport_support.pallet; bench: furniture.seating.bench; bin: containers.waste_container.waste_bin; bollard: infrastructure.boundary.bollard. Use the actual broader category for other portable assets when needed; never extend vocabulary during production.
- Use manifest schema exemplified by library/model/drink_can/manifest.json: stable id, kind (model vs parametric_model per actual vocabulary), concise truthful summary, category, actual uses and source module/export. Source schema is authoritative; generate catalog, never edit by hand.

## Revised floor plan (supersedes initial allocations)

All X/Z intervals in cm. North/rear is Z=0, south/front Z=800. The principal layout is deliberately asymmetrical. Looking down, front is bottom; x increases right.

```text
             REAR / DELIVERY
 +--------------------------------------------------+
 |  REAR COOLERS     (100cm clear approach) | STOCK |
 |                                           | rack  |
 | W     +-----+       +-----+                |   path|
 | A     | A   |       | B   |                | cases |
 | L     |     |       |     |          +-----+--  --+
 | L     |     |       |     |              east lane|
 |       |     |       |     |                 COLD |
 | B     |     |       |     |                 COLD |
 | A     +-----+       +-----+                      |
 | Y         <--- cross aisle 100cm --->             |
 |                                                    |
 | PRODUCE    basket area      queue   |CHECK| cashier|
 | (faces N)                   140cm   | OUT | bagging|
 +------DISPLAY-------  ENTRY  -------DISPLAY--------+
        canopy             walk       bench/planter
```

| Feature / route | X span | Z span | Planned usable width |
|---|---|---|---|
| Main entry after jambs | 436–604 | 625–780 | 168 |
| Cross aisle | 140–880 | 525–625 | 100 |
| West aisle | 70–190 | 210–510 | 120 |
| Central aisle | 280–430 | 190–510 | 150 |
| Rear cooler approach | 90–570 | 90–190 | 100 |
| Rear of second gondola near stock wall | 520–630 | 190–265 | 110 |
| East lane to stock passage | 753–875 | 265–525 | 122 |
| Stock passage including jambs | 753–857 | 20–265 | 104 |
| Rear service door after jambs | 745–895 | 0–20 | 150 |
| Checkout queue | 660–800 | 625–745 | 140 |
| Cashier standing pocket | 867–935 | 625–690 | 68 × 65 |
| Produce island occupied | 70–310 | 635–760 | faces -Z |
| Main exterior approach, curb opening | 430–610 | 800–1010 | 180 |

The planner performed an analytical positive-area rectangle overlap check on the above route allocations versus proposed fixture/partition footprints (no overlaps in interior routes; service and curb apertures by construction). This is a dimension-level check, **not actual resolve evidence**. Account for all actual protrusions, side handles, trims, occupied component boxes and person-height solids at realization. Stockroom rack x650–710, pallet x865–965. The second gondola moved west, checkout faces -X and produce faces -Z to make the specified aisles credible. This fixes the earlier narrow queue, rear browsing passage and produce/cross-aisle encroachment.

## Reviewed stocking and geometry choices

Supported population's implementation advances U by accepted width+gap, V by deepest row+gap; with group=row it selects one kind per row. The seed deliberately groups same-dimensional palette variants per tier, uses 1cm lattice, 1cm inset/gap, fixes faces by named support orientation. All tall products kept away from short top tiers. No arbitrary geometry/item budgets.

Analytical packing using the planned rectangular product extents and actual shelf support dimensions:
- Gondola supports 92×33cm, tier clearance 37/37/32/20cm. With 1cm inset on each side and 1cm gap: 27 cans, 30 bottles/cartons, 20 cereal boxes, 6 loaves, or 2 shipping cases fit geometrically per compatible shelf. Seed chooses intended counts well within those capacities except full rows of loaves/cases. Corrected bakery tier from 7 to 6 loaves.
- Wall bay supports 92×42, tier clearance 37/37/32/32/15cm; revised last two board heights make 28cm cereal and 12cm can possible.
- Narrow east cooler supports 100×48, tier clearance 34/34/34/24/12cm; last tier trays, fourth cartons, taller bottles only below. Shelf count choices fit geometrically.
- Raised crate supports 52×32, 17cm clearance. 15 apples/oranges, 10 potatoes, 6 lettuces, 7 carrots fit in nominal rows; seed chooses 14/14/10/6/6 as applicable. Crate itself fits the table's 64×42 support after insets. Display insert makes fruit tops visible above front slats.
- Stock rack supports 152×50 with clear heights 44/44/44/32; 3 40×30×30cm cases per compatible row fit; pallet stacks have actual contact.

These are analytical estimates, not actual heuristic results, collision results or claimed render evidence. Inspect actual resolved placement reports and adjust count/fixture design where appropriate, not intrinsic dimensions. No arbitrary quota, no per-model test infrastructure.

## Appearance and quality review

Use the planning seeds to realize the intended finished objects, not to stop at a technically successful blockout. At common 32px/m, large fascia word, leaf, canopy stripes, window mullions, price rails, roof coping, AC units, cold display hoods, produce clusters and repeated package facings should form a strong recognizable composition. The 1cm model detail on portable merchandise must remain even when tiny in this sprite. Inspect isolated native output at enough scale to distinguish cap, shoulder, stem, crate slats, label, seam and actual shelf support. The case for keeping each detail is physical or artistic, not a per-cell complexity target.

Recommended inspection images: common profile registered front full and roof-off, common side/back evidence via published package, supplementary front oblique exterior (35° azimuth, 35° elevation, 64px/m); roof-off overhead or steep oblique (70–90° elevation); isolated stocked gondola both sides, cooler, checkout/produce and representative manufactured goods. Use actual native CLI and source variants. Keep image set focused; combine related crops where registration permits, no alternate rendering or screenshots. Planner will inspect actual sources and evidence, not infer artistry from tests.

## Remaining uncertainty / review
The intended executor must resolve actual source definitions, review effects bound to actual faces, regenerate catalog, typecheck/lint and run native publication in its authorized Windows environment. The planner did not compile or render these planning seeds. The exact seed code is adaptable; the original product brief, common profile, native execution permissions and acceptance obligations are unchanged. Where the initial design conflicts with this revised floor plan or seed, use A1 as the developed recommendation and preserve actual requirements.
