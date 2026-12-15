# Milestone — FRESH grocery store, implementer-only production

**ID:** M0009
**State:** ready
**Type:** feature (asset production, not framework development)
**Starting framework and library:** accepted M0008 main `134988a788215febf5c835c2ab1ce75ae393825d` (32 manifests).
**Execution variant:** implementer-only; one primary modeling agent owns the design.

## Implementation responsibility

You own delivery of this milestone as a whole. Use the context, constraints and examples here to think independently, investigate, experiment and adapt. Planning establishes the product requirements and verification route, not a component-by-component store design. You are the modeling designer and implementer for this variant. Continue useful work through difficulties and checkpoints; seek owner clarification only for a material product decision or authorization that genuinely prevents independent progress. No separate modeling planner or approval gate per component. Explain consequential decisions and discoveries, preserve work across interruptions, and maintain the ledger.

## Goal and target capability

Produce a complete, modifiable, game-ready static neighborhood grocery store branded FRESH, using the accepted metric physical authoring framework and in-house library. This is the first actual production after M0008; it is not a framework feasibility spike or a quantitative evaluation. The original store is the common design reference for M0009 and later M0010 (planner–implementer). Preserve the historical source and reference previews unchanged. Make a newly authored store using current metric geometry, spatial interfaces, independently reusable assets, appearance effects and production. Keep the overall purpose, general scale and complexity; exact historical dimensions, pixel identity, geometry counts and artistic scoring are not acceptance requirements.

Read [historical FRESH reference inventory](../research/references/fresh-grocery-shop/README.md), [authoring guide](../PHYSICAL-AUTHORING.md), [physical authoring specification](../specs/physical-authoring.md), [production specification](../specs/sprite-production.md), [library README](../../library/README.md), and relevant current library manifests/commands. The preserved two native PNGs are available as optional design reference; the source inventory provides the physical intent without mandatory image inspection. The archived original is evidence, not an active import or reusable library.

## Architecture and invariants

### Starting conditions and ownership

- The accepted main revision above is the framework/library baseline; work on the assigned planning PR branch. Use the actual available primary agent; Claude Sonnet 5.5 is the recommended model (same as the original Claude FRESH and recent M0008 implementation). Record the actual model if known; no requirement to change installed model or split sessions by component. Project baseline Haiku/Codex Luna remains supported; no global model policy change.
- Store-specific production source under `productions/fresh/implementer-only/`; shared profile under `productions/fresh/profiles/fresh.voxel`. Set workspace root to `productions/fresh`; library root remains repository `library/`. Use an entry model `implementer-only/model.json` with asset name `fresh`. Physical hierarchy and source decomposition are the modeler's decision; no required fixed levels or prescribed shelf layout. Reusable assets added to the existing library are intended to survive this production and may be reused by M0010; no resetting the library or copying this finished assembly for the later variant.
- The historic reference is a roughly 10 x 8 m grocery, 3.25 m clear height, parapet approximately 4 m, rooftop equipment and front pavement. It includes a slab, floor tiling, openings and storeroom, windows/doors, sign/apple emblem/awning, roof/skylight/lights/condensers/vents, double-sided shelf runs and wall bays, refrigeration, checkout, produce stand, baskets/storage, pavement, bins/bench/planter/pallet/service props. Retain the general scale and coverage, not exact counts or every minor historical prop. Deliberately redesign dimensions to current 100/10/1 cm local grids; no historical-density conversion, silent rounding or global fine grid. Maintain credible access and aisle clearance, compatible placement/attachment and consistent ground/physical scale. You own aesthetic design and local dimensions, layout, materials, component contracts and partition decisions within the requirements.
- Use current structured component sources and concrete voxel DSL for irregular geometry. Discover existing manifest IDs, inspect parameters and technical fit; author missing models, parametric models or assemblies when needed. Prefer meaningful repeatable reusable assets (doors, fixtures, goods, etc.) and configure existing operations for construction, placement/selection and appearance, rather than duplicate low-level geometry for every repeated instance. Reusable-specific trusted TS model generators are permitted when justified for a particular model's geometry; do not introduce general procedural operations, new framework algorithms or a second authoring/renderer pipeline. Model-specific art decisions and descriptive properties are permitted. Classify independently using existing canonical vocabulary; use suitable parent category when a narrower one is absent. Do not extend canonical vocabulary. Preserve explicit invocation-local preferences, independently authored regions and partition ownership. Store branding/layout and other production-specific content stay local. No minimum model count or reuse quota; do not add reusables for their own sake.
- No changes to framework implementation, protocol, test infrastructure, canonical vocabulary or unrelated assets during asset production. Existing reusables may be sensibly extended as asset content with their current contracts preserved, but a general framework fix or changed product contract requires separate planning. If a necessary operation is missing or incorrect, record exact command/input or a concise reproducible case and practical consequence. Continue independent asset work if useful; do not conceal deficiencies with custom runners, alternative general algorithms or repeated manual coordinate work that defeats the relevant operation. For a substantial deficiency, preserve accumulated sources and report interruption for separately planned framework correction; use BLOCKED only when genuine external intervention/authorization prevents meaningful progress. Do not invent a blocker for ordinary modeling difficulty. Preserve previous working assets, do not overwrite normal user projects, no legacy adapters, no historical FRESH rebuild.

