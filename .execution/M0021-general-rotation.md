# Execution Obligation Ledger — M0021

**Milestone:** docs/milestones/M0021-general-rotation.md
**Updated:** 2026-12-22 — initial ready planning seed
**Product baseline:** 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74

The milestone is authoritative. Planning retains PRE/REV/DOC; executor owns AC. No implementation/tests executed by planner.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Owner decisions and source/change-impact investigation recorded. | done | Planner; research against main 25ede3bb; no native execution. |
| PRE-02 | Detailed public semantics, recommended algorithms, reference seeds and credible validation route prepared and reviewed. | done | Planner; seeds/M0021-rotation-design.md; Windows native route documented, current availability assumed/preflight. |
| AC-01 | General rigid component, candidate and region transforms and attachment/articulation frames; existing local geometry and motion semantics preserved. | pending |  |
| AC-02 | True transformed occupied bounds, conservative placement footprints, oriented spatial queries and deterministic fit/diagnostics. | pending |  |
| AC-03 | Local grid-aligned detail bindings, shared appearance and valid native realization under arbitrary transforms, with unchanged cell/storage and rendering semantics. | pending |  |
| AC-04 | Explicit whole-target production orientations, consistent evaluated color/depth/lighting, root/anchor samples, indexing and publication atomicity. | pending |  |
| AC-05 | Multi-object static-versus-animated reference fixtures, numerical and real-host validation, and compact visual review evidence. | pending |  |
| AC-06 | Coherent affected TypeScript source/bridge/CLI/MCP, preview/APNG and inspect integration; maintained assets/catalog and executable examples/tests updated. | pending |  |
| REV-01 | Planner technical review and owner visual review, focused correction if needed. | pending | Planner/owner; does not block technical handoff. |
| DOC-01 | Planner reconciles project prose and milestone/ledger, then closes only on authorization. | pending | Planner; executor supplies factual sync hints. |

## Progress and handoff

Begin with AC-01/02 pure transform and spatial resolution, then local detail and production integration; this is a suggested internal order, not approval gates. Keep all independent obligations moving. Record actual executor/environment and checks; if native host unavailable record exact blocker, continue pure work. No persistent host changes. On interruption preserve pending entries and next useful work. On technical handoff provide implementation revision, actual checks/results, review artifact paths, consequential choices and documentation sync hints. Do not mark planner-owned obligations done or close/merge; technical completion awaits review rather than falsely reporting blocked. Full milestone COMPLETE requires every effective obligation done. Retain the tracked ledger through correction and closure.
