# Milestone — Planner-led animated asset production

**ID:** M0018. **State:** draft — planner consolidation and motion design pending. **Date:** 2026-12-17. **Baseline:** `c8deeb9e6303542bad14ca947e530d7d855082d0`. **Branch:** planning/M0018-library-consolidation.

## Goal
Produce convincing coordinated tipping gondola/falling product and cyclic humanoid running animations using existing physical assets and M0017 capabilities. This is the planner–implementer animation production assignment, not a library-selection assignment or framework extension.

## Planner preparation (before ready)
The planner owns final comparison and consolidation of the 28 M0016 reusable types, canonical IDs, classification, dependency review and selection provenance. The staged Luna candidates are provisional; see [inventory](seeds/M0018-candidate-inventory.md). Compare Haiku equivalents and retain one suitable design per type. Do not delegate selection to the animation implementer. Preserve original production branches and baseline library. Catalog regeneration and executable integration checks may be performed by the equipped executor as a prerequisite; never hand-edit catalog. No merge to main until verification and owner authorization.

The planner must prepare concrete source-reviewed motion seeds, including actual selected model dimensions, pivots, shelf support and product bounds, ground-contact trajectory and timing, and existing M0017 humanoid rig contract, joint positions, running phase trajectories, IK reachability and loop design. Study running reference motion; specify contact, compression, propulsion, flight and recovery, arm swing, torso/pelvis motion and foot pitch. No second humanoid. Use existing bottle or can if no jar exists; record final selection. Do not mark ready until these decisions and seeds are complete.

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
Existing Windows 11/Bun/Blockbench setup and M0017 native evidence establish a documented route; current availability assumed, verify at handoff. Planner cannot execute local native checks. Owner-selected executor (Luna or Haiku) recorded at handoff. No persistent host changes or merge authorization. Draft until planner prerequisites and detailed verification design complete.
