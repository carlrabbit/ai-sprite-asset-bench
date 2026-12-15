# Execution Obligation Ledger — M0006

> Planner-seeded completeness inventory. The milestone is authoritative; this is not a validation matrix.

**Milestone:** docs/milestones/M0006-sprite-production.md
**Updated:** 2026-12-15 (all eight obligations accepted; review corrections F1-F6 applied, final acceptance 2026-12-15; see the milestone completion note)

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Deliver deterministic production selection and frame/view scheduling for static assets/poses, standalone looping and nonlooping clips and compositions, using the resolved profile and the authoritative native evaluation boundary. | done | Frame/view scheduling (integer-indexed, loop/nonloop/static/composition) in src/preview/production.ts; frames sampled via the native evaluator. |
| AC-02 | Render each authored instance/layer/sublayer partition independently inside Blockbench with correct shared projection, crop registration, binary-alpha sRGB color, intra-partition occlusion and profile lighting; preserve actual partition membership and priority. | done | Per-partition color pass with shared lattice/crop; verified by decoded PNGs in the production group. |
| AC-03 | Capture requested matching lossless linear RG16-in-RGBA8 depth for nearest covered surfaces, with correct physical units/range, byte order, coverage and actionable out-of-range failure; produce color-only when the profile requests it. | done | Second highp depth pass, RG16 bytes verified exactly (e.g. [223,255]); out-of-range fails; color-only supported. |
| AC-04 | Publish the versioned engine-independent manifest and individual PNG files with complete deterministic source identities, references, timing, layer priorities, root/anchor transforms, projected anchors, spatial metadata and events according to the updated production contract. | done | manifest.json schema 1 plus color/depth PNGs, timing, priorities, root/anchors, projections, events. |
| AC-05 | Deliver a transport-independent local production operation and real MCP tool over the existing plugin/bridge/server boundary, using an explicit output destination, compact artifact result and actionable diagnostics. | done | produce operation, bridge protocol 3, MCP tool, plugin permission action; real SDK stdio call verified. |
| AC-06 | Keep production resource use incremental and preserve caller-owned files, native editor state, ownership and playback on success/failure, including permission refusal and incomplete publication. | done | One sprite at a time; exclusive-create, manifest last, abort removes own files; time/selection restored; verified incl. permission refusal and late failure. |
| AC-07 | Establish focused, economical verification of actual native depth/partition rendering, file/manifest consumption, motion registration and the real MCP production route using the existing unit and selectable host integration facilities. | done | Final static check: 291 unit tests pass; focused production group (3 scenarios) passes in 5.1 s, one 14.7 s host run, zero cleanup failures. Initial production+preview evidence reused. |
| DOC-01 | Document the delivered source-to-package workflow, exact manifest schema, depth decoding/registration, permission and output behavior, limitations and verification; reconcile current product and embedded agent reference authority and execution records. | done | README, AUTHORING, MCP, ARCHITECTURE, SPECS, ENGINEERING, MILESTONES, production spec and embedded reference topics updated. |

## Amendments

None.

## Completion accounting

Keep issued IDs and meanings; refine/supersede only by authorized planning amendment with replacement IDs recorded. Update status as pending, in progress, done, blocked, reopened or superseded. Before declaring completion reconcile all effective obligations; correctness evidence belongs in focused checks and completion notes, not a proof registry. Reuse accepted unaffected evidence from M0005 and run only the material affected verification selected by M0006.
