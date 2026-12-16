# M0015 — FRESH design contract and planner seeds

**2026-12-16.** This is a new planner design derived from the owner brief and the allowed historical physical inventory only. All dimensions below are intended allocations, not measured resolutions. The implementer owns detailed geometry, exact fit/transform calculations, selection, placement and actual native output. The design is binding for function, major spatial relationships, coherent artistic identity and ownership, not a prescription of every coordinate or authoring representation. Adapt incidental allocations to fit actual reusable bounds while preserving intent and clearances.

## 1. Concept: the neighborhood market

A modest single-story independent market with cream rendered masonry, deep forest-green storefront frames and fascia, warm terracotta lower plinth and awning accent, a small leaf emblem beside a high-contrast FRESH wordmark, pale floor with charcoal/cream tile pattern and light timber produce bins. Dark graphite shelving/refrigerator trim, muted product packs with deliberate accent colors, dark asphalt roof with lighter coping and service weathering. Main facade asymmetric: broad display glazing left, a welcoming open entrance toward the right. A narrow green canopy across the customer frontage; rear delivery side is unbranded utilitarian. Weathering restrained and localized (pavement joints, door threshold wear, sill runoff and roof patches), not uniform noise. Clearly legible geometry at game scale, independently meaningful physical and surface features at reusable inspection scale. Use base colors/material roles and palette local to FRESH where appropriate; avoid plastic rainbow stock or blank wall boxes. Do not create arbitrary transparency or paint fictitious openings.

## 2. Macro layout and occupied versus allocated space

Asset origin fixed at rear-left building corner (X=0,Y=0,Z=0); +X right, +Z storefront, +Y up. All table dimensions in cm. Outer building X [0,1000], Z [0,800]. Floor top Y=0; slab below grade. Front pavement extends Z 800–1000; rear service apron Z -140–0. Wall thickness nominal 20, clear ceiling underside Y=325, roof slab Y=325–345, parapet to about Y=390, equipment tops below about Y=490. Avoid overhangs that occupy required headroom. No arbitrary historical voxel density. Choose integer-cm boundaries and sensible local cells. A target extent is a room or fixture allocation, not permission to fill it with voxels.

Approximate top view (+Z down; not to scale):

```text
                BACK / SERVICE APRON (-Z)
  x=0 ------------------------------------------------ x=1000
      | back storage racks    | staging | delivery |
      | side rack          |              |  clear   |
 z220 |------------------ staff opening --------      |  partition wall
      |       rear cross aisle                         |
      | wall shelf | gondola A | gondola B | chillers |
      | facing +X |  two faces| two faces | face -X  |
      |           |           |           |          |
      | produce tables        | checkout   | route   |
      | display windows / low displays     | entry   |
 z800 -------------------------------------------------
            pavement, canopy, signs, exterior props (+Z)
```

| Space / item | Intended allocation X × Z, cm | Orientation / purpose |
|---|---|---|
| Floor / perimeter | 0–1000 × 0–800 | clear interior 20–980 × 20–780 |
| Stockroom | 20–980 × 20–220 | connected service room across rear |
| Partition | 20–980 × 220–230 | doorway centered around X 760–900 |
| Rear delivery | X 760–900, Z 0–20 | open at grade; delivery apron leads into room |
| Sales area | 20–980 × 230–780 | rear cross aisle Z 230–350 |
| Left wall shelves | 20–65 × 350–550 | accessible toward +X; repeated bays |
| Gondola A | 300–390 × 350–560 | double-sided; shelves face ±X |
| Gondola B | 500–590 × 350–560 | double-sided; endcaps optional inside allocation |
| Right cold run | 920–980 × 350–570 | access/front faces -X |
| Produce island | 100–210 × 580–680 | access toward +X / +Z; table/trays plus produce |
| Checkout | 500–665 × 650–710 | counter front/customer side -Z or +X; operator pocket and till; queue from sales area, exit east |
| Customer entrance | X 730–880, Z 780–800 | open clear passage; pavement clear in front |
| Front display glazing | X 70–350 and 410–670, Y ~75–255 | window bays, not traversable holes |
| Rear racks | 100–600 × 20–75 | facing +Z; stocked cartons/crates |
| Stock staging | 620–720 × 20–110 | pallet/stack zone alongside rear rack; leave its front approach and the delivery corridor open |
| Service route | X 760–900, Z -140–350 | delivery to stock to sales; no stock or door leaves within swept path |
| Front exterior props | left of X=650, Z 830–1000 | stand/bench/planter, leave glazing and entry readable |
| Service exterior props | X 100–600, Z -140–0 | bins, hand truck, pallet; leave delivery maneuver space |

