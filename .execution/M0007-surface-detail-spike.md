# Execution Obligation Ledger — M0007

**Milestone:** docs/milestones/M0007-surface-detail-spike.md
**Updated:** 2026-12-15 (complete; all nine obligations accepted by planner/owner)

## Planned obligations

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Establish the prescribed native wall fixture, deterministic centimeter appearance-cell masks, baseline renders and independent sample oracle in the existing owned Blockbench test harness. | done | Prescribed fixture realized natively (5 cuboids: left wall 3, right wall 1, sign 1; left/right distinct); masks, baseline renders and independent ray-cast oracle in the owned host; baseline = oracle, 0 mismatches. |
| AC-02 | Execute and characterize candidate A: appearance evaluation in the existing color fragment shader, using the prescribed ordered cell masks. | done | A executed: 0 mismatches in K1-K6; depth/alpha/crop/count identical to baseline. First-use shader compile 62-74 ms; steady submit 6-14 ms. |
| AC-03 | Execute and characterize candidate B: transient CPU-generated surface-cell data texture sampled by the existing color shader, using the same ordered cell masks. | done | B executed: 480,000 B texture, 0 mismatches in K1-K6; texture peak 1 -> 0; gen 1.1-11 ms, upload 0.2-1.5 ms. |
| AC-04 | Execute and characterize candidate C: separate ordered, depth-tested appearance passes on the existing wall meshes, without physical overlays or changes to the depth channel. | done | C executed: EqualDepth ordered overlays, 0 mismatches in K1-K4,K6; exact depth held incl. rotated/oblique; AlwaysDepth control fails (10,000 px). Tie risk characterized, not solved. |
| AC-05 | Obtain comparative native evidence for precedence, seams, surface ownership, openings, foreground occlusion, transformed coordinates, lighting, sampling, unchanged geometry/depth/coverage and actual split-partition publication; account for candidate limitations and restore resources. | done | All discriminators observed (order, opening, sign occlusion, seam crack, back/non-target, turned, lit, 16/32 px/m, split partitions, preview smoke, native API probe); resources restored, 0 cleanup failures. |
| DOC-01 | Deliver compact reproducible experimental results, representative native PNGs, measured costs, and a decision-oriented findings report, with no production architecture selection or merge. | done | experiments/surface-detail-spike/{RESULTS.md,results.json,previews/} delivered; no architecture selected, nothing merged. |

| AC-06 | Map the existing candidate B appearance cells onto all four native front wall faces, preserving opaque base material, physical geometry and all non-target faces; capture actual front, back and oblique interactive Blockbench viewport evidence. | done | Done: 400x300 opaque texture mapped to 4 front faces (UV derived from actual 3+1 cuboid bounds, no orientation fix needed); actual native viewport front/back/oblique + baseline captured; geometry and non-target faces unchanged; seam off. |
| AC-07 | Save a self-contained native .bbmodel inspection artifact with embedded generated appearance, reopen it in the owned editor and verify geometry, texture data and face UV assignments survive. | done | Done: native save (11,944 B, free format, 5 cubes, 3 embedded PNG textures, 0 external paths), release and reopen verified texture 400x300, samples, 4 UVs, bounds; screenshots from the reopened model. |
| DOC-02 | Retain the viewport screenshots, native inspection model and compact reproducible A1 findings, including observed orientation, continuity, occlusion, lighting and limitations, without altering the accepted offscreen evidence. | done | Done: experiments/surface-detail-spike/native-viewport/{RESULTS.md,viewport-results.json,PNGs,detailed-wall.bbmodel}; original offscreen evidence untouched. |

## Amendments

| Amendment | Change |
|---|---|
| A1 (2026-12-15) | Adds AC-06, AC-07 and DOC-02 for the owner-authorized native viewport and embedded model inspection. Original six obligations remain done and accepted at e2e1fa7ea0a2d6cb5c7f5ba951abcc1fe1863721. No offscreen rerun required. |

## Implementation progress / resume context

Executed on branch `planning/M0007-surface-detail-spike` (PR #11) from baseline `bcff0c6`. Three owned host launches (first stopped on a syntax error in my lit profile before any experiment; third is final). Evidence: `experiments/surface-detail-spike/`. Experimental seam: `src/plugin/surface-detail-spike.ts`, hooks in `src/plugin/preview.ts`, group `integration/groups/surface-detail-spike.ts`. Nothing merged or published. A1 resumes from the accepted execution result; use the A1 seed and pending obligations only. Keep the original results intact.

## Completion accounting

Preserve IDs; account truthfully for all effective obligations. A demonstrated negative candidate result may satisfy its investigation obligation as defined by the milestone, but an unattempted or blocked candidate is not automatically done. All effective obligations must be done before COMPLETE. Use ordinary focused verification separately; no per-obligation proof registry.

### A1 execution note

A1 run on PR #11 from amended baseline `7501e5f`: group `surface-detail-viewport` (`integration/groups/surface-detail-viewport.ts`), three owned launches (two setup defects in my own orientation diagnostic fixed; final run 3). Original six rows and their evidence untouched; offscreen seam off throughout.

### Final acceptance

2026-12-15 — all nine effective obligations are done and accepted at `31d07e24ca0fb871fde3ef5bd75c246cd8b6b444`; no pending amendments or blockers. Durable research archive: [PR #10](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/ead4d9edb534c594d5eb7d6345f038912dba87c3/docs/research/references/M0007-surface-detail-rendering/README.md). Milestone COMPLETE, research only; no merge or promotion of experimental code.
