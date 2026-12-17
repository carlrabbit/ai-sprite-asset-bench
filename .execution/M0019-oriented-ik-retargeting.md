# M0019 execution ledger

State: A2 corrections C01-C03 delivered; awaiting planner review. REV-01 and DOC-01 are open.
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
| C01 | Diagnose and correct combined native production failure | delivered; the GPU hang itself is not explained | The preview context was lost during a GPU engine timeout and the loss was misreported. See "A2 corrections". Combined launch passes: 57181 assertions. |
| C02 | Validate complete ordered IK chain correspondence | delivered | Every chain joint must map one to one, in order (`retarget.incompatible-chain`, path = the joint). Unit: valid, missing, outside-chain and split intermediate. No reference mapping needed a change. |
| C03 | Explicit anatomical orientation reference mapping | delivered | `orientation: { source, target, basis }` on anatomical chain maps. Unit: independent matrix oracle at keys, midpoint and base pose; external targets unchanged; missing and invalid data refused. |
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

## A2 corrections

### C01: established cause

- The original combined run ended 16:51:09 local time. Windows recorded `LiveKernelEvent 141`
  (GPU engine timeout, `WATCHDOG-20261217-1651.dmp`) at 16:51 on the Intel UHD 620 (driver
  31.0.101.2140). It was the only such event that day; the previous ones were 7 and 23 November.
  The match is by time, to the minute.
- Forcing a loss of the private preview context reproduces the original message exactly
  (`supports at most 0`, `MAX_FRAGMENT_UNIFORM_VECTORS null`). So a lost context was misreported
  as `preview.too-many-lights`.
- Ruled out in an instrumented combined run: context accumulation (two private contexts, none
  lost), plugin reload or unload in these groups, a GPU process restart, unbounded growth of
  renderer textures or geometries.
- Not established: why the GPU hung. It could be this workload or another one. The dump was not
  analyzed (needs elevation).

Corrections at the renderer's owner (`src/plugin/preview.ts`, `detail.ts`): a lost context is
reported as `preview.context-lost`; nothing read from it is returned, including a loss between
the colour and depth passes; the dead renderer is dropped and the next request builds a new one.
There is no automatic retry and no limit was changed. Regression in the `preview` group: forced
loss between requests and during a readback. It fails without the fix.

A second, separate defect appeared while reproducing: the `oriented` group did not clear its
review folder, so a rerun failed with `preview.output-exists`. It now clears it at its start.

### C03 notes

- The orientation basis is separate from the position `basis`: one maps reference-local axes, the
  other displacement axes.
- Oriented channels of one anatomically mapped chain must use one target space, since one pair of
  references cannot describe two (`retarget.reference`).

### Verification (A2)

- `bun run typecheck`, `bun run build`, `bun run check:catalog` (66 records): pass.
- `bun run lint`: pass with the two earlier warnings only.
- `bun run test:unit`: 471 pass, 0 fail.
- `bun run test:integration:blockbench preview` (`BLOCKBENCH_GROUPS=preview`): 1 pass, 4750
  assertions, cleanup failures 0.
- Instrumented reproductions of the combined run (before the corrections): one failed on the
  stale review folder, one passed.
- `bun run test:integration:blockbench articulation oriented` (one launch, final code):
  1 pass, 57181 assertions, graceful shutdown, cleanup failures 0.
- Review artifacts: the 21 APNGs, 7 sheets, 9 checks and 7 reference records regenerated by the
  final run are byte-identical to the tracked ones. Nothing under the review folder changed.

## Verification runs (first implementation)

- `bun run typecheck`, `bun run build`, `bun run check:catalog` (66 records): pass.
- `bun run lint`: pass with two `noExplicitAny` warnings in `integration/groups/mcp.ts` that
  predate this work.
- `bun run test:unit`: 462 pass, 0 fail.
- `bun run test:integration:blockbench oriented`: 1 pass, 24773 assertions, cleanup failures 0.
- `bun run test:integration:blockbench articulation`: 1 pass, 32411 assertions, cleanup
  failures 0.
- `bun run test:integration:blockbench articulation oriented` (one launch): FAILED late in the
  run with `preview.too-many-lights` ("supports at most 0", `MAX_FRAGMENT_UNIFORM_VECTORS null`)
  while producing `spine-walk`. Superseded by C01 above.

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

- A GPU reset during a render still fails that request, now as `preview.context-lost`. The host
  hang behind it can recur.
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

- A2: `preview.context-lost` (`docs/MCP.md`); `retarget` chain correspondence and the anatomical
  `orientation` mapping (authoring documents).
- Authoring API (`docs/specs/typescript-authoring.md`, `docs/AUTHORING.md`): `orientedReach`,
  `easedPoseKeys`, `composePose`, `invertPose`, pose/track `orientation` and `anchor`,
  `follow` orientation argument, `retargetClip`, `sameJoints`, `eulerBasis`.
- Semantics and diagnostics: track `fraction`; `motion.target-channels`, `motion.fraction`,
  `motion.unknown-anchor`, `motion.anchor-not-terminal`; the `retarget.*` codes.
- `docs/ARCHITECTURE.md` and `docs/API.md`: terminal correction after native FABRIK, scheduled
  end-bone write; `ik[].oriented` results and the 0.01 rad tolerance.
- `docs/REVIEW.md`: the oriented review folder and group. Reference topic summaries in
  `src/mcp/reference-topics.ts` may mention oriented follow once the prose exists.
