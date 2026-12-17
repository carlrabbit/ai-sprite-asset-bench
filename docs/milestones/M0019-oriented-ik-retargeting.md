# Milestone — Orientation-aware IK and compatible-rig retargeting

**ID:** M0019
**State:** draft
**Type:** feature
**Date:** 2026-12-17
**Provisional baseline:** 7d84c1715609b05e11fe03ce01a0541b653af2f9 (M0018 PR #23, not yet merged).
**Branch:** planning/M0019-oriented-ik-retargeting

## Implementation responsibility
Own the complete delivery independently once ready. Use the planner's design context, investigate and adapt technical recommendations within product constraints, record consequential deviations and evidence, and escalate only genuine product decisions or permission blockers. No live planner dependency.

## Goal and target capability
Extend the existing native FABRIK motion path with optional full-transform targets and explicit retargeting between compatible rigs. Deliver convincing reference animations, not an executor comparison. Preserve the existing source-authoritative timing, native FK/IK, renderer and registered sprite pipeline.

## Architecture and invariants
Native Blockbench FABRIK remains the solver. First establish terminal orientation correction feasibility; no custom solver or independent library integration. Existing solve.ts resolves targets at execution time using actual world frames and native displayIK; realize/motion.ts is pure absolute-time evaluation; scheduling rejects overlapping writes and dependency cycles. Extend these boundaries rather than bypassing them. See [design seed](seeds/M0019-motion-design.md).
Exact rig contracts remain the default compatibility rule. Proposed explicit mappings between compatible contracts, never implicit name matching. Proportion adaptation must distinguish relative anatomical motion from absolute external targets. Different joint structures are limited to explicitly mapped semantically equivalent joints/chains; no arbitrary anatomy transfer. Detailed mapping contract remains a planner decision before ready.
Preserve existing position-only reach/follow/plant, source-qualified identity, local/asset/composition spaces, events, time boundaries, rest bindings, appearance, partitions, native ownership, CLI/MCP parity and random-access determinism. Orientation correction is a scheduled write, not an untracked postprocessing pass. No promise of anatomical feasibility or coupled whole-body solving.

## Scope and exclusions
In scope: optional oriented reach and moving oriented-anchor follow, terminal correction, compatible-rig retargeting, executable reference assets and review evidence.
Excluded: custom IK, external IK libraries, Blockbench replacement, cross-anatomical retargeting (permanently out of scope), full-body coupled solving, joint-limit solving, collision engine, executor comparison, unrelated framework work.

## Acceptance and material obligations
- AC-01: Demonstrate native FABRIK plus terminal correction on a nonzero offset grip anchor and rotated parent/instance; measure actual position and orientation. If infeasible, report evidence and stop the affected capability rather than substitute a solver.
- AC-02: Author optional oriented reach and moving oriented-anchor follow, with explicit target frames and grip offsets; preserve position-only behavior.
- AC-03: Integrate orientation writes/read dependencies, deterministic reset, conflict/cycle detection and honest unsatisfied residual diagnostics across direct and MCP routes.
- AC-04: Explicit compatible-rig retargeting for different proportions and bounded structural mapping; preserve timing/events and external target intent; reject incompatible or incomplete mappings. Final semantics to be settled before ready.
- AC-05: Reference stationary grip, oriented cupboard opening, two-handed shipping-case carrying, and existing run/walk retargeted to differently proportioned and structurally compatible humanoids. Planner supplies concrete reference rig/motion seeds before ready.
- AC-06: Focused executable verification of native transforms, residuals, invariant segment lengths, random-access evaluation, seam and contact; registered color/depth publication and compact APNG/contact-sheet evidence.
- REV-01: Planner reviews source and qualitative reference results with owner input; focused corrections until accepted.
- DOC-01: Planner reconciles authority, authoring guidance and ledger, then closes on authorization.

## Execution obligation ledger
[Ledger](../../.execution/M0019-oriented-ik-retargeting.md). All obligations seeded pending.

## Validation
Use actual native samples, not target declarations. Contrast position-only and oriented goals, rotated parent and nonzero grip offset, reachable/unreachable targets, downstream anchors, conflict/cycle cases and shuffled time requests. Compare source/target motion intent, external contact and loop continuity; reject invalid mappings. Use existing M0017/M0018 numerical evidence and focused native articulation group; one owned host launch where feasible. No routine implementer visual analysis. See seed for proposed thresholds and discriminators.
Feasibility: repository source inspected; Windows 11/Bun/Blockbench 5.2.4 route documented by prior milestones, not independently executed here. Owner-selected Luna or Haiku executor not yet recorded. No persistent setup changes authorized. Draft until M0018 baseline accepted, retarget contract resolved and concrete seeds reviewed. No release qualification in scope.

## Documentation and completion
Follow AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md and existing specs. Planner owns prose; implementer owns executable assets/tests/generated metadata and factual ledger. No merge authorization. Record actual deviations and limitations at closure.
