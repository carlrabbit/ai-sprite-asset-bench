# Execution Obligation Ledger — M0025

**Milestone:** docs/milestones/M0025-modular-continuity.md
**Updated:** 2026-12-24 — A1 accepted; documentation synchronized; closed
**Baseline:** e8dcb1d333ae7dd101281c140094f790b6422aff

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Decisions and source investigation | done | Planner; research and seed A/B; no native execution. |
| PRE-02 | Design and verification readiness | done | Planner; seed A–E, pinned guide and existing commands reviewed; local availability assumed/preflight. |
| AC-01 | Continuity parameter and discovery contract | done | `sample_offset_cm` on `detailing.pattern` (checker, stripes, brick; fill is constant) and `detailing.variation`; refused for `rows`; other effects do not declare it. Operation parameter discovery restored. |
| AC-02 | Periodic and deterministic algorithms, subdivision invariance | done | Nine patches in reverse order, the whole domain and scalar formulas agree per seed C; negative controls, 10 cm lattice, large offsets and refusals covered. Safe-limit quotient corrected under A1-01. |
| AC-03 | Modular geometry and local sampling references | done | Existing frame attachment was sufficient; no new spatial support. Joints, orientations, non-overlap and per-cell sampling checked against hand coordinates. |
| AC-04 | Independent native production and transformed appearance | done | Module sprites against combined: 0 color, coverage and depth differences (wall front/corner, terrain top/oblique, paving top). Turned segment matches the formula on 17,843 pixels. |
| AC-05 | Regression evidence, executable sources/catalog and artifacts | done | Static, affected infrastructure and seven native groups pass; see Verification. |
| A1-01 | Exact floor division correction | done | `fdiv` divides `a - a % b` (exact) and subtracts one for a negative remainder. BigInt oracle near both limits; 3 of 17 new tests fail on the previous code. |
| A1-02 | Finished grid terrain and native outputs | done | `productions/terrain_reference/grid/meadow.ts`; combined, 144 column partitions and representative columns produced; geometry checked. |
| A1-03 | Finished rock terrain and native outputs | done | `productions/terrain_reference/rock/escarpment.ts`; combined, 7 module partitions and 7 modules alone produced; frames, stair, clearance, seams and terrace joint checked. |
| A1-04 | Composition evidence and performance measurements | done | Measurements, registration, sheets and sprites in `docs/research/references/M0025-A1-terrain-review/`; see A1 results. |
| REV-01 | Planner technical and owner visual review | done | Owner approved visuals; planner accepted source and evidence. |
| DOC-01 | Prose synchronization and authorized closure | done | Specs, guides, API, engineering, research and milestone index synchronized. |

## Implementation facts
- Pattern cell = region cell + `sample_offset_cm` / step. `origin_cm` (checker, brick) and `phase_cm` (stripes) are subtracted from that pattern coordinate; `rect_cm` stays in region cells; `rows` and `text` keep `origin_cm` as a local anchor. Default offset zero, so existing sources are unchanged.
- Tightened validation: offsets and cm values must give exact safe integer cells; negative mortar, empty variation palette (previously produced undefined colors) and unsafe seeds are refused. Variation hashes feature indices and seed modulo 2^32.
- Deviation (scope): `parametersOf` had returned nothing for every construction, placement, selection and detailing operation since M0020 (commit 22f8970). The skip now applies only to fixed particle definitions and models; the catalog regains parameters on 18 operation records, needed for AC-01 discovery.
- Wall inner corner: segment c heads toward +z so its face starts where b's ends (offsets 0, 73, 164 as seeded); a 10x60x10 unpatterned `return_post` in c closes the square behind the two faces.
- Terrain: the incline rises 30 degrees about the shared top edge. A small wedge notch below the hinge is visible in the side faces in the oblique view; underside geometry is author-owned and was not added.
- Composition scope: module-at-origin sprites were translated only by whole pixels (wall front, paving top). Corner and terrain comparisons use modules produced alone at their authored place. Fractional-pixel translation was not exercised. No rasterization discrepancy was observed in these cases.
- Test-only addition: native group `continuity` (`integration/groups/continuity.ts`); it regenerates the tracked review folder on every run, like the rotation group.

## Verification (2026-12-24, Windows 11 Pro 10.0.26300, Bun 1.4.5, Blockbench 5.2.4)
| Command | Result | Duration |
|---|---|---|
| `bun install --frozen-lockfile` | ok | 6 s |
| `bun run check:static` (baseline, before changes) | pass, 577 unit tests | 15 s |
| `bun run check:static` | pass, 614 unit tests, lint and catalog clean | 13 s |
| `bun test tests/integration/infrastructure/authoring` | 32 pass | 16 s |
| `bun run test:integration:blockbench continuity appearance authoring production rotation spatial particles` | pass, one owned launch, 5,841 assertions, 0 cleanup failures | 245 s |

The other infrastructure tests and native groups were not run (CLI transport, host and renderer unchanged). The native run rewrites the M0020 and M0021 review folders; those changes were discarded.

## Artifacts
`docs/research/references/M0025-continuity-review/`: `walls.png`, `walls-joint.png` (6x), `terrain.png`, `paving.png`, `evidence.json`, `sprites/` (independent and combined color and depth PNGs). Sources: `productions/continuity_reference/modules.ts`.

