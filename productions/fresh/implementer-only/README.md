# FRESH — implementer-only production (M0009)

A neighbourhood grocery ("FRESH") authored end to end by one agent: design, decomposition, reusable discovery and creation, physical authoring, classification, detailing and assembly. There was no separate modeling planner.

- Agent: Claude Sonnet 5.5 (`claude-sonnet-5-5`), Claude Code.
- Framework: M0008 main `134988a`; accepted planning baseline `71e684b`.
- **Status: complete.** Sources resolve; native realization, publication and package verification done via the A1 owned-host route (starting revision of the A1 resume: `20072b7`).

## Layout

| Path | Content |
|---|---|
| `model.json` | Entry model, asset name `fresh`. Origin: footprint centre, on the ground. |
| `emblem.voxel` | Production-local apple emblem (80x80x6, density 100). |
| `../profiles/fresh.voxel` | Shared `fresh_game` profile: orthographic, elevation 45, views front/left/back/right, 32 px/m, depth -30..30, color+depth. |
| `/library/impl/retail.ts`, `/library/model/*` | New general reusables (below). |

Footprint is about 12.2 x 10.6 m; occupied height 4.5 m (min y -25 cm, max y 425 cm).

## Partitions

`shell` 0, `exterior` 1, `fixtures` 2, `stock` 3, **`roof` 10, `roof_equipment` 11** (the removable ones: deck, parapets, skylight, ceiling light strips; condensers and vents). Retained: walls, floor, storeroom, doors/windows, awning, sign, pavement, props, all fixtures and stock. Reusable assemblies declare no partitions; the store declares them (nested priorities otherwise clash).

## Design

Front (+Z) shopfront with glass door, two shop windows, striped awning, FRESH sign with apple emblem and downpipe. Interior: three stocked wall bays, three multideck fridges, three upright coolers, six double gondolas, five produce tables, basket stand, entrance mat, checkout with belt goods, storeroom (partition wall, door, shelves, cartons, hand truck) with a back service door. Exterior: pavement with checker, wear and one crack, service apron, bench, planters, bin, pallets.

## New reusables

General (`library/model/`): door_glass, window_shopfront, awning_striped, gondola_double, goods_{can,bottle,box,carton,jar,bag}, skylight_hip, downpipe_vertical (parametric TS in `library/impl/retail.ts`); counter_checkout, fridge_multideck, cooler_upright, table_produce, basket_shopping, pallet_wood, carton_shipping, bench_park, planter_box, hand_truck, condenser_rooftop, vent_stack, light_strip, bin_waste, produce_crate (6 variants); stocked assemblies gondola_stocked, shelf_wall_stocked, fridge_stocked, table_produce_stocked, pallet_loaded. Catalog regenerated; `catalog check` ok (64 records).

Production-local: `model.json`, `emblem.voxel`.

## Commands

Run from the repository root. Offline (done):

```
bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/implementer-only/model.json --name fresh --profile-source productions/fresh/profiles/fresh.voxel --detail
bun run asset -- catalog generate
bun run asset -- catalog check
```

Native (A1 owned disposable host; no pre-existing editor or endpoint needed). `bun run build`, then a disposable, untracked `.tmp/fresh-owned-host.test.ts` copied verbatim from `docs/milestones/seeds/fresh-owned-host-startup.md` (not committed, no framework change) was run:

```
$env:FRESH_VARIANT = "implementer-only"
bun test ./.tmp/fresh-owned-host.test.ts --timeout 1300000
```

It launches the installed Blockbench in a fresh `.tmp/cdp-*` profile with a profile-local net/fs permission file, loads the plugin, starts a bridge on an ephemeral port with a random token (never printed), and runs the ordinary CLI: `realize --key fresh-implementer-only-<rand>` with the model/profile flags above, `produce --profile workspace/profiles/fresh.voxel#fresh_game --out <new dir>`, `release`. Result: realize ok, produce ok, release ok, whole run 60 s, graceful owned shutdown, 0 cleanup failures. The package was copied out before teardown to `.tmp/fresh-package-fylnBd/package` (ignored, untracked; 49 files = manifest + 24 color + 24 depth PNGs). An idle dev-profile Blockbench I had started earlier in the session was stopped by process id; the normal profile was never touched.

## Package (actual manifest)

One static frame; directions front 0 / left 90 / back 180 / right 270 in order; orthographic, elevation 45, 32 px/m, depth -30..30, channels color+depth; layers shell 0, exterior 1, fixtures 2, stock 3, roof 10, roof_equipment 11 (6 layers x 4 views = 24 sprites). Opaque pixels are non-zero in every sprite (front: shell 82474, exterior 40568, fixtures 33551, stock 12930, roof 63360, roof_equipment 3646).

Previews (from the package, same front view and the same common crop of 391x324 px at 3x nearest upscale): `previews/front-full.png` (all layers) and `previews/front-roof-off.png` (roof and roof_equipment omitted at recomposition; nothing else changed). Roof-off reveals 57920 interior pixels the roof covered (floor, shelving, fridges, checkout, storeroom).

## Focused checks (offline, all passed)

- resolve ok, no diagnostics; 2596 pieces; 690 placed items, 0 unplaced; two resolves byte-identical (deterministic).
- Opening check: no wall piece inside any of 10 opening boxes; each door/window frame fills its opening exactly.
- Stock check: all 663 stocked items lie in a supported region and rest on its support plane.
- Overlap scan: only intended 1-2 cm sill/bracket embeds remain.
- Circulation (10 cm grid, 20 cm person radius): entrance, queue, cashier, produce, aisles, fridges, bays, coolers, storeroom and back door reachable; 0 unreachable free interior cells. (Target "storeroom east shelf front" lies on a shelf cell, a probe artefact.)
- tsc and Biome clean on `retail.ts` (copy linted; repo Biome excludes `library/`).
- Package checks (disposable script `.tmp/verify.ts` over the copied package, using `tests/support/png.ts`; not committed): sizes match the manifest for all 48 PNGs; alpha only 0/255; depth is RG16 with B=0, and uncovered pixels have depth 0; recomposition rule highest q, then priority, then layer id. All passed, no failures.

## Friction

1. Placement cannot fill several compartments in one operation; each shelf/compartment needs its own `place` group (mitigated by stocked-assembly reusables).
2. Parametric JSON models cannot compute positions from parameters, forcing TS generators for door/window/gondola.
3. Nested reusable partition priorities collide with the store's (`partition.priority-conflict` style error) unless the assembly declares none.
4. Face-kind regions (e.g. a block's `top`) cannot be placement targets; box regions are required.
5. Error messages: `wear` centres need `[u,v,radius]`; rows-pattern `.` is reserved; stripes need `period_cm/width_cm/color`; region size must divide the step. Each found by trial (`resolve` shows the diagnostic).
6. Goods lie on their side unless `orientations [[1,0,0]]` is given (not obvious).
7. Folder permission for production output is a GUI-only editor action; no non-GUI route.

## Limitations

- Front view at elevation 45 shows the interior only partly through the front wall even with the roof off; the roof-off value is mainly in the top-down part of the image.
- Realization with about 2600 pieces took well under the 60 s total run; no resource limit was hit.
- Roof equipment tops out at 4.25 m, a little lower than the historical store.
- Friction 7 above (GUI-only folder permission) is moot on the A1 route, where a profile-local permission file is written programmatically.
