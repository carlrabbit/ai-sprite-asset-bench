# M0020 execution ledger

State: independent implementation delivered on M0021, awaiting review; managed CLI/transport integration outstanding until PRE-03. Owner authorized independent implementation now on M0021. PRE-03 is a later integration dependency, not a start gate.
Baseline: 6103d520169783c6e9f14bbb0537bb42f5fd5f67 (main after accepted M0021, PR #27); advance after accepted M0022 (PR #28).

| ID | Owner | State |
|---|---|---|
| PRE-01 | Planner | done — owner research and source investigation |
| PRE-02 | Planner | done — detailed design and reference/validation seeds reviewed against M0021 and inspected M0022 target; amended after review with variant identity, timing endpoints and native API/metadata examples |
| PRE-03 | Planner | pending — integrate accepted M0022, verify final CLI/host/bridge/source/test entrypoints and baseline; final integration reconciliation (not start gate) |
| AC-01 | Implementer | implemented and verified: typed visual/emitter/effect/profile authoring, strict validation, source-qualified variants, catalog kinds and discovery (CLI resolve/inspect of particle sources belongs to AC-05) |
| AC-02 | Implementer | implemented and verified through the native API: neutral static RGBA resources, manifest last, effect.json, rollback and no-clobber |
| AC-03 | Implementer | implemented and verified: resolved declarative metadata, point/line/area/box distributions, weighted visuals, lifetime curves |
| AC-04 | Implementer | implemented and verified: absolute-time evaluation, repetition, gates, bursts, independent/attached frames from actual native anchors |
| AC-05 | Implementer | partly done, NOT complete: native evaluate/preview/produce APIs done; managed CLI/transport integration pending PRE-03 |
| AC-06 | Implementer | produced, awaiting owner/planner review: four APNGs, contact sheet, evidence.json |
| AC-07 | Implementer | implemented and verified: analytic per-particle nearest hit, linear source-over, exact opaque occlusion in the native scene preview |
| REV-01 | Planner / owner | pending — technical review and visual acceptance |
| DOC-01 | Planner | pending — prose reconciliation and closure |

The planner executed no implementation or tests. PRE-03 is not an implementer obligation. M0022's accepted merge is required before final managed CLI integration and completion, not before independent work. Retain all acceptance obligations and both seeds.

## Implementation evidence (2026-12-22, base f07c5e0, Blockbench 5.2.4, Windows 11)

Validation actually run:

- `bun run check:static`: passed (build, typecheck, lint with 2 pre-existing warnings, catalog check, 546 unit tests).
- `bun run test:integration:blockbench particles preview production articulation rotation`, one owned disposable launch: passed, 245 s. A later change to the response/manifest budgets touched particle code only; `particles` was rerun and passed (23 s).
- `... authoring`: passed. `... mcp`: FAILED with `source.missing-provenance` on material `red` of an existing fixture; the same failure reproduces on the unchanged revision f07c5e0, so it predates this work and was not changed here.
- The `rotation` group rewrites the tracked M0021 `evidence.json`; that rewrite was discarded.

Review artifacts: `docs/research/references/M0020-particle-review/` (oblique 12 fps APNG per effect, front/oblique contact sheet at 2x, numeric `evidence.json`). The `particles` group regenerates and replaces that folder. No runtime package or native project is tracked.

Entry points: `src/author/particles.ts`, `src/author/particle-resolve.ts` (`resolveParticles`), host-free `src/particles/`, `src/plugin/particles.ts` (`evaluateParticles`, `previewParticles`, `produceParticles` on the product API), reference sources `productions/particle_reference/`, library `particle_visual.voxel`, `particle_emitter.smoke_plume`, `particle_effect.smoke_plume`.

Technical decisions:

- The variant helper is `configureParticle` (the existing physical `configure` keeps its name).
- Effect random identity uses the effect definition id; configured variants are `definitionId?<digest of canonical config>`.
- Scene preview keeps the native opaque render and computes transient box depth analytically (0.02 px coverage tolerance, rasterized edge pixels take a neighbour, otherwise `preview.occlusion-mismatch`).
- Particle illumination is clamped to [0, 1]. Preview and evaluation are bounded by the existing response and manifest size budgets, not by particle or sample quotas.
- The vocabulary gained the three particle kinds (kind count 9 to 12 in the discovery test).

Adjustments to the reference seeds, for review:

- Splash lifetime 0.5 to 0.6 s instead of 0.55 to 0.8 s: longer lives fall well below the ground plane.
- The valve front post is behind the nozzle sweep (z about 0.29 m, on an arm from the column) so the turning nozzle does not pass through it.
- The optional campfire smoke stream was not added. Review elevation is 20 degrees. The attached steam variant is checked numerically only (no APNG).

Outstanding obligations:

- PRE-03 and the managed CLI/transport part of AC-05: selection/resolve/describe/inspect of particle sources, production and preview/evaluation commands, batch jobs, bridge schema, help, and real managed CLI effect preview and production tests.
- REV-01 and DOC-01. Prose synchronization hints: particle authoring, the three catalog kinds, the three native operations and their package format (`manifest.json` schema 1 plus `effect.json`), and the particle-only lighting and compositing convention.

