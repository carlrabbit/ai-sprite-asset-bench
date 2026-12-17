# Milestone — Planner-led animated asset production

**ID:** M0018. **State:** review correction pending — impact-boundary verification. **Date:** 2026-12-17. **Baseline:** `c8deeb9e6303542bad14ca947e530d7d855082d0`. **Branch:** planning/M0018-library-consolidation.

## Goal
Produce convincing coordinated tipping gondola/falling product and cyclic humanoid running animations using existing physical assets and M0017 capabilities. This is the planner–implementer animation production assignment, not a library-selection assignment or framework extension.

## Planner preparation (before ready)
The planner selected 24 Luna and four Haiku sources, normalized semantic IDs and retained existing classification. See [inventory](seeds/M0018-candidate-inventory.md). Selection is final for this assignment; do not delegate comparative selection to the animation implementer. Preserve original production branches and baseline library. Catalog regeneration and executable integration checks may be performed by the equipped executor as a prerequisite; never hand-edit catalog. No merge to main until verification and owner authorization.

Use the [planner motion seeds](seeds/M0018-motion-design.md): selected gondola and capped bottle, existing worker rig, concrete motion trajectories, TS sketches and numerical checks. No second humanoid or jar.

## Scope and invariants
Use existing physical models, preserving appearance and configuration. Gondola and product independently animated in one composition; prefer rigid root motion and only necessary rig bindings. Author shelf-relative motion followed by independent fall, bounce and settling, with plausible ground contact and no breaking geometry. Running uses existing concrete M0017 walking humanoid and exact rig contract unchanged, with a new cyclic clip. No new physical designs, physics engine, retargeting, orientation IK, solver/renderer changes or vocabulary expansion. Record limitations for later planning rather than extend framework. Follow AGENTS.md, docs/prompts/model-planner-led.md, docs/MODELING.md, docs/REVIEW.md, docs/specs/typescript-authoring.md and M0017 reference seeds.

## Acceptance and verification
- PRE-01 (planner): finalize consolidated library selection and source provenance, metadata and dependencies.
- PRE-02 (planner): detailed motion designs and concrete TS seeds with numeric feasibility checks and exact source references.
- AC-01: regenerate catalog, resolve all 28 defaults, representative nondefault configurations and static checks; preserve baseline entries. Technical prerequisite, not comparative selection.
- AC-02: convincing nonlooping coordinated gondola and product animation; independent identities, correct localized appearance, plausible support departure, fall, bounce, settling and ground clearance.
- AC-03: convincing cyclic run on unchanged humanoid rig; distinct flight and stance phases, plausible joint motion and continuous loop.
- AC-04: executable numerical verification of actual native poses, pivot/ground contacts, trajectory continuity, IK residuals, stance slip and loop closure as applicable; thresholds supplied in planner seeds. Produce registered color/depth sprites and compact APNG review artifacts for both animations. Use existing helpers and one owned native host launch where feasible; no routine implementer visual analysis or broad unrelated suites. Verify cleanup.
- REV-01: planner reviews actual source and final APNGs, requests focused corrections until production quality accepted.
- DOC-01: planner reconciles project prose and closes milestone; implementer owns executable assets, generated metadata and factual ledger only.

## Feasibility and handoff
The executor used the existing Windows 11/Bun/Blockbench 5.2.4 route. Planner preparation and executable validation were delivered; the planner did not independently rerun native checks. No persistent host changes or merge authorization.

## Accepted outcome

PRE-01/02, AC-01–03 and qualitative acceptance remain accepted after focused C01–C04 corrections. AC-04 is reopened solely for impact-boundary verification: use the actual production impact time (0.9644103618 s), not the stale 0.98 s constant, and verify native transform continuity around that boundary. Keep the accepted animation unchanged unless the check demonstrates a defect. Reconcile evidence before final closure. The owner accepted initial APNGs; the corrected incident was technically reviewed without independent replay. See [final evidence](../research/references/M0018-animation-review/) and [ledger](../../.execution/M0018-library-consolidation.md). No framework changes. Remaining limitations: sampled rather than continuous collision verification, geometric shoe-roll characterization rather than complete no-slip analysis. Retargeting and orientation-aware IK remain future work. Documentation reconciled to current evidence; final closure and merge remain pending.
