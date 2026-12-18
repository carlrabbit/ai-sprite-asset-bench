# Grocery shop modeling experiment: observations

Agent: Claude (model `claude-sonnet-5-5`, Claude Code). Host: Blockbench 5.2.4 started by `integration/host.ts`
(owned, disposable profile, loopback CDP), product plugin built from this branch (`bun run build`, commit `ab7b629`
as base). All previews below are PNG bytes returned by `AiSpriteAssetBench.preview` and written to disk; every file
referenced here was opened and looked at as an image file.

## Process disclosure

Before the workflow update (DIRECT-WORKFLOW.md) the first part of the session used the MCP route: a `status` and a
`validate` call through the MCP server against a locally started bridge, plus two desktop screenshots that showed only
the Windows lock screen (the app could not be driven). That route was stopped on instruction, the bridge/editor
instances that I started were terminated, and **no evidence in this directory comes from MCP or screenshots**. After
the update everything used the direct API only. One helper expanding single-letter fill shorthand in my own early draft
of `shell.voxel` was a scratch script, not committed.

## Sources (`models/`)

| File | Content |
|---|---|
| `materials.voxel` | restrained palette: cream plaster, green accent family, dark frames, opaque muted glass, grey metal, wood, produce colours |
| `library.voxel` | parametric `box`, single-root `static_rig` |
| `shell.voxel` | floor slab (0.5 m checker, worn path), four walls with real openings, storeroom partitions, front pavement and service apron (8/m) |
| `openings.voxel` | window units, glazed double customer door (frame + two leaves), steel service door, side/clerestory windows, louvres (16/m) |
| `facade.voxel` | pixel-font "FRESH" sign board with original apple emblem, striped awning (slices), sills, downpipe, meter box, wall lamp |
| `roof.voxel` | slab with skylight opening, parapet ring with scupper, skylight, ceiling lights, 2 condensers, stack, cowl, hatch, antenna, vents |
| `interior.voxel` | gondola and wall shelving with product rows, open chillers, drinks cooler, chest freezer, counter with till, produce table, pallet rack, baskets, mat |
| `props.voxel` | independent assets: produce stand (+ crate template), bench, two bins, hand truck, pallet with cartons, planter |
| `person.voxel` | 1.75 m reference person (2 colourways), feet-centred |
| `shop.voxel` | appearance `shop_full`; variants `shop_roof_off` (removes layer `roof`) and `shop_cutaway` (also removes `glazing`); assets; compositions `scale_front`, `scene_roof_on`, `scene_roof_off` |
| `profiles.voxel` | exploratory profiles `e30/e45/e60_p16`, `e90_p16`, `e45_p8`, `e45_p32`, `e30_p32`, `front_side_p16` |
| `blockout.voxel` | stage 1 massing at 4/m |

Decomposition follows DESIGN/ASSET-COMPOSITION: layers `ground`, `foundation`, `shell`, `interior` (sublayers shelving,
refrigeration, counter, produce, storeroom, floor_items), `glazing`, `doors` (sublayers customer, service), `facade`
(sublayers sign, awning, fixtures), `roof` (direct slab/parapet/skylight, sublayers lights, equipment). Exterior props and
the person are separate assets composed at the scene origin. Geometry uses 8/m for structure and 16/m for detail; each
geometry is a tight box (largest 10240 occupied voxels, 114 520 over all 67 declarations).

Brief deviations (all deliberate): floor and pavement tops are both y = 0 so thresholds are flush (clear height 3.25 m is
measured from y = 0; slab 0.25 m above, parapet to y = 4.0; roof equipment to about 4.95); customer opening is 1.625 m wide
so the frame leaves a 1.5 m x 2.25 m clear passage (double leaves); service door opening 1.5 m; the glazing is stylized
opaque glass, so interior is visible only roof-off or in the cutaway variant; footprint 10 x 8 m, pavement 2 m deep at
the front (12 m wide) plus a 2 x 3.5 m service apron.

## Commands (repository root)

```powershell
bun run build                                                  # plugin bundle (dist/)
bun experiments/modeling/grocery-shop/tools/validate.ts shop.voxel profiles.voxel blockout.voxel
bun experiments/modeling/grocery-shop/tools/render.ts experiments/modeling/grocery-shop/jobs/blockout.json
bun experiments/modeling/grocery-shop/tools/render.ts experiments/modeling/grocery-shop/jobs/final.json
```

`tools/render.ts` (experiment-local) reuses `withHost`, `awaitDebugEndpoint`, `makeContext`, `realize`, `op` from
`integration/`, calls `realize({snapshot, entries, target, key, replace})`, `describe` and `preview({key, mode|profile, ...})`
and writes `previews/**.png` plus `render-log.json` (exact request per image, view size/offset, native counts, timings).
One editor launch per batch. Validation result: `ok: 0 warnings`, compiler diagnostics clean.

