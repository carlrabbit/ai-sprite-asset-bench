# FRESH — implementer-only production (M0009)

A neighbourhood grocery ("FRESH") authored end to end by one agent: design, decomposition, reusable discovery and creation, physical authoring, classification, detailing and assembly. There was no separate modeling planner.

- Agent: Claude Sonnet 5.5 (`claude-sonnet-5-5`), Claude Code.
- Framework: M0008 main `134988a`; accepted planning baseline `71e684b`.
- **Status: sources complete and resolving; native production (AC-06) NOT done** — see Limitations.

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

Native (needs the dedicated Blockbench dev profile with plugin and bridge, `AI_SPRITE_BRIDGE_PORT`/`AI_SPRITE_BRIDGE_TOKEN` set, and a fresh folder under `.tmp/` allowed in the editor):

```
bun run asset -- realize --key fresh-m0009 <workspace/spec flags as above>
bun run asset -- produce --key fresh-m0009 --profile workspace/profiles/fresh.voxel#fresh_game --out .tmp/<new-unique-dir>
bun run asset -- release --key fresh-m0009
```

Package would be at `.tmp/<new-unique-dir>` (untracked); previews go in `previews/` (not yet created).

## Focused checks (offline, all passed)

- resolve ok, no diagnostics; 2596 pieces; 690 placed items, 0 unplaced; two resolves byte-identical (deterministic).
- Opening check: no wall piece inside any of 10 opening boxes; each door/window frame fills its opening exactly.
- Stock check: all 663 stocked items lie in a supported region and rest on its support plane.
- Overlap scan: only intended 1-2 cm sill/bracket embeds remain.
- Circulation (10 cm grid, 20 cm person radius): entrance, queue, cashier, produce, aisles, fridges, bays, coolers, storeroom and back door reachable; 0 unreachable free interior cells. (Target "storeroom east shelf front" lies on a shelf cell, a probe artefact.)
- tsc and Biome clean on `retail.ts` (copy linted; repo Biome excludes `library/`).
- Not run: native package validation, depth/alpha decoding, roof-on/roof-off recomposition.

## Friction

1. Placement cannot fill several compartments in one operation; each shelf/compartment needs its own `place` group (mitigated by stocked-assembly reusables).
2. Parametric JSON models cannot compute positions from parameters, forcing TS generators for door/window/gondola.
3. Nested reusable partition priorities collide with the store's (`partition.priority-conflict` style error) unless the assembly declares none.
4. Face-kind regions (e.g. a block's `top`) cannot be placement targets; box regions are required.
5. Error messages: `wear` centres need `[u,v,radius]`; rows-pattern `.` is reserved; stripes need `period_cm/width_cm/color`; region size must divide the step. Each found by trial (`resolve` shows the diagnostic).
6. Goods lie on their side unless `orientations [[1,0,0]]` is given (not obvious).
7. Folder permission for production output is a GUI-only editor action; no non-GUI route.

## Limitations

- AC-06 not delivered: no bridge was available (no `AI_SPRITE_BRIDGE_*` variables, no listener, only the user's normal Blockbench profile, which is off-limits). The owner must start the dev profile + bridge and allow an output folder under `.tmp/`; then run the native commands above.
- Realization time and cube count (~2600 pieces) untested natively.
- Roof equipment tops out at 4.25 m, a little lower than the historical store.
