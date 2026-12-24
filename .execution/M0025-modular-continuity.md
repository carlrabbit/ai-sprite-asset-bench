# Execution Obligation Ledger — M0025

**Milestone:** docs/milestones/M0025-modular-continuity.md
**Updated:** 2026-12-24 — A1 ready; original implementation evidence retained
**Baseline:** e8dcb1d333ae7dd101281c140094f790b6422aff

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Decisions and source investigation | done | Planner; research and seed A/B; no native execution. |
| PRE-02 | Design and verification readiness | done | Planner; seed A–E, pinned guide and existing commands reviewed; local availability assumed/preflight. |
| AC-01 | Continuity parameter and discovery contract | done | `sample_offset_cm` on `detailing.pattern` (checker, stripes, brick; fill is constant) and `detailing.variation`; refused for `rows`; other effects do not declare it. Operation parameter discovery restored. |
| AC-02 | Periodic and deterministic algorithms, subdivision invariance | pending | A1-01 correction required; prior evidence: Nine patches in reverse order, the whole domain and scalar formulas agree per seed C; negative controls, 10 cm lattice, large offsets and refusals covered. |
| AC-03 | Modular geometry and local sampling references | done | Existing frame attachment was sufficient; no new spatial support. Joints, orientations, non-overlap and per-cell sampling checked against hand coordinates. |
| AC-04 | Independent native production and transformed appearance | done | Module sprites against combined: 0 color, coverage and depth differences (wall front/corner, terrain top/oblique, paving top). Turned segment matches the formula on 17,843 pixels. |
| AC-05 | Regression evidence, executable sources/catalog and artifacts | done | Static, affected infrastructure and seven native groups pass; see Verification. |
| A1-01 | Exact floor division correction | pending | Reopens numerical acceptance at safe integer boundary. |
| A1-02 | Finished grid terrain and native outputs | pending | Planner seed. |
| A1-03 | Finished rock terrain and native outputs | pending | Planner seed. |
| A1-04 | Composition evidence and performance measurements | pending | Both scenes. |
| REV-01 | Planner technical and owner visual review | pending | Planner/owner. |
| DOC-01 | Prose synchronization and authorized closure | pending | Planner/owner. |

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