Design passage discriminator: nominal unobstructed walkable width at least 90 cm and height 200 cm across the public entrance, staff passage and delivery door including frames/leaves, and continuous pedestrian routes from pavement to sales area and checkout, to both sides of each gondola, refrigerator access and staff/delivery connection. Main delivery path target 110 cm clear width for hand truck. Adjacent allocated aisles are not measured clearance: verify actual solids; use meaningful route segments/corners and required access to fixtures, not a generalized navmesh. Central aisle X 390–500 is 110 cm before protrusions. Do not place checkout, queue props or outside display in the entry corridor. No raised slab across door. Design operator pocket (approx 80 cm clear) and accessible customer side using actual counter geometry; adjust within front area if needed. No human figure is required. Actual fixture lengths can be fitted without forcing historical counts.

Openings: wall full thickness; customer and delivery modeled static open (parked sliding leaf or open leaf entirely outside required clear path), staff opening with frame/clear gap. Window assembly has real outer fit and sill/head/frame/mullion; use opaque recessed glazing panels or open view selectively, with physically intelligible frame and no invisible collision claims. Door clear height target >=210 cm nominal opening 230 cm. Facade sign sits above door/window heads without intersecting canopy, with clear contrast and consistent outward front. Service door utilitarian. Roof slab separate from walls, parapet/coping roof-owned, skylight curb or roof hatch/vent integrated with slab without unexplained void, ceiling lights attached to underside and removed with roof for interior view. Roof equipment separate: condenser(s) with housing, grille/fan and service feet, vent stack/cowl, mounting on roof support, spaced from edges/each other. Downpipe belongs to facade/shell, not roof equipment.

## 3. Discovery and reusable interfaces

Repository-only discovery at the exact baseline: tracked library/catalog.jsonl, corresponding manifests and model/operation sources were inspected. Use `describe`, `discover`, `compatible`, `resolve --detail` on actual candidates when equipped. No claim that metadata/default bounds prove configured fit. Useful current capabilities:

| Existing reusable / operation | Use / limitation |
|---|---|
| `model.block`, `construction.slab` | floor/pavement/roof boards; slabs have optional top face, not automatically a 3D supported placement volume |
| `model.wall.plain`, `construction.wall` | rectangular full-thickness openings; named `opening_<id>` and front/back surfaces; derive physical opening fit, not a doorway guarantee |
| `model.window.frame` | typed width/height/frame/depth/material and derived `opening`; four frame pieces, no glazing, mullions or door semantics; compose rather than replace indiscriminately |
| `model.frame.plain`, `construction.frame` | conventional framed opening; bottom member can obstruct walking; use three-sided door assembly or suitable explicit pieces |
| `model.shelf.standard`, `construction.shelving` | existing backed shelf, evenly spaced tiers, supported `compartment_N`, `support_N`; configurable construction also allows board heights and no back; double gondola needs two independently accessible faces and common spine |
| `model.container.drink_can` | actual 9×12×9 cm stepped geometry with body/metal slots and independent label/mark; reuse configured variants; not a crate |
| `model.goods.crate` | actually one 20×15×10 cm brick-red carton, not a slatted carrier or complete retail package; use only where suitable or create meaningful new reusable |
| `placement.supported_population`, grid/linear/boundary/seeded_distribution | named support box and deterministic arrangement, actual resolved fit, optional reservations; supported population refuses missing support. Use selection.uniform/weighted/grouped for meaningful assortment. Do not use a floor face alone as box domain. |
| `detailing.pattern`, text, variation, wear, crack | localized ordered planar effects; use actual targeted surfaces, physical step and orientation; text fits 5×7 glyph lattice; avoid surface-only geometry. |
| `assembly.shop.miniature`, `examples/shelf_display/display.ts` | current runnable examples of component regions/placement and effect binding; examples of API, not shop production templates. |

No dedicated doorway, commercial refrigeration, checkout, produce fixture, full gondola, retail carton/bottle/produce, roof plant or street-prop reusable was present in the baseline catalog. Use local asset definitions where FRESH-specific; make generally useful models discoverable library entries when genuinely reusable. Proposed contract names are design roles, not preexisting APIs or required exact symbol names. Each family below has a meaningful portable geometry/appearance contract independent of FRESH. Prefer the narrowest owner (one folder per reusable or genuinely related set); no mandatory generic abstract fixture factory.

