# Animation evaluation — Step 1 investigation report

**Milestone:** [M0005](../milestones/M0005-animation.md) Step 1 (INV-01..04). **Date:** 2026-12-14. **Baseline:** `790185e`. **Status:** investigation complete; awaiting owner decision. Non-authoritative research: nothing here changes operative specs or product code.

## Summary and recommendation

Recommendation: **a hybrid (candidate C) whose single authoritative evaluator is an explicit DSL-time sampler, with native transforms and IK doing only the FK/IK solve for each requested instant.** Visual inspection for agents is **PNG contact sheets of arbitrary timestamps** through the existing private renderer. A native timeline is, at most, a *derived, inspection-only* artefact on a separate project, never the source of truth.

Why, in one paragraph: a native timeline (A) can reproduce transforms *only* if per-animator quaternion interpolation is switched on, and even then it cannot express the DSL clock rules (late start holds rest, loop at exactly `D`, `once` skipping), follow/plant activation windows, or the plant's start-time hold; it also snaps keys within 1/1200 s. The explicit sampler (B) matched closed-form oracles to ≤1.8e-15 and the native solver reproduced every IK target space to ≤1e-4, so the native host remains the right *solver*, not the right *scheduler*.

## Method and evidence labels

Every number below is a **runtime observation** on Windows 11, Blockbench Desktop 5.2.4 (Electron 43.4 / Chromium 150, THREE r129), Generic Model (`free`), Bun 1.4.5, using the installed bundle, unless labelled *source* (native function text read at runtime via `Function.toString()` from `app.asar/dist/bundle.js`; no upstream code copied), *assumption*, or *proposal*. Reproduce with [`animation-probes/`](animation-probes/README.md) (`bun run docs/research/animation-probes/run.ts`); the full run was repeated after final formatting with no experiment errors, graceful shutdown and 0 cleanup failures. Oracles are independent closed-form/analytic computations, not the sampler under test.

## INV-01 — Native capabilities (E1, source)

- *Observed:* `Animation`, `Keyframe`, `BoneAnimator`, `NullObjectAnimator`, `Timeline`, `Animator.preview()` are callable. Evaluation at an arbitrary time works **in Edit mode** (`anim.select(); Timeline.setTime(t); Animator.preview()`), no Animate-mode switch. `anim.remove(false)` restores mode, time, animation list, undo depth and saved flag exactly. Animations serialize into the compiled `.bbmodel`.
- *Source:* Generic Model flags: `quaternion_interpolation:false`, `per_animator_rotation_interpolation:true`, `animation_loop_wrapping:false`, `euler_order:ZYX`, `animation_files:false`. `BoneAnimator.displayRotation` **adds** Euler components to the mesh rotation (not Rrest·Roffset) unless the animator has `quaternion_interpolation=true`, where `Keyframe.getFixed` uses Q(fix_rotation)·Q(offset) with slerp. `Math.epsilon(keytime,t,1/1200)` snaps to a key within ≈0.83 ms. `Timeline.setTime` is limited to 0..1000. `stackAnimations` skips `loop=="once"` past the end. `NullObjectAnimator.displayIK` returns early when the controller has no keyframes, resets chain bones to rest rotation, runs FABRIK, adds a 0.0017 pole hack. `Timeline` playback advances only in Animate mode.
- *Observed constraint:* native meshes exist only for the **selected** project; all native reads must happen inside one `inProject()`.

## INV-02 — Candidate comparison (E2, E2b, E3, E7, E8)

All values are max difference to the closed-form oracle.

| Case | A native, default Euler | A native, per-animator quaternion | B explicit sampler | Expected (DSL) |
|---|---|---|---|---|
| Hinge/child frames, keys and fractions | up to **4.14** (wrong even at endpoints; midpoint Euler ≈ Y0 vs DSL Y180) | ≈3e-10; midpoint 2e-16 | ≤1.8e-15 incl. out-of-order/repeated seeks | shortest-path slerp, Rrest·Roffset |
| ±0.0005 s around a key | – | **6.2e-4** (snap window) | exact | continuous |
| Step boundary | – | boundary shifted ≈0.4 ms early (error 1.0) | exact | key at its time |
| Loop seek at raw time | – | matches except exactly `t=D`: **2.35** (last-key value) vs wrap to 0 | exact | wrap to [0,D) |
| Nonloop past end | `hold` ok; `once` → rest: **2.8** | same | exact clamp | exact terminal value |
| Late clip start (0.25) | native shifted keys hold first key before start: **4.14** | same | matches rest | instance pose/rest before start |

