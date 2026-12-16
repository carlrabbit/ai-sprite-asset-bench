# M0015 A1 — Finished FRESH design and corrective technical seeds

**Authority:** the owner clarified that M0015 must deliver a proper model, not merely record the result of an experiment. This elaborates the existing production brief and corrects defects under AC-01–AC-09; it does not change framework scope, common publication settings, independence or host authority. Retain the successful root composition, profile, catalog machinery and owned native route. Existing geometry is editable, not sacred. Read the original [design](M0015-fresh-planner-led-repeat-design.md) for floor-plan intent and allocations; this amendment takes precedence where details conflict. No requirement to preserve first-pass aesthetics, geometry, instance counts or pixels.

## 1. Artistic direction — a finished neighborhood grocery, not a blockout

Use a deliberately composed exterior and merchandise-filled interior. The identity is a warm, slightly worn urban corner market: cream masonry, forest-green painted storefront frame, muted terracotta plinth, dark gray metal, warm wood, pale interior ceramic tiles, warmer stone/concrete outside. Merchandise introduces local reds, yellow, muted turquoise and blue; produce is fresh and varied. Avoid random noise, all-flat fields, giant unbroken beige slabs, all identical brown furniture, and microscopic marks as the only detail. Art direction is expressed at three scales: silhouette/massing (roof rim, canopy, frame, fixture shapes); repeated medium-scale construction/finish (tile, joints, stripes, glazing divisions, trim); small accents (labels, weathering, handles, vents). The result should read as a designed retail building even at the exact 32 px/m profile, while reusable sources retain physical-scale detail for other consumers.

Recommended local palette (base unlit colors; tune coherent material contrast after actual native preview):

| Role | Color | Role | Color |
|---|---|---|---|
| Rendered plaster | #D9CDB4 | Plinth terracotta | #A56B53 |
| Storefront paint | #245440 | Highlight trim | #E9DFC5 |
| Metal frame | #34463F | Glass suggestion | #729C9B |
| Awning green | #2E654B | Awning cream | #E8DEBD |
| Floor tile light | #D5CFB8 | Floor tile dark | #ACAA93 |
| Exterior paving | #90918A | Paving joints | #626B64 |
| Roof membrane | #858A84 | Roof cap flashing | #B9BDB2 |
| Shelf body | #485A52 | Shelf board | #B89A71 |
| Cooler casing | #CFD5CE | Cooler interior | #9DADA9 |

These are art-direction seeds, not immutable RGB values. Use actual distinct material roles where reusable configuration is meaningful. Do not select all colors solely based on the output density.

### Exterior composition, +Z storefront

