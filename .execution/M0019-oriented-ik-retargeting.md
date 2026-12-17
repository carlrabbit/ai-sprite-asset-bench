# M0019 execution ledger

State: A2 corrections pending after first planner review. REV-01 and DOC-01 are open.
Intended executor: Claude Sonnet (owner selection, observational metadata only).
Actual executor: a Claude Code agent. Environment: Windows 11 Pro, Bun 1.4.5,
Blockbench 5.2.4; no persistent installation or host change.

| ID | Outcome | Status | Evidence |
|---|---|---|---|
| AC-01 | Native FABRIK orientation feasibility | delivered | Feasible. `checks/grip.json`: offset grip under a turned chest and a turned instance, anchor error 0.05 mm / 0 rad, segment variation below 1e-15 m. `checks/grip-unreachable.json`: reported `unsatisfied` (1.85 m), orientation still applied. |
| AC-02 | Oriented targets and anchor following | delivered | `orientedReach`, oriented pose targets, `follow(..., {anchor, offset})`. Cupboard grip error 0.06 mm / 3e-8 rad over 37 held samples; position-only targets unchanged. |
| AC-03 | Scheduling, diagnostics and existing semantics | delivered | Unit: `tests/unit/motion/oriented.test.ts` (terminal writes, zero-offset reads, conflicts, cycles, precedence, boundaries). Native: a follower of a wrist anchor, reversed request order, unreachable residual and cycle refusal through MCP. |
| AC-04 | Proportion, basis and base-pose retargeting | delivered | `retargetClip` (`src/author/retarget.ts`); hand-written fixtures in `tests/unit/motion/retarget.test.ts`; walk and run on a compact rig (`checks/compact-*.json`). |
| AC-07 | Structural serial-split retargeting | delivered | Lower spine split 0.5/0.5 as an exact per-track quaternion power. Unit fixture with noncommuting keys; `checks/split-spine.json`: shared joint angle difference 4e-8 rad for breathing and walk. |
| AC-05 | Reference rigs and convincing animations | delivered; quality judgement is REV-01 | `productions/m0019/`: stationary grip, oriented cupboard, two-handed case, compact walk and run, split-spine walk and breathing. |
| AC-06 | Numerical and publication verification | delivered, with the launch deviation below | `docs/research/references/M0019-animation-review/` (index, checks, APNGs, contact sheets); color/depth packages produced and closed-package checked for all seven references. |
| C01 | Diagnose and correct combined native production failure | pending | |
| C02 | Validate complete ordered IK chain correspondence | pending | |
| C03 | Explicit anatomical orientation reference mapping | pending | |
| REV-01 | Planner qualitative and technical review | pending | |
| DOC-01 | Planner authority reconciliation and closure | pending | |

Paths under `checks/` are relative to the review folder above.

## Native measurements

| Reference | Result |
|---|---|
| Compact run | lowest shoe -0.06 mm, flight clearance 35 mm, ankle slip 0.08 mm, seam 0 m, nominal speed 1.81 m/s |
| Compact walk | lowest shoe -0.06 mm, ankle slip 0.06 mm, nominal speed 0.57 m/s |
| Split-spine walk | lowest shoe -0.24 mm, ankle slip 0.06 mm |
| Cupboard | hand within 0.05 mm of the bar's front face, planted sole drift 0.95 mm, window boundary steps at most 0.04 mm |
| Shipping case | grip error 0.06 mm, deepest hand penetration 0.01 mm, travel (0, 0.10, 0.04) m and 10 degrees yaw as authored |

## Verification runs

- `bun run typecheck`, `bun run build`, `bun run check:catalog` (66 records): pass.
- `bun run lint`: pass with two `noExplicitAny` warnings in `integration/groups/mcp.ts` that
  predate this work.
- `bun run test:unit`: 462 pass, 0 fail.
- `bun run test:integration:blockbench oriented`: 1 pass, 24773 assertions, cleanup failures 0.
- `bun run test:integration:blockbench articulation`: 1 pass, 32411 assertions, cleanup
  failures 0.
- `bun run test:integration:blockbench articulation oriented` (one launch): FAILED late in the
  run with `preview.too-many-lights` ("supports at most 0", `MAX_FRAGMENT_UNIFORM_VECTORS null`)
  while producing `spine-walk`, which is what a lost WebGL context looks like. Each group passes
  in its own launch. The cause was not investigated.

## Deviations from the seeds

- Cupboard mating frame: the hand lies flat on the front of the bar, fingers toward the free
  edge, grip 4 cm out from the handle anchor (seed suggested a 90 degree pitch). Chosen so that
  hand boxes clear the leaf; measured above. The resolved handle anchor is 3.5 cm from the hinge
  plane (seed arithmetic said 3 cm); the resolved value is used.
- Shipping case: fingers forward, palms inward. The case yaws about its own middle through a
  compensating root translation on eased keys. The head looks down 18 degrees; no torso lean.
- Serial split is an exact `fraction` on the retargeted rotate track, not a baked
  approximation.
- A static cycle check gives oriented follows no on-pivot exemption, because terminal
  correction reads the target bone whatever the anchor offset is.
- The variant rigs are carried by their assets and not exported on their own: a standalone rig
  lacks the grip anchors that the asset fills from the hand frame.
- Existing sources touched: `library/model/humanoid/model.ts` now builds through `figureModel`
  (the worker's resolved fingerprint was unchanged); `productions/m0018/run.ts` exports `STEP`,
  `OFFSETS` and `pitch`.

## Limitations

- No joint limits or anatomical feasibility: terminal correction can produce any wrist or ankle
  twist the target asks for.
- Both-hand carrying is two independent follows; there is no coupled solve.
- Retargeting is explicit per joint and chain; compositions are not retargeted automatically.
- Write conflicts and invalid mappings are exercised by unit tests, not natively.
- Native geometry checks use evaluated joint transforms applied to authored boxes; publication
  checks confirm registered color/depth files and changing animation frames, not geometry
  recovered from pixels.
- The implementer looked only briefly at three contact sheets; no APNG review was done.
- Color/depth packages (18 MB) are not tracked; the `oriented` group regenerates them.

## Documentation synchronization hints for the planner

- Authoring API (`docs/specs/typescript-authoring.md`, `docs/AUTHORING.md`): `orientedReach`,
  `easedPoseKeys`, `composePose`, `invertPose`, pose/track `orientation` and `anchor`,
  `follow` orientation argument, `retargetClip`, `sameJoints`, `eulerBasis`.
- Semantics and diagnostics: track `fraction`; `motion.target-channels`, `motion.fraction`,
  `motion.unknown-anchor`, `motion.anchor-not-terminal`; the `retarget.*` codes.
- `docs/ARCHITECTURE.md` and `docs/API.md`: terminal correction after native FABRIK, scheduled
  end-bone write; `ik[].oriented` results and the 0.01 rad tolerance.
- `docs/REVIEW.md`: the oriented review folder and group. Reference topic summaries in
  `src/mcp/reference-topics.ts` may mention oriented follow once the prose exists.