| Asset / assembly | Design size or range (cm, X width / Y height / Z depth in its own frame) | Meaningful configurable roles and interfaces |
|---|---|---|
| Door assembly | outer ~150×230×20 public, ~140×230×20 service | frame/leaf/handle and optional open pose as static design; frame material, leaf/trim; exposed true clear opening and mount; no threshold obstruction; change width updates gap. |
| Display window | widths ~260–280, height ~180, depth 20 | existing frame + glazing/mullions/sill as needed; material and opening remain coherent; canonical front. |
| Wall shelf | bays ~100×175×45, 3–4 usable tier spaces | width/depth/height and tier heights if useful; side/board/back/edge trim, actual named supported compartment per tier; stock independently configurable. |
| Gondola | bay length ~100, height 150–165, total depth ~90 | common central spine, two accessible faces, end cap if useful; derive each side's tier support and clear volume from boards; material body/board/trim; frame fronts oppose, no fake back-to-back stock. Compose two bays per run or appropriate fit. |
| Refrigerator | ~100–140×200×60 | case, kickplate, shelves/tray, door/frame or open merchandiser, vent/grille and header; real access-facing geometry, per-tier volume with support; case/trim/header config independent of contents. |
| Checkout | ~160×95×60 incl till; operator space separate | counter/worktop, scanner/till screen, bagging area, kickplate and customer orientation; support for till, not merely a solid cuboid; config materials and counter dimensions where useful. |
| Produce table | ~110×90×100 | legs/body, distinct tray/bins, rim and support inside each tray, material wood/trim; open usable volume above support; no product merging with fixture. |
| Packaged goods | carton ~7–18×12–30×5–14; bottle ~6–10×18–28×6–10; existing can 9×12×9 | meaningful shape differences (carton seam/fold, bottle neck/cap/shoulder, can metal rim); independent package base/label/accent/mark, appropriate 1 cm silhouette/print where useful; intrinsic fidelity in standalone output, no micro text mandate. |
| Produce and reserve goods | fruit ~7–12 cm; greens ~15–25 cm; service carton ~40×30×30; crate ~40×25×30 | visible natural variation, coherent shape/material, open carrier with actual base/rim and supported interior if populated; reserve carton seams/mark and pallet boards; no dependency on shop layout. |
| Rooftop plant | condenser ~100×65×75; vent ~40×60×40 | feet and base, panel/grille/fan or cowl physical silhouette, metal and grille appearance; bottom mount frame, actual support footprint; meaningful local detail, no FRESH dependency. |
| Exterior/service props | bench ~150×85×55, planter ~45×55×45, bin ~45×80×45, hand truck ~45×110×40, pallet ~100×15×80 | recognizable real-world parts/support, modest variation; standalone material roles, placement on pavement/apron; do not obstruct entrances. |

Fidelity is not a requirement to parameterize all dimensions: a fixed fruit or pallet may be an excellent reusable. Use model-local configuration and roles, not metadata as parameter duplication; meaningful variants may use intentional dependency closure. Keep local brand lettering, color choices, stock assortment and assembly intent in the production. Use actual vocabulary IDs and generated catalog, no invented facets treated as physical compatibility. Use scoped spatial interface roles from library/vocabulary/spatial; inspect actual roles/frames. Named support boxes use local U width, V depth away from front, W available height; origin is board top at front edge for +Z front, support true. Do not pass world X/Y/Z dimensions as region-local W/H/D blindly. For exact mounting use named frames and attachment; direct measured anchor coordinates are acceptable for structural placement where clearer, derived from authoritative dimensions rather than duplicated. Expose relevant nested interfaces upward or populate within owning assembly. Candidate orientation omitted on support means upright, front aligned to support front. Verify side-facing stock after transforms.

## 4. Composition seed (source-reviewed API, not executed)

Recommended modules: shell/openings, facade, roof, sales fixtures and assortment, reserve room, exterior and root model. Each module should communicate its own physical intention; production modules may compose library refs or local definitions; avoid one giant multi-family file. This illustrative high-level TypeScript root uses actual model/children/partition API, with named local exports to be authored by the implementer. It is not a compilable standalone file today. Put the final root at productions/fresh/planner-implementer/model.ts. Names for root groups are intended stable contracts; mapping can be refined within the design.

