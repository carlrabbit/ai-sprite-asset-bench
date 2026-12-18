# Milestone — Orientation-aware IK and compatible-rig retargeting

**ID:** M0019
**State:** closed — accepted 2026-12-18
**Type:** feature
**Date:** 2026-12-17
**Baseline:** f067c36a40c98a045057f950658042e69b74e358 (M0018 merged).
**Branch:** planning/M0019-oriented-ik-retargeting

## Implementation responsibility
Own the complete delivery independently once ready. Use the planner's design context, investigate and adapt technical recommendations within product constraints, record consequential deviations and evidence, and escalate only genuine product decisions or permission blockers. No live planner dependency.

## Goal and target capability
Extend the existing native FABRIK motion path with optional full-transform targets and explicit retargeting between compatible rigs. Deliver convincing reference animations, not an executor comparison. Preserve the existing source-authoritative timing, native FK/IK, renderer and registered sprite pipeline.

## Architecture and invariants
Native Blockbench FABRIK remains the solver. First establish terminal orientation correction feasibility; no custom solver or independent library integration. Existing solve.ts resolves targets at execution time using actual world frames and native displayIK; realize/motion.ts is pure absolute-time evaluation; scheduling rejects overlapping writes and dependency cycles. Extend these boundaries rather than bypassing them. See [design seed](seeds/M0019-motion-design.md).
Exact rig contracts remain the default compatibility rule. Explicit mappings between compatible contracts, never implicit name matching. Proportion adaptation must distinguish relative anatomical motion from absolute external targets. Different joint structures are limited to explicitly mapped semantically equivalent joints/chains; no arbitrary anatomy transfer. Mapping contract and reference seeds are specified in the design seed.
Preserve existing position-only reach/follow/plant, source-qualified identity, local/asset/composition spaces, events, time boundaries, rest bindings, appearance, partitions, native ownership, CLI/MCP parity and random-access determinism. Orientation correction is a scheduled write, not an untracked postprocessing pass. No promise of anatomical feasibility or coupled whole-body solving.

## Scope and exclusions
In scope: optional oriented reach and moving oriented-anchor follow, terminal correction, compatible-rig retargeting, executable reference assets and review evidence.
Excluded: custom IK, external IK libraries, Blockbench replacement, cross-anatomical retargeting (permanently out of scope), full-body coupled solving, joint-limit solving, collision engine, executor comparison, unrelated framework work.

## Acceptance and material obligations
- AC-01: Demonstrate native FABRIK plus terminal correction on a nonzero offset grip anchor and rotated parent/instance; measure actual position and orientation. If infeasible, report evidence and stop only orientation-dependent obligations rather than substitute a solver; continue independent retargeting and use explicit geometry-dependent FK compensation for locomotion.
- AC-02: Author optional oriented reach and moving oriented-anchor follow, with explicit target frames and grip offsets; preserve position-only behavior.
- AC-03: Integrate orientation writes/read dependencies, deterministic reset, conflict/cycle detection and honest unsatisfied residual diagnostics across direct and MCP routes.
- AC-04: Explicit compatible-rig retargeting for different proportions and semantic bases; preserve timing/events and external target intent; reject incompatible or incomplete mappings. Use explicit authoring-time clip transformation, including base poses and source-independent generated definitions.
- AC-07: Independently deliver structural serial-split retargeting with continuous-time rotation preservation and a nonprocedural fixture; AC-04 covers proportion/basis/base-pose adaptation.
- AC-05: Reference stationary grip, oriented cupboard opening, two-handed shipping-case carrying, and existing run/walk retargeted to differently proportioned and structurally compatible humanoids. Concrete reference rig/motion seeds supplied; structural split additionally exercised by breathing and synthetic rotation.
- AC-06: Focused executable verification of native transforms, residuals, invariant segment lengths, random-access evaluation, seam and contact; registered color/depth publication and compact APNG/contact-sheet evidence.
- REV-01: Planner reviews source and qualitative reference results with owner input; focused corrections until accepted.
- DOC-01: Planner reconciles authority, authoring guidance and ledger, then closes on authorization.

## Execution obligation ledger
[Ledger](../../.execution/M0019-oriented-ik-retargeting.md). All obligations accepted; see closure evidence in the ledger.

## Validation
Use actual native samples, not target declarations. Contrast position-only and oriented goals, rotated parent and nonzero grip offset, reachable/unreachable targets, downstream anchors, conflict/cycle cases and shuffled time requests. Compare source/target motion intent, external contact and loop continuity; reject invalid mappings. Use existing M0017/M0018 numerical evidence and focused native articulation group; one owned host launch where feasible. No routine implementer visual analysis. See seed for proposed thresholds and discriminators.
Feasibility: repository source inspected; Windows 11/Bun/Blockbench 5.2.4 route documented by prior milestones, not independently executed here. Owner intends Claude Sonnet; actual executor recorded at execution. No persistent setup changes authorized. A1 resolves planner review findings; see the normative semantic decisions and recommended technical seeds appended to the design seed. Planning is model-independent: sufficient context for a competent autonomous implementer, with feasibility based on established tools, access and execution conditions rather than inferred model-specific domain competence. Model selection is not a readiness gate. Native feasibility is AC-01, not assumed. No release qualification in scope.