- Give the building a continuous 45–60 cm terracotta base/plinth on its masonry walls, cream upper walls, restrained darker cap/edge treatment, and intentional corner trims. On the front use green framing around the two display windows and entrance rather than a single giant solid green facade. Base finish and corner framing remain recognizable from back and side views. Align window sill heights and top lines; no patchwork wall made merely by alternating colors on arbitrary blocks.
- Use the existing wall/opening and frame/window capabilities where they express the actual construction. A configurable 240×150 cm window fits the original aperture intent; use `model.window.frame` and real wall opening interfaces rather than duplicated hand-authored jamb dimensions. Keep glazing treatment compatible with opaque/cutout rendering: an open display aperture with muntins, a localized opaque glass suggestion, or a framed partially open panel. Do not imply true translucent rendering. Use clear physical sill/head/mullion distinction; avoid a solid opaque panel covering the entire shop view unless there is a specific deliberate exterior treatment. Odd-height coarse fields may use a thin finer remainder where actual construction/lattice semantics require it.
- Replace the present decorative 6×220×4 cm door-leaf posts with recognizable full-size door leaves in an open state, attached at actual jambs or on a sliding track. Front and rear openings must remain physically traversable. Suggested front: paired roughly 80×220 cm leaves, parked open along depth on either side outside the clear passage, with frame, panel, handle and threshold. Rear: paired service leaves or one suitably parked full door; divider: actual parked staff door, not a thin post embedded in masonry. Preserve the original clearance targets and continuous route. A different supported door mechanism is acceptable if real leaf/hinge or track geometry and passage are convincing.
- Make branding the exterior focal point: a physically framed signboard about 4.2 m wide × 0.65–0.75 m high mounted above the canopy, top at/below the wall head (Y≈325). Use cream FRESH lettering with a readable width around 2.3–2.6 m and height 0.5–0.6 m, not the current 0.87 m-wide lettering. Give a leaf emblem a recognizable stepped silhouette or contrasting graphic panel, and use deliberate negative space. Center the sign over the windows and keep the entrance visually distinct. Use the existing glyph operation on the board, not geometry for print. A coherent larger sign is preferred to additional tiny text.
- The canopy projects approximately 0.8–1.0 m over the display windows. Give it a real fabric/casing silhouette, fascia/valance and visible supports/attachment; repeat cream/green stripes across the **top and front** in the same phase, not isolated stripes only on the edge. Step the slope or use a flat retractable canopy with plausible front valance and mounting; maintain head clearance. Add a door light/entry fixture and a real downpipe with an outlet, not gratuitous clutter.
- Pavement: give front walk and rear apron surface seams, a narrow curb or edge treatment outside the flush passage, a small localized crack and entry wear. The floor and walk remain physically flush at Y=0. Detail should suggest 50–100 cm paving units and a plausible worn path, not subdivide a slab into decorative solid cubes. Upgrade the bench/planter/bin silhouettes enough to identify their function; rear delivery pallet must have actual usable slats/support/voids, not runners embedded entirely in a solid top.

### Concrete surface composition seeds

The following reviewed TypeScript illustrates exact existing mechanisms and intended physical scale; it is not a new implementation or an executed fixture. Adapt it to the real part/face, preserve region targeting and compatible cell scale. `frame: {up:"+y",front:"+z"}` gives a horizontal top with U=+X, V=-Z, W=+Y. A default identity planar frame on a +Z face gives U=+X, V=+Y, W=+Z. The actual plan should verify coplanarity and outward normal, not blindly paste coordinates. The supported pattern/variation/wear/crack contracts were inspected at the current revision.

```ts
import { model } from "ai-sprite-asset-bench/author";

export const tiledFloor = model({
  key: "tiled_floor",
  pieces: [
    { key: "slab", minCm: [0,-20,0], sizeCm: [1000,20,800],
      material: "#D5CFB8", cellCm: 10 },
  ],
  regions: [
    { id: "tiles", kind: "planar_region", role: "exterior_surface",
      positionCm: [0,0,800], frame: {up:"+y",front:"+z"},
      sizeCm: [1000,800], stepCm: 10 },
    { id: "entry_wear", kind: "planar_region", role: "exterior_surface",
      positionCm: [770,0,780], frame: {up:"+y",front:"+z"},
      sizeCm: [180,150], stepCm: 10 },
  ],
  effects: [
    { region:"tiles", use:"detailing.pattern", parameters:{
      kind:"checker", tile_cm:[50,50], colors:["#D5CFB8","#BFC0A8"] } },
    { region:"tiles", use:"detailing.variation", parameters:{
      seed:231, amplitude:5, feature_cm:[50,50] } },
    { region:"entry_wear", use:"detailing.wear", parameters:{
      seed:232, centers_cm:[[90,40,70]], intensity:0.35, darken:18 } },
  ],
});
```

For pavement use a 10 cm lattice with subdued checker/variation (or a finer local region where a narrow joint is needed), for instance `brick_cm:[100,50], mortar_cm:10, colors:["#979991","#71776F"]` on an actual top face; if 10 cm joints read too heavy, use an appropriately fine **localized** grid or stripe joints. Use `detailing.crack` in a small top region, e.g. 100×70 cm at 1 cm cells, start [12,35], direction "+u", length 65, width 3, seed 233, modest turns/branching, darker neutral color. Add wear near a threshold, not uniform noise. Use a localized wall field with coarse per-feature tonal variation (e.g. 30×20 cm features, amplitude 6–10) over cream plaster and a lower plinth finish, retaining actual frame/door opening voids. Use surface regions that are bounded by or deliberately target the real face; avoid applying an effect to unrelated overlapping geometry.