```typescript
import { model } from "ai-sprite-asset-bench/author";
import { shell, facade } from "./building";
import { roofAssembly } from "./roof";
import { sales } from "./sales";
import { reserve } from "./reserve";
import { exterior } from "./exterior";

export default model({
  key: "fresh",
  partitions: [
    { name: "shell", priority: 0 },
    { name: "fixtures", priority: 10 },
    { name: "stock", priority: 20 },
    { name: "exterior", priority: 30 },
    { name: "roof", priority: 40 },
    { name: "rooftop_equipment", priority: 50 },
  ],
  partition: "shell",
  children: [
    { key: "shell", use: shell, partition: "shell" },
    { key: "facade", use: facade, partition: "shell" },
    { key: "sales", use: sales, partitionMap: { structure: "fixtures", contents: "stock" } },
    { key: "reserve", use: reserve, partitionMap: { structure: "fixtures", contents: "stock" } },
    { key: "exterior", use: exterior, partition: "exterior" },
    { key: "roof_assembly", use: roofAssembly, partitionMap: { roof: "roof", equipment: "rooftop_equipment" } },
  ],
});
```

Composition intent: stocked fixture subassemblies own shelf + population together and expose local structure/contents groups; sales and reserve propagate those groups before the root mapping. Do not copy support frames or calculate item coordinates separately in a sibling stock definition. For example, each stocked bay can declare local structure and contents, collapse shelf into structure, populate using shelf:compartment_0 and collapse population into contents; the root child uses partitionMap: {structure:"fixtures", contents:"stock"}. For nested runs propagate these effective groups deliberately. If roof and equipment need shared support, similarly use a roof assembly with roof and equipment local groups and root map them; never collapse whole roof assembly into roof. Exterior ground can belong to shell if appropriate; named groups intended for gameplay, not one group per SKU or object. Parent priorities deterministic; check actual resolved identities. Whole-child collapse is safe only when its entire subtree belongs to the target group. No unassigned stray geometry. Roof-off excludes roof and equipment while preserving every other layer's origin and pixels. Suppress equipment alone to verify roof remains.

Concrete vertical slice using baseline shelf and can, independently configurable print. This is a recommended starting point for the stocked bay; adapt actual shelf dimensions and meaningful assortment and tier populations. Uses existing source contracts, not invented API. See examples/shelf_display/display.ts and library/model/shop_miniature/model.ts for runnable references.

```typescript
import { model } from "ai-sprite-asset-bench/author";

export const cannedBay = model({
  key: "canned_bay",
  partitions: [
    { name: "structure", priority: 0 },
    { name: "contents", priority: 1 },
  ],
  partition: "structure",
  children: [
    {
      key: "shelf",
      use: "model.shelf.standard",
      parameters: { width_cm: 100, depth_cm: 40, height_cm: 175, tiers: 4 },
      partition: "structure",
    },
    {
      key: "drinks_lower",
      place: {
        use: "placement.supported_population",
        region: "shelf:compartment_0",
        candidates: [
          { use: "model.container.drink_can", parameters: { label_color: "#B85435", mark: "F" } },
          { use: "model.container.drink_can", parameters: { label_color: "#477C68", mark: "G" } },
        ],
        count: 8,
        options: { gap_cm: 1 },
        select: { use: "selection.uniform", options: { seed: 51 } },
        requireAll: true,
      },
      partition: "contents",
    },
  ],
});
```

The example count is a plausible authored stock intent for that one tier, not a milestone quota; verify real fit, choose counts/stocking per bay and populate remaining tiers. Existing shelf construction derives boards and compartments from the same dimensions. For a meaningful rejected case use a candidate taller than a measured tier's W (height), requireAll, inspect reported deficit or choose a known unfit candidate with no alternative. For appearance, can model already binds label/back regions and detailing.pattern/text independently of geometry. Similarly a wall instance can target wall:front_surface with brick pattern plus restrained variation, or sign planar region with text. FRESH length at glyph scale 4 uses 29×7 cells = 116×28 cm; design a sign face around 230×48 cm with centered lettering and contrasting simple emblem. Verify actual lettering orientation, lattice and region targets, adapt the layout. No geometry subdivision solely for printing. Use contrast and physically motivated surface detail on product packs, fridge header, pavement, floor, facade and roof.

