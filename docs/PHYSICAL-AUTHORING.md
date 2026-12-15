# Physical asset authoring (M0008)

Practical guide for authoring metric, componentized physical assets from the in-house library and previewing/producing them **without MCP, screenshots or GUI automation**. The binding contract is the [physical authoring specification](specs/physical-authoring.md); this page is the working reference. (`AUTHORING.md` remains the MCP/DSL agent guide.)

## The pipeline in one paragraph

A model is JSON (a library reusable, or inline `--spec`). `author()` resolves it recursively into a frame-free component tree, flattens it to physical pieces with composed integer-cm frames and explicit partitions, lowers the pieces to an ordinary generated DSL document (`__authoring/model.voxel`: materials, voxel geometries, one root bone, layers, an asset with bounds and a default production profile `<name>_production`) that goes through the real compiler, and prepares planar appearance cells into RGBA *patches* plus *bindings* (part, box, face, patch). Patches are derived from the **actual planned geometry**: one patch per affected physical box face, covering the whole face on a lattice at the finest step of the regions touching it, so regions may cover a face partially, overlap, or mix steps; alpha-0 cells inherit the box's own material. Realization is the existing native path plus an optional `authoring` request field (`{version:1, patches, bindings}`); the editor creates opaque generated face textures/UVs (inspection, save/reopen) and the shared offscreen renderer samples the same cells as data textures **before lighting** (preview and production). Geometry, depth, alpha and partitions are unchanged by appearance.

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

Pure commands need no editor. Native commands need the editor with the bridge started (see [MCP setup](MCP.md), steps 1-3) and the endpoint in the environment: `AI_SPRITE_BRIDGE_PORT`, `AI_SPRITE_BRIDGE_TOKEN` (and optional `AI_SPRITE_BRIDGE_HOST`, loopback only). The token is never printed.

```powershell
$env:AI_SPRITE_BRIDGE_PORT = "48731"; $env:AI_SPRITE_BRIDGE_TOKEN = "<your token>"
bun run asset -- realize --use assembly.shop.miniature --name shop --ppu 32 --key shop
bun run asset -- preview --key shop --out .tmp/shop.png --mode profile --profile shop_production --views front,left
bun run asset -- produce --key shop --profile shop_production --out C:\allowed\folder\shop-pkg
bun run asset -- release --key shop
```

### Sources: workspace and library

Two bounded roots with distinct snapshot namespaces. The **library** (`--library`, default `library/`) holds reusable manifests, their sources and library-owned geometry; its documents keep their library-relative key. The **workspace** (`--workspace <dir>`; default: the directory of the `--spec` file, else the current directory) holds the current production's own files: the model JSON, its geometry and profile documents. Workspace documents are keyed `workspace/<workspace-relative path>` in the generated snapshot, so a production file never overwrites or is confused with a same-named library file. Nothing outside the selected import closure is read, no absolute host path enters an asset identity, and a path that leaves its root is an error naming the root (`'../x.voxel' ... leaves the workspace root`); a library document cannot import into the workspace or vice versa.

Relative `voxels` references resolve from the directory of the **selected source document**: the `--spec` file for an inline model (not the cwd and not the library root); a reusable's own source JSON directory (the manifest's `source` path, which may be in a subdirectory); inline components nested in a document keep the enclosing document's directory; invoking a reusable switches to that reusable's source directory. The manifest's `implementation` stays relative to the manifest. Programmatically, `author(reg, {inline, workspace: {files, dir}})` supplies the same context; without a workspace an inline model resolves from the library root.

`resolve --dsl-out file` writes the generated model document (derived debug output, selected by its key; its geometry imports are in the snapshot, so the file alone is not the complete closure).

### Production profiles

Production profiles are **source-owned**: besides the generated default `<name>_production`, any `.voxel` document with `production` declarations can accompany the model (`--profile-source profiles/lit.voxel`, repeatable, inside the workspace; programmatically `ProductionOptions.documents` + `profiles`). The document and its relative import closure are compiled with the model under `workspace/<workspace-relative path>`; two profiles with the same short name in different documents both survive. A profile is selected, in `preview --profile`, `produce --profile` and `inspect --profile` alike (one resolver), by qualified id (`workspace/profiles/indoor/standard.voxel#standard`) or by a unique short name; a short name shared by several documents is reported as ambiguous with the candidate ids, an unknown one lists what is available. Views, lighting, depth range and channels (including color-only) come from the selected declaration.

Output is JSON; exit 0 = ok, 1 = failure (JSON `error.code`), 2 = usage. `produce` needs the folder allowed once in the editor (see MCP.md, production).

## Library layout (`library/`)

