# M0020 execution ledger

State: ready; owner authorized independent implementation now on M0021. PRE-03 is a later integration dependency, not a start gate.
Baseline: 6103d520169783c6e9f14bbb0537bb42f5fd5f67 (main after accepted M0021, PR #27); advance after accepted M0022 (PR #28).

| ID | Owner | State |
|---|---|---|
| PRE-01 | Planner | done — owner research and source investigation |
| PRE-02 | Planner | done — detailed design and reference/validation seeds reviewed against M0021 and inspected M0022 target; amended after review with variant identity, timing endpoints and native API/metadata examples |
| PRE-03 | Planner | pending — integrate accepted M0022, verify final CLI/host/bridge/source/test entrypoints and baseline; final integration reconciliation (not start gate) |
| AC-01 | Implementer | pending — static particle visual authoring, declaration validation, discovery |
| AC-02 | Implementer | pending — static RGBA resources and effect publication |
| AC-03 | Implementer | pending — emitter/effect metadata, distributions, lifetime curves |
| AC-04 | Implementer | pending — deterministic absolute-time evaluation, animated emitter and attachment |
| AC-05 | Implementer | pending — CLI/transport integration, preview and publication entrypoints; native APIs now, managed CLI/transport after PRE-03 |
| AC-06 | Implementer | pending — reference effects and numerical/visual evidence |
| AC-07 | Implementer | pending — correct particle compositing/scene preview, registration and opaque invariants |
| REV-01 | Planner / owner | pending — technical review and visual acceptance |
| DOC-01 | Planner | pending — prose reconciliation and closure |

No implementation or tests executed by planner. PRE-03 is not an implementer obligation. M0022's accepted merge is required before final managed CLI integration and completion, not before independent work. Retain all acceptance obligations and both seeds.
