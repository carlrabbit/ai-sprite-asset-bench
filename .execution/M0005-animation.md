# Execution Obligation Ledger — M0005

> Planner-seeded completeness inventory. The milestone is authoritative; this is not a validation matrix. Step 1 accepted. Step 2 delivered under A1; A2 corrections reviewed; localized A3 authorized. Original IDs and meanings retained.

**Milestone:** docs/milestones/M0005-animation.md
**Updated:** 2026-12-14 (A3; five outcomes accepted, six reopened)

## Step 1 — Investigation

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| INV-01 | Establish version-matched native animation, timeline, transform and IK API capabilities and constraints against the current Generic Model adapter, distinguishing source inspection from real-host observations. | done | Native API, flags and Edit-mode seek/restore verified on 5.2.4 (E1); report §INV-01. |
| INV-02 | Compare native timeline, explicit DSL-time evaluation with native transforms/IK, and a hybrid route using the same representative real-host motion probes; document correctness, feasibility, costs and significant differences. | done | Native Euler fails (4.14), native quaternion near-exact except clock/snap/constraints, explicit sampler ≤1.8e-15; recommend hybrid C (E2–E3, E7–E8). |
| INV-03 | Investigate synchronized compositions, initial alignment, dynamic follow/plant, random-access evaluation, solver dependencies and the native editor playback/visual preview/production-sampling integration boundary; provide concrete evidence for consequential choices. | done | Follow/plant/alignment/random access/events/costs/isolation measured with oracles and PNG evidence (E4–E6, E10). |
| INV-04 | Deliver a durable investigation report, reproducible focused probe material and a recommended architecture with alternatives, limitations, open owner decisions and a proposed Step 2 implementation/validation design; stop at the owner decision checkpoint. | done | Report, probe README and recommended architecture with Step 2 design and owner decisions delivered; stopped at checkpoint. |

## Step 2 — Implementation (A3 corrections)

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Deliver deterministic continuous-time clip evaluation with compatible rigs, channel precedence, key interpolation, loop/clamp and root motion according to the existing DSL contract. | reopened | A3 F7: correct exact and computed clock/key/event boundaries. Prior evidence: A2: exact authored-time policy with scale-aware slack for computed arithmetic (F1); safe interval-only event enumeration with capacity refusals (F2); native hinge oracle incl. step/out-of-order (F6). Host `motion` group, unit tests. |
| AC-02 | Realize actual native evaluated FK/IK for arbitrary timestamps and dependency-ordered chains with correct target spaces, pole handling and actionable unsatisfied/conflicting-constraint diagnostics. | done | A2: truthful state on failed transitions with restore and unreliable marking (F4); dependent chains, target spaces, poles and independent pair verified against native frames (F6). |
| AC-03 | Deliver synchronized composition motion including start offsets, time-zero full-frame alignment, dynamic follow/plant and deterministic dependency scheduling. | reopened | A3 F7: preserve delayed composition clock semantics. Prior evidence: A2: exact interval boundaries (F1), history-free plant metadata (F5), interacting plant capture incl. end-bone prerequisite discovery, cold/backward/repeat seeks (F6). |
| AC-04 | Expose the selected native animation inspection/playback approach and transport-independent timestamp evaluation, with actual programmatic visual animation inspection via MCP and the existing preview subsystem. | reopened | A3 F8/F9: early response capacity and truthful playback status. Prior evidence: A2: no arbitrary count caps (F2); panel targets the selected owned project, verified through the rendered controls (F3); restoration (F4); tab switch, replacement, reload and observation lifecycle (F6). |
| AC-05 | Establish the reusable deterministic evaluated-scene sampling boundary needed by subsequent sprite production, including root/anchor transforms and event timing, without implementing production export. | reopened | A3 F7/F8/F9: exact sample/event timing, resource bounds and valid state. Prior evidence: A2: exact-time/event/sample metadata and valid native state verified (F1/F2/F4/F5/F6). |
| AC-06 | Verify motion semantics and real native host behavior with focused reusable fixtures, selectable integration checks and existing ownership/isolation guarantees. | reopened | A3 F7–F10: focused regression tests and research-oracle separation. Prior evidence: A2: new motion-group scenarios and unit tests for every finding; full eleven-group single-launch host run passed. |
| DOC-01 | Document delivered motion workflow, APIs and limitations, reconcile project authority and execution records, and capture consequential decisions and actual evidence. | reopened | A3: reconcile numerical policy, technical capacity, validity reporting and completion evidence. Prior evidence: A2: MCP reference, milestone A2 note, ledger and index reconciled with delivered semantics and limits. |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-14) | Accepted Step 1 at `43698d03d3babfd592c017ca17ae5fa73c86037a`; owner authorized Step 2 planning and selected explicit DSL-time authority/native FK/IK, plugin-driven playback, exact timestamp PNG previews/sheets, dependency-aware plant capture. No new IDs; seven existing pending outcomes now ready. |
| A2 (2026-12-14) | Reviewed head `65d01c242bb050399f8bac8e7330789a63cbd00e`; F1–F5 correctness repairs and F6 missing material A1 verification. Reopened AC-01–06 and DOC-01; INV-01–04 remain accepted. No new obligations or product scope. |
| A3 (2026-12-14) | Reviewed head `6e8389a24706146b77216504830658ae09c91be2`; localized F7–F10 corrections; F3/F5/F6 accepted. Six reopened IDs, five accepted. Reuse A2 full-host and prior infrastructure evidence for unaffected paths. No new obligations or product scope. |

## Completion accounting

Keep issued IDs and their meaning; refine or supersede only by authorized planning amendment, with replacement IDs recorded. Update status as pending, in progress, done, blocked, reopened or superseded. The completed investigation checkpoint accounts for INV-01–04 only; continue the authorized Step 2 work under A1. Preserve findings and resume context for Step 2. Before whole milestone COMPLETE reconcile all effective obligations; every effective outcome must actually be done. Correctness evidence belongs in focused checks and the research/completion notes, not a proof registry.