## Documentation and completion
Follow AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md and existing specs. Planner owns prose; implementer owns executable assets/tests/generated metadata and factual ledger. No merge authorization. Record actual deviations and limitations at closure.

## A1 — Planner self-review correction (2026-12-17)
The A1 section of the design seed supersedes inconsistent earlier recommendations. Required semantics are distinguished from implementation sketches. Affected authority: docs/specs/typescript-authoring.md, docs/specs/physical-authoring.md, docs/ARCHITECTURE.md, docs/API.md, docs/AUTHORING.md, docs/REVIEW.md and motion research; planner reconciles actual changes at closure. Inspect existing domain wire validation, authoring bundler/lowering, realization plan/motion/schedule, native solve and inspection, bridge/CLI/MCP, production metadata and plant capture before changing them. Coherent internal representation changes permitted; preserve maintained capability, not historical experimental syntax. No compatibility shim requirement. Base and artifact-first-runtime profiles apply, no registered extensions. Checked: repository commands and source; documented: prior native Windows 11/Bun/Blockbench 5.2.4 execution; assumed: same local environment remains available. Preflight tool availability and owned native launch; if unavailable report blocker for native work, continue pure work, no installation or mock substitution. Run affected pure tests, bun run typecheck, bun run build, targeted Biome and catalog check if affected, then bun run test:integration:blockbench articulation on the authorized local Windows host. Reuse unchanged evidence; no release qualification. No independent native execution by planner.

## A2 — First implementation review corrections (2026-12-17)
Reviewed implementation c4504233a0f1cc11b64d105250cebe44beb376f0. Core native orientation and retargeting approach accepted provisionally; technical and artistic acceptance remain open. Preserve delivered capabilities and reference designs. Three correction obligations:

- C01 (AC-06): Investigate combined native articulation + oriented run failure during spine-walk (preview.too-many-lights, MAX_FRAGMENT_UNIFORM_VECTORS null). Context loss is a hypothesis, not established cause. Inspect renderer/context ownership, resource disposal and repeated production lifecycle first. Instrument focused repeated production if needed; distinguish actual context loss from invalid capability query or host lifecycle failure. Fix demonstrated defect at its owning boundary, with a discriminating regression. Do not raise limits, swallow errors, or silently split launches as a fix. Verify combined `bun run test:integration:blockbench articulation oriented` in one owned launch after focused checks. If reproducible external host limitation or nondeterministic failure remains, report evidence and bounded blocker rather than claim success; no persistent host changes. Avoid repeated full runs without a new hypothesis.
- C02 (AC-04): In src/author/retarget.ts checkChains require explicit one-to-one mapping for every ordered source chain joint to the corresponding target joint, including intermediate joints. Reject missing, split or mismatched correspondence with qualified diagnostic. Update existing reference mappings and fixtures where necessary; no automatic name inference or structural IK-chain extension. Pure tests: valid mapped chain, missing intermediate, and wrong intermediate (including a target joint outside the chain where feasible); existing endpoint/length rejection retained.
- C03 (AC-04): Anatomical oriented targets are absolute frames, not joint rotation deltas. Extend explicit anatomical mapping with source and target reference orientations, expressed in their respective declared target spaces, and proper basis C mapping source reference-local axes to target reference-local axes. Required formula using column-vector convention: D = inverse(R_source_ref) * R_source_goal; R_target_goal = R_target_ref * C * D * inverse(C). Position rule remains unchanged (its basis maps displacement axes; document distinction or expose separate orientation basis if needed). Require explicit orientation references and basis for anatomical oriented channels, including base poses; position-only rules need no orientation data. External target frames unchanged. Preserve atomic timing, shortest-path interpolation and source-independent copied data. Pure tests with nonidentity, noncommuting reference orientations and basis, source reference maps exactly to target reference, nonzero delta checked against independent matrix oracle at keys and midpoint, base pose and external oriented target unchanged, missing/invalid references rejected. Adapt existing call sites explicitly. No new runtime retargeting or general frame language.

Verification economy: focused affected unit tests, typecheck/build, targeted lint and catalog check if affected, then combined native run. Reuse unchanged evidence; regenerate affected references only, record whether review artifacts changed. No unrelated framework refactor, prose synchronization or merge. Planner retains REV-01/DOC-01 and qualitative review.

## Closure — 2026-12-18

All AC and A2 correction obligations accepted. Owner explicitly reviewed and approved the reference animations and authorized closure and merge. Planner accepted the technical delivery and documentation integration at 2d10e13636aed9f6b21a313b4f1e65ea0c2b6141. Final corrections align excerpt names and derive the MCP tool description from the topic registry. See the ledger for verification and remaining limitations. No release qualification performed.
