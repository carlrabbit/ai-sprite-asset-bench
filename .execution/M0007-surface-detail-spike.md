# Execution Obligation Ledger — M0007

**Milestone:** docs/milestones/M0007-surface-detail-spike.md
**Updated:** 2026-12-15 (execution complete)

## Planned obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Establish the prescribed native wall fixture, deterministic centimeter appearance-cell masks, baseline renders and independent sample oracle in the existing owned Blockbench test harness. | done | Prescribed fixture realized natively (5 cuboids: left wall 3, right wall 1, sign 1; left/right distinct); masks, baseline renders and independent ray-cast oracle in the owned host; baseline = oracle, 0 mismatches. |
| AC-02 | Execute and characterize candidate A: appearance evaluation in the existing color fragment shader, using the prescribed ordered cell masks. | done | A executed: 0 mismatches in K1-K6; depth/alpha/crop/count identical to baseline. First-use shader compile 62-74 ms; steady submit 6-14 ms. |
| AC-03 | Execute and characterize candidate B: transient CPU-generated surface-cell data texture sampled by the existing color shader, using the same ordered cell masks. | done | B executed: 480,000 B texture, 0 mismatches in K1-K6; texture peak 1 -> 0; gen 1.1-11 ms, upload 0.2-1.5 ms. |
| AC-04 | Execute and characterize candidate C: separate ordered, depth-tested appearance passes on the existing wall meshes, without physical overlays or changes to the depth channel. | done | C executed: EqualDepth ordered overlays, 0 mismatches in K1-K4,K6; exact depth held incl. rotated/oblique; AlwaysDepth control fails (10,000 px). Tie risk characterized, not solved. |
| AC-05 | Obtain comparative native evidence for precedence, seams, surface ownership, openings, foreground occlusion, transformed coordinates, lighting, sampling, unchanged geometry/depth/coverage and actual split-partition publication; account for candidate limitations and restore resources. | done | All discriminators observed (order, opening, sign occlusion, seam crack, back/non-target, turned, lit, 16/32 px/m, split partitions, preview smoke, native API probe); resources restored, 0 cleanup failures. |
| DOC-01 | Deliver compact reproducible experimental results, representative native PNGs, measured costs, and a decision-oriented findings report, with no production architecture selection or merge. | done | experiments/surface-detail-spike/{RESULTS.md,results.json,previews/} delivered; no architecture selected, nothing merged. |

## Amendments

None.

## Implementation progress / resume context

Executed on branch `planning/M0007-surface-detail-spike` (PR #11) from baseline `bcff0c6`. Three owned host launches (first stopped on a syntax error in my lit profile before any experiment; third is final). Evidence: `experiments/surface-detail-spike/`. Experimental seam: `src/plugin/surface-detail-spike.ts`, hooks in `src/plugin/preview.ts`, group `integration/groups/surface-detail-spike.ts`. Nothing merged or published.

## Completion accounting

Preserve IDs; account truthfully for all effective obligations. A demonstrated negative candidate result may satisfy its investigation obligation as defined by the milestone, but an unattempted or blocked candidate is not automatically done. All effective obligations must be done before COMPLETE. Use ordinary focused verification separately; no per-obligation proof registry.
