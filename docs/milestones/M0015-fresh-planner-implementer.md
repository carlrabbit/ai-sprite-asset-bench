# Milestone — FRESH independent production, planner–implementer

**ID:** M0015
**State:** ready
**Type:** feature (asset production, not framework development)
**Planning baseline:** M0013 A1 / PR #16, `b79b5028b9bd727f27ee2eee7708832f64f00f0f`
**Ledger:** [tracked execution ledger](../../.execution/M0015-fresh-planner-implementer.md)
**Design authority:** [FRESH physical/artistic design, source seeds and verification](seeds/M0015-fresh-design.md)

## Implementation responsibility

Own the entire delivery independently. This milestone and its design seed contain the condensed planner decisions and their rationale. Inspect actual sources, investigate, experiment and adapt technical recommendations to achieve the agreed physical and artistic intent; do not treat sketches as verified geometry or as an infallible script. Preserve requirements, protected boundaries and actual execution permissions. Resolve ordinary technical uncertainty yourself; escalate only genuinely unresolved product intent, unavailable external prerequisites or authorization to the owner. Continue independent outstanding work through difficulties. No live planner or intermediate approval is required.

## Goal and target capability

Newly author a complete, moddable, game-ready static neighborhood grocery shop branded FRESH. Comparable scale, function and complexity to the preserved [historical physical inventory](../research/references/fresh-grocery-shop/README.md), not a reconstruction, count match or pixel match. The seed establishes an original warm-cream/forest-green/terracotta neighborhood shop, an asymmetric glazed storefront, rear service spine, a fresh produce zone and central grocery aisles. Deliver authoritative physical sources, meaningful reusable assets and an actual modular sprite package. Both exterior and roof-off interior must communicate a functioning store.

Independence is a requirement. Start from exactly the above baseline plus this planning handoff; do not inspect or reuse PRs #12/#13 or M0014/PR #17, including their plans, source, results and branches. The allowed historical reference is the linked inventory and optional original previews. No prior experiment source is a template for this production. Do not merge or rebase onto another production. Use the current accepted common methodology, not prior modeling decisions.

## Architecture and invariants

- Owner requirements: approximately 10 × 8 m building footprint, approximately 3.25 m clear interior height, Y=0 finished floor and canonical +Z storefront; connected public and stockroom circulation, delivery access, real stock and a complete exterior. The seed specifies the new massing, room/fixture layout, intended openings, support/clearance contracts and appearance; exact secondary dimensions and detailed representations may be adapted if the functional relationships and design quality remain.
- Source workspace is `productions/fresh/`; production-local maintained sources under `productions/fresh/planner-implementer/` (entry `model.ts`, default export recommended). Common profile at `productions/fresh/profiles/fresh.ts`, target name `fresh`, profile export `freshGame` and key `fresh_game`. Use the exact source-owned profile in the design seed; no changes to any settings. Separate detail-inspection profiles or CLI orientation PPU are allowed only as evidence, never as the game profile.
- Use current TypeScript authoring and repository library. Geometry is metric, integer cm, meaningful 1/10/100 cm cell resolution; use physically motivated shapes and base materials, ordered planar effects for labels/patterns/wear, meaningful interface frames, deterministic supported placement. Occupied solids, bounds, support and allocated space are different facts. No assumed global collision validation. Choose readable maps, box pieces, construction operations or local typed algorithms according to actual object; no syntax restrictions. Preserve general reusable fidelity independently of the first render profile.
- Discover before inventing. The seed identifies actual baseline models and operations, their limitations, proposed missing contracts and source examples. Keep genuinely general assets in library asset folders, with appropriate manifests, classification, one authoritative typed parameter schema where variation is intended, local helper/geometry/appearance ownership and generated catalog. Production-specific brand, palette, composition, stock assortment and scene layout stay local; do not promote the entire shop or incidental helpers. A legitimate library contribution is in scope; framework code/configuration, new infrastructure and unrelated edits are not.
- Local partitions and deliberate parent mapping/collapse own output groups. Roof and rooftop equipment must be separate nonempty root groups, removable without changing the registered retained sprites. Roof-off suppresses both; suppressing only equipment retains the roof. Do not bake optional occlusion into retained partitions. Render grouping is source-owned, not an export switch. Opaque/cutout rendering contract only; glazing is an artistic opaque representation or genuinely open negative space, not invented alpha blending.
- Existing direct CLI, existing offscreen renderer and disposable native Blockbench host are the real execution path. No framework improvements, compatibility shims, alternate renderers, arbitrary quotas, benchmark targets or mandated visual iteration. Genuine representation or host errors must be investigated without changing product code; report precise evidence if unavoidable. No reduction of general reusable fidelity solely to satisfy this output profile or an arbitrary budget.

