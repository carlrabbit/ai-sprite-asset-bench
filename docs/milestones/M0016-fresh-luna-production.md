# Milestone — FRESH neighborhood grocery shop production (Luna)
**ID:** M0016
**State:** ready
**Type:** feature

## Implementation responsibility
Own the entire delivery independently. This milestone and its [developed design seed](seeds/M0016-fresh-design.md) supply the artistic and physical design, rationale and adaptable implementation recommendations. Investigate actual source, experiment and improve technical decisions without approval gates; explain consequential deviations. Preserve actual product requirements and permissions. Continue through difficulties; ask owner only for genuine missing information, authorization or material product decisions. Planner owns project prose and later artistic/physical review; executor owns code, metadata and factual ledger/completion evidence.

## Goal and target capability
Deliver a complete, visually convincing, maintainable, moddable, game-ready static neighborhood grocery branded FRESH. Comparable function, scale, complexity and richness to historical physical inventory [reference](../research/references/fresh-grocery-shop/README.md); exact historical arrangement or pixel identity not required. New design only; do not inspect or reuse other FRESH production branches, milestones, sources or research comparisons. Base 8c57fdde6181fd391151665f92d6d80d4737cd6b (PR 20). Intended executor Codex Luna in existing Windows 11 environment, Bun, filesystem/shell, installed Blockbench.

## Architecture and invariants
The [design brief](seeds/M0016-fresh-design.md) and **[A1 developed modeling handoff](seeds/M0016-models/README.md)** are the planner's developed design: palette, revised dimensioned openings and circulation, concrete TypeScript geometry for architecture, fixture sections, merchandise and equipment, local parameters, appearance regions/effects, supported stocking, complete oriented composition and render variants. A1 supersedes conflicting earlier recommendations. Read all five source seeds and adopt/adapt them into maintainable product/reusable modules; the grouping of planning files is not a permanent source architecture. It is not active code; numerical allocations and technical recommendations may improve with resolved fit while preserving physical function, artistic composition and product quality. Required footprint approximately 10×8m, interior clear height approximately 325cm, ground/floor Y=0, canonical +Z storefront, functional entry/stockroom/delivery, complete commercial inventory and roof/equipment independently removable. Preserve intrinsic reusable fidelity, not limited by current pixels/meter. Meaningful product silhouettes, real openings and material boundaries, printed patterns/labels via effects where appropriate. No forced quota or universal builder. Keep source local to assets and share only genuine dependencies; actual configured spatial interfaces derive from geometry. Use catalog discovery and relevant actual source before bespoke alternatives. Existing can and window frame are good reusable precedents; standard shelf can be enhanced or replaced for commercial fixture design; goods_crate is a solid carton, not adequate for open produce crates. Use deterministic population on actual supports, orientation and fit diagnostics; deliberate orderly facings preferable to arbitrary scatter. Root partitions retain separate roof and rooftop equipment, and registered modular sprites; no framework changes. Existing source and tests remain intact; catalog changes only from genuine library contributions. Historical source is reference only.
 
Sources: productions/fresh/planner-implementer/ (entry model.ts, export fresh or default); common profile productions/fresh/profiles/fresh.ts. Workspace productions/fresh, target fresh. Create exact source-owned profile:
```typescript
import { production } from "ai-sprite-asset-bench/author";

export const freshGame = production({
  key: "fresh_game",
  elevation: 45,
  views: [
    { name: "front", azimuth: 0 },
    { name: "left", azimuth: 90 },
    { name: "back", azimuth: 180 },
    { name: "right", azimuth: 270 },
  ],
  pixelsPerUnit: 32,
  fps: 1,
  depthRange: [-30, 30],
  lightingSpace: "world",
  ambient: 0.6,
  lights: [
    { direction: [0.55, 0.75, 0.45], intensity: 0.5 },
  ],
  channels: ["color", "depth"],
});
```
Profile id workspace/profiles/fresh.ts#fresh_game. Supplementary profiles allowed for inspection only. No changes to common profile. Actual native publication retained in fresh ignored .tmp child; commit representative actual PNGs to docs/images/m0016/ with concise evidence paths in ledger/completion record. Keep full package local, report actual manifest location and file inventory; commit manifest as evidence alongside images if no sensitive/local-path contents (otherwise report relevant fields). No alternative renderer; native preview or source variant for roof-off, same origin and common profile registration. Do not rely on opaque front walls hiding unfinished interior.

