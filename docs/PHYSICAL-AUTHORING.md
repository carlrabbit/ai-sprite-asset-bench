# Physical asset authoring

Practical guide for authoring metric, componentized physical assets from the in-house library and previewing/producing them **without MCP, screenshots or GUI automation**. The binding contract is the [physical authoring specification](specs/physical-authoring.md); this page is the working reference. ([AUTHORING.md](AUTHORING.md) is the MCP agent guide.)

For production tasks, select a [modeling/review prompt](prompts/README.md), read [modeling guidance](MODELING.md) and [review guidance](REVIEW.md). This page describes mechanisms, not a separate design methodology.

## The pipeline in one paragraph

A model is a TypeScript definition (`model`, `defineModel` or a configured use; see [API](API.md)) or a library reusable. `author()` resolves it recursively into a frame-free component tree, flattens it to physical pieces with composed integer-cm frames and explicit partitions, lowers the pieces to a typed declaration bundle (source `__authoring`: materials, voxel geometries, one root bone by default or an explicit articulated rig, layers, an asset with bounds and a default production profile `<name>_production`) that goes through the real compiler, and prepares each effect of each region into a *layer* (its own small grid of operation cells) plus *bindings* (part, box, face, ordered layers), derived from the **actual planned geometry**. A layer costs only its own region's cells, however large the face it touches. Realization is the native path plus an optional `authoring` request field (`{version:2, layers, bindings}`); the shared offscreen renderer folds the layers per pixel **before lighting** (preview and production). Native textures and UVs are not touched. Geometry, depth, alpha and partitions are unchanged by appearance.

## Commands

```powershell
bun run asset -- --help
bun run asset -- vocabulary categories --filter architecture
bun run asset -- discover --kind construction --provides opening_volume
bun run asset -- discover --category furniture.shelving --facet material=stainless_steel     # hard: every listed value
bun run asset -- discover --category furniture.shelving --prefer material=wood                # soft: matched / unspecified / mismatched, never excludes
bun run asset -- describe assembly.shop.miniature
bun run asset -- compatible model.shelf.standard --region storage_volume:2 --fits 130,120,50
bun run asset -- resolve --use assembly.shop.miniature --param goods_count=2 --detail
bun run asset -- inspect --use assembly.shop.miniature --name shop --region shop/wall:front_surface                    # only that region: frame, 4 corners, normal
bun run asset -- inspect --use assembly.shop.miniature --name shop --region shop/shelf:compartment_0 --profile shop_production   # box: 8 corners + support face; projected through the profile
bun run asset -- inspect --use assembly.shop.miniature --name shop --component shop/shelf                              # frame, bounds and instance-local intent
bun run asset -- inspect --use assembly.shop.miniature --name shop --project 20,10,10 --profile shop_production   # asset-frame cm point -> origin-relative pixels and depth per view
bun run asset -- catalog generate        # regenerate library/catalog.jsonl from the manifests
bun run asset -- catalog check           # stale/hand-edited catalog => exit 1 (part of check:static)
```

