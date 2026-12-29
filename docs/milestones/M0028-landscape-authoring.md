# M0028 — Landscape asset authoring and publication
**ID:** M0028
**State:** ready
**Type:** feature (content authoring)

## Implementation responsibility
Own delivery of the entire milestone independently. Investigate, experiment and adapt recommendations while preserving requirements and permissions. Record consequential deviations and discoveries. Seek owner input only for genuinely missing information, authorization or product decisions; continue independent work. No live planner session required.

## Goal and target capability
Deliver a reusable voxel terrain and vegetation collection for engine M063 Geography Bench, with representative compositions for Hii Flats dry volcanic hillside, Hulopoe–Manele coastal terrain and Koele graded settlement. Approximate brief areas 60, 40 and 100 m square are context, not mandatory complete landscapes or module sizes. Example art, not final game art direction.

## Architecture and invariants
Planner-led workflow: docs/prompts/model-planner-led.md, docs/MODELING.md, PHYSICAL-AUTHORING.md, REVIEW.md, API and PROJECT-GUIDANCE.md. Authoritative design intent and technical contract in [design seed](seeds/M0028-landscape-design.md); source-reviewed [TypeScript seed](seeds/M0028-landscape-models.ts) outside active product inputs. Adapt seed code to actual API and evaluated geometry. Existing M0025 meadow/escarpment and continuity techniques establish feasibility; no new framework. Use production-local reusable definitions; promote genuine reusable library assets only with existing vocabulary and catalog checks. Preserve existing fixtures and capabilities.
Common schema 3 profile: 32 px/m, 35° elevation, 315° azimuth, world lighting per seed, common depth [-16,16] m; if actual depth requires widening, apply one common range and report consumer compatibility impact before publication, never clamp or normalize per asset. Color/depth required; identity optional inspection. Separate produced rotated configurations where required, not camera substitution. Independent registration and matching interfaces; no exact raster equality requirement. Intrinsic fidelity independent of production profile. Default 10 cm physical maps, finer where justified. Actual qualified attachment/support regions and selected geometry maps; full ground occupancy is not an obstruction map. Consumer owns gameplay roles, traversal, perception, elevation classification and world arrangement. No semantic navigation maps.
Publication per docs/SHARED-ARTIFACTS.md and seed: configurable Games root, stable Artifacts/Sprites/Shared/Terrain packages and Review/SpriteBench/M0028 evidence. Stage in new local destinations, validate complete package and SHA-256 inventory, replace assigned package only, preserve recovery copy until mounted verification, remove obsolete files only within assigned package. Non-atomic remote sync; consumer validates closure before adoption. No unrelated mutations, no host provisioning, no new registry. Existing packages may only be replaced if ownership and authorization are established; otherwise stage and continue independent work.

## Scope and exclusions
Ground/material transitions, irregular landforms and compatible joins, elevation connections, constructed terrain, vegetation and representative compositions; native production, physical metadata, publication and textual inventory. No complete geographic reconstruction, new framework/API, runtime geometry, top-down duplicate, game rules, arbitrary asset quotas, new vocabulary, distributed publication system or unrelated refactoring.

## Acceptance and material obligations
- **AC-01:** Finished reusable ground and material transitions, including straight/corner joins and appropriate larger coverage; coherent dry/coastal materials and exposed faces.
- **AC-02:** Finished geological landforms, compatible independent cliff sections, returns/terminations, shelves/embankments and elevation connections; actual geometry and support elevations match intended interfaces.
- **AC-03:** Constructed terrain and distinct vegetation families per seed; road/verge/pad/retaining geometry and credible vegetation silhouettes at target scale.
- **AC-04:** Three representative compositions demonstrate brief-specific identity and meaningful reuse; inspect actual produced independent assets and joins, not combined-only renders.
- **AC-05:** Native schema 3 packages with common profile, actual bounds, registration, produced orientations, qualified regions and selected binary maps; verify physical facts and no game semantics.
- **AC-06:** Complete packages published to authorized stable paths, mounted digest verification and safe replacement demonstration on an assigned disposable package; report sync limitations.
- **DOC-01:** Maintained textual delivery inventory with stable IDs, relative paths, intended use, configurations/orientations, interface meaning, profile, source revision, exact regeneration commands, package receipts and limitations. Reference actual metadata; no new catalog protocol. Authored source/config and compact textual evidence in Git; generated binaries/review imagery outside Git.
- **REV-01:** Planner technical and owner visual review of actual output, not final art direction approval.

## Execution obligation ledger
.execution/M0028-landscape-authoring.md

## Validation
Use focused static checks (bun run check:static), native owned Blockbench CLI resolve/inspect/produce and batch/shared session where useful. Verify actual independently produced adjoining ground and cliff sections at authored positions using registration/depth; distinguish raster rounding from physical gaps. Inspect straight/corner material boundaries, common cliff end section and conservative support regions, slope/stair end elevations, road cross-section, separate woody/foliage selections and contrasting physical maps. Verify depth range on actual outputs and manifest consistency across configurations; no exhaustive permutation matrix. Inspect actual review sheets at target scale for three briefs, not generic blockouts or palette-only vegetation variants. Verify receipt closure including manifest, missing/changed file rejection, staged replacement and recovery on disposable assigned package; do not simulate failure on valuable shared data. Record commands, versions, output sizes, relevant production timings and cleanup; no arbitrary performance thresholds or new instrumentation. Reuse prior native regression evidence; run affected checks if changes invalidate it. No unrelated native suites.
**Feasibility:** checked source/API, vocabulary, prior terrain evidence and seed design; documented Windows/Bun/Blockbench native route from M0025; configured baseline Claude Haiku or Codex Luna owner-selected. Actual executor and mounted Games root access assumed, preflight before production/publication. No installation or provisioning authorized. If mount unavailable, complete local authoring/production and report publication blocked; do not claim delivery. Owner explicitly authorized publication on 2026-12-28: create and replace M0028-owned packages under Games/Artifacts/Sprites/Shared/Terrain, publish evidence under Games/Review/SpriteBench/M0028, create staging/recovery copies and verify existing mount access. No further approval needed for these operations; unrelated packages, sharing changes and provisioning excluded.
**Risks:** generic blockout, incompatible joins, phase resets, unsupported regions, wrong physical map selection, depth clipping, combined-only evidence, excessive invocation overhead, stale/incomplete shared packages. Checks above discriminate these.
**Deferred:** actual consumer adoption and gameplay integration, final art direction, release qualification.

## Operational instructions
Reconcile exact accepted planning baseline, read ledger and referenced authority. Preflight existing native tools and authorized Games root; stage locally. Keep ledger current, record deviations, continue independent work. Do not merge or perform planner documentation sync. Review gate after delivery.

## Readiness review
Planner reviewed against pinned guide v1.3.0, project guidance, planner-led modeling prompt, actual authoring sources, prior native terrain evidence, consumer review ac1b160 and matching ledger IDs. Design seeds are source-reviewed, not typechecked or native-executed; executor adapts them against live API. Existing mount access is an assumed preflight with local delivery fallback, not a claim of verified access. Owner publication authority recorded above. Ready for implementation; visual acceptance remains after delivery.

## Completion note
Pending implementation.
