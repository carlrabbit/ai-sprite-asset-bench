# Execution Obligation Ledger — M0017

> Completeness inventory; milestone remains authoritative.

**Milestone:** docs/milestones/M0017-articulated-physical-assets-and-animation.md
**Updated:** 2026-12-17 (closed; planner accepted A3 and synchronized documentation)
**Implementation revision:** `d8376a7f24463f70d68f37599bf899633cf3ddf9` (A3); initial delivery `3a7c06db1d42356babbe986752db9ec6d58e0365`
**Review artifacts:** `docs/research/references/M0017-animation-review/` (`index.json`, `apng/`, `sheets/`)

| ID | Material outcome | Status | Brief result |
|---|---|---|---|
| AC-01 | Integrate reusable physical component subtrees, explicit bone bindings, rig rest transforms and animated anchors with the existing domain lowering. | delivered | `physicalAsset` (`src/author/values.ts`), `src/authoring/articulate.ts`; nested reused door leaf and handle in the cupboard; frame regions become anchors. |
| AC-02 | Preserve localized surface appearance, per-instance identity, partitions and deterministic color/depth publication on articulated and composed assets. | delivered | Per-asset layer renaming and per-target filtering (`src/authoring/scene.ts`, `wireForTarget`); pixel, partition and color/depth mask checks on the real host. |
| AC-03 | Provide direct source-based CLI realization, clip/pose/composition selection, temporal inspection and production; maintain corresponding existing MCP capability. | delivered | CLI `--source/--asset/--composition/--animation/--pose`, `evaluate`, `preview --animate`; MCP `evaluate.inspect`, `preview.animate`. |
| AC-04 | Generate deterministic registered APNG color previews for selected views and animation intervals, without changing production packages. | delivered | `src/preview/apng.ts`; decoded frames equal timed renders padded by offset. |
| AC-05 | Author reusable reference humanoid, quadruped and mechanical rigs with clear source-local ownership, anchors, IK chains and independently attachable geometry. | delivered | `library/model/{humanoid,quadruped,cupboard,sliding_door}`; catalog regenerated (38 records). |
| AC-06 | Deliver original hinged/sliding door, humanoid and quadruped walk, reach and breathing reference animations, using FK, IK and ordinary TS procedural track generation as appropriate. | delivered | `productions/motion_reference/`. Artistic quality is not assessed (REV-01). |
| AC-07 | Deliver a coordinated humanoid/cupboard interaction and demonstrate appearance/rig/clip reuse across two concrete variants. | delivered | `interaction.ts`; `worker` and `visitor` share one rig and clips. |
| AC-08 | Verify actual source-based native evaluation, reference motion and APNG/PNG outputs through numerical/structural/pixel/file checks; preserve existing static authoring and motion contracts and supply factual completion evidence with reviewer-accessible original motion artifacts. | delivered | See Validation. |
| AC-09 | Deliver reusable TypeScript motion-authoring helpers and compact programmatic sampled-motion inspection/validation helpers, exercised by reference assets and independent numeric checks without routine visual analysis. | delivered | `src/author/motion.ts`, `src/author/analysis.ts`. No rendered image was viewed during implementation. |
| REV-01 | Planner: review original reference animations and source, relay focused corrections as warranted, and accept convincing motion and established capability; no executor experiment. | accepted | Owner APNG review and planner source/contact-sheet review accepted; A3 corrections accepted. |
| DOC-01 | Planner: reconcile target/delivered specs, architecture, API/direct operation guidance, executable examples navigation and modeling/review prompts with actual implementation facts at review/closure. | delivered | Planner synchronized API, architecture, physical/production specs, direct/MCP guidance, modeling/review prompts and research. |
| A3-01 | Preserve source-qualified physical asset identity across composition and appearance binding; regression for duplicate local keys. | delivered | Asset id is `authoring/<source>#<key>`, shared by lowering and composition bundling; CLI `--asset` asks for a qualified id when a key is shared. Unit and native appearance regressions. |
| A3-02 | Correct APNG representable delays and remove arbitrary frame quota; focused format-boundary tests. | delivered | Delay denominator chosen per frame; 10,000-frame quota removed; limits are the format's. |
| A3-03 | Validate registered canvas representation before padded frame allocation; focused rejection test. | delivered | `registerFrames` refuses with `preview.canvas-too-large` before reading or padding any frame. |
| A3-04 | Supported source loader initialization and early actionable missing-provenance diagnostic; isolated import-order regressions. | delivered | `bun --preload ai-sprite-asset-bench/author/register`; `source.missing-provenance`; `generatedDefinitions` for run-time construction. Loader and bundler retained. |

## Validation

Windows 11, Bun 1.4.5, Blockbench 5.2.4.

- Baseline at `b1a21ff`: `bun run check:static` failed on a formatting error in `tsconfig.json` (fixed here); 401 unit tests passed.
- `bun run check:static` on the implementation: pass; 423 unit tests; catalog ok (38 records). Two `noExplicitAny` warnings in `integration/groups/mcp.ts` predate this work.
- `bun run test:integration:blockbench authoring motion preview production composition mcp articulation`: pass, one owned launch, 36,261 assertions, 257 s, graceful shutdown, 0 cleanup failures. This ran on the working tree before the last added test assertions.
- `bun run test:integration:blockbench articulation` at the implementation revision: pass, 28,636 assertions, 168 s, graceful shutdown, 0 cleanup failures. This run produced the committed review artifacts.
- Infrastructure category not run: host process and lifecycle code (`integration/host.ts`, `integration/process.ts`) is unchanged. The host test now also grants the plugin write access to `.tmp/m0017-review` in its disposable profile.

