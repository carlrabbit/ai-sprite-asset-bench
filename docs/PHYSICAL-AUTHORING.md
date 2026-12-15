# Physical asset authoring (M0008)

**A2 correction pending:** this guide describes the prior implementation at 9c79481. The [A2 correction](milestones/seeds/M0008-A2-correction.md) is authoritative where the current guide documents solid-only geometry, mandatory nonoverlap, restricted detail regions or generated-profile-only access. Update the runnable reference with corrected behavior before completion. No legacy source compatibility is required.

Practical guide for authoring metric, componentized physical assets from the in-house library and previewing/producing them **without MCP, screenshots or GUI automation**. The binding contract is the [physical authoring specification](specs/physical-authoring.md); this page is the working reference. (`AUTHORING.md` remains the MCP/DSL agent guide.)

## The pipeline in one paragraph

A model is JSON (a library reusable, or inline `--spec`). `author()` resolves it recursively into a frame-free component tree, flattens it to physical pieces with composed integer-cm frames and explicit partitions, lowers the pieces to an ordinary generated DSL document (`__authoring/model.voxel`: materials, voxel geometries, one root bone, layers, an asset with bounds and a default production profile `<name>_production`) that goes through the real compiler, and prepares planar appearance cells into RGBA *patches* plus *bindings* (part, face, patch). Realization is the existing native path plus an optional `authoring` request field (`{version:1, patches, bindings}`); the editor creates opaque generated face textures/UVs (inspection, save/reopen) and the shared offscreen renderer samples the same cells as data textures **before lighting** (preview and production). Geometry, depth, alpha and partitions are unchanged by appearance.

## Commands

```powershell
bun run asset -- --help
bun run asset -- vocabulary categories --filter architecture
bun run asset -- discover --kind construction --provides opening_volume
bun run asset -- describe assembly.shop.miniature
bun run asset -- compatible model.shelf.standard --region storage_volume:2 --fits 130,120,50
bun run asset -- resolve --use assembly.shop.miniature --param goods_count=2 --detail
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

Output is JSON; exit 0 = ok, 1 = failure (JSON `error.code`), 2 = usage. `produce` needs the folder allowed once in the editor (see MCP.md, production).

## Library layout (`library/`)

`vocabulary/` (active classification), `<kind>/<name>/manifest.json` (authoritative per reusable; models of all three kinds live in `model/`), `impl/index.ts` (trusted TypeScript operations, referenced as `../../impl/index.ts#name`), `catalog.jsonl` (generated, tracked). Kinds: `construction`, `placement`, `selection`, `detailing`, `material`, `palette`, `fixed_model`, `parametric_model`, `assembly`. Delivered operations: slab, wall (openings), frame, shelving, enclosure; linear, grid, boundary, supported_population, seeded_distribution; uniform, weighted, grouped selection; pattern (fill/checker/stripes/brick/rows), variation, wear, crack, text.

## Model JSON (summary)

- `partitions`: `[{name, priority}]` (render partitions are authored; the hierarchy is not a render hierarchy). Children choose `partition` (or `partition_map`); default `main`.
- `children`: `{key, use, parameters, position_cm, quarter_turns, attach, partition, intent}` or `{key, place:{op, region, candidates, count, ...}}`. `use` names a library reusable; `$name` parameters substitute whole scalars.
- `regions`: authored interfaces (`volume`, `planar_region` with `step_cm` and `targets`, support faces, attachment frames), exposed upward with `expose`.
- `effects`: ordered `{region, use: "detailing.*", parameters}`; regions are `"id"` (own) or `"<child>:<id>"`.
- Cell sizes are the coarsest of 100/10/1 cm that divides the extents; non-representable boundaries are errors, never rounded. Overlapping pieces are errors.

## Worked example: miniature shop

`library/model/shop_miniature` assembles a floor, a plaster wall with a window opening, a sign, a standard shelf and goods crates placed by `supported_population` (deterministic; unplaced requests are reported). Partitions `shell` (0) and `fixtures` (1). The wall front carries a brick pattern plus seeded variation; the sign carries text. `bun run asset -- resolve --use assembly.shop.miniature --detail` prints components, regions, placement outcome (3 placed of 3), partitions, and appearance coverage (wall 300x150 cells, sign 60x16). Realize, preview and produce as above.

## Appearance semantics

A planar region is a discrete metric grid (`step_cm`; U along the region X axis, V along Y, origin at the frame). Effects apply in order to the *current* appearance; alpha-0 cells inherit the base material. Output is exact: lengths must convert to whole cells. Effects: `detailing.pattern`, `variation` (coordinate hash, order independent), `wear` (zero intensity/outside radius leave cells unchanged), `crack` (seeded, 4-connected, optional branches), `text` (5x7 glyphs, 11x7 for two characters at scale 1, no fallback glyphs). Appearance never changes occupancy, coverage, depth or silhouette.

## Verification and limits

See the M0008 completion note in [the milestone](milestones/M0008-physical-asset-authoring.md) for commands, results, deviations and limitations.
