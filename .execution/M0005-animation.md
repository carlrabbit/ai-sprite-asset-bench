# Execution Obligation Ledger — M0005

> Planner-seeded completeness inventory. The milestone is authoritative; this is not a validation matrix. Step 1 accepted. Step 2 delivered under A1; A2 review corrections authorized. Original IDs and meanings retained.

**Milestone:** docs/milestones/M0005-animation.md
**Updated:** 2026-12-14 (A2 corrections; four investigation outcomes accepted, seven delivery outcomes reopened)

## Step 1 — Investigation

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| INV-01 | Establish version-matched native animation, timeline, transform and IK API capabilities and constraints against the current Generic Model adapter, distinguishing source inspection from real-host observations. | done | Native API, flags and Edit-mode seek/restore verified on 5.2.4 (E1); report §INV-01. |
| INV-02 | Compare native timeline, explicit DSL-time evaluation with native transforms/IK, and a hybrid route using the same representative real-host motion probes; document correctness, feasibility, costs and significant differences. | done | Native Euler fails (4.14), native quaternion near-exact except clock/snap/constraints, explicit sampler ≤1.8e-15; recommend hybrid C (E2–E3, E7–E8). |
| INV-03 | Investigate synchronized compositions, initial alignment, dynamic follow/plant, random-access evaluation, solver dependencies and the native editor playback/visual preview/production-sampling integration boundary; provide concrete evidence for consequential choices. | done | Follow/plant/alignment/random access/events/costs/isolation measured with oracles and PNG evidence (E4–E6, E10). |
| INV-04 | Deliver a durable investigation report, reproducible focused probe material and a recommended architecture with alternatives, limitations, open owner decisions and a proposed Step 2 implementation/validation design; stop at the owner decision checkpoint. | done | Report, probe README and recommended architecture with Step 2 design and owner decisions delivered; stopped at checkpoint. |

## Step 2 — Implementation (A2 corrections)

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Deliver deterministic continuous-time clip evaluation with compatible rigs, channel precedence, key interpolation, loop/clamp and root motion according to the existing DSL contract. | reopened | A2 F1/F2/F6: correct continuous timing, event arithmetic and native rotation evidence. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| AC-02 | Realize actual native evaluated FK/IK for arbitrary timestamps and dependency-ordered chains with correct target spaces, pole handling and actionable unsatisfied/conflicting-constraint diagnostics. | reopened | A2 F4/F6: truthful state on failure and actual dependent native chain verification. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| AC-03 | Deliver synchronized composition motion including start offsets, time-zero full-frame alignment, dynamic follow/plant and deterministic dependency scheduling. | reopened | A2 F1/F5/F6: interval boundaries, interacting plants and deterministic metadata. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| AC-04 | Expose the selected native animation inspection/playback approach and transport-independent timestamp evaluation, with actual programmatic visual animation inspection via MCP and the existing preview subsystem. | reopened | A2 F2/F3/F4/F6: request capacity, selected-project UI, restoration and lifecycle. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| AC-05 | Establish the reusable deterministic evaluated-scene sampling boundary needed by subsequent sprite production, including root/anchor transforms and event timing, without implementing production export. | reopened | A2 F1/F2/F4/F5/F6: exact-time/event/sample metadata and valid native state. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| AC-06 | Verify motion semantics and real native host behavior with focused reusable fixtures, selectable integration checks and existing ownership/isolation guarantees. | reopened | A2 F1–F6: focused regressions and missing actual-host verification. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |
| DOC-01 | Document delivered motion workflow, APIs and limitations, reconcile project authority and execution records, and capture consequential decisions and actual evidence. | reopened | A2: reconcile current semantics, limits, controls, state diagnostics and evidence. Prior evidence: Implemented and verified on the host; see milestone Step 2 completion note. |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-14) | Accepted Step 1 at `43698d03d3babfd592c017ca17ae5fa73c86037a`; owner authorized Step 2 planning and selected explicit DSL-time authority/native FK/IK, plugin-driven playback, exact timestamp PNG previews/sheets, dependency-aware plant capture. No new IDs; seven existing pending outcomes now ready. |
| A2 (2026-12-14) | Reviewed head `65d01c242bb050399f8bac8e7330789a63cbd00e`; F1–F5 correctness repairs and F6 missing material A1 verification. Reopened AC-01–06 and DOC-01; INV-01–04 remain accepted. No new obligations or product scope. |

## Completion accounting

Keep issued IDs and their meaning; refine or supersede only by authorized planning amendment, with replacement IDs recorded. Update status as pending, in progress, done, blocked, reopened or superseded. The completed investigation checkpoint accounts for INV-01–04 only; continue the authorized Step 2 work under A1. Preserve findings and resume context for Step 2. Before whole milestone COMPLETE reconcile all effective obligations; every effective outcome must actually be done. Correctness evidence belongs in focused checks and the research/completion notes, not a proof registry.