Stocking plan: central gondolas carry distinct canned drinks/food, boxed dry goods and bottles; use shelf sections with coherent repeated rows and some sold-through gaps, not random uniform multicolor cubes. Left wall shelf groceries and reserve racks feature cartons/crates. Cold run recognizable bottles/cartons or chilled packs arranged on supported shelves. Produce table has divided supported bins with separate fruit and greens. Reserved stock visible in stockroom and staged on a pallet with open service path; exterior stand optional if circulation maintained. Provide variety in form and independently configured labels/colors within representative families; no exact inventory count. Ensure relevant shelves are meaningfully populated, not just one demonstration item; deliberate empty space communicates use. Select and place deterministically, using existing operations where suitable. Inspect actual requested versus placed counts, explain intentional fill/shortfalls, fix required shortfalls rather than silently shrink items.

## 5. Exact common source-owned profile

Author verbatim at `productions/fresh/profiles/fresh.ts` (shared between independent productions by design; this planning branch does not author active production inputs). Workspace `productions/fresh`; selected profile ID `workspace/profiles/fresh.ts#fresh_game`. Never alter for fit, appearance, direction naming, channels or convenience.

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

Use direct CLI from repository root (actual syntax from baseline docs/CLI):

```powershell
bun run asset -- describe model.window.frame
bun run asset -- resolve --use model.window.frame --param width_cm=240 --detail
bun run asset -- resolve --spec examples/shelf_display/display.ts --detail
bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/planner-implementer/model.ts --name fresh --profile-source productions/fresh/profiles/fresh.ts --detail
bun run asset -- inspect --workspace productions/fresh --spec productions/fresh/planner-implementer/model.ts --name fresh --profile-source productions/fresh/profiles/fresh.ts --profile workspace/profiles/fresh.ts#fresh_game --project 0,0,0
```

Choose actual inspect --component / --region paths based on resolved output, not guessed qualified IDs. Use `resolve --bundle-out` if useful in .tmp, never authoritative input. Inspect actual fit and geometry after resolution. For owned host follow docs/seeds/owned-native-production.md, substituting:

```powershell
$env:ASSET_WORKSPACE = "productions/fresh"
$env:ASSET_SPEC = "productions/fresh/planner-implementer/model.ts"
$env:ASSET_PROFILE_SOURCE = "productions/fresh/profiles/fresh.ts"
$env:ASSET_PROFILE = "workspace/profiles/fresh.ts#fresh_game"
$env:ASSET_NAME = "fresh"
bun test ./.tmp/owned-production.test.ts
```

Use actual full model for realize/produce. Existing preview command has no partition filter; do not assume one. Native preview on the actual root is optional for comparison; for roof-off and full-store images a small task-local post-publication composition of **actual** color/depth PNGs on their manifest offsets is a direct output inspection, not a new rendering pipeline or runtime feature. Alternatively use native preview of an authoritative source selection/variant with roof and equipment omitted, identical world origin/profile, then place cropped images on a common origin-aligned canvas using returned offsets; verify retained physical/appearance facts unchanged. Do not regenerate altered geometry as an excuse to omit partition verification. Full actual game package always contains all required groups.

## 6. Focused discriminators and evidence

These checks are chosen from probable consequential failures. No broad test suites, mandated per-item visual review or new infrastructure.

**Actual spatial/functional check:** resolve integrated model detail and inspect relevant regions/component transforms. Use actual occupied pieces/cell-derived boxes or actual lowered geometry (not just coarse bounding box of an entire room or hollow fixture) for a task-local clearance check. Establish continuous 90×200 cm clear pedestrian route sweeps from pavement through entrance to sales/checkout and both gondola faces, cold run and staff passage; service route ~110 cm wide from apron via delivery and stockroom to sales. Include frame, leaf, trims, stock, fixture protrusions and threshold. Use route segments/turn areas and support at Y=0; permitted supporting contacts are not penetration. One known obstructing input or deliberately shifted clearance probe discriminates actual geometry check from metadata-only confirmation. Verify stockroom access to staging and racks. Check facade window and frame outer fit, clear opening, support and facing; vary representative width to confirm geometry and opening change together (if using existing frame inspect actual changed use). Check rooftop equipment support and clear separation, not just bounds inside nominal roof.

