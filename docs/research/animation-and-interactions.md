# Animation and interactions

**Captured and updated:** 2026-12-13. **Evidence:** planning discussion and earlier documentation review of Blockbench hierarchy/animation/IK facilities; no execution of production animation or solver integration.

**Planning update:** the language and production conventions are now specified in [project authority](../specs/dsl-semantics.md). The earlier proposals and unresolved convention questions below are retained as historical rationale, not current open requirements.

## Agreed product direction

Reusable animations are a fundamental capability, not a later optimization. Separate rig, appearance and animation so compatible character appearances, clothing, equipment and other articulated assets can reuse motion without copying or authoring animation per asset variant. Geometry may have independent voxel density; rig transforms and animation are independent of that density.

Use multi-asset composition as the general authoring direction for coordinated motions and poses. Game-specific interaction eligibility, state machines, pathfinding and simulation mechanics remain outside the asset DSL. Interaction authoring remains valuable for producing coordinated sprites even though the game does not evaluate skeletons or IK at runtime.

## Rig and animation model

True voxel grids work for discrete geometry; articulated voxel-style objects can use independently transformed parts with pivots and parent relationships. This permits rotated parts during animation, but joint gaps and clipping can arise. Rigid voxel-derived parts need not remain on the original integer grid during animation.

A reusable rig contract should identify named bones/parts, hierarchy, pivots, IK chains and anchors independently of attached appearance. Distinguish rig identity (same concrete proportions and rest transforms) from semantic compatibility (same relevant named capabilities). Different proportions may need separate animation evaluation and rendering; IK helps with reachable targets but does not guarantee retargeting quality. Exact compatibility and rest-pose semantics are open.

Retain both forward kinematics (FK, direct transform/rotation keyframes) and inverse kinematics (IK, spatial end-effector targets) as planned animation mechanisms. IK is particularly attractive for AI authors because target positions are easier to describe than manually solving joint angles. Candidate uses include foot planting, reaching, grasping and mechanical arms; FK is appropriate for direct joint motions, hinges, head turns and secondary motion. They can coexist in a clip.