## Evidence

Stage 1 `previews/stage1-blockout/` (orientation sheet 16 px/m flat; `e30-p16` lit): the massing reads as a flat-roofed
box with pavement strip, door and window voids and a rooftop unit; the flat orientation sheet cannot show void depth, so
lit oblique profiles are the useful judge from then on.

Final `previews/final/` (all 16 px/m unless the name says otherwise; views are single-azimuth 45 except top-down which
uses azimuth 0 so +Z points down the image):

| Question | Files |
|---|---|
| cardinal views | `cardinal-flat-p16.png` (orientation mode, flat, 16 px/m, sheet x2), `cardinal-lit-e15-p16.png` (profile `front_side_p16`, elevation 15, lit) |
| oblique elevation 30/45/60, top-down 90 | `roof-on-e30-p16`, `-e45-p16`, `-e60-p16`, `-e90-p16`; roof-off `roof-off-e45/e60/e90-p16` |
| 8 / 16 / 32 px/m (elevation 45, same profile settings) | `roof-on-e45-p8` (128x109), `roof-on-e45-p16` (255x217), `roof-on-e45-p32` (510x433) |
| roof on / off | `roof-on-e45-p16` vs `roof-off-e45-p16`; `roof-off-e45-p32`; glazing also removed: `cutaway-e30-p32` |
| reference person | `person-scale-front-e15-p16` (front+left sheet), `person-scale-e30-p32`; also in `scene-roof-*` compositions |
| props and interior in context | `scene-roof-on-e30-p32`, `scene-roof-off-e45-p32`, `scene-roof-off-e90-p16` |
| intermediates | `previews/intermediate/v1-*` (first full model before the roof ballast/visitor tweaks) |

Not produced: cardinal composition sheets for the full scene, 8/32 px/m for the roof-off variant, close-up crops (the
preview renders whole targets only), and 64 px/m orientation sheets.

## Visual assessment

- Silhouette and proportions read immediately as a small corner grocery; the 3.5/3.0 m display windows, double door,
  striped awning, green bulkhead/fascia and FRESH sign give a clear focal facade. Person (1.75 m) against the 2.25 m door
  and 1.75 m window looks right in `person-scale-front-e15-p16`.
- Roof-off shows a plausible plan: sales floor with two gondola runs, wall shelving, chillers across the back, counter and
  till by the entrance, produce table at the window, storeroom with racking behind a partition and service door.
- At 8 px/m only massing, awning stripes and door/window rhythm survive (signage is noise); 16 px/m is the working minimum for the
  facade and 32 px/m for sign, shelf goods and props. Contact-sheet enlargement was only used for orientation sheets.
- Weak points seen in the images: the flat roof is large and dark even with seams, patches and gravel border (roof
  detail is thin at the expected viewing angle); plaster walls are very quiet (intended, but the rear/east walls are
  plain); opaque glass hides the interior from every roof-on view; the west clerestory windows and rear louvres are
  small and hard to read at 16 px/m; person model is a deliberately simple block figure.
- Lighting: ambient 0.6 + one world light leaves -X/-Z faces flat; the west and rear walls look equally lit.

## Authoring and tooling friction / defects (not fixed)

- `fill`/`replace`/`point` accept material references only; inline palette symbols work solely inside `slices` maps. The
  grammar page makes this easy to miss, so a single-letter-palette draft needed rewriting.
- No arithmetic or loops in the DSL: patterns (checker floor, shelf rows, awning stripes, gondola colourways) need
  `repeat`/`mirror`/`replace` tricks or long literal lists; rows such as the sign map were assembled with shell
  concatenation outside the DSL. Parameterized templates cannot express `size - 1`, so a second parameter is needed.
- Part rotation pivots on the geometry origin (min corner), so rotated parts need manual position correction
  (cooler 90 deg, door right leaf 180 deg); a geometry origin at its hinge/centre would be easier but was not used.
- `include` requires equal density and a full fit, so crates (16/m) can be reused in a 16/m table but not in 8/m
  geometry; fit failures are clear diagnostics (`geometry.include-fit`).
- Compiler diagnostics were precise (document/line/column/code) and fast. Variants (`based_on` chain + `remove layer`)
  worked, including a variant of a variant.
- Native result for the full shop: 2 934 cubes (greedy-merged from about 115 k occupied voxels), 57 textures; realize about
  2-3 s, first preview in a launch about 3 s (shader/pipeline warm-up), later previews 0.1-0.2 s.
- Preview limits relevant to authors: no zoom/crop of a sub-region, no per-layer render, no transparency (glass), no
  depth image; composition previews need named profiles (orientation is assets only). Top-down at azimuth 0 puts the
  street at the bottom of the image.
- No automated overlap or clearance checks; fixtures were placed by arithmetic and judged from the previews only.
- Observation about the environment: GUI/desktop control was unavailable (locked session); the CDP route did not need it.