## Scope and exclusions
In: authored production sources, meaningful reusable library contributions, catalog, native outputs, focused inspection, factual execution evidence. Out: MCP protocol, screenshots, GUI automation, computer use, persistent host changes, framework development, new test infrastructure, alternate rendering, broad benchmarks, animations, unrelated releases or merge. Existing disposable host route explicitly authorized: repository-local locked dependency restoration, build plugin, temporary .tmp runner based on docs/seeds/owned-native-production.md, owned loopback CDP/bridge lifecycle only, scoped filesystem permission for owned artifact directory, copy intended evidence to .tmp and selected docs/images/m0016 files, verified shutdown and runner removal. No normal user profile attachment or secret logging.

## Acceptance and material obligations
- **AC-01:** Complete coherent 10×8m FRESH architecture, storefront, physical openings, pavement and service approach per design intent.
- **AC-02:** Functional roof-off interior, connected stockroom, delivery and unobstructed customer circulation with actual occupied clearance.
- **AC-03:** Recognizable detailed commercial fixtures: gondolas, wall shelves, refrigeration, checkout, produce displays and storage.
- **AC-04:** Coherent stocked merchandise, reserved stock, portable intrinsic product shapes and independent appearance detail.
- **AC-05:** Complete roof, parapet, skylight, ceiling lights and detailed independently removable rooftop equipment.
- **AC-06:** Appropriate exterior props, signage, canopy, restrained material patterns and consistent finished artistic identity.
- **AC-07:** Maintainable TypeScript source hierarchy, meaningful local configuration and spatial interfaces, deterministic composition, appropriate library manifests and regenerated catalog.
- **AC-08:** Exact common production profile and target fresh; four directional native color/depth publication with independent roof and equipment partitions and correct registration.
- **AC-09:** Retained representative registered full and roof-off images and purposeful isolated native detail evidence accessible to planner.
- **AC-10:** Verified disposable host lifecycle cleanup; no framework changes or unauthorized mechanisms; factual verification and completion handoff.

## Execution obligation ledger
[.execution/M0016.md](../../.execution/M0016.md), planner-seeded. Keep current across sessions, report actual facts, reconcile all outcomes; planner reviews finished model and may reopen defects.

## Validation
- Pure resolve from repository root: bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/planner-implementer/model.ts#fresh --name fresh --profile-source productions/fresh/profiles/fresh.ts --detail (CLI source confirmed paths resolve relative to CWD; quote #export paths in PowerShell). Inspect actual component bounds and transformed regions using inspect --component / --region. Compare against A1 dimensioned route oracles: entrance planned 168cm clear (minimum 150cm), continuous 100cm cross aisle z525–625, central 150cm aisle, stock passage planned 104cm, rear service door 150cm and 140cm checkout queue. Check actual occupied solids including protrusions, not only envelopes. Check door leaves parked outside threshold; verify actual clear corridors at person height, supports contact and absence of intersecting stock/fixture geometry. A top-down roof-off image reveals arrangement but does not alone prove clearance. Resolve representative front/back gondola regions and stock orientation; investigate shortfalls and actual deficits rather than silently shrink products.
- Configuration discriminator: resolve window frame widths 180 and 240 via --use and --param width_cm, verify opening width equals outer less twice frame; check selected actual shop window parameters/derived fit. Resolve representative configurable new fixture with two widths if variable, supports follow size. Representative can/bottle label variant changes appearance but not occupied geometry/depth; inspect effect targets and compare native isolated image if necessary. Review dependency closure of at least one product and fixture: no unrelated store generator dependency, local config schema, source geometry independent of profile. Catalog regenerate if needed (bun run asset -- catalog generate), bun run check:catalog; bun run typecheck and bun run lint once after final authored changes, build once for native host. Focused feedback only, no unrelated unit or integration suite reruns.
- Actual native: follow [owned native seed](../seeds/owned-native-production.md), ASSET_WORKSPACE=productions/fresh, ASSET_SPEC=productions/fresh/planner-implementer/model.ts#fresh, ASSET_PROFILE_SOURCE=productions/fresh/profiles/fresh.ts, ASSET_PROFILE=workspace/profiles/fresh.ts#fresh_game, ASSET_NAME=fresh. Resolve before realize. Produce actual full target with CLI, release and stop. Adapt temporary runner for purposeful previews/variants in owned session, not a new maintained harness; failure propagates through withHost and no mutation on uncertain host. Verify manifest one static sample, four views in given order, common lighting/scale and depth convention, distinct nonempty roof and rooftop equipment, color/depth dimensions/offsets and alpha coverage correspond, file existence; decode representative covered depth RG (q=(R*256+G), d=-30+60*q/65535), uncovered all zero. Compare registration using common origin/offsets, no independent auto-fit; representative registered full-store and roof-off images at common profile, plus roof equipment removed independently. Actual production not just preview. Report owned shutdown mode, no owned processes/listener/profile, cleanup failures 0; retain package before teardown.
- Artistic evidence: retain front oblique exterior, registered canonical full/roof-off, overhead/oblique roof-off circulation view, isolated stocked gondola both sides, produce/checkout and representative manufactured product detail at informative scale per design seed. Combine related previews where useful; no per-model mandatory loop. Check sign legibility, distinctive facade, visibly stocked and structured interior, meaningful fixtures and physical merchandise, orderly facings, texture and geometry separation; technical success without convincing finished appearance is insufficient. Planner will independently examine sources and actual images via committed evidence after implementation and prepare focused corrections. No interim approval gate. If executor cannot inspect images reliably, still retain real images and report limitation rather than claim visual acceptance.

