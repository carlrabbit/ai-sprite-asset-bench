# Execution Obligation Ledger — M0003

> Planner-seeded operational completeness inventory. The ready milestone is authoritative; this is not a validation matrix.

**Milestone:** docs/milestones/M0003-blockbench-realization.md
**Updated:** 2026-12-14 (implementation in progress: pure planning, adapter, eight host groups pass; docs, full run and reconciliation pending)

## Planned obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Deliver a loadable product plugin that compiles a caller-supplied DSL workspace in the editor and realizes selected asset/composition declarations through transport-independent operations with structured diagnostics, plus a minimal documented editor-side invocation; no MCP. | in progress | |
| AC-02 | Implement deterministic host-independent greedy merged cuboid decomposition of concrete voxel volumes, preserving exact occupied-cell/material identity and independent geometry boundaries. | in progress | |
| AC-03 | Realize the merged cuboids as actual native Generic Model elements with correct common physical scale, geometry origin, part transforms, opaque sRGB material appearance and usable native textures/UVs. | in progress | |
| AC-04 | Realize instance frames, rig hierarchy, pivots, bone/part rest transforms, canonical orientation, oriented anchors and stable source-to-native identity mappings; support multiple instances of one rig without shared mutable native objects. | in progress | |
| AC-05 | Realize native IK chain/controller setup with corresponding source, end target and pole, correct space conversion and rest/inactive behavior; establish native functionality in the actual host, not just stored UUIDs. | in progress | |
| AC-06 | Realize selected appearances and variants, retaining layer/sublayer identity, priority and exact native geometry membership independently of bone hierarchy; evaluate native Collections and use them when they preserve these outcomes. | in progress | |
| AC-07 | Realize standalone named static poses and static composition instance poses according to the agreed FK and IK semantics, preserving rest baseline and diagnosing incompatible, unsatisfied or unsupported host behavior; no clip sampling/playback. | in progress | |
| AC-08 | Realize a static multi-asset composition in one project with instance-local identities, authored placements and static initial anchor alignment; allow explicit rest/pose-only structural inspection of animated compositions without claiming evaluated motion. | in progress | |
| AC-09 | Provide an explicit generated-project lifecycle: separate Generic Model project per realization target, safe source-driven regeneration/replacement, and native .bbmodel save/reopen with usable textures and native hierarchy/rig/partition organization; preserve unrelated projects/files. | in progress | |
| AC-10 | Verify the actual loaded product plugin against installed Blockbench via the established CDP route, including the complete worked-example assets and composition, contrasting nontrivial transformations/materials/pose/IK and persistence, and cleanup/lifecycle without new host-test infrastructure. | superseded | A1 (2026-12-14): replaced by AC-10.1 and AC-10.2. |
| AC-10.1 | Verify the actual loaded product plugin against installed Blockbench via the established CDP route, including the complete worked-example assets and composition, contrasting nontrivial transformations/materials/pose/IK and persistence, and cleanup/lifecycle without new host-test infrastructure. | in progress | A1: retains original verification obligation. |
| AC-10.2 | Provide reusable authored DSL seeds and independent expected results, disposable isolated native test artifacts, and independently selectable real-host scenario groups sharing one owned editor startup per run where practical, with documented affected-tests-first commands and verification. | in progress | A1: concrete seeds, artifact and test-selection deliverable. |
| DOC-01 | Document the actual editor invocation, realization mapping, project ownership/save/reopen/regeneration behavior, limitations and real-host findings; reconcile build/dev/validation instructions and affected authority without claiming deferred motion or rendering functionality. | in progress | |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-14) | Refined AC-10 into AC-10.1 and AC-10.2; original AC-10 retained as superseded. No product scope changes. |

## Completion accounting

Keep every issued ID and its meaning. Update status as pending, in progress, done, blocked, reopened or superseded; only an authorized planning amendment may supersede or refine requirements (record replacement IDs and amendment label). Record progress/resume context when useful. Before COMPLETE reconcile effective IDs against the current milestone; every effective outcome must actually be done. Continue independent work when an obligation is blocked. Keep this tracked ledger accessible across implementation and review; correctness evidence belongs in focused checks and the milestone completion note, not a proof registry.
