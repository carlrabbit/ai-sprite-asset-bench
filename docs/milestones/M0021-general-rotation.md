# Milestone — General model orientation and sprite production

**ID:** M0021  
**State:** ready  
**Type:** feature  
**Date:** 2026-12-22  
**Product baseline:** main 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74  
**Branch:** planning/M0021-general-rotation (implement on this PR branch)  
**Execution order:** before M0020 visual effects; M0020 stays separate.

## Implementation responsibility

Own complete technical delivery independently. Use the planner's design context, investigate and adapt recommended internal algorithms where evidence supports better solutions, preserve the observable requirements and constraints, and record consequential findings/deviations. Continue useful work if one obligation is blocked; ask the owner only for genuine product decisions, missing information or permission, not for routine technical choices. No live planner dependency or ordinary-implementer requirement to read the vendored guide.

## Goal and target capability

Lift quarter-turn limitations in physical authoring and enable explicit 3D orientation samples in sprite production, using the existing general rigid transformations and evaluated native rendering path. Produce equivalent results when multiple identical objects are statically oriented or animated to those same transforms. Native Blockbench remains the geometry/rig/FK/IK and evaluated transform host; the existing renderer produces sprites. This is a framework capability, not a particle-specific workaround or implementer comparison.

## Architecture, decisions and invariants

The normative detailed contract, technical recommendations, reference models, numerical oracles and verification plan are in [M0021 design seed](seeds/M0021-rotation-design.md) (A–E). Read it. The [research](../research/2026-12-22-general-rotation.md) is historical planning rationale; the milestone and design seed supersede earlier speculative recommendations.

- General rotation: use consistent finite Euler degrees and proper matrix composition, arbitrary derived metric frames, including attachments/support-relative candidate orientations. No voxel resampling, no scale/shear, unchanged local integer geometry and region lattice. Geometry stays component-local through greedy merge, lowering and native realization; reuse existing domain/realize math, native mesh transforms and current motion evaluator. Existing named cardinal helpers remain expressiveness conveniences, not compatibility shims. Explicitly protect near-gimbal-lock compositions, parent/child transforms and actual source-qualified identities.
- Spatial: calculate occupied bounds from actual local geometry under the final composed frame, not repeated AABB projection or allocated bounds. Point queries are local; fit remains conservative rectangular region-local footprints with optional envelope and deterministic region-lattice positioning, positive overlap rejected and touch allowed. No collision/packing/stability solver. Keep explicit authored placement order, candidate or selector semantics, seeded repeatability, diagnostics and no blanket rejection of overlapping authored geometry.
- Appearance: resolve detail in the region/target relative local frame; bind the result to geometry before later transformation. Retain local integer grid-aligned detail, shared region data, ordered cells, no geometric thickness or independent coverage/depth. Common arbitrary rotation cannot invalidate an aligned pattern; shared detail across multiple locally aligned faces remains supported. **Exclude arbitrary non-grid-aligned relative surface mapping and dynamic redistribution after movement.** A bound pattern follows its target through static placement and animation. Preserve exact cell addressing, validate revised wire before native mutation, keep native viewport/base materials/rig save behavior; procedural appearance remains renderer-only. Do not introduce a generalized arbitrary-angle GPU sampler, native detail textures or UV persistence. Recommended per-binding local integer axis/offset mapping in seed B preserves shared grids and existing shader sampling math.
- Production: explicit named whole-target orientation samples in addition to camera directions and animation time, identity default; transform evaluated geometry around common scene registration origin outside motion/IK. No native mutation or animation reevaluation per orientation. World/camera light stays fixed, asset light follows evaluated root; retain current ambient/directional shading, no new lighting functionality. Match actual color/depth meshes, corners, crop, anchors and metadata, not just rotated images. One observable package record per frame/orientation/view/layer; source-qualified model/partition ownership, time/event semantics, signed depth and registration remain intact. Profile previews and published package projections agree. Keep actual resource/encoding limits, cancellation and ownership; no discretionary caps. Empty layers, color-only, failures and native restoration remain correct.
- No backward compatibility requirements: evolve current TypeScript fields, internal data, bridge/tool schemas and publication/wire formats coherently, with maintained sources, fixtures, and generated references updated. No dual-format adapters or migration tools; archived experiment sources and images are historical evidence. Preserve agreed capabilities (including existing animation, FK/IK/retargeting, source identity, attachment, placement, partition and publication semantics), not historical syntax. The milestone/seed override affected quarter-turn-only and old schema clauses in current specs until planner reconciliation. Do not refactor unrelated systems.

## Scope and exclusions

In scope: arbitrary physical child/region/attachment and placement transforms; correct occupied bounds, conservative spatial fit; local detail binding and native realization; explicit whole-target production orientation sampling, metadata, CLI/MCP and preview consistency; compact static/animated reference and discriminating verification.

Excluded: general nonaligned detail mapping, dynamic appearance redistribution, voxel resampling, world collision or generalized packing, new solver/retargeting behavior, arbitrary scale/shear, runtime 3D engine or runtime sprite selection algorithm, automatic exhaustive orientation grids, new lighting modes/emissive materials, particles/transparency, dependency or persistent host changes unrelated to delivery, legacy adapters, packaging/release qualification, executor comparison.

## Acceptance and material obligations