Measured on native samples (meters; full values in `index.json`):

| Check | Result |
|---|---|
| Humanoid walk stance slip at 0.645 m/s | 0.00014 |
| Quadruped walk stance slip at 0.364 m/s | 0.00012 |
| Lowest sole (humanoid, quadruped) | -0.00009, -0.00006 |
| Swing clearance (humanoid, quadruped) | 0.100, 0.070 |
| Reach endpoint error | 0.00006 |
| Interaction wrist-to-handle gap inside follow | 0.00005 |
| Same gap before and after follow | 0.214, 0.194 |
| Loop seam (both walks, breathing) | 0 |

## Decisions and deviations

- Quadruped hind legs use two-segment IK (thigh to hock) with a computed hock rotation, the seed's fallback. Three-segment FABRIK was not tried first.
- Bridge protocol 4 → 5. Plugin, CLI and MCP server must come from the same build.
- MCP returns animations with MIME type `image/png`: APNG is a valid PNG and clients commonly reject `image/apng`.
- A non-looping APNG holds its exact final frame for one frame interval, so it plays for duration + 1/fps. Delays are written as 1/fps, or in 1/10000 s when an interval is shorter; no error accumulates.
- Bone assignment lives in a rig module beside each model, so the models stay usable as static assets.
- The CLI `produce` failure message now reports the plugin's failure text.
- `tsconfig.json` includes `productions`.

## Limitations

- The figures are built from stepped boxes. Joint cohesion, silhouette and how convincing the motion looks need planner and owner review.
- No collision or self-penetration checking.
- Walks are in place; world travel is the consumer's, at the nominal speeds above.
- Historical initial-delivery limitation (superseded by A3-04): direct imports before loader initialization could produce a contract mismatch. Qualified bundling now rejects missing provenance early.
- Historical initial-delivery documentation gap, addressed at planner closure.

## A3 validation

- `bun run check:static`: pass; 434 unit tests; catalog ok (38 records). The same two `noExplicitAny` warnings as before.
- `bun run test:integration:infrastructure`: pass, 82 tests (run because source loading and CLI selection changed).
- `bun run test:integration:blockbench articulation`: pass, one owned launch, 28,645 assertions, 141 s, graceful shutdown, 0 cleanup failures. Includes a composition of two sources that share an asset key, checked by pixel color per instance. Other host groups were not rerun: model-path ids and lowering output are unchanged.
- Preload behavior was checked in separate processes: with it, static and transitive imports are attributed to their modules; without it, qualification is refused.
- Review artifacts: all 30 APNGs and contact sheets regenerated by that host run are byte-identical to the committed ones, so none were replaced. `index.json` still names `3a7c06d` as the revision that produced them.

## A3 decisions and remaining limitations

- Physical asset ids changed from `authoring#<key>` to `authoring/<source>#<key>`. Saved ids and ownership keys such as `asset:authoring#worker` no longer match; unique local keys still select the asset. Programmatic assembly without a source locator keeps `authoring#<key>`.
- Two different definitions with the same key in one source module are still refused.
- Definitions from `.js` modules, from packages under `node_modules`, or copied by object spread carry no provenance and are now refused where qualification applies, instead of being attributed to the consumer.
- An APNG still refuses fps above 65535 and a delay above 65535 s. An interval shorter than 1/65535 s is written as 1/65535 s and counted in `maxErrorSeconds`.
- The canvas check covers one padded frame. All padded frames of a view are held together, and their total memory is not preflighted.
- Animation requests whose frame timing cannot fit one bridge response are refused before the timing is built.
- Preload and diagnostic guidance synchronized at planner closure.

## A3 review correction: frame registration

Implementation revision `b01bcb9a3ae338ca9ed71a891ad5f5c5b7651b4f`. Review of `d4e5294` found that `registerFrames` spread every frame into `Math.min`/`Math.max`, which limited the frame count by the engine's argument limit (affects A3-02).

- The canvas bounds are now computed in one pass; registration, the canvas check, its diagnostic and its order before padding are unchanged.
- Regression: one million references to a 1x1 image, refused by a 1-byte limit so nothing is padded. It failed before the fix with `Maximum call stack size exceeded` and passes now.
- `bun test tests/unit/preview/apng.test.ts`: 16 pass. `bun run check:static`: pass; 435 unit tests; catalog ok; the same two `noExplicitAny` warnings.
- No Blockbench run and no artifact regeneration: the computed bounds are the same, so frames are unchanged.

## Planner closure

All implementation obligations accepted at `4b759349af50bd261f9d0877292230f0bcec89c9`; REV-01 accepted and DOC-01 delivered. No further implementation round. Planner reviewed source and reported verification, did not independently rerun native tests. Owner authorized closure and merge.
