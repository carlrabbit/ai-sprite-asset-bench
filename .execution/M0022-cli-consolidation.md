# Execution Obligation Ledger — M0022

**Milestone:** docs/milestones/M0022-cli-consolidation.md  
**Updated:** 2026-12-22 — planner seed and readiness correction  
**Product baseline:** 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74

The milestone and seed are authoritative. No implementation/tests executed by planner.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Owner intent and change-impact investigation incl. M0021 recorded. | done | Planner; main and PR #27 source/contract inspected. |
| PRE-02 | Detailed CLI/lifecycle/verification design and credible authorized route prepared and self-reviewed. | done | Planner; seeds/M0022-cli-design.md; local host availability routine preflight. |
| AC-01 | MCP removed; bridge, relevant source and host tests preserved. | pending | |
| AC-02 | Product-owned isolated host management shared with real-host tests. | pending | |
| AC-03 | Direct source-to-package. | pending | |
| AC-07 | Direct static PNG preview. | pending | |
| AC-08 | Direct animated APNG preview. | pending | |
| AC-09 | Existing pure/key commands preserved. | pending | |
| AC-10 | Command-specific help and authoritative CLI reference topics. | pending | |
| AC-04 | Single-host ordered batch with structured failure/retained success. | pending | |
| AC-05 | Discriminating infrastructure and real-native equivalence, reuse, isolation and cleanup evidence. | pending | |
| AC-06 | Accepted M0021 integration and focused revalidation. | pending | Dependent on owner acceptance/merge of PR #27; independent work may proceed. |
| REV-01 | Planner technical review and owner authorization for closure/merge. | pending | Planner/owner. |
| DOC-01 | Planner project prose reconciliation and closure. | pending | Planner; implementer supplies factual sync hints. |

## Progress and handoff

Suggested order: transport relocation and MCP removal (migrate useful tests), shared host infrastructure, direct CLI source execution, ordered batch, focused real/infrastructure checks, M0021 reconciliation. Independent work may proceed without M0021 merge. Use separate checkout/worktree and keep other PRs unchanged. Maintain actual statuses and useful resume information, report material deviations/limitations and actual verification. At technical handoff list exact revision, actual executor/environment, affected tests/results/timings, artifact paths, observed startup/cleanup evidence and prose sync hints; if M0021 not accepted/merged, AC-06 remains pending (do not claim integrated completion). No merge or closure authorization.