Pure commands need no editor. Native commands need an authorized editor with the bridge started (prefer the [owned host route](#native-execution-without-gui) for automated production; [interactive setup](MCP.md) is optional) and the endpoint in the environment: `AI_SPRITE_BRIDGE_PORT`, `AI_SPRITE_BRIDGE_TOKEN` (and optional `AI_SPRITE_BRIDGE_HOST`, loopback only). The token is never printed.

```powershell
$env:AI_SPRITE_BRIDGE_PORT = "48731"; $env:AI_SPRITE_BRIDGE_TOKEN = "<your token>"
bun run asset -- realize --use assembly.shop.miniature --name shop --ppu 32 --key shop
bun run asset -- preview --key shop --out .tmp/shop.png --mode profile --profile shop_production --views front,left
bun run asset -- produce --key shop --profile shop_production --out C:\allowed\folder\shop-pkg
bun run asset -- release --key shop
```

### Native execution without GUI

Use repository commands/API and the actual isolated Blockbench host. A pure resolve is not native verification. For a production milestone, first use the authorized existing bridge if it belongs to the intended isolated session; otherwise use the repository's owned-host infrastructure, not an ordinary user's project. On the tested Windows 11 setup, discover the installed executable with `findBlockbenchExecutable` (or session-local `BLOCKBENCH_EXE`), build the existing plugin if needed (`bun run build`), and reuse `withHost` in [integration/host.ts](../integration/host.ts) and the existing [authoring host scenarios](../integration/groups/authoring.ts) as the executable recipe for disposable profile, loopback CDP, loading the built plugin, scoped permissions, actual offscreen preview/production, release and verified cleanup. [Engineering](ENGINEERING.md) and [Windows setup](setup/blockbench-windows.md) describe the environment and ownership. Use the [copyable owned-host seed](seeds/owned-native-production.md) for a production-specific temporary runner, adapting only the authorized inputs; do not modify product code or add a new persistent launcher just to produce an asset. `bun run test:integration:blockbench authoring` is a focused framework-host check, not an asset publication command. Do not substitute framework fixture output for the assigned production.

If no bridge is available, check the existing owned-host route before declaring a blocker. If it still fails, report exact executable/permission/startup/cleanup evidence and continue host-free authoring. Never use screenshots, GUI/computer use, a normal user profile or unapproved persistent installs as a workaround. Keep actual production paths and permissions task-specific. MCP is optional, not a prerequisite.

### Sources: workspace and library

Two bounded roots. The **library** (`--library`, default `library/`) holds reusable manifests and their TypeScript sources. The **workspace** (`--workspace <dir>`; default: the directory of the `--spec` file, else the current directory) holds the current production's own modules. Selected modules must lie inside their root, also after following links; they import their neighbors with ordinary relative imports. Selected modules are trusted code executed by Bun, not sandboxed. `--spec path/to/model.ts#export` selects a model, configurable model or configured use (without `#export`, the default export).

`resolve --bundle-out file.json` writes the generated declaration bundle (derived debug output; no host paths).

### Production profiles

Production profiles are **source-owned**: besides the generated default `<name>_production`, any module exporting `production(...)` definitions can accompany the model (`--profile-source profiles/lit.ts`, repeatable, inside the workspace; programmatically `ProductionOptions.sources`, bundles built with `bundleOf`). Each is named `workspace/<workspace-relative path>#<key>`; two profiles with the same key in different modules both survive. A profile is selected, in `preview --profile`, `produce --profile` and `inspect --profile` alike (one resolver), by qualified id (`workspace/profiles/indoor/standard.ts#standard`) or by a unique key; a key shared by several modules is reported as ambiguous with the candidate ids, an unknown one lists what is available. Views, named whole-target orientations, lighting, depth range and channels (including color-only) come from the selected declaration.

Output is JSON; exit 0 = ok, 1 = failure (JSON `error.code`), 2 = usage. `produce` needs an explicitly allowed folder: the owned-host seed pre-grants the disposable profile's artifact folder; interactive sessions may use the editor permission action (see MCP.md, production).

## Library layout (`library/`)

`vocabulary/` (active classification), `<kind>/<name>/manifest.json` (authoritative per reusable; models of all three kinds live in `model/`) next to its TypeScript source (`model.ts`, `operation.ts`, `material.ts` or `palette.ts`), and `catalog.jsonl` (generated, tracked). Kinds: `construction`, `placement`, `selection`, `detailing`, `material`, `palette`, `fixed_model`, `parametric_model`, `assembly`. Parameters are declared once, in the source's schema (`defineModel`, `defineConstruction`, `definePlacement`, `defineSelection`, `defineDetailing`); discovery reads that metadata without running any factory. An operation is invoked **by canonical manifest id**. Delivered operations: slab, wall (openings), frame, shelving, enclosure; linear, grid, boundary, supported_population, seeded_distribution; uniform, weighted, grouped selection; pattern (fill/checker/stripes/brick/rows), variation, wear, crack, text.

## Model members (summary)

See [API](API.md#physical-models-and-configuration) for the types.

- `partitions`: `[{name, priority}]` and `partition` (the model's own default) are **local** to the model; see [Partitions](#partitions). Default `main`.
- `geometry`: voxel geometry definitions, or `{key, geometry, materials}`; cell sizes 1/10/100 cm with an integer-cm origin. Per-cell occupancy and materials are kept (an L-shape stays an L-shape); bounds come from occupied cells only. Unknown or empty geometry and unassigned material slots are errors before realization.
- `children`: `{key, use, parameters, materials, positionCm, rotation, orientation, attach, partition, partitionMap, intent}` (`intent` is **invocation-local**: a whole local record that replaces the reusable's own local intent for that instance only, an explicit `{}` stays empty, absence keeps the reusable's own record, descendants and the shared reusable are never changed; on a `place` group each generated instance carries the group's record. `inspect --component` shows it) or `{key, place: {use: "placement.*", options, region, candidates, count, select: {use: "selection.*", options}, ...}}`. Options are bound to the operation's declared parameters; unknown or ill-typed options are errors naming the operation.
- `regions`: authored interfaces, exposed upward with `expose`. A `box` region is a *volume* (size [W, H, D] along its local x = U, y = V and z axes; z is the placement/up direction) and is **not** a support by itself; `support: true` designates its local z = 0 face (items rest on it and extend toward +z). `placement.supported_population` declares `requires: "support"` on its region context and refuses a region without the designation (`place.no-support`); linear, grid, boundary and seeded placements arrange on their documented local plane z = 0 and fit bounded volumes without claiming physical support. `planar_region`/`face` regions are metric surfaces whose outward normal is local +z; `frame` regions are exact attachment frames. `inspect --region` returns typed geometry in the asset frame: a box's eight corners (local [0,W]x[0,H]x[0,D]; order z=0 face counter-clockwise from the origin, then the z=D face the same way) plus the `support` face (four corners and normal) when designated, a planar/face region's four corners and normal, a frame's origin and axes only. With `--profile` the selected origin, corners and frame-axis tips (10 cm along each axis) are projected for each profile orientation and view with the shared camera (`selection_projection`; origin-relative pixels, depth in meters along the camera axis).
- `effects`: ordered `{region, use: "detailing.*", parameters}`; regions are `"id"` (own) or `"<child>:<id>"`.
- Box pieces use the coarsest of 100/10/1 cm that divides their extents; non-representable boundaries are errors, never rounded. There is **no global overlap policy**: independent solids and geometries may intentionally overlap or interpenetrate (the compiler resolves coverage). Operation-local checks (fit, exclusions, reservations) still apply. Part identities are stable and derived from the component path and key (`p_<mangled path|key>`), so inserting a sibling does not renumber others.

## Orientation and supported placement

Model axes are +X right, +Y up, +Z front. Use named cardinal directions or arbitrary Euler degree triples:

- A region: `frame: { up: "+y", front: "+z" }` (parent directions) is a floor-facing support; U is right, V points away from the front and W is the support normal.
- A child: `orientation: { up: "+y", front: "-x" }` in parent directions.
- A candidate: `orientations: [{ up: "+w", front: "-v" }]` in region directions.

Give either the named form or `rotation: [x,y,z]` in degrees, not both. Candidate `orientations` may also contain degree triples in region coordinates. Local geometry remains integer centimeters; derived transforms may be fractional. Occupied bounds use actual solids; placement reserves conservative region-local AABBs. On a `support: true` region an omitted `orientations` list means standing on the support, facing its front (`up: "+w", front: "-v"`), for wall and ceiling supports too; elsewhere it means identity. An explicit list is used as written, in preference order. `placement.boundary` with `face_inward` additionally turns each candidate about W so that its front faces into the region. If orientations are omitted, this explicit request starts with the support-aligned orientation even on a box without designated support; a front parallel to W cannot be turned inward and is refused.

## Placement explanations

When a placement places fewer than asked (or nothing), `resolve`/`inspect` report an `explanation` beside the placement; for a shortfall the warning and the `requireAll` error carry the same report in `details`. Each section gives the searched domain, lattice step, stop classification and candidate/orientation facts: `required_cm`, `available_cm`, `deficit_cm`, `lattice_excluded`, `attempts` (recorded rejected tries), and `rejected` counts for alignment, outside-domain and overlap. `blocking_reservations` identifies authored reservation indices; `item_overlaps` counts rejection events caused by earlier items, not distinct items; `blocker` gives one representative actual box, preferring an authored reservation. In seeded placement, `failed_items` counts exhausted requested items, and later successful items do not erase their rejection evidence. Candidates with no recorded rejections may have been untried or may have succeeded. These facts explain the actual search; an observed overlap need not explain every rejection. Fill mode reports achieved count (`capacity`), not a theoretical maximum.

## Partitions

Each model names its own output groups. In a parent:

- A child declaring partitions or explicitly naming a default exposes its local groups, including its effective default (`main` if unnamed). They stay distinct by default: `shelf/structure`, `shelf/contents`, `shelf/main` if applicable. Placed items share one group per placement declaration, configured candidate and exposed group (`goods/candidate_0/contents`), never one per item.
- `partition: "fixtures"` collapses the whole child into one of the parent's groups; `partitionMap: { contents: "stock" }` moves selected groups and keeps the rest. Use one or the other; unknown names are errors.
- A child with neither declared partitions nor a named default passes its unassigned geometry to the parent's default; nested explicit groups remain independent. Collapse such a child with `partition` if necessary; do not map a nonexistent local `main`. Mapping uses exposed child group identities (including nested paths and `candidate_N/` prefixes), and empty exposed groups can be mapped without producing output.

Order: declared groups (priority, then name), the default if not already declared, then kept child groups in child declaration order, candidate order for populations, and each child's resolved local order. Mapping uses the parent's priority. Declared priorities are kept and the others follow; empty groups produce no images. `resolve` lists each partition with its `layer` id (the name in manifests; `shelf/contents` is `p_5_shelf_8_contents`) and the components contributing to it.

## Worked example: miniature shop

`library/model/shop_miniature` assembles a floor, a plaster wall with a window opening, a sign, a standard shelf and goods crates placed by `supported_population` (deterministic; unplaced requests are reported). Partitions `shell` (0) and `fixtures` (1). The wall front carries a brick pattern plus seeded variation; the sign carries text. `bun run asset -- resolve --use assembly.shop.miniature --detail` prints components, regions, placement outcome (3 placed of 3), partitions, and the appearance layers with the faces they are bound to. Realize, preview and produce as above.

## Appearance semantics

A planar region is a discrete metric grid (`stepCm`; U along the region X axis, V along Y, origin at the frame). A region touches a face when it is coplanar, faces the same outward way, targets the face's component and overlaps it with positive area; it need not cover the whole face. Each effect is prepared once on its own lattice and applied per pixel in global authored order across all touching regions (A then B differs from B then A in an overlap). An effect that touches no face is an error. Cells an effect does not mark inherit what is below, ending at the base material. Lengths must convert to whole cells. Effects: `detailing.pattern`, `variation` (coordinate hash, order independent), `wear` (zero intensity/outside radius leave cells unchanged), `crack` (seeded, 4-connected, optional branches), `text` (5x7 glyphs, 11x7 for two characters at scale 1, no fallback glyphs). Appearance never changes occupancy, coverage, depth or silhouette.

**Native files show the physical model only.** The Blockbench viewport and saved `.bbmodel` files have geometry, base materials, rigs and poses, not labels, wear or text. Look at full detail with `preview` or `produce`; the source remains the authority.

Detail is bound in the target-local frame: common rigid motion preserves the pattern; incompatible relative axes or fractional centimeter offsets are skipped with `appearance.skipped-target` (no eligible face is an error). The renderer samples face-local rest coordinates and integer cell addresses, so translating small geometry does not itself increase appearance precision requirements. Actual representability still matters: currently layer spans and anchor offsets must fit the exact float32 integer range (magnitude at most 2^24 cm), and a bound face's span is limited to `min(2^24, finest stepCm * 2^21)` cm for interpolation precision. Texture capacity, native geometry precision and the selected production depth range are separate constraints. These are implementation representation limits, not art budgets; raster samples extremely near a cell boundary remain subject to floating-point interpolation. See the M0012 completion note for verification and residual limitations.

## Verification and limits

See the completion notes of [M0008](milestones/M0008-physical-asset-authoring.md) and [M0012](milestones/M0012-localized-appearance-and-composition.md) for commands, results, deviations and limitations.

## Articulated source production

See [API](API.md) and [motion reference sources](../productions/motion_reference/) for physicalAsset, jointRig, bindings, anchors and reusable clips. Select trusted modules with `--source`, then `--asset` (optionally `--animation` or `--pose`) or `--composition`; use qualified asset ids when local keys are ambiguous. Existing owned-host permissions apply. After realization, use `bun run asset -- evaluate --key k --times 0,0.5,1 --joints all` for numerical inspection; optionally select instances/joints and write JSON with `--out`. Use `bun run asset -- preview --key k --out .tmp/motion.apng --animate --profile id --views front` for animated color inspection, with optional `--from`, `--to`, `--fps`. Production remains individual PNGs and manifests. Release the owned key afterward. MCP equivalents include `evaluate.inspect` and `preview.animate`. Standalone scripts importing source modules need the preload described in the API.

See [Animation authoring](ANIMATION.md) for motion design and executable examples, including oriented targets and retargeting.
