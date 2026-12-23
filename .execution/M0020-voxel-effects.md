# M0020 execution ledger

State: complete — final planner review accepted, owner visuals approved, documentation synchronized; owner authorized merge.
Baseline: independent M0021 6103d520169783c6e9f14bbb0537bb42f5fd5f67; main 2aa6cc63648d475131c84a5f370968417a199e2e (PR #31, M0022/M0023) merged locally into the branch from planning revision 7a0688467bbafa97977aa9c47be2421d766a23b5.

| ID | Owner | State |
|---|---|---|
| PRE-01 | Planner | done — owner research and source investigation |
| PRE-02 | Planner | done — detailed design and reference/validation seeds reviewed against M0021 and inspected M0022 target; amended after review with variant identity, timing endpoints and native API/metadata examples |
| PRE-03 | Planner | done — accepted main verified, actual entrypoints inspected, seed G integration amendment prepared; local merge under AC-05 |
| AC-01 | Implementer | implemented and verified: typed visual/emitter/effect/profile authoring, strict validation, source-qualified variants, catalog kinds and discovery (CLI resolve/inspect of particle sources belongs to AC-05) |
| AC-02 | Implementer | implemented and verified through the native API: neutral static RGBA resources, manifest last, effect.json, rollback and no-clobber |
| AC-03 | Implementer | implemented and verified: resolved declarative metadata, point/line/area/box distributions, weighted visuals, lifetime curves |
| AC-04 | Implementer | implemented and verified: absolute-time evaluation, repetition, gates, bursts, independent/attached frames from actual native anchors |
| AC-05 | Implementer | implemented and verified: baseline merged, managed CLI, file handoff, source selection, help, native dispatch, real preview/evaluation/mixed batch (see final integration evidence) |
| AC-06 | Implementer | accepted — four effects and numerical evidence reviewed, owner visual approval; corrected artifacts byte-identical per executor |
| AC-07 | Implementer | implemented and verified: analytic per-particle nearest hit, linear source-over, exact opaque occlusion in the native scene preview |
| REV-01 | Planner / owner | done — final integration accepted at 83fa6ced94373ab1f79b7d88d35a5b7186c769c5 |
| DOC-01 | Planner | done — particle contract, CLI reference topic, linked product documentation and closure |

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

## Review corrections (2026-12-22)

- F1: the 16-ulp snap is gone. The emission integral is summed exactly over the authored doubles (`src/particles/exact.ts`) and rounded once to the nearest double (ties to even). Counts below a threshold stay below it, terminal and gate-closure crossings are still earned (10/s over 0.3 s gives 3), and cutting a track does not change births. Birth identities are unchanged.
- F2: a burst outside the queried birth interval or gated off is skipped whole and still counted in the ordinals. A cycle whose declared burst counts exceed the safe integers is refused (`particle.unrepresentable`). A burst that is alive is still enumerated particle by particle: there is no quota.
- F3: the 1e12 limit is removed. Non-finite results (size, position, rotation, death, horizon, weights, projection, crossing instant) are refused as `particle.unrepresentable`. Voxel side, aspect, direction vectors, track keys, list entries and attachments are validated as authored; `root` is only `true`; a written `null` is rejected; non-finite resolved values are checked before the JSON copy could turn them into `null`. Also fixed while testing: a malformed array where a track was expected was read as a keyed track object.

Validation:

- `bun test tests/unit/particles`: passed, including the new `corrections.test.ts`.
- `bun run check:static`: passed (573 unit tests, 2 pre-existing lint warnings).
- `bun run test:integration:blockbench particles`: passed. The regenerated APNGs and contact sheet were byte-identical to the approved files and `evidence.json` differed only in timings, so the committed artifacts were kept. Other host groups were not repeated: the corrections are confined to particle code.
- The pre-existing `mcp` group failure recorded above is unchanged.

Note: the `particles` group replaces the review folder, which removes the `.png` copies of the APNGs; restore them from Git after a run.

Remaining: PRE-03 and the managed CLI/transport part of AC-05, planner review (REV-01) and DOC-01.

## Final integration amendment (2026-12-23)

Seed G supersedes historical pending PRE-03 and deferred CLI notes above. PR #31 merged; PR #32 main-to-M0020 is conflicted. Owner authorizes local merge and AC-05 in one round. Planner reviewed F1–F3, accepted nearest-double integral semantics with residual subthreshold rounding qualification, and accepted independent implementation. No further visual work unless integration changes approved artifacts. Planner inspected actual CLI/worker/managed/channel/native dispatch and harness entrypoints; no local merge or native tests performed. Remaining: AC-05, final REV-01, DOC-01.

## Final integration evidence (2026-12-23, Blockbench 5.2.4, Windows 11)

Merge and conflicts:

- The only textual conflict was `package.json`: main's `typecheck` without `src/bridge`, plus `src/particles`.
- Semantic reconciliation: `src/plugin/particles.ts` takes its budgets from `src/domain/budget`. The auto-merged plugin files differ from main only by the particle additions. The `mcp` group and MCP/TCP code are gone with main, so the earlier `mcp` failure no longer exists.

Integration:

- `--particle <export>` or `--effect <export>` with one `--source` module, resolved by `resolveParticles`, on resolve, inspect, produce, preview, evaluate and batch (`src/cli/particles.ts`). The worker returns a particle selection; a context is compiled there, realized once and released. Context-free jobs realize nothing.
- Native operations `evaluateParticles`, `previewParticles`, `produceParticles` are local operations of the existing handoff. Preview images cross it as binary files; the direct API still returns base64.

Decisions and deviations:

- Particle previews refuse `--times`, `--sheet`, `--no-views`, `--ppu` and `--mode orientation`. Animation defaults to 0 through the effect horizon; an endless effect needs `--to`.
- One still image takes the requested name; several are `<name>.[<orientation>.]<view>.png`; animations always carry the view.
- Domain failures are reported like physical ones: `produce.failed` (and so on) with `error.result.failure.code`.
- `compatible` refuses particle kinds. `evaluate --profile` is refused for physical targets instead of being ignored.
- The CLI has no occurrence option (`default`), so its images are not those of the review artifacts, which use `review`.
- The editor's engine and Bun can differ in the last bit of trigonometric results: particle IDs and counts match exactly, numbers to 1e-12. Repeated samples within one editor are identical.
- No particle `reference` topic was added: there are no particle documents to slice yet (DOC-01).

Validation:

- `bun run check:static`: passed (build, typecheck, lint, catalog, 555 unit tests).
- `bun test tests/integration/infrastructure`: 130 passed, including the new `particle-cli.test.ts` (stand-in host).
- `bun run test:integration:blockbench particles preview production articulation rotation cli authoring` (357 s): six groups passed; `cli` failed on one new assertion that required bit-identical floats from both engines. The assertion was corrected (tolerance above) and `cli` rerun alone: passed (160 s), covering the particle scenarios, including the two that had not run. No product code changed between the runs. Shutdowns graceful, no cleanup failures.
- Regenerated APNGs and contact sheet were byte-identical to the approved files and particle `evidence.json` differed only in timings; committed artifacts kept, as was the M0021 rotation evidence.

Outstanding: REV-01; DOC-01 (particle authoring, CLI selection and limits above, the three native operations and package format, a reference topic).


## Planner closure (2026-12-23)

Final integration accepted after source inspection of CLI selection, managed execution and native handlers; executor evidence accepted, no independent native rerun. Minor start-after-implicit-horizon preflight gap retained, no further correction required. Documentation synchronized and particles reference topic registered; reference command not executed by planner. Owner authorized merge. All obligations complete.
