# Animation evaluation — investigation starting points

Captured 2026-12-14, after M0004. This document is a research starting point, not operative architecture or proof of native motion support. Extend it with Step 1 comparative findings. See [M0005](../milestones/M0005-animation.md) for the authorized investigation, representative probes and decision checkpoint.

## Existing code and host

- M0002 resolves pose, animation, tracks, events and composition constraints; `src/dsl/motion.ts`, `src/dsl/scene.ts`, `src/dsl/model.ts` are the current source model. [DSL semantics §§5–6](../specs/dsl-semantics.md) are the evaluation reference. In particular shortest-path quaternion interpolation, channel replacement/fallback, continuous seconds and start-time plant holds must not be delegated to incompatible host defaults.
- M0003 `src/realize/plan.ts` and `src/plugin/realizer.ts`: static plans, native world transforms, `solveStaticIk` creates a temporary one-key native animation, invokes controller `displayIK()` (FABRIK), bakes rotations and removes the animation. `settleStatic` uses evaluated anchors for full-frame alignment. Actual native dynamic motion not yet verified.
- M0004 private native renderer in `src/plugin/preview.ts`, `operations.ts` preview, native project selection/restoration and MCP image results already delivered. Static inspection deliberately marks animated composition clips/constraints unevaluated.
- Existing worked example includes shared clip `reach` (0.8 seconds, head FK and right-arm IK target, event at .4) and `green_reach` / `blue_reach` compositions, prop handle at (-.35,.9,.35), follow interval .4.. .8, same profile and concrete rig. It is a useful shared representative input but the fixed final target equals the prop handle; add a moving/offset anchor contrast so a no-op follow cannot pass.

## Version-matched native source leads (planner inspected, no host execution)

Upstream [Blockbench v5.2.4](https://github.com/JannisX11/blockbench/tree/v5.2.4):

- [animation.js](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/animation.js): Animation construction/selection, animator creation via getBoneAnimator, IK sampling path around 170–200, select path around 210–253 (timeline length/time changes). Do not assume native selection or playback time can be changed without affecting editor state.
- [timeline_animators.js](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/timeline_animators.js): BoneAnimator displayRotation/displayPosition around 375–423 and interpolation from 424, step branch near 484, quaternion interpolation around 515–521 controlled by format/per-animator flags. This establishes that quaternion interpolation exists, **not** that Generic Model uses it in the required mode or composes rest offsets exactly. Verify actual flags, key representations, native transforms, timeline snapping and solver call order on installed host.
- [keyframe.js](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/keyframe.js): Keyframe/getFixed around 297–320 and interpolation enum; inspect step endpoint handling, fixed/native rotation conventions and first/last keys.
- [animation_mode.js](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/animation_mode.js): native animator evaluation, displayFrame and displayIK around 330–348, preview around 366, selection/mode interactions. Check whether a requested time can be evaluated without entering Animate mode or altering the visible project; observe actual state.
- [fabrik.ts](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/fabrik.ts): native positional solver and pole handling. Use actual native behavior; no new solver merely to avoid investigation.
- [timeline.js](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/timeline.js), [animation_codec.ts](https://github.com/JannisX11/blockbench/blob/v5.2.4/js/animations/animation_codec.ts): further leads for seeking, native timeline playback and derived serialization. These files were identified in the version-matched tree; exact behavior still to inspect.

No upstream code has been copied. Respect native API/host license and project MIT license. Native source evidence may guide a disposable probe; it does not replace runtime observation.

## Candidate comparison — pending Step 1

A: native timeline as evaluator. B: explicit DSL-time channel/dependency evaluation with native transforms/IK. C: hybrid authoritative sampler with native evaluation/derived timeline for inspection. Keep product semantics constant and compare the same meaningful native fixtures, exact time/state and rendered output. The eventual authoring and production path must share the same authoritative evaluated scene.

Record measured APIs, expected/observed transforms, time seeking, IK residuals, coordinated constraints and state restoration, representative preview samples, timing and actual limitations; clearly distinguish checked results, source evidence and proposed design. Include trade-offs, recommended route and open owner decisions for Step 2. No final decision recorded yet.
