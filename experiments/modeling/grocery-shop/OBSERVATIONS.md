# Grocery shop modeling observations

## Result

Authored a one-story neighborhood grocery called **FRESH** with a 10 x 8 m centered footprint, +Z street frontage, a 1.5 x 2.25 m customer door, 1.75 m display glazing, 3.25 m clear interior height, and a 2 m forecourt. The main parapet reaches 4 m; the exhaust stack extends to 4.5 m. The reference shopper is 1.75 m tall and stands on the raised forecourt.

The building is split into structural shell/floor, facade, interior, and removable roof layers. Roof on/off assets retain the same root and footprint. The roof off asset exposes three accessible aisles with generated grocery blocks, produce crates, a checkout, and a refrigerator; the street composition places the shop, paving, and reference shopper together. The palette uses red brick, limestone, muted opaque teal glazing, deep green, cream, and roof metal.

Sources are `models/{blockout,geometry,shop,shop_stock,wordmark,profiles}.voxel`; `generate.ts` reproducibly creates the 5x7 bitmap wordmark and 27 grocery placements; `render.ts` performs targeted compile checks, realizes models through the plugin, renders previews, and writes PNGs plus per-preview settings JSON. The blockout source and actual preview are retained as an informative intermediate.

## Direct host workflow and validation

Commands run in the repository worktree:

```text
bun install --frozen-lockfile
bun run build
bun experiments/modeling/grocery-shop/render.ts
```

The runner uses `integration/host.ts` to own one disposable Blockbench 5.2.4 process/profile, opens only its loopback CDP endpoint, loads `dist/ai_sprite_asset_bench.js`, and calls `AiSpriteAssetBench.realize`, `describe`, and `preview` directly. Its profile-path check passed, and the owned process/profile cleanup completed. No MCP, screenshots, GUI controls, or alternate renderer were used.

The existing DSL compiler accepted the blockout bundle (13 declarations) and the final explicit workspace entries (91 declarations) without warnings or errors. The final street composition reported 6 groups, 137 cubes, 19 textures, and 7 collections. No test suite or unrelated product code was run or changed.

## Preview evidence

`previews/` contains actual PNG bytes returned by the offscreen Blockbench plugin and settings JSON emitted by the same runner. The final set includes:

- Blockout at elevation 45°, azimuth 45°, 16 px/m, lit profile: 204 x 187.
- Street composition cardinal views at elevation 30°, 16 px/m, plus the four-view rest orientation sheet at elevation 0°, 16 px/m.
- Street composition at azimuth 45° and elevation 30° at 8, 16, and 32 px/m under the same lighting.
- Street composition at elevation 45° and 60° at 16 px/m, plus an overhead 90° view at 16 px/m.
- Roof on and roof off at the same azimuth 45°, elevation 45°, 16 px/m profile and lighting.
- Roof off interior composition at 60° and 90°, both at 16 px/m.
- A reference-shopper composition in the street views; the shopper shares the 16 px/m scale and shop origin.

The profile light was world-space direction `[-0.44944, 0.79900, 0.39950]` (normalized from the authored `[-0.45, 0.8, 0.4]`), intensity `0.38`, with ambient `0.78`. Each PNG's dimensions, crop offset, view angle, scale, profile and output filename are recorded in its adjacent JSON. The preview run writes each returned `views[].png` and contact sheet from base64 bytes. I opened the saved blockout image, cardinal sheet, 32 px/m street view, roof-on/off views, and overhead/interior oblique images directly from disk.

## Iteration notes

1. The single-mass blockout established the centered 10 x 8 m footprint and 3.75 m shell height. The real 45°/16 px/m render read as a plain rectangular volume, which established the proportions but had no storefront or interior cues.
2. The first detailed roof-on/off renders exposed an authored geometry defect: the shell hollowing stopped one voxel below the upper wall, leaving a continuous ceiling plane. This hid the roof-off interior and coplanarly fought the roof slab, visible as stripes on the roof. Extending the interior removal through voxel row 27 retained the perimeter rim and cleared the roof surface. The next actual renders show a continuous dark roof plane and visible open-roof fixtures.
3. The next street render showed cream awning overlays fighting the green awning surface. Replacing the overlapping overlays with eight adjacent green/cream canopy panels removed the overlap pattern. A lit 32 px/m render now reads as a striped canopy.
4. The final refinement added the side service-door leaf and clerestory glazing, a larger generated FRESH bitmap wordmark, shopper arms/cap, and differently colored grocery placements. The final side view no longer has a black clerestory hole; the interior overhead/oblique views expose shelves, goods, produce, checkout, and refrigeration.
5. The stocked interior view showed the grocery blocks intersecting solid shelf backing. Narrowing the backings, placing goods on the shelf depth, and removing the shell's overlapping bottom voxel band cleared the goods faces and removed thin floor stripes. The final roof-off views show a clean tile floor and separated shelf stock.

## Visual tradeoffs and limits

- The roof occupies a large area because of the brief's 10 x 8 m footprint and flat-roof form. The perimeter coping and two distinct rooftop units provide scale cues, but most of the roof remains a quiet metal surface.
- The 8 px/m view keeps the storefront silhouette clear but compresses small details. The bitmap sign, narrow service glazing, and stocked shelf blocks read more clearly at 16/32 px/m.
- The shelves are intentionally simple solid-backed voxel units with sparse goods, leaving a generous central aisle. From overhead they read as three long merchandising rows; from an oblique angle the stocked faces are visible but small.
- Glass is rendered as opaque muted teal, as allowed by the current preview renderer. It does not show true transparency or the interior through the panes.
- Doors and fixtures are static geometry; no interaction or animation was attempted. The renderer returns color only.
- The initial roof z fighting and awning overlap were caused by this model's coincident surfaces and were corrected in source. No remaining product/compiler defect was observed. The earlier preview mismatch should not be attributed to the renderer after that source correction.

Agent: OpenAI Codex (GPT-6; exact service build unavailable). Host: Blockbench Desktop 5.2.4. Bun: 1.4.5.