- **PRE-01:** Owner decisions and source/change-impact investigation recorded. (Planner completed.)
- **PRE-02:** Detailed public semantics, recommended algorithms, reference seeds and credible validation route prepared and reviewed. (Planner completed.)
- **AC-01:** General rigid component, candidate and region transforms and attachment/articulation frames; existing local geometry and motion semantics preserved.
- **AC-02:** True transformed occupied bounds, conservative placement footprints, oriented spatial queries and deterministic fit/diagnostics.
- **AC-03:** Local grid-aligned detail bindings, shared appearance and valid native realization under arbitrary transforms, with unchanged cell/storage and rendering semantics.
- **AC-04:** Explicit whole-target production orientations, consistent evaluated color/depth/lighting, root/anchor samples, indexing and publication atomicity.
- **AC-05:** Multi-object static-versus-animated reference fixtures, numerical and real-host validation, and compact visual review evidence.
- **AC-06:** Coherent affected TypeScript source/bridge/CLI/MCP, preview/APNG and inspect integration; maintained assets/catalog and executable examples/tests updated.
- **REV-01:** Planner technical review and owner visual review, focused correction if needed. (Planner/owner.)
- **DOC-01:** Planner reconciles project prose and milestone/ledger, then closes only on authorization. (Planner/owner.)

AC-01–06 must satisfy seed A–E; an equivalent better implementation is welcome with evidence. A running native preview alone, a compiled TypeScript source alone, or only comparing two possibly incorrect renders is insufficient. Supply actual transformed geometry, independent numeric checks, valid local detail and registered sprite production.

## Execution obligation ledger

[Tracked ledger](../../.execution/M0021-general-rotation.md) seeded with all IDs. Maintain it during execution, preserve useful resume context and truthful dispositions. No one-test-per-obligation mapping; tests target high-impact failure modes across outcomes. Technical handoff follows completed AC obligations; REV/DOC remain planner-owned pending until review/closure. No merge or closure authorization.

## Validation

Use the concrete [seed D/E](seeds/M0021-rotation-design.md#d-reference-fixture-and-discriminating-verification). Important failure modes: rotations accidentally composed as angle addition or converted at every level; sparse geometry or inverse rotations inflated by intermediate AABBs; boundary numerical rounding changes placement or cell ownership; static detail rejected in a common rotated frame or mirrored on a shared cardinally rotated face; resident layer grids duplicated per face; malformed bindings mutate host; an orientation rotates camera instead of scene or rotates only color/corners, and anchor/light/depth metadata mismatches; output filenames collide, failed later orientation leaves partial package or native state changed; CLI/MCP divergence.

**During implementation:** affected Bun tests, build/typecheck and targeted Biome. Use the existing pure test suites for authoring orientation/spatial/placement/appearance/wire, domain/realization/motion and preview/production. Add focused contrasting inputs and numeric oracles from seed; no arbitrary angle matrix or new global validation subsystem.

**At technical completion:** run `bun run check:static` (build, typecheck, lint, catalog, pure suite) once. Run affected real infrastructure test files for authoring CLI/contracts and MCP/reference changes (source loading/output where impacted). Add the selectable `rotation` real-host group and run `bun run test:integration:blockbench rotation authoring production preview articulation` in one owned launch; widen for genuinely affected shared motion/IK/retargeting or other native boundaries based on actual changes. Do not repeatedly run unrelated full host/provision/failure-probe suites. The reference is two decorated carriers including a shared patterned sign with a cardinally rotated board, three boxes, two partitions, a known final pose; use actual native geometry/anchor and interior color/depth oracle, compare static vs animated evaluated transformations, verify orientation packaging and failure restoration. Compact contact sheet/APNG and numerical JSON evidence for planner/owner, no routine implementer visual-scanning loops. Check affected generated catalogs and maintained executable sources. Report commands, actual outcomes, timings, evidence and any genuinely deferred checks.

**Execution/verification feasibility:** model-independent planner/implementer handoff. Intended executor owner-selected autonomous coding agent in existing local Windows 11 interactive dev environment with repository write access and shell, Bun and installed Blockbench Desktop 5.2.4 (actual version record). Checked in repository: source paths, unit and CDP real-host tests, named group loader, package scripts, existing pure math, native layout/mesh rotation, wire, resource checks and artifact helpers. Documented from earlier accepted M0017–19: actual native FK/IK, appearance, color/depth/APNG production and Windows owned-profile automation. Assumed: same local environment and permissions still available; verify executable discovery, Bun, project dependencies/loopback/CDP and repository access in routine preflight; restore repo-local dependencies if necessary (existing lockfile). No persistent machine installs/changes, no browser/GUI manual interaction required, no normal editor profile or unrelated output modification. Authorized disposable CDP test profile and test-owned artifact writes only (including the explicit M0021 reference artifact location described in seed; restrict grants to these). If host unavailable, record exact blocker and continue independent pure/CLI work; do not claim native checks passed, substitute mocks or change host settings. Native implementation feasibility is strongly supported by existing arbitrary part/bone transforms; new physical local bindings and production sampling are established only by this milestone's actual host verification. No independent native execution by planner. Earlier proof of actual tools sufficient for initial reversible engineering work; no further product decision or external permission anticipated.

**Deferred to release:** installed-package qualification, broader platforms/Blockbench versions, large-library stress/performance qualification. No installed-product or historical FRESH migration requirement. Do not defer the actual native verification above.

## Required authority and documentation

AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md and current specs (physical-authoring, typescript-authoring, sprite-production, dsl-semantics), architecture and API. Base and artifact-first-runtime applied; no registered planning extensions. Project prose synchronization is planner-owned after implementation: reconcile docs/specs/physical-authoring.md, typescript-authoring.md, sprite-production.md, dsl-semantics.md as affected, docs/ARCHITECTURE.md, AUTHORING.md, API.md, MODELING.md, REVIEW.md, README and engineering/milestone index/research as applicable. Implementer owns code, tests, executable examples, machine-readable metadata and generated references, factual completion evidence and sync hints. No ordinary prose synchronization by executor, no changes to the pinned guide.

## Completion note

Pending implementation, technical review, owner review and authorized closure.