## Scope and exclusions

**In scope:** complete static building, interiors and exterior props, stock/merchandise, source composition, appropriate new reusable library definitions and catalog generation, the exact common profile, focused checks, actual native production and retained evidence. Temporary task-local scripts for fit, evidence or owned-host orchestration are allowed; remove orchestration source after use.

**Not in scope:** animation, game integration/runtime compositor, physics/navmesh implementation, source recreation of historical models, framework/API changes, MCP protocol, screenshots, GUI automation, computer use, persistent host changes, new test infrastructure, alternative rendering pipelines, extensive benchmarks, wholesale project prose or guide changes. Do not create a new launcher or change test/static configuration.

## Acceptance and material obligations

- **AC-01:** New source-owned FRESH production and exact common publication profile, with local composition and stable metric registration.
- **AC-02:** Complete shell, floor, pavement, facade, brand, functional entrance, connected stockroom and delivery access.
- **AC-03:** Complete removable roof/parapet/ceiling fixtures and separately removable supported rooftop equipment.
- **AC-04:** Functionally arranged sales and stock rooms with checkout, produce, refrigeration, gondolas, wall shelving and reserved stock, with meaningful clear circulation.
- **AC-05:** Representative stocked merchandise and exterior/service props with real supported populations, category-appropriate variety and fit.
- **AC-06:** Portable reusable physical assets with intrinsic fidelity, meaningful typed configuration, independent materials/appearance, interfaces and discoverable library ownership.
- **AC-07:** Coherent FRESH artistic identity with meaningful material, shape and surface detailing in the actual sources and rendered result.
- **AC-08:** Deliberate local-to-root render partition ownership, including independently removable roof and rooftop equipment, without accidental group proliferation.
- **AC-09:** Focused source/physical/appearance/fit checks and existing production-inclusive static and catalog checks on actual maintained files.
- **AC-10:** Actual native four-direction static color/depth publication of target fresh under the unchanged common profile, with verified manifest/files/registration.
- **AC-11:** Representative full-store and roof-off native-resolution registered images plus purposeful isolated detail evidence, retained with traceable production evidence.
- **AC-12:** Verified owned-host release/shutdown/cleanup, removal of temporary orchestration, factual completion evidence and current ledger.

## Execution obligation ledger

Keep the [planner-seeded tracked ledger](../../.execution/M0015-fresh-planner-implementer.md) current and accessible throughout handoff. IDs are the material outcomes; do not compress, delete or renumber them. Technical decomposition and approaches may change. Reopen inaccurately completed rows. Before COMPLETE reconcile all effective IDs and truthful dispositions. No per-obligation evidence matrix.

## Validation

Read the concrete checks and source references in the [design seed](seeds/M0015-fresh-design.md). The critical failure modes are: wall holes blocked by door geometry; allocation mistaken for occupancy; shelves or equipment floating/penetrating; stock outside support or shortfalls hidden by successful resolve; generic items reduced to colored cubes for low PPU; changes to print affecting shape/depth or another instance; incidental multi-family coupling; unexpected groups, roof-dependent occlusion, independently cropped previews mistaken for shared registration; preview-only success or a reported package without files; host/profile leaks.

