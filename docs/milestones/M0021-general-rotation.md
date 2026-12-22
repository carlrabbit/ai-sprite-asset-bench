# M0021 — General model orientation and sprite production

State: planning, not ready
Execution order: before M0020
Branch: planning/M0021-general-rotation
Baseline investigated: main `25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74`; confirm before implementation.

## Goal
Generalize rotation across physical and future visual assets while preserving voxel-local authoring and sprite-based output. See [research](../research/2026-12-22-general-rotation.md).

## Initial obligations
- PRE-01: Record owner direction and investigate affected source contracts.
- PRE-02: Resolve spatial/transform and production sampling design, seed references and verification, establish feasibility.
- AC-01: General component transforms and consistent region/attachment frames.
- AC-02: Correct spatial queries, bounds, footprints and placement semantics for rotated geometry.
- AC-03: Native realization, appearance and color/depth production correctness.
- AC-04: Configurable production orientation sampling and consumer metadata.
- AC-05: Reference models and numerical/native verification, including multiple independently transformed objects authored statically versus animated to matching evaluated transforms (shared local detailing, geometry, registration, color/depth and anchor equivalence); CLI/MCP integration as required. See the research fixture seed.
- REV-01: Planner technical and owner visual review.
- DOC-01: Planner documentation reconciliation and authorized closure.

Owner decision: no backwards compatibility requirement; evolve affected active contracts coherently, update maintained sources/tests, do not introduce legacy adapters or migrate historical experiment evidence.

Owner decision: detailing stays grid-aligned relative to its owning component/assembly and target faces, not to the global asset frame. Resolve and bind before subsequent rigid transforms; shared aligned surfaces remain supported. Exclude arbitrary-angle relative surface mapping and dynamic redistribution after movement. Preserve existing lighting without expanding it.

Initial source investigation recorded in research; obligations remain provisional until detailed design and fixture planning. Preserve existing animation semantics, no runtime 3D engine, no particle implementation, no arbitrary quotas. Numerical-first verification and focused actual native tests. No implementation authorization.