**Population and intrinsic quality:** inspect both sides of a populated gondola, one cold/produce tier and stock staging. Check actual resolved occupied bounds are supported and contained in respective volumes, face the correct aisle, no unintended overlaps/reservation collisions, counts consistent with desired actual stock. Use real measured too-tall candidate/requireAll contrast or operation explanation. Inspect a representative new reusable with meaningful physical parts and configurable appearance, dependency closure and manifest classification; at least one configured can or pack pair changes labels without geometry/occupancy/depth or other instance changing. Check target face binding/region normal and actual offscreen appearance. Use an isolated native detail preview at suitable density for small merchandise (e.g. 200–300 px/m for a can, selected to see physical features and print); another purposeful fixture/roof detail only if it resolves a real question. Isolated evidence must use actual reusable source/configuration used in production, not a hand-drawn substitute. A label-only contrast can be checked by comparing resolved physical pieces/material-independent bounds and a corresponding native color/depth result or color/coverage with existing source contracts; no full alternate shop rerun. General reusable simplification cannot be justified only by 32 px/m. Inspect source locality and independent configuration; no requirement to add a persistent regression test harness.

**Render partitions and registration:** examine resolved groups/contributors and manifest layers; ensure expected nonempty root groups and roof/equipment separation, no accidental default or per-item layer proliferation. Select actual published color/depth pairs by frameIndex, directionIndex, layerId. For every nonempty pair check files, RGBA dimensions and alpha coverage agreement (existing tests/support/png.ts decodePng can be imported from a temporary inspection script); uncovered depth all zero, covered B=0, RG high/low bytes. Check no missing directions, exactly one static sample, exact declared profile settings and shared origin (root transforms/projections, offsets), expected layer priority/group mapping; inspect representative depths against actual geometry and camera convention (higher nearer), no unexplained clipping. No need for exact expected pixels. Use actual profile manifest directions, not alphabetical sort. For each representative direction, common integer image rectangle is union of manifest offset+[width,height] for all nonempty partitions. On that canvas compare depth q=R*256+G for covered pixels, nearer = higher; on equal depth higher semantic priority wins, then lexical ascending qualified layer id wins (sprite production contract), preserve original RGBA samples. Produce full-store and roof-off images on the same canvas, selecting all layers vs all except roof and rooftop_equipment. Native 32 px/m, no rescaling or auto-fit; a second equipment-off selection can be checked without an extra full render. This is artifact inspection of native published pixels only. Retained pixels/registration are unchanged; demonstrate roof-off actually reveals interior. Choose front and a side/back view where useful to show exterior/service and interior; small representative set, not exhaustive visual loops. Assess FRESH sign/brand, readable silhouettes, deliberate color relationships, actual populated room and clear routes in concert with source checks. If native roof-off preview variant used, record its offsets and same origin and still verify package selectability.

**Final static and host:** format touched TypeScript with existing Biome, run existing typecheck/lint/catalog checks (generate catalog after genuine library manifest additions). Confirm production files included via actual tsconfig/biome configuration. No temporary copy as substitute. Build once as required for owned host. Use actual native produce with exact profile; retain full package in new ignored .tmp directory and review evidence under production-local evidence/ (selected PNGs, manifest or concise factual references, not all derived files committed). Record full manifest and exact retained paths in completion note, commands/results, selection/registration offsets and provenance of evidence. Existing CLI preview returns view width/height/offset; preserve metadata when using it. No screenshots, GUI automation or MCP. Use owned-native-production seed for isolated profile and permissions. Release successful keys, bridge stop, verified cleanup; on failure let host teardown unwind, report precise error and retained partial output. Never change host/user settings or framework limits to obtain success. A legitimate bridge/representation failure is not license to weaken model quality or substitute a different pipeline; investigate existing supported route, document actual diagnostic and what remains. Remove temporary orchestration script. Record actual model and deviations/discoveries for retrospective; no project prose synchronization.

## 7. Planner readiness notes

Source-inspected only. The baseline authoring examples, shelf construction, window and can models, catalog, CLI preview/produce and manifest types establish the concrete mechanism; root profile path fits the documented workspace boundary. Readiness review corrected the root sketch to nest stocked fixture and roof equipment assemblies with explicit local-to-root mapping, avoiding duplicated support coordinates. It also moved reserve staging alongside, rather than in front of, the rear racks to preserve their working aisle. The plan avoids assuming a preview partition selector, a rendered glass alpha mode, global collisions, measured fit or a native viewport showing effects. Source-level clearance, variant contrast and actual manifest/PNG checks distinguish plausible incomplete successes. Remaining implementation uncertainties are reversible detailed geometry and placement, plus documented host access preflight; none is a new product decision. No previous production planning or implementation inspected. No production executed.
