# Execution Obligation Ledger — M0003

> Planner-seeded operational completeness inventory. The ready milestone is authoritative; this is not a validation matrix.

**Milestone:** docs/milestones/M0003-blockbench-realization.md
**Updated:** 2026-12-14 (A3 review corrections; five obligations reopened)

## Planned obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Deliver a loadable product plugin that compiles a caller-supplied DSL workspace in the editor and realizes selected asset/composition declarations through transport-independent operations with structured diagnostics, plus a minimal documented editor-side invocation; no MCP. | reopened | A3/F7: truthful final realization/activation result. Prior evidence: A2.1: verified project context, serialized operations; lifecycle group. |
| AC-02 | Implement deterministic host-independent greedy merged cuboid decomposition of concrete voxel volumes, preserving exact occupied-cell/material identity and independent geometry boundaries. | done | Greedy decomposition, 5 unit tests; worked example 22 cuboids. |
| AC-03 | Realize the merged cuboids as actual native Generic Model elements with correct common physical scale, geometry origin, part transforms, opaque sRGB material appearance and usable native textures/UVs. | done | geometry group: scale, origins, textures, UVs verified natively. |
| AC-04 | Realize instance frames, rig hierarchy, pivots, bone/part rest transforms, canonical orientation, oriented anchors and stable source-to-native identity mappings; support multiple instances of one rig without shared mutable native objects. | done | rig group: frames, pivots, anchors, names, multi-instance. |
| AC-05 | Realize native IK chain/controller setup with corresponding source, end target and pole, correct space conversion and rest/inactive behavior; establish native functionality in the actual host, not just stored UUIDs. | done | pose group: native IK functional proof, tolerance 5.6e-5. |
| AC-06 | Realize selected appearances and variants, retaining layer/sublayer identity, priority and exact native geometry membership independently of bone hierarchy; evaluate native Collections and use them when they preserve these outcomes. | done | appearance group: collections with exact membership. |
| AC-07 | Realize standalone named static poses and static composition instance poses according to the agreed FK and IK semantics, preserving rest baseline and diagnosing incompatible, unsatisfied or unsupported host behavior; no clip sampling/playback. | done | A2.1-2: pose on nonselected project; evaluated IK anchors drive alignment; pose, lifecycle, composition groups. |
| AC-08 | Realize a static multi-asset composition in one project with instance-local identities, authored placements and static initial anchor alignment; allow explicit rest/pose-only structural inspection of animated compositions without claiming evaluated motion. | reopened | A3/F6: final evaluated alignment convergence and residual. Prior evidence: A2.2: re-placement from evaluated anchors (tool at posed hand, converse, composition-space, coupled diagnosed); composition group. |
| AC-09 | Provide an explicit generated-project lifecycle: separate Generic Model project per realization target, safe source-driven regeneration/replacement, and native .bbmodel save/reopen with usable textures and native hierarchy/rig/partition organization; preserve unrelated projects/files. | reopened | A3/F5,F7: preserve saved state on failed close and reconcile live project ownership. Prior evidence: A2.1,3,4: awaited verified closure, truthful open/save, explicit embedding; lifecycle and persistence groups. |
| AC-10 | Verify the actual loaded product plugin against installed Blockbench via the established CDP route, including the complete worked-example assets and composition, contrasting nontrivial transformations/materials/pose/IK and persistence, and cleanup/lifecycle without new host-test infrastructure. | superseded | A1 (2026-12-14): replaced by AC-10.1 and AC-10.2. |
| AC-10.1 | Verify the actual loaded product plugin against installed Blockbench via the established CDP route, including the complete worked-example assets and composition, contrasting nontrivial transformations/materials/pose/IK and persistence, and cleanup/lifecycle without new host-test infrastructure. | reopened | A3: focused lifecycle/composition regressions and completion verification. Prior evidence: A2: focused groups plus full run (1 launch, 596 expectations, about 20.5 s). |
| AC-10.2 | Provide reusable authored DSL seeds and independent expected results, disposable isolated native test artifacts, and independently selectable real-host scenario groups sharing one owned editor startup per run where practical, with documented affected-tests-first commands and verification. | done | Seeds reused, artifacts in .tmp, 8 selectable groups, one launch; documented. |
| DOC-01 | Document the actual editor invocation, realization mapping, project ownership/save/reopen/regeneration behavior, limitations and real-host findings; reconcile build/dev/validation instructions and affected authority without claiming deferred motion or rendering functionality. | reopened | A3: reconcile affected guarantees and completion note. Prior evidence: A2.5: README, ARCHITECTURE, ENGINEERING, completion notes. |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-14) | Refined AC-10 into AC-10.1 and AC-10.2; original AC-10 retained as superseded. No product scope changes. |
| A2 (2026-12-14) | Reopened AC-01, AC-07, AC-08, AC-09, AC-10.1 and DOC-01 for F1–F4 and documentation corrections; all original effective IDs and A1 remain unchanged. Review of `3c0908046760445b659ef2dc9b2ba4b0c19acc70`. |
| A3 (2026-12-14) | Reopened AC-01, AC-08, AC-09, AC-10.1 and DOC-01 for localized F5–F7 corrections. Original effective IDs and A1/A2 preserved. Review of `a4092399867c5ee5b1e1603684e478c7947b4d18`. |

## Completion accounting

Keep every issued ID and its meaning. Update status as pending, in progress, done, blocked, reopened or superseded; only an authorized planning amendment may supersede or refine requirements (record replacement IDs and amendment label). Record progress/resume context when useful. Before COMPLETE reconcile effective IDs against the current milestone; every effective outcome must actually be done. Continue independent work when an obligation is blocked. Keep this tracked ledger accessible across implementation and review; correctness evidence belongs in focused checks and the milestone completion note, not a proof registry.
