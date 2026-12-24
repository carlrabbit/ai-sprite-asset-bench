# Milestone — Modular model continuity and continuous detailing

**ID:** M0025
**State:** done (2026-12-24)
**Type:** feature
**Date:** 2026-12-23
**Source baseline:** main e8dcb1d333ae7dd101281c140094f790b6422aff
**Branch:** planning/M0025-modular-continuity

## Active amendment
[A1 — realistic modular terrain production](M0025-A1-terrain-production.md) is accepted and extends this contract; its focused verification supersedes repeating the initial full native suite.

## Implementation responsibility
Own technical delivery independently. Use the condensed design and verification seed; adapt recommendations with evidence, preserve observable outcomes and explain consequential deviations. Continue independent work through blockers; ask owner only for genuine missing information, authorization or product decisions. No live planner dependency or ordinary implementer guide loading.

## Goal
Enable independently authored and produced modular wall, terrain and paving models to share continuous appearance through explicit pattern coordinates, while retaining existing author-owned geometry, local detailing and native sprite production. No terrain-specific architecture.

## Architecture and invariants
Read [design seed](seeds/M0025-continuity-design.md) A–E; its observable contracts and fixtures are required, internal algorithms adaptable. [Research](../research/2026-12-23-modular-continuity.md) records decisions and source evidence.
- Reuse planar U/V grids, existing brick/checker and coordinate hash variation. Standardize explicit signed metric sampling offsets and phase semantics for applicable operations; exact subdivision invariance on compatible lattices. Finite local allocation, no neighbor dependency, no runtime resampling. Periodic phases support finite reusable variants; nonperiodic variation may need distinct productions.
- Authors choose pattern coordinates, including noncoplanar surfaces. Preserve M0021 local grid-aligned region/target bindings, ordered appearance and geometry-bound transforms; no general arbitrary-angle mapping or 3D modifier architecture.
- Geometry continuity author-owned. Reuse actual occupied geometry, attachment frames, exposed regions and M0024 spatial facts; verify existing alignment on reference models. Add only demonstrated missing support within existing contracts, no generalized boundary comparison or automatic geometry modification.
- Preserve current native renderer, CLI-owned host/private file transport, color/depth registration, partition and spatial/identity outputs, particles, isolation and failure guarantees. No compatibility shims; coherent schema changes and maintained source migration allowed. No unrelated refactoring or arbitrary quotas.

## Scope and exclusions
In: continuous brick, paving/checker and seeded terrain variation; reusable parameter/discovery contracts, numerical and native modular references, demonstrated integration fixes. Out: every modifier conversion, 3D modifiers, mixed-resolution exact continuity, runtime terrain/material generation, world generation, automatic stitching/transition art, generic elevation exports, dedicated terrain format or comprehensive semantic library, runtime compositor, persistent host changes.

## Acceptance and obligations
- PRE-01: Owner decisions and affected source investigation recorded (planner).
- PRE-02: Design seed, verification route and readiness review prepared (planner).
- AC-01: Consistent explicit metric continuity parameter semantics, validation and discoverable registered configuration; existing local effects remain usable.
- AC-02: Brick and paving periodic algorithms and coordinate-deterministic terrain variation satisfy exact subdivision invariance, negative offsets, nonperiod splits, clipping, order and phase/seed controls per seed A–C.
- AC-03: Independently authored wall/corner, flat/inclined terrain and paving references demonstrate existing geometric alignment and correct local sampling; no new spatial abstraction unless demonstrated necessary within scope.
- AC-04: Actual independently produced registered color/depth sprites and combined reference comparisons, boundary discrepancy analysis and transformed detached segment retaining appearance per seed D.
- AC-05: Focused pure and native regression evidence, maintained executable sources/catalog, concise visual artifacts and factual handoff per seed E; preserve current CLI/production/spatial/particle behavior.
- REV-01: Planner technical and owner visual review.
- DOC-01: Planner synchronizes affected project prose and closes/merges only on authorization.

## Ledger
[Tracked execution ledger](../../.execution/M0025-modular-continuity.md). Executor owns AC, planner owns PRE/REV/DOC. Record factual evidence, blockers and consequential deviations; no one-test-per-obligation proof matrix.

## Validation and feasibility
Checked source: effects.ts, rng.ts, author/physical.ts, authoring/model.ts, author/operations.ts, existing appearance tests, package scripts, named native groups and M0024 publication contract. Existing brick/checker already implement origin-aware sampling; variation uses local feature hash, so extension is reversible pure algorithm/config work. Native geometry and registration path already established; no new host capability required. Documented accepted M0021/M0023/M0024 native production and Windows setup. Assumed owner-selected Codex Luna or Claude Haiku, existing local Windows 11 interactive desktop, Bun, repository write/shell access, Blockbench 5.2.4, PowerShell and loopback CDP. Routine preflight verifies actual versions/access; authorized repo-local dependency restore and disposable test profile/output only. If host unavailable, record blocker and continue pure work; no mock substitution or persistent changes.

During development use affected Bun tests, typecheck and targeted lint. At completion run bun run check:static once, and one owned native run covering continuity scenario plus appearance, authoring, production, rotation, spatial and particles (widen only for actual shared changes); affected infrastructure tests if CLI/transport changed. Use seed's independent scalar oracles, negative controls and decoded native artifacts; do not infer correctness from visual similarity alone. Record timings and actual outcomes, no arbitrary aggregate budget. No planner native execution. Release defers broad platform/version and large-library stress qualification, not required native checks.

## Authority and documentation
AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md, physical-authoring and typescript-authoring specs, sprite-production spec, M0021 and M0024 accepted contracts. Pinned guide 1.3.0 base and artifact-first-runtime, no registered planning extensions. Planner owns affected explanatory prose (specs, AUTHORING/API/ARCHITECTURE/MODELING/REVIEW, index as appropriate); executor owns code, tests, executable examples, machine-readable metadata and generated references plus sync hints. No guide edits.

## Closure (2026-12-24)

All AC and A1 obligations accepted; owner approved visuals, planner reviewed source and recorded evidence. 639 unit tests and final terrain 1,770 assertions passed; prior continuity evidence retained. Fractional raster translation finding recorded in research. Documentation synchronized; no further product changes. Planner did not rerun native tests.
