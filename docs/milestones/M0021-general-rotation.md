# M0021 — General model orientation and sprite production

State: planning, not ready
Execution order: before M0020
Branch: planning/M0021-general-rotation
Baseline: main at branch creation; verify exact revision during detailed planning.

## Goal
Generalize rotation across physical and future visual assets while preserving voxel-local authoring and sprite-based output. See [research](../research/2026-12-22-general-rotation.md).

## Initial obligations
- PRE-01: Record owner direction and investigate affected source contracts.
- PRE-02: Resolve spatial/transform and production sampling design, seed references and verification, establish feasibility.
- AC-01: General component transforms and consistent region/attachment frames.
- AC-02: Correct spatial queries, bounds, footprints and placement semantics for rotated geometry.
- AC-03: Native realization, appearance and color/depth production correctness.
- AC-04: Configurable production orientation sampling and consumer metadata.
- AC-05: Reference models and numerical/native verification, CLI/MCP integration as required.
- REV-01: Planner technical and owner visual review.
- DOC-01: Planner documentation reconciliation and authorized closure.

Obligations provisional until source investigation. Preserve existing animation semantics, no runtime 3D engine, no particle implementation, no arbitrary quotas. Numerical-first verification and focused actual native tests. No implementation authorization.
