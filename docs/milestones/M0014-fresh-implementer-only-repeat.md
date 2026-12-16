# Milestone — FRESH production repeat, implementer-only

**ID:** M0014
**State:** ready for owner handoff (common M0013 baseline acceptance required before execution)
**Type:** feature (asset production, not framework development)
**Baseline:** `b79b5028b9bd727f27ee2eee7708832f64f00f0f` (M0013 A1, PR #16)
**Variant:** implementer-only; independent of the future planner-led variant M0015.

## Implementation responsibility

Own the entire store design, physical authoring and delivery independently. There is deliberately no planner-authored store design, list of mandatory new reusable models or assembly. Apply the [implementer-only modeling prompt](../prompts/model-implementer-only.md) and current project guidance to the brief below; the milestone supplies permissions, outcomes and verification. Use your judgment, inspect actual source, investigate and adapt technical approaches. Explain consequential choices and discoveries; no live planner or approval gate for ordinary modeling. Ask the owner only for genuine missing authorization or material product decisions; preserve work and continue independent tasks. The planner reviews after delivery and owns project prose.

## Goal and target capability

Create a newly authored, complete, moddable, game-ready static neighborhood grocery shop branded FRESH. Reference: [historical FRESH physical inventory and optional original previews](../research/references/fresh-grocery-shop/README.md). Comparable function, scale and complexity, not a reconstruction of historical source or a golden-image match. Approximately 10 × 8 m, about 3.25 m clear height, ground/floor Y=0, canonical +Z storefront, roof/parapet/equipment, roughly 2 m front pavement and service access. The store must have a plausible shop entrance, connected stockroom and exterior delivery access with actual usable passages; sales floor, circulation, checkout, produce display, refrigeration, shelves/gondolas/wall bays, merchandise and reserved stock, a roof with HVAC/vents and appropriate facade/sign/awning, pavement and exterior service/retail props (e.g. delivery pallet/crates, bench/planter/bins). Design a coherent visual identity and meaningful surface detail (floor, facade, signs, packaging, wear or cracks where appropriate); do not add arbitrary content solely to increase counts. Doors/windows, repeated fixtures, stock, roof equipment and exterior props should be actual physical assets, not merely painted silhouettes. Art style, exact footprint, arrangement and inventory counts may vary with coherent design; no per-model quota, forced detail count, identical pixels or arbitrary geometry/resource budget. Static only; no motion, engine integration or atlas.

General reusables retain meaningful physical and appearance detail independent of the FRESH output profile. Use source-based TypeScript, named spatial interfaces and purposeful independent geometry/material/effects. Library contributions remain in this repository; keep store branding and one-off layout local. Use existing canonical vocabulary and scan-friendly manifests; no new vocabulary. No mandated authoring mechanism, forced reuse or per-asset approval gate. Use the actual framework rather than an alternative pipeline; ordinary local TypeScript is permitted. If a capability is genuinely missing, preserve precise reproducible evidence and continue unrelated modeling. No framework change during this production.

This is a real production and a qualitative evaluation of M0013's updated methodology after M0011/M0012. Native success alone does not establish modeling quality; source changeability, independent appearance and meaningful reuse also matter. The second variant will be designed by its own planner from the identical owner brief and baseline; neither is an input to the other.

## Architecture and invariants

- Read [MODELING](../MODELING.md), [REVIEW](../REVIEW.md), [physical authoring](../PHYSICAL-AUTHORING.md), [API](../API.md), [library discovery](../../library/README.md), [engineering](../ENGINEERING.md), [physical semantics](../specs/physical-authoring.md), [unified source contract](../specs/typescript-authoring.md) and [production semantics](../specs/sprite-production.md) selectively. Current source and examples are authority; archived FRESH is the physical reference, not executable source. Do not inspect or reuse PR #12/#13 implementations or the second variant's designs, new assets or results. The common M0013 guidance incorporates durable lessons.
- Work from large to small; resolve representative local assets before the full store. Preserve authored geometry/appearance, local spatial interfaces, actual occupied bounds and semantic ownership; use explicit seeded population and support-relative orientations. Roof and roof-mounted plant must each be independently removable; roof removal must leave valid interior and other geometry. At least shell/floor, fixtures and stock are semantically grouped appropriately; grouping within those functions is delegated. Avoid accidental one-partition-per-item output.
- Source workspace `productions/fresh/`; entry `implementer-only/model.ts` (default export), profile `profiles/fresh.ts`, target name `fresh`, profile qualified ID `workspace/profiles/fresh.ts#fresh_game`. `library/` is the accepted baseline plus own deliberate contributions only. `productions/fresh/implementer-only/previews/` holds small review images; actual package stays in a fresh unique authorized ignored `.tmp/production-package-*` directory. No generated model bundles or complete packages committed.
- Common M0013 baseline is still an open PR at planning time. Execute only once the owner accepts this exact revision as the common experimental baseline; continue on the assigned planning branch from its ready commit, not a moving main. Do not merge/cherry-pick the other production. If accepted methodology changes materially first, reconcile both contracts consistently. PR #16 need not be merged merely to prepare this handoff. Retarget later only after checking the common baseline/contract is unchanged.
- Compare qualitative experience, not agent performance: same brief, profile and evidence bar, distinct designs/agents possible. Record actual executor/model when known. No token/elapsed-time/aesthetic scoring or required normalized image comparison.

### Common publication profile

Author the following current TypeScript source in `productions/fresh/profiles/fresh.ts` during execution. This is the original common FRESH publication profile translated into the current API; source is a planning seed, not active code. Do not tune the shared profile per variant or simplify reusable fidelity to satisfy its scale.

```ts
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
  lights: [{ direction: [0.55, 0.75, 0.45], intensity: 0.5 }],
  channels: ["color", "depth"],
});
```

## Scope and exclusions

**In scope:** complete new static asset production, own library content and catalog changes, ordinary TypeScript model-local code, source-owned profile, actual native production and focused quality evidence.

**Authorized:** repository filesystem/CLI, source editing and library content additions, generated catalog update, focused static/resolution/inspection checks, matching plugin build, task-owned isolated Blockbench launches as needed, programmatic plugin/bridge startup with fresh profile and scoped loopback/fs permissions, actual CLI realization/preview/produce/release and verified shutdown. The [owned native seed](../seeds/owned-native-production.md) supplies the concrete route. Reuse an already-authorized dedicated matching bridge only if ownership and permissions are known. Do not treat missing endpoint variables as a blocker.

**Not in scope:** MCP, computer use, screenshots, GUI automation, native modeling/editing, normal editor access, global installation/profile changes, unrelated processes, framework code or behavior changes, new framework validators/test infrastructure, alternate rendering pipelines, legacy migration, other production branches, release or merge. Preserve any genuine framework gaps as factual evidence for later planning. Ordinary executable asset code is permitted, not a reason to redesign framework capability. Do not rewrite project prose.

## Acceptance and material obligations

- **AC-01:** New complete FRESH physical design and shell/interior/exterior assembly matching the brief, with actual functional openings and circulation.
- **AC-02:** Maintainable, intrinsically detailed reusable and production-local models with deliberate metadata, configuration, geometry/appearance separation and dependency ownership.
- **AC-03:** Resolved spatial composition, actual fit/support and deterministic stocked fixtures; intentional population and independent scoped render partitions.
- **AC-04:** Shared source-owned TypeScript production profile and actual applicable static, metadata and focused local/integrated verification.
- **AC-05:** Actual four-direction registered color/depth publication on the owned native host; inspectable full/roof-off and representative reusable detail evidence.
- **AC-06:** Concise factual completion/verification evidence, material decisions, deviations, friction and limitations; execution ledger reconciled.
- **DOC-01:** Planner-owned independent source and output review, disposition and any necessary project prose/index synchronization after technical delivery.

## Execution obligation ledger

[Planner-seeded ledger](../../.execution/M0014-fresh-implementer-only-repeat.md). Update execution outcomes as delivered. DOC-01 is planner-owned, remains pending until independent review; executor reports awaiting review rather than rewriting documentation or pretending acceptance. No extra process artifacts.

## Validation

Use economical focused checks on actual authored inputs. The following discriminators cover multiple obligations; no new framework tests or one-test-per-row harness. Use disposable scripts only when needed to inspect actual asset facts, not as alternative authoring/production logic. Reuse valid evidence and rerun only invalidated checks.

1. **Static and metadata:** restore locked deps if missing, regenerate `bun run asset -- catalog generate` for library contributions; run `bun run check:catalog`, `bun run typecheck` and existing `bun run lint` (or Biome scoped to affected maintained files). Confirm production paths are included by M0013's configurations. No new warnings attributable to this work; existing two MCP test-only warnings may be reported, not repaired. Avoid full framework check/unit/native suites for asset-only changes. Build matching plugin once for native output. Resolve representative models with `bun run asset -- resolve --use <id> --detail`; resolve actual entry using `--workspace`, `--spec`, `--profile-source` and `--name fresh` as in the owned seed (use absolute paths if needed). Inspect selected region/component with the same model selection; avoid repeated full dumps.
2. **Intrinsic shape, independent appearance and configuration:** choose representative authored shape-sensitive and meaningful parameterized/appearance reusable(s). Inspect actual source for spatial intent and dependency closure; contrast two configured instances where labels/colors/markings change but occupancy, silhouette and depth do not. Use resolved facts and a focused isolated detail-scale preview; if depth comparison is necessary, produce a small representative color/depth package with identical profile/geometry and compare depth and visible color difference. Select detail scale appropriate to the asset; never change its source to match a camera. For a configurable opening/window, contrast two meaningful widths and inspect that actual opening and surrounding solids change coherently; if the design legitimately uses fixed windows, inspect actual opening and occupied boundary instead. Current can/window/shelf examples are references, not substitutes for checks of actual production assets.
3. **Physical arrangement:** resolve full store; compare shell height/footprint, actual solids and authored openings against design. Inspect entrance/delivery/stockroom routes at representative ground-level clearance volumes (not just named empty opening declarations); reject leaf/kickplate/fixture interpenetration that blocks claimed access, but do not enforce blanket collision policy or create physics. Inspect representative shelf compartments including opposite-facing or nontrivial orientations if present: expected support normal and upright stocked item, occupied extents within clear support/volume and no unintentional overlap. Check requested vs placed counts for each required group; use `requireAll` where count is required, inspect shortfalls/explanations and correct or record a design change with consequence. No silent shrink, arbitrary request reduction or treating heuristic exhaustion as proof of impossibility. Explicitly record deliberately empty shelf space. Check actual component keys and partition list/contributing paths; roof and rooftop plant independently mapped, no accidental unrelated components in those groups.
4. **Real publication:** use current [owned native seed](../seeds/owned-native-production.md), setting ASSET_WORKSPACE=productions/fresh, ASSET_SPEC=productions/fresh/implementer-only/model.ts, ASSET_PROFILE_SOURCE=productions/fresh/profiles/fresh.ts, ASSET_PROFILE=workspace/profiles/fresh.ts#fresh_game, ASSET_NAME=fresh. Produce actual package (not combined preview or fixture). Inspect manifest one static frame, four directions in fixed order, exact common profile/registration, semantic layers/priorities and every nonempty partition's existing color/depth files. For representative view pairs check identical width/height/offset and matching alpha coverage, depth R/G encoding with B=0 and uncovered zero per contract. Recompose actual independent partitions in a common origin-relative crop using decoded depth and tie priority (consult current production contract; no engine feature). Check roof/plant inclusion vs omission with actual package: retain front full and roof-off PNGs using the same crop and native 32 px/m, unscaled. Inspect for silhouette, meaningful appearance, occlusion/alignment and intended visible interior; no arbitrary image comparison or exhaustive previews. Retain one useful isolated reusable detail image where production resolution hides its intended detail; record its actual profile and source. Report package path, actual manifest summary/counts, profile and cleanup; missing files or release/cleanup failures are not success. No screenshots. A focused disposable package inspection/recomposition script is authorized solely for evidence.
5. **Completion evidence:** in the tracked ledger completion note or a concise factual verification record under the variant, record actual model/executor if known, source/commit, technical choices (especially alternatives to existing capabilities, shared vs local code, intrinsic simplifications), fit/appearance evidence, actual warnings, unplaced counts, limitations and commands/results. Preserve concrete friction and reproduction where applicable; no speculative research prose or forced benchmarking. After execution the independent reviewer uses the common review prompt and examines actual sources as well as output. Native success alone is insufficient.

**Feasibility:** Repository access and the baseline sources/configuration, current TypeScript profile API, catalog/example and CLI/host helper contracts were checked by planner. M0012 native tests and earlier FRESH owned-host publication establish documented Windows 11/Bun/installed Blockbench route; M0013 generic seed and production-local configuration have not been independently executed. Expected executor is owner-selected equipped local Claude Code or Codex on that existing checkout/host, with ordinary shell/filesystem/Git access, not repository-only planner. Routine preflight: verify branch and clean/appropriate worktree, Bun and existing dependencies/plugin build, installed Blockbench via existing discovery and authorized disposable route. Restore locked dependencies if necessary; no unapproved installation. If actual host is absent or startup fails after authorized route, record concrete evidence and continue host-free authoring; don't waive required native output. No framework tests as fallback for asset publication. Actual executor/model and environment availability are assumed from documented setup until the agent checks them. No live planner tools required.

**Important risks:** output-only review misses source coupling or profile-dependent lost detail; named opening doesn't establish traversability; low-level manual placement can hide gaps; parent partition mapping may flatten independent roof groups; native viewport omits procedural details; failed host cleanup may leave an owned process. The focused checks above discriminate these without mandating exact implementations.

**Deferred to release:** none; this is asset production, not package or engine qualification. No engine-specific atlas/runtime feature.

## Completion note

Pending implementation and independent planner review.