### Shared production contract (for both variants)

Use the following source-owned production declaration as the common profile. It uses the historic 45-degree elevation, 32 px/m and lighting, but four cardinal directions and the actual production color+depth channels. The fixed range covers the approximate building scale; do not clamp depth or vary profiles per partition. The actual choice of store origin is delegated, but ground Y=0, root registration and convention must remain consistent. Name `fresh` at realization so partition IDs and profile/source identities are stable and document them. No animation in this milestone.

```text
production fresh_game
    projection orthographic
    elevation 45
    views
        front 0
        left 90
        back 180
        right 270
    pixels_per_unit 32
    fps 1
    depth_range -30 30
    lighting_space world
    ambient 0.6
    light direction 0.55 0.75 0.45 intensity 0.5
    channels
        color
        depth
```

Author the roof and roof-mounted equipment in one or more explicitly removable partitions, independent of the retained floor, walls, interior fixtures and stock. No roof pieces in a retained partition and no interior/floor geometry only in a roof partition; model decides additional partitions/priority according to meaningful game use. Use same asset root, view set, scale, lighting and depth range across partitions. A roof-off presentation must be obtained by omitting the designated roof partition(s), not changing the underlying store or camera. No export regrouping, atlas or runtime compositor. Individual reusable physical assets remain separately resolvable/producible under compatible profiles; no requirement to publish all of them.

### A1 — Authorized owned native host startup (2026-12-15)

Planning defect: the original execution route assumed a running dedicated bridge and owner-provided endpoint/permission setup, while prohibiting GUI/computer use and persistent profile changes. The accepted framework already has a verified programmatic disposable host route. This ambiguity resulted in AC-06 being reported blocked even though the authorized existing lifecycle can establish the host. Owner approves this correction. Read [owned host startup seed](seeds/fresh-owned-host-startup.md): explicitly authorized to build the matching product plugin, launch a fresh owned disposable Blockbench instance, preseed narrowly scoped plugin net/fs permission in that instance's profile, attach via existing loopback CDP lifecycle, load plugin, start authenticated ephemeral bridge, invoke the actual CLI and clean up. A temporary untracked orchestration test/script composing existing helpers is permitted solely for host setup/teardown, not modeling or publication logic. Use the existing ownership/cleanup guard and preserve produced package before profile teardown. No normal/persistent profile modification, broad permission, MCP, screenshots, GUI-driven modeling or computer use. No new general product command/framework code. This supersedes any conflicting setup/runner restrictions below; other requirements unchanged.

Resume the delivered M0009 sources at the current assigned branch; do not redo offline modeling or verification without a material reason. AC-06 is reopened/pending for the owned native route; DOC-01 reopened for actual publication and cleanup documentation. No new obligation IDs. If a concrete host or production failure remains after trying this route, record its actual diagnosis and remaining intervention. Owner setup is not a prerequisite merely because no pre-existing listener or env is present.

### Derived outputs and permissions

Authoritative model JSON, geometry DSL, reusable manifests and sources, shared profile, catalog and concise instructions are tracked; the complete generated production package is derived under an ignored `.tmp/` child authorized for this purpose (unique new folder per publication, no overwriting an existing package). Retain representative full-store and roof-off PNGs from the actual package in the production's `previews/` directory, using the same view and common registered crop; these are review evidence, not golden fixtures. Keep paths and actual output manifest summary in production README. Do not track all generated PNGs, raw render logs, temporary native projects, access tokens or intermediate snapshots. No new maintained runner, renderer, test harness, benchmark or external service. Use existing repository commands and ordinary local filesystem tools; small disposable verification/recomposition code is permitted solely to inspect the actual produced package, not to author or publish a substitute. Store no such generic helper as a new product capability.

## Scope and exclusions

**In scope:** complete new FRESH model and meaningful reusable library content; local design metadata; explicit partitions and shared profile; native realization and publication; focused structural and output checks; representative previews and concise observations.

**Not in scope:** M0010 planner–implementer modeling, framework corrections or general operation additions, canonical vocabulary extensions, animation/characters, engine integration/atlas/physics, legacy source conversion, automated artistic comparison, human aesthetic approval gate, quantitative time/token/preview/reuse metrics, arbitrary size quotas or extensive test-suite expansion. Do not use MCP, screenshots, GUI automation or computer use. Programmatic native previews are permitted for deliberate visual inspection, not a required repetitive visual analysis loop. Use the A1 authorized disposable host startup route; ordinary one-time persistent interactive setup is not required for this milestone. No agent GUI-driven modeling workflow.

