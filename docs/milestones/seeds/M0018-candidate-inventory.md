# M0018 candidate inventory

Luna source revision: `c3690f9fd22b51e5a12bff5ac674d3161c039573` (PR 22). All 28 model.ts and manifest.json pairs copied unchanged into active library/model folders on planning branch. Haiku comparison source: branch `planning/M0016-fresh-luna-executor`; record its exact resolved revision before comparison. Historical branches remain untouched. Candidate files are not yet accepted or cataloged.

| Staged Luna folder | Haiku comparison folder |
|---|---|
| apple | apple |
| bagging_table | No catalog counterpart |
| bread_loaf | loaf |
| capped_drink_bottle | bottle |
| capped_roof_vent | roof_vent |
| carrot | carrot |
| cereal_box | cereal_box |
| checkout_counter | No catalog counterpart |
| chilled_food_tray | chilled_tray |
| gable_carton | carton |
| grocery_gondola | gondola |
| hand_truck | No catalog counterpart |
| lettuce | lettuce |
| lidded_waste_bin | waste_bin |
| orange | orange |
| potato | potato |
| refrigerated_merchandiser | open_cooler |
| retail_wall_shelf | wall_bay |
| roof_condenser | condenser |
| service_bollard | bollard |
| shipping_case | shipping_case |
| shopping_basket | shopping_basket |
| slatted_bench | bench |
| slatted_produce_crate | produce_crate |
| square_planter | No catalog counterpart |
| stockroom_rack | stock_rack |
| tiered_produce_table | No catalog counterpart |
| wood_pallet | pallet |

Prefer Luna gondola as initial candidate (four levels each side, eight storage regions, width 80–140 cm, 90 cm depth, 160 cm height, price rails). Compare actual Haiku source before final choice. Prefer existing hierarchical semantic ID convention where meaningful; use Haiku manifest IDs as candidates, not a mandate to rename unrelated baseline assets. Keep one design per type unless genuinely distinct use is demonstrated and owner agrees. No dedicated jar in either catalog; bottle/can are available for later animation. Do not author a jar in this milestone.

## Final planner selection

Haiku revision `d0bca91d2969225b676f26fca6ec5604b46f798c`: grocery_gondola (price color), refrigerated_merchandiser (hood text), retail_wall_shelf (price color), roof_condenser (stepped fan and guard). Retain Luna for other 24: 19 paired candidates have matching catalog geometry metrics and parameter names, five unique Luna types. Catalog equivalence is not proof of exact geometry equivalence; no claim of exhaustive visual/source comparison. Selected sources remain in staged Luna folder paths. All manifests normalized to hierarchical IDs; canonical categories preserved; explicit detailing dependencies retained for substituted fixtures. No baseline ID collisions in catalog comparison. Actual dependency closure and catalog regeneration remain executable AC-01. Final IDs are authoritative in manifests. Existing bottle selected for animation. No jar in catalogs.