For the sign board, on a 420×70 cm front face with 1 cm cells, use `detailing.text` parameters `{text:"FRESH",origin_cm:[100,7],scale:8,color:"#F4EBDD"}`. Five 5-cell glyphs and four 8-cell spaces yield 232 cm width, 56 cm height; the remaining width allows the emblem and margins. Adjust position/spacing to actual board and visual balance. The original implementation used scale 3, resulting in about 28 px wide at game scale. This correction intentionally increases the physical graphic, not the camera scale.

For canopy stripes use `{kind:"stripes",axis:"u",period_cm:80,width_cm:40,color:"#E8DEBD"}` on compatible top and fascia regions with aligned U origins; use the existing base green material. For the roof, add a membrane/standing-seam treatment and subtle variation; use a physically distinct capped parapet, drainage/outlet and hatch frame. Add a readable louver pattern (e.g. horizontal 3–5 cm dark stripes with wider gaps) on equipment face, not six floating colored strips without a meaningful housing. Distinguish support feet from the housing. Preserve equipment and roof partitions.

## 2. Interior — a real shop, not a room with furniture symbols

Preserve connected circulation and the root coordinate contract. The first-pass moved gondolas and checkout; those incidental positions may stay if actual clearances and access work. Provide the following concrete retail composition. The implementer owns exact dimensions and allocation adjustments.

| Area | Physical and artistic composition |
|---|---|
| Floor | Pale contrasting ceramic/checker tile treatment, entrance wear, visually distinct stockroom floor if useful. No gap or raised threshold. |
| Gondola A | Pantry/dry goods: recognizable cartons/boxes, cans/jars and package fronts, organized contiguous product families. At least one real broad product-facing row per used level, with realistic gaps and depth; use supported placement by actual region. |
| Gondola B | Drinks and household/dry merchandise: contrasting bottles, cartons and cans, grouped shelf rows; mix package silhouettes and printed bands/labels. Do not simply duplicate A's assortment and colors. |
| West wall shelf | Tall shelving with distinct board/edge and back/support, grouped stock facing customer aisle. Prefer the actual standard shelf/shelving operation if suitable; compose bays so shelves and stock remain modifiable. |
| Refrigeration | A row of distinct cold-case bays or subdivided case with recognizable plinth, grille, trim, shelf fronts and clear open customer-facing display. Cold stock occupies the run rather than clustering in one corner; products distinguish milk/juice/drinks through shape/packaging. |
| Produce | Two or more open visible bins on a waist-height fixture (~85–100 cm including bin), real rims/side walls and support bases, contrasting fruit shapes and colors, price strips. Avoid simply placing scattered fruit atop a giant solid block. |
| Checkout | Recognizable counter with belt/work area, terminal/scanner, distinct bagging end and real customer/operator access. Register display attached to the actual mount; no floating or embedded screen. |
| Stockroom | Reserve shelving with supported cases/cartons, realistic loading arrangement, a real pallet supporting reserve cases where chosen, unobstructed staff/delivery route. Reserve is visibly separate from sales stock. |

A populated fixture should visually read as a stocked shelf, with goods distributed across useful bays, not the previous pattern of 10 tiny items in the first half of a 212 cm support. Use `placement.supported_population` with the actual available width/depth, region subdivision for product families or supported fill mode where meaningful; set counts according to real physical capacity/assortment and desirable density, not a mandatory target. Group adjacent products, keep meaningful negative space, leave accessible edges and avoid automatic uniform filler of the whole room. The first-pass count is neither a success criterion nor a minimum. Use the actual occupied geometry and intentional design rather than a quota.