`vocabulary/` (active classification), `<kind>/<name>/manifest.json` (authoritative per reusable; models of all three kinds live in `model/`), `impl/index.ts` (trusted TypeScript operations, referenced as `../../impl/index.ts#name`; each export implements the contract of its manifest's operation kind — construction `(params) => geometry`, placement `(context, options) => result`, selection `(n, options) => picker`, detailing `(grid, parameters, at)` — and is invoked **by canonical manifest id**; manifests declare mode-specific typed `parameters` plus documented invocation `context`), `catalog.jsonl` (generated, tracked). Kinds: `construction`, `placement`, `selection`, `detailing`, `material`, `palette`, `fixed_model`, `parametric_model`, `assembly`. Delivered operations: slab, wall (openings), frame, shelving, enclosure; linear, grid, boundary, supported_population, seeded_distribution; uniform, weighted, grouped selection; pattern (fill/checker/stripes/brick/rows), variation, wear, crack, text.

## Model JSON (summary)

- `partitions`: `[{name, priority}]` (render partitions are authored; the hierarchy is not a render hierarchy). Children choose `partition` (or `partition_map`); default `main`.
- `voxels`: `[{key, ref: "path/to.voxel#geometry"}]` — general concrete voxel geometry evaluated by the real compiler (density 1/10/100 cells per m, integer-cm origin). Per-cell occupancy and materials are kept (an L-shape stays an L-shape); bounds come from occupied cells only; the path is relative to the model's own directory. Missing sources, unknown or empty geometry, unsupported density/origin are errors before realization.
- `children`: `{key, use, parameters, position_cm, quarter_turns, attach, partition, intent}` (`intent` is **invocation-local**: a whole local record that replaces the reusable's own local intent for that instance only, an explicit `{}` stays empty, absence keeps the reusable's own record, descendants and the shared reusable are never changed; on a `place` group each generated instance carries the group's record. `inspect --component` shows it; it is never inferred into manifests or the catalog) or `{key, place:{use: "placement.*", options, region, candidates, count, select:{use: "selection.*", options}, ...}}`. `use` names a library reusable (constructions are invocable as components too); `$name` parameters substitute whole scalars. Options are bound to the manifest's declared parameters; unknown or ill-typed options are errors naming the operation.
- `regions`: authored interfaces, exposed upward with `expose`. A `box` region is a *volume* (size [W, H, D] along its local x = U, y = V and z axes; z is the placement/up direction) and is **not** a support by itself; `"support": true` designates its local z = 0 face (items rest on it and extend toward +z). `placement.supported_population` declares `requires: "support"` on its region context and refuses a region without the designation (`place.no-support`); linear, grid, boundary and seeded placements arrange on their documented local plane z = 0 and fit bounded volumes without claiming physical support. `planar_region`/`face` regions are metric surfaces whose outward normal is local +z; `frame` regions are exact attachment frames. `inspect --region` returns typed geometry in the asset frame: a box's eight corners (local [0,W]x[0,H]x[0,D]; order z=0 face counter-clockwise from the origin, then the z=D face the same way) plus the `support` face (four corners and normal) when designated, a planar/face region's four corners and normal, a frame's origin and axes only. With `--profile` the selected origin, corners and frame-axis tips (10 cm along each axis) are projected through that profile with the shared camera (`selection_projection`; origin-relative pixels, depth in meters along the camera axis).
- `effects`: ordered `{region, use: "detailing.*", parameters}`; regions are `"id"` (own) or `"<child>:<id>"`.
- Cell sizes are the coarsest of 100/10/1 cm that divides the extents; non-representable boundaries are errors, never rounded. There is **no global overlap policy**: independent solids and geometries may intentionally overlap or interpenetrate (the compiler resolves coverage). Operation-local checks (fit, exclusions, reservations) still apply. Part identities are stable and derived from the component path and key (`p_<mangled path|key>`), so inserting a sibling does not renumber others.

## Worked example: miniature shop

`library/model/shop_miniature` assembles a floor, a plaster wall with a window opening, a sign, a standard shelf and goods crates placed by `supported_population` (deterministic; unplaced requests are reported). Partitions `shell` (0) and `fixtures` (1). The wall front carries a brick pattern plus seeded variation; the sign carries text. `bun run asset -- resolve --use assembly.shop.miniature --detail` prints components, regions, placement outcome (3 placed of 3), partitions, and appearance coverage (wall 300x150 cells, sign 60x16). Realize, preview and produce as above.

## Appearance semantics

A planar region is a discrete metric grid (`step_cm`; U along the region X axis, V along Y, origin at the frame). A region touches a face when it is coplanar, faces the same outward way, targets the face's component and overlaps it with positive area; it need not cover the whole face. Each effect is prepared once on its own lattice and evaluated per face sample in global authored order across all touching regions (A then B differs from B then A in an overlap). An effect that touches no face is an error. Alpha-0 cells inherit the base material. Output is exact: lengths must convert to whole cells. Effects: `detailing.pattern`, `variation` (coordinate hash, order independent), `wear` (zero intensity/outside radius leave cells unchanged), `crack` (seeded, 4-connected, optional branches), `text` (5x7 glyphs, 11x7 for two characters at scale 1, no fallback glyphs). Appearance never changes occupancy, coverage, depth or silhouette.

## Verification and limits

See the M0008 completion note in [the milestone](milestones/M0008-physical-asset-authoring.md) for commands, results, deviations and limitations.
