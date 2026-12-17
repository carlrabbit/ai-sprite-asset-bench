# Execution Obligation Ledger — M0018

> Completeness inventory; milestone remains authoritative.

**Milestone:** docs/milestones/M0018-library-consolidation.md
**Updated:** 2026-12-17 — initial native implementation and review outputs delivered; focused motion metrics remain

| ID | Outcome | Status | Evidence |
|---|---|---|---|
| PRE-01 | Planner final library consolidation | done | 24 Luna / 4 Haiku, normalized IDs; catalog-level comparison and focused source review. Executable integration AC-01 pending. |
| PRE-02 | Planner detailed motion designs and seeds | done | seeds/M0018-motion-design.md; analytic run envelope, rigid transforms, source-level TS sketches. Native verification pending. |
| AC-01 | Executable library integration | partial | Regenerated catalog (66 records); `bun run asset -- catalog check` passes. CLI defaults resolve for all 40 cataloged library model directories, including all 28 selected M0018 candidates. Nondefault gondola width (120 cm) and bottle cap color resolve. |
| AC-02 | Coordinated tipping/falling animation | partial | `productions/m0018/incident.ts` resolves through `generatedDefinitions`; native CLI source resolution, realization, evaluation, registered preview and color/depth publication pass in Blockbench. Post-impact position and rotation were corrected to settle continuously. Compact review artifacts are in `docs/research/references/M0018-animation-review/`. Detailed evaluated-geometry checks for shelf contact, rail clearance, pivot/floor clearance and minimum separation are not yet independently asserted. |
| AC-03 | Cyclic humanoid run | partial | `productions/m0018/run.ts` uses the unchanged worker and rig; CLI resolve preserves all 37 pieces and five existing render partitions. Native run evaluation reports all IK chains satisfied and maximum residual 0.0000475023 m; registered side/front/oblique APNGs and color/depth package were generated and checked. Quantified native sole stance slip, flight clearance, invariant limb lengths and loop seam checks remain pending. |
| AC-04 | Numerical verification and sprite/APNG production | partial | `bun run check:static` passes (435 unit tests, catalog check, typecheck, lint; two historical MCP warnings). Two owned native runs of `bun run test:integration:blockbench articulation` passed (31,918 assertions each), with APNG timing/frame decode checks, production package closure checks and graceful cleanup (0 failures). Final run about 159 s. M0018 preview and numeric metadata: `docs/research/references/M0018-animation-review/`. |
| REV-01 | Planner qualitative acceptance | pending | |
| DOC-01 | Planner documentation and closure | pending | |

Implementation executor: Codex in the Windows workspace; branch was fetched from origin at accepted planning revision `c51fe82a8e774fdb96af147da4716ce23c371956`. `generatedDefinitions` was required for factory-created reusable model geometry to retain valid source provenance when referenced by the local composition. A native review identified and corrected a position/rotation discontinuity at the bottle impact. Remaining technical obligations are the focused native transform/contact/ground/separation and gait stance/flight/limb/seam metrics listed above; planner visual review and DOC-01 remain planner-owned. Two owned Blockbench runs shut down gracefully and reported zero cleanup failures. No framework limitations or permissions blockers found.