## Documentation sync hints (planner)
- Physical-authoring spec and AUTHORING/PHYSICAL-AUTHORING: document `sample_offset_cm`, the pattern-coordinate meaning of `origin_cm`/`phase_cm`, supported kinds, the equal-step/parameters/layer-order condition for exact subdivision, author-owned geometry fit, 2^32 aliasing of variation.
- Refusals added: `effect.unsupported-option`, `effect.unrepresentable`, `effect.bad-palette`.
- ENGINEERING / API: new native group `continuity` (19 groups); `asset describe` records of operations carry `parameters` again.

## A1 results (2026-12-24)

### Verification
| Command | Result | Time |
|---|---|---|
| `bun test tests/unit/authoring/floor-division.test.ts` on the previous `effects.ts` | 3 fail, 14 pass | < 1 s |
| `bun run check:static` | pass: build, types, lint, catalog, 639 unit tests | 24 s |
| `bun run test:integration:blockbench terrain continuity` | `continuity` pass (10 s); `terrain` failed: it wrote outside the run folder the plugin may write to | 26 s |
| `bun run test:integration:blockbench terrain` | failed the same way (the source fix had not been applied) | 16 s |
| `bun run test:integration:blockbench terrain` | pass | 145 s |
| `bun run test:integration:blockbench terrain` after the final source refinements | pass, 1,770 assertions, 0 cleanup failures | 141 s |

The plan expected one native session; four were used, for the reasons above. The continuity run regenerated its tracked evidence with no change. No permission was changed: the group now produces inside the run folder and copies the packages out. Blockbench 5.2.4, Bun 1.4.5, Windows 11 (26300), i7-8650U, 16 GiB. The Blockbench processes already running before the tests were left alone. Seven other native groups were not rerun.

### Measurements (`performance.json`)
| | Meadow | Escarpment |
|---|---|---|
| Model definitions / instances | 1 / 144 | 4 kinds + ground (5) / 7 |
| Geometry / appearance variants | 14 / 144 | 7 / 7 |
| Input = realized cuboids | 296 | 274 |
| Appearance layers / cells | 1,792 / 48,334 | 6,914 / 49,558 |
| `resolve --detail`, new process | 1.3 s | 2.4 s |
| Warm realize / produce, combined | 1.9 s / 0.7 s | 2.9 s / 0.7 s |
| Warm realize / produce, independent partitions | 1.7 s / 3.1 s (144 sprites, 2.6 MB) | 3.0 s / 0.8 s (7 sprites, 3.2 MB) |
| Warm, one module alone | 0.34-0.41 s / 0.05 s | 0.46-1.0 s / 0.09-0.19 s |
| Cold CLI, combined / partitioned / one module | 12.8 / 15.2 / 10.4 s | 13.7 / 13.9 / 11.4 s |

- The dominant cost is per invocation: a cold CLI call takes 10-15 s of which the plugin reports 0.2-3.4 s for production. 144 separate cold column productions would take about 25 minutes (extrapolation, not run); one partitioned production took 15 s. Use partitions or a shared session for many modules.
- The escarpment has about four times the meadow's appearance layers (many small finish rectangles from strata and moss) and realizes about 1 s slower. The cause was not isolated; no change was made, as the times are small.
- Memory, GPU time and phases inside realize are not exposed and were not measured.

### Composition
- Partition sprites composed by depth against the combined production: no missing or extra pixels and no interior color differences. Edge pixels: meadow 34 color and 1 depth (up to 1,786 quanta, about 0.87 m) of 381,616; escarpment 1 color of 224,117.
- A module alone at its origin, translated to its place, is exact only for a zero translation. Elsewhere the projected translation is a fraction of a pixel: rounding it leaves coverage differences along edges, color differences on roughly 2-20 % of pixels and small depth offsets (no interior-region differences). Place-specific sprites (partitions) are needed for exact composition at 64 px/m, azimuth 315.

### Deviations from the seeds
- Cliff strips use one offset direction, full in bands 1 and 3 and half in 2 and 4, instead of alternating signs: strips read as rock columns rather than noise.
- Turf covers only the 240 cm plateau; the lower return steps are bare mossy ledges, so the descent reads from the common view. Bare outcrops break up the plateau.
- Added: a second 20 cm break along each terrace strip (otherwise the strips read as beams), rocks against the open stair flank (x 340-360, clear of the treads) and clefts in the open left end of the cliff.
- Strata and moss are per-cell finishes with world-referenced variation, not stripe effects. All appearance uses the 10 cm lattice; no 1 cm geometry.
- Meadow independence: 144 partition sprites of the scene, not 144 modules at their origins. Low, mid and high are free-standing variants with every side finished; corner, path and stones are the scene's configurations, whose covered sides stay base color. Partition sprites likewise show unfinished covered sides if used without their neighbors.
- The front view at elevation 0 is flat by nature (all faces share one light factor); judge the form from the oblique and side views.

### Artifacts
- Tracked: `docs/research/references/M0025-A1-terrain-review/` (`meadow.png`, `meadow-top.png`, `meadow-columns.png`, `rock.png`, `rock-modules.png`, `rock-detail.png`, `performance.json`, `registration.json`, `sprites/`).
- Local only: complete packages in `.tmp/m0025-a1-terrain/` (about 31 MB, replaced by each run).

### Documentation synchronization hints
- New productions `productions/terrain_reference/` and native group `terrain` (it regenerates the tracked A1 review folder).
- No API or vocabulary change. The only product change is exact floor division of pattern coordinates.

