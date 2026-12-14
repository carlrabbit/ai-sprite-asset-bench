# ChatGPT experiment — first-pass evidence

Authored on 2026-12-14 using ChatGPT GPT-6.2. This records the original committed MOSS Market source bundle before any model-source corrections. The sources were not edited during evaluation. No artistic redesign was attempted.

## Direct workflow and source integrity

The seven authored profiles and five-file workspace were read from `models/`; `scene.voxel` was the entry and its imports resolved the other four documents. SHA-256 values recorded by the runner:

| Source | SHA-256 |
|---|---|
| `architecture.voxel` | `5418ee705a316ebfff0c83f442e74e33fe5ed861cd958a0ce13c896c48c13bec` |
| `furnishings.voxel` | `846b8891583b4b7fcbf72fd2b4c270d042bd3edcdc4c95b84355009a7d1f3c95` |
| `materials.voxel` | `22b7a28b0efe39b4172f95dbc98daedcb560b5f511fbffdcff5618bf774e74f3` |
| `rig.voxel` | `f4e24ad86c34cd4ad06fd29d279d7d4f33973d4eb957e6d3841cdf0f44f088a5` |
| `scene.voxel` | `777dd4bfc0cbb40fbb2b6feff9ff33057e13e8ac14b86054964db9e89d01ad59` |

Reproduce the evidence with these repository-local commands:

```powershell
bun run experiments/modeling/grocery-shop/run.ts --compile-only
bun run build
bun run experiments/modeling/grocery-shop/run.ts
```

The first command calls `compile(snapshot, { entries: ["scene.voxel"] })`. The full runner uses the repository's `withHost` disposable Blockbench launcher, loopback-only CDP transport and direct `AiSpriteAssetBench` plugin API. It releases each generated project and records compiler diagnostics, native descriptions, preview metadata and actual PNGs in `previews/first-pass/`. It does not use MCP, desktop automation, screenshots or another renderer.

## Compiler result

The original workspace compiled successfully: **90 declarations, zero diagnostics** (no errors or warnings). This covers 23 authored concrete geometries, the assets and roof-off appearance, four compositions, and all seven production profiles. The earlier estimate of 1,505,364 bounded geometry cells and 112,224 occupied cells is an authoring-time source inventory, not compiler or Blockbench output.

## Native realization result

Blockbench Desktop **5.2.4** loaded the built plugin in one owned disposable profile. All five targets realized successfully; each returned no warnings and no IK outcomes. Counts are native Blockbench objects reported by the plugin:

| Target | Groups | Cubes | Textures | Collections |
|---|---:|---:|---:|---:|
| `architecture.voxel#moss_market` | 2 | 257 | 22 | 7 |
| `scene.voxel#shop_closed` | 22 | 536 | 31 | 17 |
| `scene.voxel#shop_cutaway` | 22 | 482 | 29 | 15 |
| `scene.voxel#shop_with_person` | 24 | 553 | 36 | 18 |
| `scene.voxel#shop_cutaway_with_person` | 24 | 499 | 34 | 16 |

Each project had zero locators and zero null objects. The full machine-readable outcomes, identities by kind, collection names, diagnostic list and image metadata are in [`results.json`](previews/first-pass/results.json).

## Preview evidence

The runner saved **30 actual PNGs** returned by the direct plugin preview API: orientation sheet and its four view images; the seven roof-on profile previews; and the `oblique_16` front-left/back-right comparison for the roof-off, person and roof-off-with-person compositions. The individual view crops and labeled sheets are retained.

The building orientation preview uses the standard four rest views at 64 px/m, elevation 0°, flat lighting: front 0°, left 90°, back 180°, right 270°. The authored profiles use color-only renders, world lighting, ambient 0.58 and one normalized `(-1, 2, 1)` directional light at intensity 0.65.

| Profile | Elevation | px/m | Views | Roof-on preview |
|---|---:|---:|---|---|
| `oblique_8` | 45° | 8 | front-left 45° | [sheet](previews/first-pass/shop-closed--oblique_8--sheet.png) |
| `oblique_16` | 45° | 16 | front-left 45°, back-right 225° | [sheet](previews/first-pass/shop-closed--oblique_16--sheet.png) |
| `oblique_32` | 45° | 32 | front-left 45° | [sheet](previews/first-pass/shop-closed--oblique_32--sheet.png) |
| `low_16` | 30° | 16 | front-left 45° | [view](previews/first-pass/shop-closed--low_16--front_left.png) |
| `steep_16` | 60° | 16 | front-left 45° | [view](previews/first-pass/shop-closed--steep_16--front_left.png) |
| `top_16` | 90° | 16 | front 0° | [view](previews/first-pass/shop-closed--top_16--front.png) |
| `inspection_48` | 45° | 48 | front-left 45°, back-right 225° | [sheet](previews/first-pass/shop-closed--inspection_48--sheet.png) |

The shared `oblique_16` comparison uses the same profile settings and origin for all four compositions:

| Configuration | Preview |
|---|---|
| Roof on | [two-view sheet](previews/first-pass/shop-closed--oblique_16--sheet.png) |
| Roof off | [two-view sheet](previews/first-pass/shop-cutaway--oblique_16--sheet.png) |
| Roof on with 1.75 m person | [two-view sheet](previews/first-pass/shop-with-person--oblique_16--sheet.png) |
| Roof off with person | [two-view sheet](previews/first-pass/shop-cutaway-with-person--oblique_16--sheet.png) |

The [orientation sheet](previews/first-pass/moss-market--orientation--sheet.png) shows the street frontage, side service door, rear window and rooftop equipment from the four cardinal directions.

## Visual findings from the saved PNGs

- The front reads as a grocery storefront: paired display glazing, centered double entrance, green fascia, canopy and the MOSS sign are distinct. At 48 px/m the block lettering and roof vents resolve clearly. At 8 px/m the silhouette remains readable while small sign details soften.
- The service door and side/rear windows remain visible in the cardinal views. The broad, light masonry walls and muted green trim preserve a restrained palette; the bin and crate help anchor the pavement without competing with the facade.
- The flat roof occupies much of the oblique image. At 30° the storefront and roof both read; at 45° the roof equipment is prominent but the facade remains identifiable; at 60° the roof dominates and the facade is reduced. The top-down view is useful for roof equipment placement and says little about storefront readability.
- Removing the roof exposes two stocked shelf rows, checkout, cooler and the stockroom partition while keeping the exterior shell and pavement aligned. The 45° cutaway views make the interior arrangement legible from both front-left and back-right.
- The reference person appears beside the entrance in the two person compositions, at a plausible relative scale for the specified 1.75 m height. In the closed composition the person is a small but useful scale cue; in the cutaway view the person and interior are both visible.
- Glazing appears as opaque colored panels, as expected from the current renderer and source brief. The images are diagnostic color previews, not a transparency or depth pass.

## Tooling limitations and decision

- The tested route is local Windows with Blockbench 5.2.4 and Bun 1.4.5. The runner uses one disposable profile and direct plugin operations; the visible editor viewport is not captured or used for pixels.
- One initial invocation used a custom host label that the existing cleanup guard does not accept. It retained that run profile under `.tmp/`. The runner now uses the infrastructure's `cdp` label; the completed capture then exited gracefully with **zero cleanup failures**. No retained profile or generated `.bbmodel` is part of the committed evidence.
- The current renderer emits color only, and the authored glass is intentionally opaque. No depth output, transparent glazing, animation or export-to-game validation was attempted.
- Since compilation and all five native realizations were clean, no source corrections were needed. The first-pass sources remain unchanged; visual findings are recorded for later evaluation without redesign.