New general merchandise should include distinct physical carton/box and bottle/can silhouettes, meaningful surface printing and local parameter contracts. Reuse the existing can and the successful new bottle shape/label approach; do not make printed color motifs into geometry. A generic product box with configurable label/body and actual flap seam or closure, used with independent variants, suffices for cartons; use fixed dimensions or meaningful sizing as appropriate. Physical resolution from intended object, not the store camera. Give apple, pear and citrus actual distinct silhouettes (the current apple/citrus branch is identical); a citrus is a squat rounded stepped shape without the same crown/stem construction as an apple. Use local geometry/map or concise pieces as suits the shape. No requirement to implement every SKU or abstract unrelated families.

## 3. Correct physical interfaces and model defects

The following are directly observed defects in the previous source, not stylistic preferences. Fix and verify against actual occupied geometry, not only successful resolution.

**Gondola** ([source](../../../library/model/grocery_gondola/model.ts)): the existing west support faces +Z while lying on the -Z half; east faces -Z on the +Z half. Default merchandise fronts therefore face the spine. The original board elevations `[15,50,85,120,h-8]` also fail the documented height range (at h=120, 112 follows 120); fixed 30 cm region height intersects the upper board at default height. Uprights/spine and lips also need exclusion from the promised support volumes. Derive board positions and clear regions from the same authoritative local dimensions. Example for the existing 90 cm depth, with west board spanning z=4..43, east z=47..86, upright z=42..48 and lips z=3..5/85..87:

```ts
const bottom = 15;
const top = h - 8;
const shelfYs = Array.from({length:5}, (_, i) =>
  bottom + Math.floor((top-bottom)*i/4));
const boardCm = 3;
// For each i=0..3, derive actual unobstructed volume:
const y = shelfYs[i]!;
const clearHeight = shelfYs[i+1]! - y - boardCm;
// west: front -Z, U -X, V +Z, W +Y
const west = { id:`west_shelf_${i}`, kind:"box", role:"storage_volume",
  positionCm:[w-4,y+boardCm,5], frame:{up:"+y",front:"-z"},
  sizeCm:[w-8,37,clearHeight], support:true };
// east: front +Z, U +X, V -Z, W +Y
const east = { id:`east_shelf_${i}`, kind:"box", role:"storage_volume",
  positionCm:[4,y+boardCm,85], frame:{up:"+y",front:"+z"},
  sizeCm:[w-8,37,clearHeight], support:true };
```

The example is a geometry-derived recommendation for the current boards; adjust both board/regions if the design changes. The west region covers z=5..42 and east z=48..85, excluding lips/uprights. Real outward fronts, not merely opposite fronts, are required. Check configured low/default/high heights (120/155/200 or actual supported endpoints) and width extremes economically: strictly ordered boards, positive clear height, volume interior disjoint from fixture solids, supported lower face contacts board, actual goods fit and face away from spine in the installed orientation. Existing declared `shelf_support` metadata must be backed by corresponding support interfaces or corrected to the actual contract; don't claim missing face regions. Use real construction/placement capabilities where they fit; a local explicit two-sided construction is a legitimate reason to differ from standard shelf.

**Other support and assembly defects** ([furnishings](../../../productions/fresh/planner-implementer/furnishings.ts), [shell](../../../productions/fresh/planner-implementer/shell.ts), [site](../../../productions/fresh/planner-implementer/site.ts)):
- Wall-shelf stock support starts at x=65 and extends toward -X; lip occupies x=62..65, so the first stock row can intersect the rail. Restrict the real support to x≤62 and x≥28 (back ends at x=28), or derive from a better fixture. Check actual region vs solids, not just goods vs allocated volume.
- Reserve cartons begin y=8/63 but their rack board tops are y=5/60; cartons float 3 cm. Reserve cases 34 cm deep are spaced 32 cm on successive rows, so overlap; palletized cases have no actual supporting pallet inside. Use supported rack compartments and actual pallet top, contact/no penetration, real stock path. Correct any analogous case elsewhere rather than only these coordinates.
- Door leaves currently read as tiny posts and in some cases lie inside solid walls. Use real open door geometry, verify actual clearance and mounting as in §1. Opening-region declarations must represent actual usable voids with correct world extents and orientation; default box axes in the current front/rear openings encode 20 cm Y and 230 cm Z, not 230 cm Y and 20 cm Z. Use a correct frame/size, or actual construction's opening output. Keep named divider passage as well.
- Replace the planter's embedded solid soil and pallet's overlapping faux slats/runners where these obscure the intended construction; intentional joins are fine. Resolve and visually inspect the meaningful shape, not a generic prohibition against all overlap.

