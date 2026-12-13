# Execution Obligation Ledger — <Milestone ID>

> Planner-seeded operational completeness inventory for a substantive milestone. The ready milestone is authoritative. Not an evidence registry or validation matrix. For a genuinely trivial indivisible task, the planner may explicitly omit this file.

**Milestone:** <repository-relative milestone path>
**Updated:** <date/commit or session>

## Planned obligations

| ID | Material outcome (same meaning as milestone) | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | <First independently deliverable requirement> | pending | |
| AC-02 | <Second independently deliverable requirement> | pending | |
| DOC-01 | <Required documentation or migration deliverable, if any> | pending | |

Planning seeds **all** material obligations before `ready`; IDs correspond to the milestone and cannot be compressed, deleted, or renumbered by implementation. Omit example rows that do not apply; do not invent rows for individual tests.

Status values:

- `pending`, `in progress`, `done`, `blocked` — normal execution states.
- `reopened` — a `done` entry turned out not to be met (for example a later regression or a review finding); work on it again. The implementer sets this; no amendment is needed.
- `superseded` — a planning amendment replaced this entry; the result column names the replacing ID(s) and the amendment label.

Planning seeds the intended outcomes; implementation accounts for them truthfully. Several obligations may be satisfied by the same solution. Record evidence of redundancy or incorrect formulation instead of silently dropping an outcome. Internal tasks and decomposition may evolve freely.

## Amendments (only when a planning amendment changes obligations)

Only a planning amendment may refine, add or supersede obligations. Keep every original row. Add each new or refined obligation as its own row, using a traceable ID: a sub-ID for a refined obligation (for example `AC-03.1` under `AC-03`) or the next free ID for a new one. A refined parent becomes `superseded` by its sub-IDs. In the result column, name the amendment label that introduced or changed the row. A defect repair inside an existing obligation needs no new row.

Identify amendments with a local label such as `A1 (2026-11-28)`, not a commit SHA: the amendment and its ledger changes are usually one commit, which cannot contain its own SHA. Report the exact amended revision in the handoff instruction instead.

| Amendment | Change |
|---|---|
| <A1 (date)> | <for example: superseded AC-03 by AC-03.1/AC-03.2; added AC-07> |

## Implementation progress / resume context (when useful)

- <Next implementation step, significant discovery, or pointer to live code>

## Completion accounting

The ledger is the history: it keeps every ID ever issued. The **effective** obligations are the entries that are not `superseded`.

Before `COMPLETE`, check that the effective obligation IDs equal the obligation IDs of the current (possibly amended) milestone, and that every entry has a truthful disposition against the delivered result. Every effective obligation must be `done`; none may stay `pending`, `in progress` or `reopened`, and any blocked or unfinished entry prevents `COMPLETE`. Work on independent outstanding entries before escalating; an actual interruption preserves pending work rather than inventing a blocker. Each `superseded` entry must name replacements that are themselves effective (or superseded in turn), so it cannot hide unfinished work. Reconcile genuine changes to intended outcomes or requirement applicability with the owner and preserve the amendment; no amendment is needed for internal work decomposition or another technical solution satisfying the same outcomes. Use this ledger to account for delivered outcomes. Run proportionate focused correctness checks separately, without per-obligation proof mappings.

Keep this ledger current during implementation and accessible to detached executors and reviewers through implementation/review. Use the existing tracked ledger or reliably transfer its current contents when using ignored local storage; a checkpoint is not an approval gate. Afterward retain or archive per project policy; place a short durable completion summary in the milestone.