Caller-wrapped time makes native loop match, so the wrap rule can live in the evaluator regardless.

**IK, three target spaces (E3/E3b).** Native controller keyframes placed in the three holders (local = chain-root parent bone, asset = instance frame group, composition = top-level root NullObject) reproduce all spaces on a rotated instance with a rotating chain-root parent: end error ≤1e-4 (FABRIK tolerance ≈6e-5), elbow vs analytic two-bone/pole ≤1e-4; A ≡ B to 5e-10 at all tested times. An FK offset on a chain bone does not change the converged solution (6e-5). Unreachable target: both stretch to full reach (1.75); native gives **no diagnostic**, the product reports `unsatisfied` error 8.25, so residual reporting must stay external.

**Composition limits of A (E8).** A native hierarchy follow (controller parented to the prop bone) keeps the hand on the handle at **every** time, including where the DSL says follow is inactive (error ≈3e-5 at t=0, 0.3); no activation window, no plant. Stacking hazard: an explicit 15° head sample plus a native 30° key gives 45°, so a native animation must never run on a project holding explicit samples.

**Derived native timeline (E7).** Baked quaternion keyframes are exact at sample times (≈5e-10). Naive baking leaves mid-sample error 0.22–0.26 at 8/24/60 fps (keys 55/150/365) because of discontinuities at clip start and follow boundaries; boundary-aware bake (extra keys at b−δ, b, b+δ, δ=0.002 s > snap window) gives 0.0092 (24 fps chord error; the ±δ windows still carry 0.257). 190 keys at 24 fps. Native timer playback advanced only 0.0009 s in 600 ms in Edit mode and 0.584 s in Animate mode, so playback requires Animate mode.

| | A native | B explicit | C hybrid |
|---|---|---|---|
| DSL fidelity | needs quaternion flag; fails clock rules, constraints | full (oracle-exact) | full (explicit authoritative) |
| Random access | yes (≈1 ms seek) but snapping | yes | yes |
| Constraints | cannot express follow/plant windows | scheduler needed | same as B |
| Native playback | native | none | derived, inspection-only |
| Cost/complexity | low but wrong | sampler + scheduler | B plus bake path |

## INV-03 — Composition, alignment, random access (E4, E5, E6, E10, source)

Prototype scheduler per instant: baseline pass → plants (start-time baseline recomputed by evaluating the start instant, cached) → follows in dependency order (target anchor read from the native scene) → frozen initial placements from t=0.

- Moving prop anchor vs independent oracle ≤2e-16.
- **Follow** over the inclusive window [.5,.9]: end-to-handle ≈4–5e-5 inside; **0.26 at t=0.3 and 0.50 at t=1.0** outside, so the window is genuinely discriminated. The example `green_reach` follow is a no-op (target equals handle), so a moving contrast is required for any Step 2 check.
- **Plant** by cold-cache direct seeks at t=.7,.9,.6,.5 then 1.0/.4: end vs held start-time baseline ≈3.5e-6, vs the track 0.075/0.15/0.037, and returns to the track after. Random access therefore works without playing through time.
- **Initial alignment** with a non-rest time-zero clip: handle-vs-grip frame diff 4e-16 at t=0, 0.457/0.737 at t=0.5/1.0 (initial-only, as specified). Placement computed from the time-zero clip differs strongly from rest placement (prop (0.32,0.81,0.81) vs (−0.40,0.0625,0.128)), so the t=0 evaluated frame must feed placement.
- Applies per evaluation: 1 baseline, 2–3 with constraints.
- Diagnostics: existing `composition.constraint-conflict` and `composition.follow-cycle` fire; unreachable follow reports `unsatisfied` (error 2.85, distance 3.6 vs reach 0.75) only inside its window. Compilation has no partial success (an invalid composition fails the document).
- Events: analytic design verified (offsets applied, declaration order for simultaneous events, loop event at `D` mapped to 0 and de-duplicated, one emission per iteration). *Not a native feature.*

**Visual evidence (E5)** — private-renderer frames, solved poses, time-indexed:

