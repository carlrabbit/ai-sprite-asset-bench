# Animation authoring

Use this guide to design motion, not as a second API specification. See [API](API.md#motion), [domain semantics](specs/dsl-semantics.md), [physical production](PHYSICAL-AUTHORING.md#articulated-source-production) and [review](REVIEW.md). Sources are trusted TypeScript; native Blockbench FK/FABRIK and the explicit-time evaluator realize them. Motion is not authored in a native timeline.

## Design the motion before choosing tracks

State physical intent, duration, start/end state, contact points, moving reference frames and whether the motion loops. Sketch phases and important poses, then determine which quantities must be invariant. For a character, consider weight transfer, anticipation, recovery, torso/head counter-motion and silhouette. For machinery, consider actual pivots, travel limits, clearances and acceleration. These are design considerations, not universal numerical thresholds. Study real motion or licensed reference material as observation; independently author the source rather than importing third-party clips.

## Rig and asset design

Keep the named contract, concrete rest rig, physical geometry and clip separate. Use the existing contract when compatible; do not introduce a new skeleton just to change appearance. `jointRig` accepts absolute rest joint positions in cm; domain motion distances and anchor offsets are meters. Y is up, +Z forward, anatomical left +X. Place joints at actual articulation centers, bind component subtrees to the appropriate bones, preserve overlap at joints and expose frame anchors for soles, grips and attachments. Inspect rest geometry and actual anchor transforms before animating. Rig hierarchy is not render partition hierarchy.

## Choose the motion mechanism

| Mechanism | Use |
|---|---|
| FK rotate/translate | Known joint angles, hinges, head motion, arm swing, root motion |
| Positional reach | A limb end must reach a position, orientation unimportant |
| Oriented reach | A wrist, foot or terminal anchor must reach a complete frame |
| Follow | Contact with another moving instance's anchor |
| Plant | Hold a chain end at its captured start position |
| Procedural TypeScript | Reusable phase, easing, trajectory and geometry calculations generating ordinary tracks |

Use asset space for actor-relative goals, local for chain-root-parent-relative goals, composition for scene-fixed goals. Design matching entry and exit poses when changing between reach and follow/plant. Consult [target precedence and evaluation](specs/dsl-semantics.md#5-poses-and-animation) before combining FK and IK. No automatic collision avoidance, joint limits or coupled whole-body solve.

## Cyclic locomotion

Define cycle duration D, duty factor d (stance fraction), half stroke A and lift L. Use `stepOffset`, `cyclePhase`, `stepBreakpoints`, `periodicKeys` and `nominalSpeed`. For the helper's constant stance velocity, nominal speed is 2A/(dD). In-place animation moves feet backward during stance and forward during swing; engine travel is a separate choice. Offset phases by half a cycle for a symmetric biped; for quadrupeds explicitly design four leg phases for the chosen gait. A symmetric biped with d below 0.5 has flight intervals; above 0.5 it has double support. This alone does not establish a convincing gait.

Choose stride and pelvis height within actual limb reach. Design knee bend/pole, swing clearance, strike, roll and toe-off using shoe geometry, not ankle height alone. Use actual pitch-dependent support height or explicit FK compensation. Coordinate pelvis, arms and trunk; avoid identical rigid limb swings. Sample phase breakpoints as well as regular times. Verify both support and flight, limb lengths, residuals, every joint at the seam, and distinguish ankle slip from rolling contact. A numerical pass is not proof of natural weight transfer.

## Mechanical motion and coordinated objects

Place a hinge bone on the physical pivot and bind the moving leaf; a slider uses translation along its travel axis. For a rigid root rotating about a fixed point P in its parent frame, compensate translation by P minus R(P) when the rest root is at the origin. For other rest transforms derive the equivalent frame composition. Design support, release, flight, impact and settling as explicit phases, with events as metadata. Check actual occupied geometry near contact; an AABB overlap is not proof of intersection. The gondola incident is a sampled authored trajectory, not a physics simulation.

## Oriented interactions

A terminal grip frame G relative to wrist J is not necessarily at the wrist pivot. For desired world grip T, the solver aims the terminal pivot at T times inverse(G), then corrects terminal rotation under the actual solved parent. Use `orientedReach` with [time, position, orientation] keys and optional terminal anchor; `easedPoseKeys` generates eased position and quaternion-interpolated orientation keys. `composePose` and `invertPose` express rigid frame composition in meters and Euler degrees.

For a moving handle use oriented follow with a source terminal anchor and a target-local mating offset. Choose the mating frame from actual hand and handle geometry, not just coincident anchor positions. Check approach, hold and release, grip residual, clearance and pose continuity. Two hands can follow independent targets on a case; this is not a coupled solver. Keep targets reachable and check actual geometry and contact throughout motion.

## Retargeting

Exact contracts remain the default. Use `retargetClip` for explicit authoring-time adaptation to a compatible target rig, including base pose, keys, events and timing. Map every active channel and every ordered joint of a mapped IK chain. Do not infer anatomy from names. Use explicit displacement scale and basis, anatomical position references and (for oriented anatomical targets) separate source/target orientation references and orientation basis. Preserve external targets unchanged. Root travel defaults to absolute scale; decide stride, lift and pelvis scaling explicitly. Recompute geometry-dependent shoe support or other compensation via explicit replacement tracks with rationale. A serial split uses aligned axes and nonnegative weights summing to one; quaternion power is applied after interpolation. For example, splitting a 60-degree turn evenly gives two 30-degree turns about the same axis. A continuous turn from 170 to 190 degrees crosses the principal half-turn branch and is not supported by this split representation; do not disguise it by adding keys. See the [normative rules](specs/dsl-semantics.md#5-poses-and-animation). No cross-anatomical transfer, implicit runtime adaptation or automatic composition retargeting.

## Numerical development and review

Use direct CLI or MCP source selection and exact-time evaluate with joints; see the [production commands](PHYSICAL-AUTHORING.md#articulated-source-production). Standalone Bun imports require source registration. Inspect actual native samples with the API's inspection helpers. Define tolerances appropriate to the brief; existing reference tolerances are examples. Check reachability, orientation residuals, segment invariance, contact and clearance, seam and shuffled/repeated samples. Inspect boundary samples around constraints and impacts. Produce registered APNGs and contact sheets for qualitative review; color/depth PNGs and manifests remain game outputs. Review weight, rhythm, silhouettes, joint cohesion and convincing interaction; do not repeatedly inspect images during routine technical development.

## Compact worked patterns

These excerpts are adapted from the linked executable sources. Names such as cupboardRig, FOLLOW and HANDLE_OFFSET refer to those sources, not new standalone assets.

### Hinge: known pivot and angle

The cupboard rig places the hinge at the leaf pivot and binds the leaf subtree to it. The stationary carcass stays on the root. Once that rest binding is correct, the clip is just one FK channel:

```ts
animation({
  key: "door_open90",
  contract: cupboardRig.contract,
  duration: 0.9,
  loop: false,
  tracks: [rotate("hinge", easedKeys([
    [0, [0, 0, 0]],
    [0.9, [0, -90, 0]],
  ], 8))],
});
```

Check the fixed hinge and the handle's circular path. See [doors](../productions/motion_reference/doors.ts) and [cupboard rig](../library/model/cupboard/rig.ts).

### Walk: phase to target trajectory

From the [humanoid walk](../productions/motion_reference/humanoid.ts), one leg's target can be generated as follows (the other leg uses offset 0.5 and negative X):

```ts
const step = { duty: 0.62, halfStroke: 0.2, lift: 0.1 };
const keys = periodicKeys(1, {
  samples: 24,
  breakpoints: stepBreakpoints(step.duty, 0),
}, p => {
  const [dy, dz] = stepOffset(cyclePhase(p), step);
  return [0.1, 0.09 + dy, dz];
});
const leftLeg = reach("left_leg", "asset", keys);
```

This is only the leg target, not a complete walk. The reference adds pelvis drop, foot compensation, counter-swing and both sides' breakpoints. Inspect native ankle/sole positions during stance, knee bend, swing clearance and loop seam before reviewing the rendered rhythm.

### Moving grip: mate frames, not pivots

From the [oriented cupboard](../productions/m0019/cupboard.ts):

```ts
follow(
  "actor", "left_arm",
  { instance: "cabinet", anchor: "handle" },
  FOLLOW[0], FOLLOW[1],
  { anchor: "left_grip", offset: HANDLE_OFFSET },
);
```

Choose HANDLE_OFFSET in handle-local coordinates so the actual fingers contact the bar without embedding. Derive the approach and release endpoints from the same mating frame at the boundary times. Evaluate just before, at and after each boundary; inspect grip position/angular error and clearance during the hold.

### Retarget: preserve intent, replace geometry compensation

From [compact locomotion](../productions/m0019/locomotion.ts):

```ts
retargetClip({
  key: "compact_walk",
  clip: walk,
  source: humanoidRig,
  target: compactWorker.rig as RigDef,
  joints: sameJoints(HUMANOID_JOINTS.map(([name]) => name)),
  translations: { pelvis: { scale: pelvisScale } },
  replace: [compactLegs(walk, () => 0)],
});
```

The reference computes pelvisScale from the actual leg-length ratio. compactLegs removes the source leg target and foot rotation channels and replaces them with oriented ankle targets using the target shoe's support height. Upper-body tracks and timing are mapped rather than regenerated. Verify the target's actual support and seam, not only that the new clip resolves.

## Executable reference index

| Technique | Source | Evidence |
|---|---|---|
| Biped walking, reaching, breathing | [humanoid](../productions/motion_reference/humanoid.ts) | [M0017](research/references/M0017-animation-review/) |
| Quadruped gait, head/tail motion | [quadruped](../productions/motion_reference/quadruped.ts) | [M0017](research/references/M0017-animation-review/) |
| Hinges and sliders | [doors](../productions/motion_reference/doors.ts) | [M0017](research/references/M0017-animation-review/) |
| Position follow and planted feet | [interaction](../productions/motion_reference/interaction.ts) | [M0017](research/references/M0017-animation-review/) |
| Pivot compensation, release and flight | [incident](../productions/m0018/incident.ts) | [M0018](research/references/M0018-animation-review/) |
| Running, flight and foot pitch | [run](../productions/m0018/run.ts) | [M0018](research/references/M0018-animation-review/) |
| Offset oriented grip | [grip](../productions/m0019/grip.ts) | [M0019](research/references/M0019-animation-review/) |
| Moving oriented handle | [cupboard](../productions/m0019/cupboard.ts) | [M0019](research/references/M0019-animation-review/) |
| Independent two-handed carry | [shipping case](../productions/m0019/shipping_case.ts) | [M0019](research/references/M0019-animation-review/) |
| Proportion and structural retargeting | [rigs](../productions/m0019/rigs.ts), [locomotion](../productions/m0019/locomotion.ts) | [M0019](research/references/M0019-animation-review/) |

The sources and measured evidence are authoritative examples, not mandatory templates.
