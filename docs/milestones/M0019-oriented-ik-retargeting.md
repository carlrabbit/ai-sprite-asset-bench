# Milestone — Orientation-aware IK and compatible-rig retargeting

**ID:** M0019
**State:** ready — A1 design complete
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
[Ledger](../../.execution/M0019-oriented-ik-retargeting.md). All obligations seeded pending.

## Validation
Use actual native samples, not target declarations. Contrast position-only and oriented goals, rotated parent and nonzero grip offset, reachable/unreachable targets, downstream anchors, conflict/cycle cases and shuffled time requests. Compare source/target motion intent, external contact and loop continuity; reject invalid mappings. Use existing M0017/M0018 numerical evidence and focused native articulation group; one owned host launch where feasible. No routine implementer visual analysis. See seed for proposed thresholds and discriminators.
Feasibility: repository source inspected; Windows 11/Bun/Blockbench 5.2.4 route documented by prior milestones, not independently executed here. Owner intends Claude Sonnet; actual executor recorded at execution. No persistent setup changes authorized. A1 resolves planner review findings; see the normative semantic decisions and recommended technical seeds appended to the design seed. Planning is model-independent: sufficient context for a competent autonomous implementer, with feasibility based on established tools, access and execution conditions rather than inferred model-specific domain competence. Model selection is not a readiness gate. Native feasibility is AC-01, not assumed. No release qualification in scope.

## Documentation and completion
Follow AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md and existing specs. Planner owns prose; implementer owns executable assets/tests/generated metadata and factual ledger. No merge authorization. Record actual deviations and limitations at closure.

## A1 — Planner self-review correction (2026-12-17)
The A1 section of the design seed supersedes inconsistent earlier recommendations. Required semantics are distinguished from implementation sketches. Affected authority: docs/specs/typescript-authoring.md, docs/specs/physical-authoring.md, docs/ARCHITECTURE.md, docs/API.md, docs/AUTHORING.md, docs/REVIEW.md and motion research; planner reconciles actual changes at closure. Inspect existing domain wire validation, authoring bundler/lowering, realization plan/motion/schedule, native solve and inspection, bridge/CLI/MCP, production metadata and plant capture before changing them. Coherent internal representation changes permitted; preserve maintained capability, not historical experimental syntax. No compatibility shim requirement. Base and artifact-first-runtime profiles apply, no registered extensions. Checked: repository commands and source; documented: prior native Windows 11/Bun/Blockbench 5.2.4 execution; assumed: same local environment remains available. Preflight tool availability and owned native launch; if unavailable report blocker for native work, continue pure work, no installation or mock substitution. Run affected pure tests, bun run typecheck, bun run build, targeted Biome and catalog check if affected, then bun run test:integration:blockbench articulation on the authorized local Windows host. Reuse unchanged evidence; no release qualification. No independent native execution by planner.
