# Execution Obligation Ledger — M0018

> Completeness inventory; milestone remains authoritative.

**Milestone:** docs/milestones/M0018-library-consolidation.md
**Updated:** 2026-12-17 — implementer obligations AC-01 through AC-04 delivered and natively verified

| ID | Outcome | Status | Evidence |
|---|---|---|---|
| PRE-01 | Planner final library consolidation | done | 24 Luna / 4 Haiku, normalized IDs; catalog-level comparison and focused source review. Executable integration AC-01 pending. |
| PRE-02 | Planner detailed motion designs and seeds | done | seeds/M0018-motion-design.md; analytic run envelope, rigid transforms, source-level TS sketches. Native verification pending. |
| AC-01 | Executable library integration | done | Regenerated catalog (66 records); `bun run asset -- catalog check` passes. CLI defaults resolve for all 40 cataloged library model directories, including all 28 selected M0018 candidates. Nondefault gondola width (120 cm) and bottle cap color resolve. |
| AC-02 | Coordinated tipping/falling animation | done | `productions/m0018/incident.ts` uses selected fixtures/product and independent synchronized clips. Native evaluated actual root transforms plus transformed geometry corners: pivot drift 1.058 mm (<=2 mm), gondola minimum ground clearance -0.831 mm (>=-2 mm), bottle clearance +0.117 mm (>=-2 mm), shelf contact error 0.382 mm (<=2 mm), zero sampled bottle/rail AABB overlaps through release, final AABB separation 0.234 m; release and impact transform gaps satisfy 5 mm / 0.002 rad. |
| AC-03 | Cyclic humanoid run | done | `productions/m0018/run.ts` uses unchanged worker/rig; resolve preserves all 37 pieces/five partitions. Native 201-sample run verification: max IK residual 0.0611 mm, max limb-length variation effectively zero (2.22e-16 m), joint seam gap 0, flight sole clearance 39.0 mm, stance sole range -0.185 to +0.009 mm, stance ankle slip after nominal translation 0.083 mm, nominal speed 2.0468 m/s. |
| AC-04 | Numerical verification and sprite/APNG production | done | `bun run check:static` passes (435 unit tests, catalog check, typecheck, lint; two historical MCP warnings). Final owned `bun run test:integration:blockbench articulation` passed 32,399 assertions; native geometry/motion checks, APNG timing/frame decode and package closure passed; graceful shutdown, cleanup failures 0; about 157 s. Review artifacts and measured metadata are in `docs/research/references/M0018-animation-review/`. |
| REV-01 | Planner qualitative acceptance | pending | |
| DOC-01 | Planner documentation and closure | pending | |

Implementation executor: Codex in the Windows workspace; accepted planning revision `c51fe82a8e774fdb96af147da4716ce23c371956`. `generatedDefinitions` preserves provenance for library factory declarations composed locally. Numeric design adaptation: bottle begins with exact shelf contact at Y=0.98 m, slides across the shelf, rises over the rail, and uses continuous impact position/rotation damping. Planner visual acceptance (REV-01) and project-document reconciliation/milestone closure (DOC-01) remain planner-owned. No framework limitations or permissions blockers found.