## Acceptance and material obligations

- **AC-01:** Deliver a complete, source-authored FRESH neighborhood grocery with coherent physical dimensions, building shell, openings, floor, interior layout and accessible circulation; the implementer owns design and decomposition.
- **AC-02:** Deliver appropriately detailed facade, signage, roof/parapet and rooftop equipment, exterior pavement/service area and exterior props, retaining the historical reference's general scope and identity.
- **AC-03:** Deliver a functional-looking stocked interior with shelving runs, wall fixtures, refrigerated display, checkout, produce and storage equipment, and independently authored goods; use the existing spatial/placement and detailing capabilities for relevant tasks.
- **AC-04:** Discover and reuse suitable library content; author needed general reusable physical models/resources with valid canonical classification, explicit contracts and local design intent; distinguish production-specific content and regenerate/check the catalog.
- **AC-05:** Deliver a reproducible metric component assembly and source-owned common production profile; author independently removable roof/roof-equipment partition(s) separate from retained building/interior contents, with consistent origin and depth registration.
- **AC-06:** Publish the complete store through the existing non-MCP native pipeline as a valid static four-view color/depth sprite package, and retain representative roof-on/roof-off review images derived from that package.
- **DOC-01:** Retain current source, exact reproduction instructions, starting conditions, actual agent identity when available, focused verification results and concise production friction/deficiency observations; record completion truthfully without a quantitative benchmark.

## Execution obligation ledger

**Ledger:** `.execution/M0009-fresh-implementer-only.md` — planner seeded all seven effective IDs, pending. Maintain it throughout execution; internal tasks can evolve, no approval gate. Completion requires all seven done.

## Validation

**Milestone:** Asset-specific verification using the actual committed sources and existing native path. Use targeted resolve/inspect during authoring as needed; final checks on the full assembled store and catalog once relevant edits are complete. No new default test suite or repeated static/host framework verification for unchanged code. Select checks that reveal these material failures:

1. **Physical source and reusable closure:** run catalog generate/check after final library additions; resolve the final model using the actual workspace/library roots and source profile. Inspect chosen critical interfaces (entrance/opening and at least one populated shelf compartment or equivalent): compare the authored intended dimensions/frames against actual resolved bounds/support/orientation; confirm opening not blocked by construction or frame, products rest on support and fit within compartment, required placements not silently unplaced. A plausible wrong transform or box filled where a void belongs must be detectable from actual component/geometry/placement data, not just success status. Inspect relevant actual plan/occupied geometry through existing code when bounding envelopes alone are insufficient. Resolve one representative newly added reusable independently (if added) with its declared parameters, not only inside the store. Validate no accidental outside workspace references or historical imports, meaningful catalog metadata, deterministic configured seeds. Keep concise findings; no separate permanent validator required.
2. **Real production:** on current dedicated Blockbench host, use `bun run asset` realize/produce with the actual final sources, explicitly selected shared profile, unique owned key, permitted fresh output folder, and release owned key after use. Inspect actual manifest: exactly one static frame, four named angles in declaration order, 45-degree elevation, 32 px/m, expected common depth range and channels; nonempty retained and roof partition(s); files exist and image dimensions/crops agree with manifest. Decode representative color/depth pairs (or all small package entries in one pass if cheap): dimensions and coverage agree, alpha binary, covered depth RG16 and B=0, uncovered depth all zero. Use existing PNG decoder `tests/support/png.ts`. Check world origin and common registration using manifest offsets, not independently centered crops. Compare actual manifest layers with authored intent; don't infer roof from image colors.
3. **Roof removal discriminator and review evidence:** use one cardinal view where roof covers interior. Recompose actual produced partition images on common origin-relative integer pixel coordinates, translating by manifest sprite offsets. For each covered pixel choose highest q=R*256+G, then higher authored priority, then ascending layer id for exact ties (same rule as existing test-only `recomposePixel` in `integration/groups/production.ts`). Recompose once with all partitions and once omitting exactly designated roof IDs, same union crop, no color alteration/rescale. Require at least one actual covered interior pixel revealed or changed because a roof winner was removed; outside the omitted roof's covered pixels results are unchanged; retained geometry stays represented. Save both representative PNGs under `previews/` with view/offset described; use ordinary PNG encoding from repository/runtime and a disposable local check if needed. No product compositor, new package schema, subjective score or required visual-analysis loop. A combined native preview is optional for additional inspection; cannot substitute for proving the actual split package. No need to publish twice or create a separate roofless model.

