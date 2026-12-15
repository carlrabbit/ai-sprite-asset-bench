# Execution Obligation Ledger — M0008

> Planner-seeded completeness inventory. The ready milestone is authoritative; this is not a proof matrix.

**Milestone:** docs/milestones/M0008-physical-asset-authoring.md
**Updated:** 2026-12-15 (A1 planning refinement)

## Planned obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Metric physical authoring and recursive component resolution: 100/10/1 cm local grids, independent placement increments, exact static frame composition, occupied extents and modeler-authored envelopes, placement volumes, support/surface/exclusion regions and attachment frames. | done | Done. `src/authoring/{spatial,model}.ts`: metric frames, 100/10/1 grids chosen per component, quarter-turn composition, envelope check, regions, attach; unit tests + calibration host fixture. |
| AC-02 | Source-driven integration into the existing DSL semantic model and native realization/production: independently resolved geometry, stable component identities and explicitly authored partition membership; existing DSL, rig, motion, composition and M0006 contracts remain usable. | done | Done. Resolved model lowers to a generated DSL doc through the real compiler/plan; plan-equivalence test; explicit partitions → layers; existing DSL/rig/motion/production untouched (authoring + production + preview groups green). |
| AC-03 | In-house reusable contracts and invocation: fixed, parametric and assembled physical models, construction/placement/detailing/selection operations and material/palette resources; stable IDs, typed parameters and descriptive properties, explicit local design intent, recursive dependencies and deterministic variant resolution. | done | Done. 32 manifests/records (constructions, placement, selection, detailing, materials, palette, fixed/parametric/assembly models); typed params, `$param` substitution, variants, recursion + cycle diagnostics. |
| AC-04 | Promote the agreed initial vocabulary, deliver authoritative per-reusable manifests, deterministic version-controlled generated JSONL catalog, stale-index check and scoped formatting; selective category/material/facet/property discovery and separate technical compatibility/preference matching. | done | Done. Vocabulary promoted to `library/vocabulary`; per-reusable manifests; generated `library/catalog.jsonl` with `catalog generate|check|format` (check in `check:static`); discover/compatible CLI. |
| AC-05 | Shared spatial operations: local-frame transforms, attachment/support alignment, bounded fit, placement increments, insets, logical subdivision and explicit reservations; compact physical/selected projected inspection. | done | Done. Shared spatial kernel (transforms, attach/support alignment, fit, increments, insets, subdivision, reservations) and compact `resolve --detail` inspection. |
| AC-06 | Reusable physical constructions: slab/rectangular solid, wall with openings and related regions, frame, shelving with bounded compartments and supporting faces, rectangular enclosure; deterministic geometry and metadata from one set of parameters. | done | Done. slab, wall (openings, front/back regions), frame, shelving (compartments/support faces), enclosure in `ops/construct.ts`. |
| AC-07 | Reusable placement and selection: linear/grid/boundary/supported population/seeded distribution, uniform/weighted/grouped selection, independent instances, fit and exclusions, deterministic results and useful partial/unplaced reporting. | done | Done. linear/grid/boundary/supported/seeded placement and uniform/weighted/grouped selection with partial/unplaced reporting; deterministic. |
| AC-08 | Planar discrete metric appearance-cell representation: explicit target ownership, ordered effects, deterministic preparation, sparse/logical patterns and sampling without changing occupancy, coverage, silhouette or depth. | done | Done. Planar metric cell grids, ordered effects, RGBA patches (alpha 0 = inherit), no occupancy/depth change (calibration per-pixel alpha/depth equality). |
| AC-09 | Reusable appearance operations: periodic patterns, deterministic material variation, localized wear, branching cracks and textual glyph/symbol patterns, usable through the same authoring contracts. | done | Done. pattern (fill/checker/stripes/brick/rows), variation, wear, crack (branching), text; oracle tests incl. 21-cell crack and 11x7 'A0'. |
| AC-10 | Selected M0007 B integration: prepared generated textures for shared offscreen preview/production color path and opaque generated native face textures/UVs for ordinary editor inspection and self-contained save/reopen; correct visibility, transforms, lighting, resource lifecycle and unchanged geometry/depth/partition semantics. | done | Done. Opaque generated native textures + exact UVs (verified on real mesh/saved .bbmodel/reopen) and pre-lighting data-texture path shared by preview and produce; lifecycle/disposal scenarios. |
| AC-11 | Usable non-MCP authoring path: concise repository and CLI/code discovery, describe, compatibility, resolve/inspect, native realization, preview and publication, without per-asset runner, screenshots or GUI automation; worked miniature shop component assembly exercises the end-to-end capability. | done | Done. `bun run asset` (pure + bridge commands) exercised as a real subprocess; miniature shop worked example; no MCP/screenshots/GUI. |
| DOC-01 | Update operative contracts and practical authoring/engineering references, concise worked examples, generated catalog and command help, and completion record with limitations, decisions and focused verification results. | done | Done. docs/PHYSICAL-AUTHORING.md, library READMEs, ARCHITECTURE/ENGINEERING/MCP/SPECS/MILESTONES/spec updates, completion note. |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-15) | Readiness refinement: concrete lowering/transport, algorithms, native and command verification, resource lifetime and execution route. No obligation added, removed, renumbered or superseded; all 12 remain pending. |

## Implementation progress / resume context

Implementation complete (2026-12-15). All 12 obligations done; see the milestone completion note for deviations, verification and limits.

## Completion accounting

All 12 effective IDs must correspond to the current milestone and be done before COMPLETE; preserve IDs and truthfully report actual blockers, interruptions or reopened work. Amend only through planning if obligations change. Focused verification is separate from accounting. Maintain this tracked file across handoffs.