**Feasibility:** Checked by repository inspection at exact baseline: TypeScript APIs, model examples (can/window/standard shelf/miniature shop/supported placement), catalog, profile contract, CLI documentation, engineering scripts and owned-host seed. Windows 11 Bun and installed Blockbench documented/owner-specified, not directly probed by planner. Assume Luna can realize concrete geometry and inspect resolve results, not independently invent high-quality art; supplied developed model geometry and full stocked composition seeds address that gap, planner review handles artistic judgment. Analytical route-vs-fixture rectangle check and shelf-row packing estimates documented in A1 handoff found and corrected narrow passages, produce/cross-aisle encroachment, shelf tier clearance and an excessive loaf count; these are planning checks, not resolved evidence. Preflight bun version, locked deps, executable discovery and actual resolve, then owned-host route. Session-local BLOCKBENCH_EXE if auto-discovery fails; if unavailable or ownership cannot be verified, record specific blocker, continue source work, never attach ordinary instance or substitute mocked publication. Seed code reviewed against actual API types, construction, supported placement, effects/font, geometry lowering, CLI path resolution and source examples, not compiled/run by planner. Technical tuple typing and actual fit are delegated, not fabricated.
**Important risks:** superficial blockout, opaque doors, reversed product faces, intersecting fixture/stock, decorative geometry for print, generic product cubes, source coupling, hidden roof equipment or unregistered sprites; checks above distinguish these. No arbitrary geometry/aggregate run budget; genuine host hangs supervised and cleanup mandatory.
**Deferred to release:** none for requested asset publication; framework distribution/other platform qualification outside scope.

## Operational instructions
Use AGENTS.md, docs/MODELING.md, docs/REVIEW.md, docs/API.md, docs/PHYSICAL-AUTHORING.md, library/README.md, relevant source and docs/ENGINEERING.md (M0013 A1 asset-only check economy). Ordinary executor need not load pinned guide or other research. Keep commits on planning/M0016-fresh-luna from exact ready revision; no merge. No project prose rewrite. Update ledger during work, factual completion evidence after checks, report actual model and deviations, paths, limitations, and status; do not treat mere feasibility as delivery.

## A1 — Pre-execution modeling design elaboration (2026-12-16)
The original handoff left too much quality-critical fixture and product geometry to Luna. The planner added five concrete planning-only TypeScript seed modules, a revised physical map and analytical fit review, and reconciled the initial design. No acceptance IDs, owner requirements, publication profile, permissions or framework changed. The seeded ledger remains applicable without amendment to its obligation inventory. Readiness is for executable implementation, not artistic acceptance; subsequent planner review of actual source/images remains required.

## Completion note
Pending implementation and subsequent planner review.

## A2 — Modeling review corrections (2026-12-16)
Ready for correction execution. See [A2 finished retail composition](seeds/M0016-A2-retail-composition.md) for planner findings, concrete geometry, revised layout, assortment, appearance and verification. A2 supersedes conflicting A1 recommendations; original product requirements, scope, profile and permissions remain unchanged. Preserve delivered foundation. No merge before planner acceptance.
