# Milestone — Consolidate M0016 reusable physical assets

**ID:** M0018. **State:** ready (preconsolidated candidates, executable validation pending). **Date:** 2026-12-17. **Baseline:** `c8deeb9e6303542bad14ca947e530d7d855082d0` (M0017 accepted). **Branch:** planning/M0018-library-consolidation. **Executor:** owner-selected baseline Codex Luna or Claude Haiku, existing Windows 11/Bun/Blockbench environment; actual model recorded in ledger.

## Goal and target

Deliver the agreed 28 independently reusable model types from the two accepted M0016 FRESH productions in the maintained library, ready for subsequent animation and ordinary modeling. This is consolidation, not a new modeling experiment. The planner pre-copied the Luna candidate source/manifest pairs; see [inventory](seeds/M0018-candidate-inventory.md) for all types and comparison paths. Preserve existing library and historical production branches.

## Architecture, decisions and invariants

Use library/README.md, docs/API.md, docs/PHYSICAL-AUTHORING.md, docs/specs/physical-authoring.md, docs/MODELING.md, docs/REVIEW.md and docs/PROJECT-GUIDANCE.md. Keep authoritative local TS and manifests, existing canonical vocabulary, intrinsic geometry, localized effects, material/configuration semantics, truthful support/placement regions, partitions and intentional dependency closure. Prefer hierarchical semantic IDs consistent with baseline; check references and collisions before renaming imported IDs. No compatibility alias for unmerged candidate IDs required; do not rename baseline IDs. Keep folder names local and descriptive. Do not hand-edit generated catalog. Historical source branches are evidence, not runtime dependencies.

Compare paired Luna/Haiku source and existing accepted previews where useful; favor the design with better intrinsic fidelity, useful parameters, accurate interfaces and portability. The planner's initial choice is Luna for all 28, especially gondola; substitutions require factual rationale, not permission for new designs. For unique models keep staged implementation. Preserve source unchanged except necessary integration, metadata and narrowly justified defects. No forced parameterization or aesthetic redesign. Record exact source revision and final ID for each selection. If material artistic ambiguity remains, present both candidates to planner for review rather than silently redesigning.

## Scope and exclusions

All 28 inventory types, one accepted model per type. Existing drink can retained unchanged. No FRESH shell, branding, stock schedules, profiles, duplicate models, new jar, animation authoring, framework/solver/renderer changes, vocabulary expansion, new host tooling or persistent environment changes. No merge authorization. Later animation production uses selected gondola and bottle/can plus existing M0017 humanoid; retargeting/orientation IK are later work.

## Acceptance and verification

- AC-01: Complete comparative selection and provenance inventory for all 28; source and manifest retained or justified substitution; no unrelated assets imported.
- AC-02: Portable independent source/manifest pairs, canonical noncolliding semantic IDs and classification, actual intentional dependency closure; no production-local imports or unresolved references. Preserve baseline assets.
- AC-03: Regenerate catalog via `bun run asset -- catalog generate`; catalog check and static checks pass. Catalog exposes all 28 selected models, defaults, meaningful configuration and actual derived metadata. Resolve each default via existing CLI/library catalog path; verify nondefault configurations for representative adjustable models, especially gondola width endpoints, shelf support dimensions and bottle appearance. Inspect actual region frames and support fit, not just green compilation. Use existing pure commands, avoid repeated full suites.
- AC-04: Native realization/preview of representative selected models using existing owned-host recipe, one launch if feasible: gondola, bottle, cooler and any substituted or materially modified candidate where prior visual evidence no longer applies. Verify actual geometry, color/depth registration and localized effects; compact review sheets at useful scale for planner. Reuse valid historical evidence for unchanged models, no routine implementer visual inspection or 28 separate host launches. Release keys and verify cleanup. No broad framework integration rerun absent affected framework code.
- REV-01: Planner reviews selection, actual sources, catalog, representative artifacts and reported evidence; owner input if needed. DOC-01: Planner reconciles explanatory library guidance if needed and closes milestone. Implementer owns code, manifests, generated catalog and factual ledger, not project prose.

## Feasibility and handoff

Checked repository source/catalog inventories and copied exact candidate blobs; historical M0016 and M0017 demonstrate native route on Windows 11, Bun and Blockbench 5.2.4. Current environment availability assumed from existing local setup; verify initial checkout, tools and owned-host permissions, no installations without owner approval. Planner cannot execute local Bun/Blockbench; catalog intentionally remains baseline until implementer regenerates it. Existing source selection auto-initializes provenance; standalone TS checks preload ai-sprite-asset-bench/author/register. Use docs/seeds/owned-native-production.md and integration/host.ts. If native route fails, record exact evidence and continue pure work; report genuine blocker for native acceptance. No arbitrary quotas. Read AGENTS.md and ledger; continue independently, commit/push branch, do not merge. Planner review and closure follow.
