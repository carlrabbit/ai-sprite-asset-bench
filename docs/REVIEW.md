# Reviewing an asset

Review authoritative sources, physical behavior and the actual produced result together. Use the [review prompt](prompts/review-asset.md) for an independent review. This is not a framework release qualification or a numerical aesthetic score. Apply the same product brief and quality principles to both modeling workflows.

## Start with intent and source

Read the owner brief, intended reusable fidelity, milestone and planning handoff. Identify genuine requirements versus delegated artistic/technical choices. Successful validation, rendering and a completed ledger are not sufficient acceptance. Inspect representative models (including any high-risk custom implementation), not every cell of a large scene.

| Question | Concrete review discriminator |
|---|---|
| Shape and changeability | Can the outline, dimensions and meaningful parts be reconstructed from the source? Can a local corner, dimension or material be changed without following unrelated models? |
| Fidelity | Was detail omitted for intrinsic design reasons or only because one profile hides it? Compare an isolated reusable at a relevant detail scale where useful. |
| Reuse and configuration | Trace selected asset dependencies. Do parameters represent intended variation? Is a shared type/helper a genuine common capability or incidental coupling? |
| Physical versus visual | Verify meaningful silhouette/material boundaries, independently configured labels/patterns, no physical subdivision solely for printing where effects suffice. |
| Discovery and alternatives | If a bespoke algorithm or explicit placements were used, inspect whether the available domain operation would meet the requirement; assess the actual reason, not the number of custom functions. |
| Planner responsibility | Did the handoff develop the actual artistic/physical/technical design to the depth needed by the designated executor (including concrete seeds where useful), distinguish intent from adaptable recommendations and avoid fabricated fit results? |

Use the [can, window and shelf examples](MODELING.md#representative-workflows-and-counterexamples) as concrete comparisons, not compulsory styles. Source architecture matters even when two sprites look alike.

## Cheap technical checks

Use `resolve --detail` / `inspect` (or applicable MCP validation/inspection evidence), `describe`, `compatible` and actual source to check occupied bounds, allocated interfaces, support and exact orientations, placement results and partition ownership. Check actual component keys, configured instance facts and named region frames. Check claimed functional constraints (e.g. entrance clearance) against actual solids, not an opening declaration alone. Distinguish known extent/lattice incompatibility, observed reservations/overlaps and heuristic exhaustion; investigate rather than dismiss warnings or unplaced requests. Review local default groups, explicit mappings and production grouping. Check metadata/catalog consistency when library additions are part of delivery. Confirm maintained production-local TypeScript was included in the applicable existing static checks; distinguish reported execution from inspected configuration.

Verify representative changes that discriminate the intended behavior: label variant preserves geometry/depth; configurable window width changes its opening; shelf items stand within the support and fit. Prefer existing examples, reported focused checks and inspectable source to broad additional test runs. A read-only reviewer lacking a host must distinguish independently inspected facts from reported execution.

## Rendered and published result

Full procedural appearance is available only through offscreen preview/production. Native viewport and .bbmodel show base materials. Use a small set of purposeful images: canonical orientation if facing/shape is uncertain, an isolated detail view where the production scale hides meaningful features, the intended assembly/profile and representative motion times when applicable. Do not require screenshots, GUI automation or exhaustive visual iteration. Check silhouette, proportions, meaningful colors/details, intentional occlusion, gaps and alignment. Compare actual appearance and physical construction against the finished design and relevant references: a technically correct blockout, generic object stand-ins or sparse surface treatment can still be a material quality failure. Use a supplementary informative view when a required profile conceals a material aspect; it does not replace the required publication. If the executor lacks reliable artistic judgment, the planner supplies that judgment during normal review and develops missing concrete design support for corrections. Separate aesthetic choices from technical failures. For actual required publication inspect the selected profile, manifest layers/priorities and orientation indices and registered color/depth pairs (coverage, crop, scale and depth convention), actual file evidence and native cleanup. A preview is not a substitute for production evidence.

## Review result and correction

State which outcomes are accepted and which remain unmet. Concrete findings need a source/evidence location, actual consequence, severity and smallest credible regression discriminator. Distinguish **observed** source/artifact facts, **reported** execution, **inferred** explanations and **unverified** claims. Attribute planning defects when the handoff led to an unsuitable choice; do not blame an implementer for following an explicit instruction. Legitimate artistic alternatives, ordinary TypeScript, or a supported mechanism different from a recommendation are not defects in themselves. Record genuine new capability needs separately instead of demanding framework changes during asset production. Keep review focused, reuse accepted evidence and recommend acceptance or bounded corrections. Reconcile ledger and document actual limitations; only an authorized planner synchronizes project prose or closes/merges.

For animated assets, inspect source-local rig/clip ownership, rest bindings, anchor placement and actual native samples (contact, residual, clearance, segment invariance and seam). Use programmatic registration/pixel/decode checks and compact APNGs or temporal sheets for qualitative review. Do not require repeated visual inspection during technical development. Numerical correctness does not establish convincing motion; review silhouettes, weight transfer, joint cohesion and interaction contact against the brief. See [M0017 reference evidence](research/references/M0017-animation-review/).

### Animation verification examples (M0018)

Use evaluated native transforms to verify pivot stability, support and clearance. For cyclic motion compare every evaluated joint position and quaternion orientation at the seam (angular distance with sign equivalence). Distinguish compensated ankle slip from changing shoe support points during heel-to-toe roll; neither alone proves no-slip contact. For coordinated rigid objects, whole-asset AABB overlap is not proof of intersection: the M0018 incident checks occupied bottle cells against resolved fixture boxes in fixture-local coordinates using SAT, with denser samples near closest approach. This is a production-specific sampled check, not continuous collision detection or a public framework requirement. Record sampling, tolerances, measurement meaning and actual artifact paths. See [M0018 evidence](research/references/M0018-animation-review/).

### Oriented interaction and retargeting (M0019)

Measure the actual terminal anchor frame, not just wrist origin; compare angular distance with quaternion sign equivalence. Check hand/fixture clearance, constraint entry/exit, downstream anchor dependencies, unreachable diagnostics and random access. For retargeting compare mapped intent and external targets, base pose, timing and intermediate-time rotation composition; inspect target geometry support and all-joint seam. See [M0019 evidence](research/references/M0019-animation-review/) and [animation guide](ANIMATION.md). Combined native articulation/oriented verification passed; the earlier GPU timeout remains a documented host risk.