**Execution and verification feasibility:** checked against main's current `docs/PHYSICAL-AUTHORING.md`, `src/cli/main.ts`, actual M0008 verification record (421 unit tests, real authoring CLI/native production) and M0006 package oracle. Local Windows 11 / Blockbench 5.2.4 / Bun 1.4.5 setup and permissions documented and demonstrated for previous milestones. Use the explicitly authorized [A1 owned host startup seed](seeds/fresh-owned-host-startup.md). Existing local launch, plugin loading, scoped disposable permission and ephemeral bridge initialization are documented and previously demonstrated; current actual host access and full-store publication still need local verification. Build the matching plugin and restore locked dependencies if missing; prefer a fresh owned disposable profile and existing lifecycle helpers. No normal-profile access, persistent settings/installations or broad permission changes. The scoped profile permission and endpoint are supplied programmatically; no MCP registration or interactive permission action required for this owned route. Pure model work can proceed offline if a real host prerequisite fails. Test actual production, not a fake/native mock. The previous A3 real CLI scenario exercised current source/profile and output behavior; no unproven host feature is required.

Representative commands from repository root (choose a unique fresh authorized package directory; do not expose token):
```powershell
bun run asset -- catalog generate
bun run asset -- catalog check
bun run asset -- resolve --workspace productions/fresh --spec productions/fresh/implementer-only/model.json --name fresh --profile-source productions/fresh/profiles/fresh.voxel
bun run asset -- realize --workspace productions/fresh --spec productions/fresh/implementer-only/model.json --name fresh --profile-source productions/fresh/profiles/fresh.voxel --key fresh-m0009
bun run asset -- produce --key fresh-m0009 --profile workspace/profiles/fresh.voxel#fresh_game --out .tmp/fresh-m0009-package
bun run asset -- release --key fresh-m0009
```
For revisions use `--replace` only for own known key, otherwise release/re-realize; produce always requires a new output directory. Set `AI_SPRITE_BRIDGE_PORT` and `AI_SPRITE_BRIDGE_TOKEN` from existing setup in environment (optional loopback host); keep secrets out of logs/commits. Use a different owned key if collision; never release another owner's project. Release own keys in finally/cleanup on failure. If actual framework behavior invalidates a check, report concrete defect; do not claim a green result by waiving the requirement.

**Important risks:** wrong physical scale or blocked openings despite compile success, wrong placement transform/support, incomplete shelf population, unintended source coupling or redundant reusables, roof and interior wrongly grouped, invalid crop/depth registration or stale package, hiding missing framework capabilities with custom scripts. The focused real model and output checks above address these without testing unchanged algorithms again. Existing M0008 lint baseline 0 errors/2 unrelated pre-existing warnings; for new trusted TS model content use targeted applicable type/lint checking (existing Biome scope excludes library files, so do not claim it checked those automatically); ensure actual model invocation and generated catalog succeed. No need for `bun run check:static` for JSON/DSL-only assets or to launch an integration test editor in addition to the actual publication.

**Deferred to release:** installed distribution/consumer-engine qualification, broad compatibility and performance sweeps; not part of this in-house static asset milestone.

## Operational instructions

Commit/push work to assigned planning PR branch; no merge/release. Preserve local owned assets/checkpoint if interrupted. Ordinary asset authoring uses direct CLI/code and file tools only. Use progress ledger, not per-turn logs. Continue until COMPLETE or genuinely blocked; if interrupted distinguish interruption from external blocker and report outstanding work. Do not start M0010.

## Documentation and other obligations

Provide `productions/fresh/implementer-only/README.md` describing model organization, design decisions, roof partition IDs, shared profile, exact reproducible commands and package/preview paths, actual starting revision and agent model if known, new general reusables vs production-local sources, focused checks, actual meaningful friction with concrete reproducer and impact (or state none observed), limitations. Update catalog where new reusables added. Do not duplicate historical reference or create workflow history. The milestone completion note records results; planner retains final acceptance/merge responsibility.

## Completion note (filled after implementation)

**Historical pre-A1 report (superseded for host setup):** PARTIAL. Delivered: complete FRESH source model (`productions/fresh/implementer-only/`), shared profile, ~35 new general reusables and updated catalog (64 records, check ok). Offline checks pass (resolve deterministic, openings, stock support, overlap, circulation); see the README. NOT delivered: AC-06 native package and roof-on/roof-off previews, because no Blockbench bridge was available to the agent (external blocker: owner must start the dedicated dev profile with plugin and bridge and allow a `.tmp` output folder). Deferred: native realize/produce/release, package validation, previews. Friction is listed in the README. No benchmark.

**A1 resume:** The prior missing listener/endpoint is no longer sufficient grounds for external BLOCKED. Try the newly authorized disposable host route and complete actual native publication, verification, previews and README. Retain all unaffected source evidence. Record the actual result here.