Earlier discussion identified documented native Blockbench IK support, including controller/target objects and chain configuration. Prefer native evaluation where it satisfies the eventual contract rather than immediately implement a custom solver. This is not a verified compatibility claim for every proposed constraint. Consult [Blockbench source](https://github.com/JannisX11/blockbench), [API reference](https://web.blockbench.net/docs/) and the installed host/version findings in [Blockbench platform](blockbench-platform.md). Exact solver API, pole control, constraints, interpolation, dependency order, reachability and deterministic sampling require targeted verification when designing animation.

Candidate animation semantics: reusable named poses and clips, explicit time and coordinate spaces, transform and target tracks, interpolation and looping. Example (illustrative only):

    animation reach
        rig humanoid
        duration 0.8s
        target right_arm
            at 0.0 position 0.2 0.8 0.0
            at 0.8 position 0.3 1.1 0.4

No syntax or specific rig schema is approved.

## Composition and anchors

Named spatial anchors on assets or parts can represent grip points, seating, tool contacts, mouth/hand targets, attachment locations and alignment. Positions/orientations should use a consistent physical coordinate convention rather than voxel indices. Geometry can be reused independently of these relationships.

Examples discussed: opening a cupboard, carrying a crate, sitting on a chair, hammering, machinery, and harvesting. Coordinated character and object motion can be authored and previewed together. A composition instantiates assets with relative transforms, poses or synchronized animations; a target may reference an anchor on another instance. Conceptual example:

    composition open_cupboard
        instance actor asset humanoid
        instance cupboard asset kitchen_cupboard
        play actor.reach
        play cupboard.open
        attach actor.right_hand to cupboard.handle during 0.3s..1.0s

Target following and foot-plant constraints are desirable candidates, not an assertion that Blockbench natively solves arbitrary multi-asset constraints. The plugin may need to coordinate targets and evaluation in the editor.

## Production implications

Evaluate rig motion, FK/IK and composition at requested render times entirely inside Blockbench. Permanent baking into FK keyframes is optional if direct sampling proves sufficient. The runtime consumes sprite frames, layers and timing, not voxel geometry, bones or an IK solver.

Exporting compatible appearance layers using the same concrete rig evaluation, animation sampling and projection enables independent wardrobe/equipment variants. Combined rendering resolves occlusion naturally but can cause combinatorial duplication; synchronized separate layers and depth-aware composition are the preferred direction (see [sprite production](sprite-production.md)).

## Remaining questions

Open: concrete rig and compatibility contracts, part/bone identity, retargeting rules, source format and ownership, time/coordinate conventions, keyframe/interpolation semantics, IK/FK conflicts, unreachable targets and constraint evaluation order, synchronized multi-asset motion, editor preview/export and whether native .bbmodel should be persistent. No custom solver, skinning, physics or cloth simulation is adopted as a requirement.

Revalidate native capabilities against the installed Blockbench version during product design and evaluate actual motion/assets during delivery.

**Authority impact (2026-12-13):** the agreed direction and detailed planning conventions have been promoted into the [product specifications](../specs/dsl-semantics.md) and [architecture](../ARCHITECTURE.md). Earlier tentative syntax and convention questions above are historical rationale, superseded where the authority settles them. Host feasibility and actual asset quality remain unverified. M0001 scope is unchanged.

## 2026-12-17 capability review and next target

Reviewed exact PR #16 baseline `686627cf420b9193505df1cdb020da0a4cc007d8` against [M0005 native investigation](animation-evaluation.md), completed host evidence, [API](../API.md), [architecture](../ARCHITECTURE.md) and actual `src/authoring/lower.ts`, `asset.ts`, `appearance.ts`, `wire.ts`, `src/plugin/solve.ts` and `src/realize/motion.ts`. No new Blockbench execution. The early open questions above are largely resolved: native position-only FABRIK with pole and explicit chain root/end, actual rigid transforms; explicit workbench-owned quaternion/linear/step time sampling and dependency scheduling; native timelines not authoritative; follow/plant and coordinated compositions; deterministic color/depth animation production. Native Blockbench also exposes keyframe easing and scale channels, but the current domain does not promise these. Native IK is position-only in our contract, not verified anatomical limits/orientation retargeting. The important current source gap is high-level physical lowering to one synthesized root, and one-asset preparation of localized effects. Integrate with existing motion rather than implement a new solver. See [Blockbench platform](blockbench-platform.md) and [upstream API](https://web.blockbench.net/docs/) for native background.

Owner accepted current target capabilities: moderately articulated reference humanoid (no finger bones), anatomically differentiated quadruped, mechanical movers including doors, reusable independently authored FK/IK keyframe and procedural TS tracks, coordinated interactions, APNG preview from our existing deterministic frame pipeline. Reference source material may inform independently authored new motion; no importing or redistribution. Exact rig contracts retain current semantics for first results; review concrete limitations before introducing extensions. APNG preview does not replace PNG sprite production. Promote to [target specification](../specs/typescript-authoring.md#m0017--articulated-physical-asset-and-animation-target-owner-agreement-2026-12-17) and [M0017](../milestones/M0017-articulated-physical-assets-and-animation.md); no separate speculative solver spike or economics benchmark.

**Owner clarification (M0017 A1):** This is capability/asset production and review, not an implementer experiment. Numerical/structural inspection and reusable helpers should drive ordinary development; only relevant programmatic renderer/file checks need image bytes. Generate compact reference animation previews for planner/owner qualitative review once the technical result is credible, then iterate specific corrections. Defer executor comparison until a separate milestone. Recorded as operative M0017 acceptance/validation and unified TypeScript target authority.

## M0017 outcome (2026-12-17)

Delivered and accepted articulated physical assets, exact rig contracts, native FK/IK, procedural motion and inspection helpers, seven reference motions and registered APNG previews. See [reference sources](../../productions/motion_reference/) and [review artifacts](references/M0017-animation-review/). Owner accepted the previews, including deliberately modest walk quality at this stage. A3 corrected source-qualified identity, provenance initialization/diagnostics and APNG representation checks. No new solver, advanced retargeting, collision checks or executor comparison. In-place locomotion requires consumer world travel; aggregate APNG memory preflight remains deferred. See [milestone](../milestones/M0017-articulated-physical-assets-and-animation.md) and [ledger](../../.execution/M0017-articulated-physical-assets-and-animation.md) for verification.

## M0018 production outcome (2026-12-17)

The milestone consolidated 28 M0016 library models. The animation productions reused two of these (gondola and capped bottle) and the existing M0017 worker. Detailed motion seeds and analytical feasibility checks yielded compact TypeScript productions for [gondola/bottle](../../productions/m0018/incident.ts) and [running](../../productions/m0018/run.ts), without framework changes. Owner positively assessed the initial APNGs. Focused review added full-joint rotational seam checks, occupied-geometry separation and differentiated ankle/support-point measurements. The new geometry check exposed 0.66 mm shelf penetration after release; a local trajectory correction eliminated sampled intersections (15.287 mm conservative minimum sampled separation). Running sources and APNGs remained unchanged. Final reported native verification: 32,411 assertions, 170.701 s, zero cleanup failures. See [evidence](references/M0018-animation-review/) and [milestone](../milestones/M0018-library-consolidation.md). No independent native rerun or replay of corrected incident by planner. Subsequent self-review found a stale impact boundary; C05 now derives both boundaries from production events and verifies actual native gaps (0.800 mm, 0.000654 rad) within tolerance. Motion tracks unchanged. Sampled collision and shoe-roll measurements do not prove continuous clearance or no-slip contact. No prompt or public helper changes justified by this single production. Owner-agreed next capability work: retargeting and orientation-aware IK, not implemented here.