Use actual source-based resolve/inspect, inspect relevant manifests and resolved component/region/placement/partition facts, and focused cheap checks using actual solid geometry and independent intended passages. Verify representative deliberately varied parameters/appearance, meaningful isolated detail and fit. Verify real population counts/coverage against chosen intent and diagnose shortfalls (not necessarily exact historical counts). Validate the final complete assembly and source-owned profile; actual native publication is mandatory. Confirm every nonempty produced color/depth sprite pair exists, has matching dimensions/coverage and a common origin-relative crop convention; examine manifest and root/partition ownership and compare to the intended profile and registered full/roof-off image evidence. Use the existing PNG reader/encoding helpers or equivalent task-local inspection; no new renderer or test framework.

Existing static checks: restore locked dependencies if missing; format only changed maintained files as needed, then `bun run typecheck`, `bun run lint`, `bun run asset -- catalog generate` if library manifests changed, `bun run check:catalog`; run generation before final checks where applicable. Build matching plugin once for actual native production (`bun run build`); avoid repeated builds if unchanged. Root tsconfig and Biome include productions; verify the actual committed maintained sources, not scratch copies. Check platform-native Git EOL per engineering authority. Existing unrelated unit/integration suites are not required for this asset-only task. Reuse valid evidence and rerun only affected checks. No new warnings attributable to the production; report unrelated baseline findings rather than modifying framework.

**Execution and verification feasibility:** checked by repository inspection: pinned guide v1.3.0, no registered planning extensions, baseline catalog/source and maintained examples, TypeScript/Biome inclusion, CLI profile/resolve/preview/produce/release and manifest contract. Documented: local Windows 11 / installed Blockbench 5.2.4, Bun and repository-owned host helpers; see [engineering](../ENGINEERING.md), [setup](../setup/blockbench-windows.md), [physical authoring](../PHYSICAL-AUTHORING.md), [owned-native-production seed](../seeds/owned-native-production.md). Actual executor (owner-selected model) and current executable/permissions are assumed available at that documented locus, not verified by this remote planner. Preflight branch, Git EOL, locked dependencies and host discovery; use dedicated matching isolated bridge if already authorized, otherwise the documented owned profile route. If prerequisites fail, investigate the existing route and continue host-free authoring; no installation or persistent change; report actual publication as blocked only when required access cannot be established. Do not substitute mocked, GUI or cloud output. No formal human gate before technical completion; planner reviews afterward.

**Deferred to release:** installed-package qualification, cross-platform compatibility, game runtime composition/physics and general framework qualification; none are required here.

## Operational instructions

Use `AGENTS.md`, [project guidance](../PROJECT-GUIDANCE.md), [modeling](../MODELING.md), [review](../REVIEW.md), [API](../API.md), [physical semantics](../specs/physical-authoring.md), [sprite production](../specs/sprite-production.md), [library discovery](../../library/README.md) and this seed as working authority. Ordinary implementer does not load the pinned guide.

Authorize repository-local dependency restoration, existing plugin build, installed Blockbench launch under a fresh owned .tmp profile, loopback-only CDP for lifecycle/plugin loading/shutdown as in the owned-native seed, scoped loopback bridge access, and filesystem permission only for that profile's dedicated artifact folder. The seed's historically named bridge helper is not authorization for MCP. No normal user profile or unrelated processes. Retain the package and evidence in a fresh ignored `.tmp/production-package-*` directory as described in the seed; retain a small reviewable set of actual representative PNGs plus concise machine-readable manifest/paths as applicable under `productions/fresh/planner-implementer/evidence/` (not a generated asset source). Full package stays ignored, report exact retained path, file inventory and how to reproduce. No tokens or profile contents committed. Release successful projects, stop bridge, verify owned tree and profile cleanup; failure propagates through withHost and its cleanup, never retry uncertain mutations on the same host. Remove temporary runner source. Report partial artifacts only as partial.

Commit actual production and library changes plus factual ledger/completion to the assigned branch. No merge, no framework modifications and no project prose synchronization; supply factual observations for planner review. Record actual executor/model if known, significant deviations/discoveries, commands/results, evidence locations, warnings/limitations, cleanup and outstanding obligations. If interrupted preserve ledger and resume context, do not claim blocked without external prerequisite.

## Completion note (filled after implementation)

Pending. Planning only; no authored production, native run or measured geometry claimed.
