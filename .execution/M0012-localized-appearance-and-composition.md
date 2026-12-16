# Execution Obligation Ledger — M0012

> Planner-seeded completeness inventory. The ready milestone is authoritative; this is not a proof matrix.

**Milestone:** docs/milestones/M0012-localized-appearance-and-composition.md
**Updated:** 2026-12-16 (A4 accepted; planner closure complete)

## Effective Step 1 obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| INV-01 | Establish reproducible full-face baseline and localized logical representation with ordered effects, mapping, invariant and allocation evidence. | done | Baseline 150,000 cells for a 5×3 m face against 736 region cells; ordered fold matches bake and independent oracle (0 mismatches, both orders). Report §3. |
| INV-02 | A1: real-host native/hybrid visualization contrasts preserving native geometry, rigs, FK/IK, animation, persistence and lifecycle; focused native-motion discriminator. | done | Real host: localized sampling over native geometry (parity, pose/IK), segmentation (incl. `produce`), native mesh, overlay and material override, save/reopen. Limits and unverified items in report §4–§5, §8. |
| INV-03 | Source-informed concrete design and verification recommendations for orientation, placement explanations and partition composition. | done | Current behavior observed by a host-free probe; orientation, placement-reason and partition designs with checks and four owner choices. Report §6–§7. Native partition publication comparison not executed (Step 2 verification). |
| DOC-01 | Durable reproducible investigation, research index and decision checkpoint; no production change. | done | [Report, probes and records](../docs/research/references/M0012-localized-appearance/README.md); research index row. No product source or spec change. |

## Effective Step 2 obligations (A4 accepted)

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Localized ordered appearance evaluation and consumer boundary independent of physical face resolution/geometry. | done | A4: face-local rest coordinates and integer cell addressing; table values and face spans checked before native replacement; translated pure and real-produce contrasts. |
| AC-02 | A2: renderer-only localized preview/production; remove native procedural detail texture/UV baking and persistence, including optional variants; preserve native base materials, geometry, rigs, FK/IK, animation, ordinary save/reopen, ownership and resource lifetime. | done | Renderer-only; native bake removed; native project and saved file equal the plain model; animated mark, lifecycle and failure cases pass on the real host. |
| AC-03 | Descriptive exact orientation/frames, supported default, explicit override and maintained sources. | done | Named orientations, support default, face_inward; maintained sources migrated; unit oracles. |
| AC-04 | Actionable economical placement explanations and inspection/reporting. | done | A4: categories reported as observed; seeded failed items kept and counted; compact blocker tally with a representative box. |
| AC-05 | Local partition scopes, explicit parent mappings and deterministic registered outputs. | done | A4: canonical exposure order (priority/name, default, preserved); structured children expose implicit `main`. |
| AC-06 | Integrated examples, focused checks and preservation of affected existing capabilities. | done | A4: static, authoring unit tests, `authoring` + `production` host groups and `authoring-cli` pass; other earlier evidence retained. |
| DOC-02 | Planner-owned synchronization of authority and API/modeling/review/reference prose using actual verification/limitations. | done | Planner reviewed and synchronized actual A4 behavior, guidance, limits and indexes; see closure note. |

## Implementation progress / resume context

A1 narrows INV-02 and provisional AC-02 before execution; shell-only excluded by owner due to native animation. No IDs added or removed; original baseline retained in Git. Step 1 executed 2026-12-16 from planning revision `6447db6`; INV-01–INV-03 and DOC-01 complete. At the decision checkpoint: owner accepted appearance direction with A2, superseding report §7 items 1–2 (no native bake, renderer-only); INV entries retained as completed historical evidence. AC-02 refined in place before authorization; no IDs added/removed. A3 finalizes remaining decisions and supplies the concrete implementation seed; AC-01–06/DOC-02 effective and pending, INV-01–03/DOC-01 retained done. PR draft, ready to execute Step 2; no further investigation or owner gate. Preserve history. No milestone COMPLETE until all effective delivery obligations are done.

Initial Step 2 delivered 2026-12-16 at `63188fa`; all seven marked done by executor, with results in historical completion note. A4 review reopens AC-01, AC-04, AC-05, AC-06 and DOC-02; AC-02/AC-03 and INV-01–03/DOC-01 accepted. No IDs added or removed. Execute A4 seed, retain unaffected evidence and update factual notes. DOC-02 pending planner-owned review/sync; once technical obligations are done report AWAITING HUMAN REVIEW and leave PR draft. No merge/release.

A4 corrections implemented 2026-12-16 from `181c0de`: AC-01, AC-04, AC-05 and AC-06 done; results and documentation hints in the milestone completion note. Only DOC-02 (planner) and planner review remain: AWAITING HUMAN REVIEW.

Planner accepted A4 at `da8201f`, reconciled project prose and DOC-02, and closed all eleven effective obligations on 2026-12-16. Prior resume notes remain history. No remaining implementation or documentation obligation; recorded residual numerical hardening opportunity is non-blocking. COMPLETE.

## Completion accounting

Effective IDs must equal authorized milestone inventory. Preserve history and reopen unmet entries. Only authorized amendments change requirements. Keep actual progress and next useful steps if interrupted. Focused validation and completion note establish correctness separately.