| Moving follow, motion | rest | Plant | Aligned | Existing static preview |
|---|---|---|---|---|
| ![](../images/m0005/moving-follow-motion.png) | ![](../images/m0005/moving-follow-rest.png) | ![](../images/m0005/plant-motion.png) | ![](../images/m0005/aligned-motion.png) | ![](../images/m0005/product-static-preview.png) |

Covered-pixel counts are identical across plant t=0.5/0.7/0.9 (4181, held pose) and differ at 0.4 and 1.0. The existing static path refuses (`realize.motion-unevaluated`); with `staticInspection` it warns `preview.motion-unevaluated` (2 clips, 1 constraint).

**Costs and isolation (E6).** Open ≈180–365 ms. 75 evaluations: mean in-page 11.5–12.4 ms (plan 0.4, host solve/apply ≈11, ≈1.7 applies). Round trip ≈80–90 ms when another project is selected because project select/restore ≈75 ms, so frames must be **batched inside one select**. Sheet frames when switching: eval ≈61–82 ms + render ≈63–88 ms; with the project already selected, render ≈11–13 ms and eval 8–30 ms. Same-time repeat max diff 0. Bystander project (selection, mode, time, animations, node registry, camera, saved flags, heap) unchanged after evaluate/render/close; no leaks.

## Limitations and not verified

Not verified: animated-image (GIF) client support or encoding; paid-model recognition of sheets; failure injection mid-evaluation beyond M0004 coverage; runtime behaviour of multi-chain overlapping cycles (static diagnostics only); hidden/minimized windows; composition-space follow whose placement is itself IK-dependent; plant baseline when it interacts with other constraints. Numbers are single-workstation, un-gated observations. Prototype scheduler and sampler are research code, not designs ready to land.

## Proposed Step 2 design (*proposal*)

1. **Evaluator ownership:** pure host-free sampler in `src/realize` (clock, channel precedence, slerp/step, events, root metadata) producing `ResolvedPose`s; one function `evaluateAt(composition, t)` shared by preview, MCP and future production.
2. **Native role:** `planRealization`/`repose` do FK/IK; no native timeline in the evaluation path.
3. **Order:** baseline → plants (cached start-time baseline) → follows in dependency order → read anchors/roots; initial placements frozen from the t=0 evaluated frame.
4. **Batch capture:** many timestamps inside one `inProject`, non-mutating, restoring state; residuals/`unsatisfied` reported from the product solver.
5. **Preview:** contact-sheet PNGs by timestamp list through the existing renderer/MCP image result; optional derived native inspection project (rest-baseline, per-animator quaternion, boundary-aware bake, Animate mode only) only if the owner wants it.
6. **Oracles:** closed-form hinge/arm, follow/plant residuals incl. outside-window contrast, moving-target fixture, alignment frame equality, event tables, bystander/state-isolation checks, covered-pixel contrast at selected frames; one real-host group plus pure unit tests for sampler/events.

## Material owner decisions

1. Accept explicit-evaluator authority (C), or require native-timeline fidelity (then A is infeasible for constraints).
2. Ship a derived native inspection/playback project at all, and accept Animate-mode-only playback.
3. PNG contact sheets only, or add an animated-image format (GIF unverified).
4. Treat the 1/1200 s native snap as acceptable for the derived timeline only.
5. Explicit-vs-native playback consistency policy (inspection only, not authoritative).
6. Plant baseline definition when other constraints interact.

## Step 2 readiness

Ready for planning review. No blockers.

## Owner decision after Step 1 (2026-12-14)

The investigation at `43698d03d3babfd592c017ca17ae5fa73c86037a` was accepted. The owner requested final implementation planning after the review's four recommendations: explicit authoritative DSL-time evaluator with native FK/IK; plugin-driven play/pause/seek on the evaluated native scene (no baked timeline); exact timestamp PNGs and temporal contact sheets, no GIF; plant capture at its start with other applicable nonconflicting dependencies respected before its own override. These conclusions are promoted to [M0005 A1](../milestones/M0005-animation.md), [architecture](../ARCHITECTURE.md) and [DSL semantics](../specs/dsl-semantics.md); they supersede the tentative derived-timeline proposal and open decision list above. The prototype's instance-level ordering, unconstrained plant baseline, event payload omission and timestamp/name deduplication are not accepted implementation semantics. Plugin-driven playback and interacting dependency cases still require real-host implementation evidence. No additional investigation gate.