## 4. Quality-critical verification and publication

The first production's manifest, partition topology, unchanged profile, native execution route and cleanup establish feasibility; no new host or framework experiment. Source changes invalidate the old package and overall images, not the previous evidence of the framework route. Reuse existing static checks and native seed; don't rerun unrelated framework suites. Use the same exact common `fresh_game` profile, target and six partitions. Do not alter elevation, PPU or camera to make the final images look better.

Work in a practical sequence: correct/rebuild physically meaningful reusable and fixture sources, author the architectural appearance and actual merchandise, resolve/inspect the integrated model, then obtain a purposeful native review of the revised composition. Make the actual visual result part of delivery: compare the full exterior and roof-off output against §1–2 and the historical physical inventory, not the previous blockout as a quality baseline. Inspect one representative high-density isolated shelf/bottle/produce detail when needed to discriminate shape or orientation, not every item. The full-height shell naturally occludes portions of the interior at 45°; this is a planner design limitation, not permission to remove structural walls from final production. For interior assessment, a single native top-down or steep-elevation roof-off inspection of the same source geometry via a temporary source selection/review profile is appropriate if the registered 45° evidence cannot show stockroom/aisles. It supplements, never replaces, final native four-view color/depth publication and registered roof-off evidence; no new runtime, cutaway partition requirement or alternate renderer. A temporary review variant may omit only the roof and equipment children while retaining geometry/origin for inspection; remove after use.

Focused final discriminators:
- Compare the actual revised full facade, roof, pavement, furnished interior and representative detail with the physical/artistic composition above. The sign should read as the store identity, canopy stripes, facade frames/plinth, paving/floor treatment and roof finish should be distinguishable at common scale; shelves should appear organized and meaningfully occupied. Assess coherence, not arbitrary detail count or pixel thresholds. If key features remain flat or invisible due to incorrect scale/targeting, fix the source before final publication. No exhaustive visual-analysis loop.
- Resolve actual changed reusable configurations and all integrated placements, checking the geometric support/front/clearance cases in §3. Independently inspect actual effect bindings, face normals, configured appearance differences and same occupied shape for print variants. Check actual apple/citrus occupied shapes differ, and representative shelf stock faces outward. Verify the west shelf lip and reserve support/overlap corrections. Check both customer and operator access to checkout and stockroom, actual door leaves, all required passages. For support region checks, test volume against fixture solids as well as item fit. Keep concise factual evidence of discriminating values/frames, not just zero diagnostics.
- Format changed sources; existing typecheck, targeted Biome and catalog regenerate/check when library changes. Previous unrelated root lint error is not an authorization to change framework configuration. Reuse non-invalidated evidence.
- Republish all four directions/color+depth from the corrected authoritative source on the authorized owned native host. Retain final package, updated manifest and evidence, common-registration full/roof-off and equipment-only controls, and purposeful isolated evidence. Confirm actual pairs and semantic layers; release/stop and verify cleanup, remove temporary scripts. Report current artifact paths, actual checks, limitations and any remaining unmet obligation. Do not claim completion until the corrected model, not the prior publication, meets the original intent.

No new framework development, test infrastructure, MCP, screenshots, GUI automation, persistent host changes, arbitrary budget, alternate rendering pipeline or other production branch. No merge or project prose synchronization. The implementer is empowered to substantially revise the first-pass model within this design, not just apply cosmetic patches.
