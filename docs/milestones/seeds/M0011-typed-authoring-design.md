# M0011 — Typed authoring technical design seed

2026-12-16. Read with the [milestone](../M0011-typescript-authoring.md), [target authority](../../specs/typescript-authoring.md) and [verification seed](M0011-verification.md). Concrete recommendations checked against M0008 code; no code has been executed or precommitted. Adapt if a better evidenced solution preserves observable contracts. This is not a public API design freeze.

## 1. One domain declaration boundary, not three languages

Recommended separation:

1. Host-free authoring API (ordinary TypeScript): typed definition objects, native parameter factories, references and semantic operations. User code is evaluated by Bun only. Public declaration vocabulary uses meaningful values/tuples, not old AST token wrappers. Helpers return typed descriptions for complex operations; simple math computes immediately.
2. Source acquisition and selected module evaluation: current registry/CLI conventions and explicit workspace/library roots; materialize selected configured declaration graph; no need to evaluate all library sources. Metadata-only discovery uses manifests/catalog. Preserve actual source/export and instance provenance in compact diagnostics.
3. Host-independent domain compiler: validated plain-data declaration bundle -> immutable ResolvedModel/volume/geometry/rig/motion/production definitions, shared by Bun and plugin. Reuse `src/dsl/{geometry,volume,rigs,motion,scene,production,context,index,model,workspace}` logic where useful. Refactor names/representation if appropriate. Current Ctx depends on Workspace.lookup; replace parser-backed indexing with a typed graph index or a direct typed-to-internal-node adapter. Adapter may transiently supply existing internal semantic nodes/refs; must not serialize or parse old grammar, expose token wrappers publicly or perpetuate old custom parameter language. Reuse domain checks and operation algorithms. Keep error provenance by logical source/export/member; use real line information if available, null/qualified member if not; do not invent line numbers. No redundant resolvers.
4. Physical authoring: keep `src/authoring/model.ts` recursive fit/transform/regions/placement and semantic tree where useful, use native typed data/factories in place of JSON parse/substitution. Replace `voxels.ts` text loader with selected geometry declaration/volume evaluation. Replace `lower.ts` text serializer with direct typed graph construction. Use actual selected voxel geometry, not occupied AABB as solid; no per-cell solid pieces required for maps. Keep static part/root arrangement, merged cuboid planning and native texture preparation; motion uses the same graph with articulated definitions. Bind configured appearance before planning materials and prepare surface patches against actual plan. The same graph builds the plugin's model and plan, not a separate renderer.
5. Native operations remain data-only. Use existing plan/frames/layout/cuboids/motion/schedule/settle, plugin detail/preview/production/solve. Keep actual editor lifecycle and permissions. Never load a model module or executable operation at the plugin/bridge boundary.

### Concrete typed declaration examples

Names are suggested, not fixed. Use exported API types and small descriptive helpers, keep meaningful IDs explicit. Prefer standard tuple/object literal forms and contextual type checking over verbose factories or unchecked casts. Example can geometry (size in cells; metric frame +Y up, +Z front; ranges here inclusive, retaining voxel operation semantics):

```typescript
const footprint = `
    ..BBBBB..
    ..BBBBB..
    BBBBBBBBB
    BBBBBBBBB
    BBBBBBBBB
    BBBBBBBBB
    BBBBBBBBB
    ..BBBBB..
    ..BBBBB..
`;

const shape = geometry({
  key: "shape", size: [9, 12, 9], cellCm: 1,
  palette: { B: slot("body"), M: slot("metal") },
  operations: [
    slices("y", [0, 11], footprint),
    replace("body", "metal", { from: [0, 0, 0], to: [8, 0, 8] }),
    replace("body", "metal", { from: [0, 11, 0], to: [8, 11, 8] }),
  ],
});
const labelFace = planarRegion({
  key: "label", positionCm: [2, 1, 9],
  u: [1, 0, 0], v: [0, 1, 0], sizeCm: [5, 10], stepCm: 1,
});
const can = model({
  key: "can", geometry: [shape], regions: [labelFace],
  materials: { body: "#B64938", metal: "#B9BDC2" },
  details: [/* existing pattern/text operation targeting labelFace */],
});
```

This seed uses material slots (not hardcoded per-cell RGB) and replace only within already occupied cells; maintain actual existing replace semantics. If existing evaluator wants concrete material identities, resolve slot map for the configured model first and construct concrete geometry declaration/volume using those identities. Same voxel-map footprint can be shared by rim/body via multiple palette/slice declarations instead of replace; preserve independent slots. Use literal map normalization: LF/CRLF, strip leading/trailing whitespace-only lines, remove common indentation, retain actual rows/dot cells and validate exact width/height/palette symbols; do not trim away occupied/empty columns. Reject nonrectangular/wrong axis dimensions and unknown symbols. Existing Y slice convention X columns, increasing Z rows; preserve documented X/Z variants and inclusive ranges. Physical boxes in cm remain half-open min/max or explicit min/size (name conventions unambiguous); cell operations keep their current inclusive semantics. Use one boundary conversion; meters in existing rig/production math, no rounding to static grids for motion. Native helpers for cm/m conversion may be immediate values.

Preserve all old operation semantics: fill, point, remove, replace, include with offset/same-grid constraints, repeat/mirror, explicit slices, reusable geometry configuration. Native TypeScript functions can implement reusable template specialization (dimensions/material configuration), not retain template substitution VM. Keep independently authored child grids, exact transforms, actual occupancy. Provide a compact cuboid convenience, not a private alternate geometry generator. Material/palette definitions are typed source exports; manifest keeps classification/summary/ref, not second authoritative RGB or palette table. Literal colors remain useful. Preserve semantic material identity even when RGBs equal (distinct named slots/materials must not accidentally merge); configured colors can use distinct identities, actual identical configured geometry may be reused without sharing mutable native instances.

### Identity and graph shape

Use a normalized plain graph carrying version, selected roots/entries, typed declarations with qualified stable IDs, kind, data and compact provenance; refs by typed ID or imported typed definition values lowered to refs. Illustrative internal representation:

```typescript
type Ref<K extends Kind> = { readonly kind: K; readonly id: string };
type Bundle = {
  readonly version: 1;
  readonly entries: readonly string[];
  readonly declarations: readonly DeclarationInput[];
};
```

`DeclarationInput` discriminates material, palette, concrete geometry, rig contract, rig, appearance/part/layer, asset, pose, animation, composition, production, with explicit member keys and typed references. Include selected configured physical model data (or direct lowering into existing domain declarations plus compact prepared binding data), not the entire library or runtime execution state. Existing `resolveDeclarationId` short-name ambiguity behavior applies consistently to inspect/preview/produce and target selection. A manifest semantic ID remains independent of file path; source locator is provenance. For local declarations, use explicit named keys scoped by selected source/export/owner; for configured references/parts use deterministic owner/config/member keys. Distinguish two differently configured uses of the same reusable and two occurrences of the same config; no global ordinal as sole durable ID. Recommended: stable semantic reusable identity + deterministic canonical config key or instance scope + local member key, with collision check for differing data. Optional memoization of identical immutable geometry/config is acceptable, not a required global cache. Preserve instance path separately from source/prototype identity. Imports can share ordinary typed declarations; normalize selected closure with explicit definitions/refs, collect once, detect incompatible duplicates, missing/wrong-kind refs and graph cycles with useful chain. Avoid recursively expanding unbounded graphs or following arbitrary object prototypes/functions into wire. No required TypeScript AST analysis of all source files; module evaluation errors point to actual file/export.

## 2. Source loading and metadata / configuration

Keep explicit roots and normalized relative source entry references. Reuse lazy `loadLibrary` / DiskSource / importer infrastructure; current importer uses Bun createRequire on selected exports. A model manifest uses a single source ref e.g. `model.ts#can`; also allow a configured export or fixed declaration and kind-specific operation exports. For production workspace support explicit `--spec path.ts#export` (or equivalently documented selected entry option), explicit `--workspace` and `--library` as applicable, qualified source-owned profile references. Default export convenience fine, not implicit scanning/evaluating every .ts. Resolve explicit manifest/CLI refs before reading, normalize slash paths, reject backslashes, absolute/drive-qualified declaration paths, root escapes and conflicting logical identities; native OS caller root may be absolute. Preserve A3 and existing MCP direct-file realpath confinement guarantees for explicitly selected input paths, including link escapes where already protected. Trusted TS imports may use common framework API and explicitly shared workspace/library modules via normal language resolution; no claim to sandbox transitive code. Do not read arbitrary file text sent to bridge or eval strings. Document trusted local source execution and explicit selection in CLI/MCP. No persistent module watcher or side-effect scan; use fresh CLI invocations or clear request-scoped evaluation state, document when changes require restart/reload in long-lived MCP process. Ensure a changed selected file/config is not silently served as an older model. Use request-scoped immutable values; avoid mutable module singleton state leaking across instance evaluations. For long-lived MCP, a fresh bounded Bun evaluation subprocess for selected local roots (if module cache would otherwise go stale) is a reversible implementation choice; use existing safe process/cleanup techniques and no new service. Prefer simple native module load path where demonstrably sufficient. No dynamic code string transport.

### Single config authority: recommended descriptor-to-type inference

TypeScript runtime erases interfaces. A standalone `interface WindowConfig` cannot supply defaults/descriptions/ranges to discovery. Use one typed value contract with inferred type, e.g. existing validated ParamSpec fields expressed in a small type-aware config descriptor or existing Zod 4 with supported explicit metadata extraction. Recommendation: reuse current ParamSpec vocabulary/validation and add generic builders/inference, rather than invent a new schema engine or inspect private Zod internals. The config descriptor is normal TS data, not substitution syntax. Example:

```typescript
const config = defineConfig({
  widthCm: integer({ default: 180, min: 60, max: 300, description: "Outer width (cm)" }),
  frameCm: integer({ default: 5, min: 1, max: 10, description: "Frame thickness (cm)" }),
  finish: choice(["silver", "black"], { default: "silver" }),
});
type WindowConfig = ConfigOf<typeof config>;
export const window = defineModel(config, (p: WindowConfig) => {
  const openingWidth = p.widthCm - 2 * p.frameCm;
  return /* typed geometry/model declaration, not text */;
});
```

This defines default/constraint/type once; the native configuration function receives bound/checked values; local typed calls get compile-time feedback, external JSON config/CLI flags receive runtime unknown/missing/wrong-kind/range checks before invocation. Keep optional/default distinction and existing integer/number/string/bool/enum/reference/seed/list/object options as needed for all current operation contracts; mode-specific options validate relevant constraints, no fake catchall schema. Distinguish operation context (region, candidate set, support requirement, effect grid) from configurable fields. Native TS helpers/functions for arithmetic and local reuse remain unconstrained; only configurable externally discoverable definitions need a runtime descriptor. Use inferred native config type at the model-local scope, promote to parent only when reused. Do not require independently authored interface plus duplicated descriptor. Existing `bindParams`, manifest parameter validation and `bindOperation` contain useful validation logic; remove `substitute` and string interpolation/old schema authoring routes. Operation defaults/constraints and descriptions live with typed implementation definition. Source metadata JSON references it but does not author the same parameter arrays. For native public helpers with typed arguments not exposed via registry, no extra metadata contract solely for this purpose.

Catalog generation/check is an explicit evaluation operation. Recommended `CatalogRecord` evolves to contain generated compact complete parameter metadata (names, type, required/default, constraints, description and applicable context). Derive it from each declared export's config contract, without calling a required-arg model to discover metadata. Derive technical facts when a valid default/config exists; no invented default dimensions if required config missing. Keep JSONL one entry per line, deterministic ordering, normalized LF/CRLF, generated only. Preserve source/manifest association, canonical classification, explicit authored properties and derived technical facts distinction. Metadata-only discover/describe reads manifest + generated catalog and never imports model/operation sources; if record missing/stale against manifest identity, give actionable regenerate/check diagnostics rather than silently execute or return fake parameters. It need not detect arbitrary changed executable code without an explicit catalog check; document generated metadata can be stale and final check catches differences. No new content fingerprint registry. Actual resolve/compatible selected definition uses current authoritative contract and metadata cannot override it. Runtime compare/check declared export kind/ID and required interface claims when resolving. Retain canonical vocabulary byte-for-byte; hard/soft query behavior, numeric typed filtering and selected-frame/profile projection. Transfer compatible library via explicit root and local source closure. Update current 32 manifests and existing operations/material/palette definitions/miniature shop coherently; no wholesale experimental imports.

## 3. Appearance and composition: concrete semantics

Keep resolved geometry distinct from configured material slots and ordered surface effects. A base model or geometry may define named slots; a selected appearance supplies assignments, explicit local surface target/region config and ordered effect list. Use explicit composition functions or typed object declarations, not implicit inheritance. Example: fixed shape above, two product definitions or invocations with same geometry, material assignments and different label pattern/text; each configured invocation owns its actual region/effect parameters. In a shelf population, candidate config includes explicit model/appearance configuration; placement resolves it before fit and instantiates the chosen configured definition with its own local frame and stable path. Shared immutable shape/description is okay; do not write into the shared instance, region array, map palette or prepared pixels. Native pose/layer variants previously expressed by based_on/replace/remove become explicit typed composition of named parts/layers without a generalized runtime inheritance system; preserve ability to reuse a rig contract and change/remove appearance parts/layers and keep source models unchanged. Physical geometry may legitimately use distinct material slots for metal body/rims; labels, weathering etc are appearance-only. Configurable label parameters should not require changing geometry source or generating subdivided physical boxes.

Recommended implementation: after local node/config resolution, resolve named geometry material slots to configured identities, retain surface effect lists with their owner and explicit target paths. Flatten transform/partition data preserving stable paths and authored order; use current `prepareAppearance` (actual merged face boxes, A/B order, partial intersections, owner planes, different steps/base materials). If target model is a static physical assembly, use current root-local prepared patch frame; if selected as a static asset inside existing arbitrary composition, prepare per configured asset in its own local frame, bind by unique configured asset ID + stable part + actual box index + face, not just canonical reusable ID or RGB. Repeated same configuration can share immutable bytes, but independent native objects/transforms; differing configuration must not share mutable texture or effect state. Preserve same-plane multiple regions/effect order, untouched faces and geometry/depth/alpha, native UV/persistence and offscreen nearest sampling pre-lighting. No need to add new articulated/moving-surface-detail capabilities not present in M0008; preserve existing articulated material/appearance variants and static detail-in-transformed-composition path, don't regress either. No profile-dependent source fidelity. Keep accepted whole-face patch allocation and explicit limits unless a small integration fix is needed; do not change physical decomposition simply to optimize a patch. The research's finer allocation issue remains open.

Preserve current region kind/support semantics, named local region references, integer-cm transforms/quarter-turn composition, actual fit against occupied/conservative bounds, explicit exclusions and existing deterministic selection/construction/detail algorithms. Expose concise typed helpers for existing operations with runtime contract metadata; functions may preserve operation identity/config in declaration graph until resolved. A convenience that maps an existing population call across a list of compartments can be ordinary native TS composition, not a new procedural algorithm. Default orientation policy, cross-region population algorithm, global partition priority rules and new validators are not approved changes. Document existing orientation axes and supported placement convention (box's local Z=0 support, world Y up via frame transform); use named/descriptive convenience where useful without changing physical semantics. Keep local design intent record override (including explicit empty) rather than merge/inherit. Retain typed box eight corners/planar four/frame axes and selected camera projection inspection.

### Representative articulated input and profile mapping

For the cross-cutting motion migration, start with the actual M0003/M0005 hinge fixture in `tests/fixtures/realization/{seeds,motion}.ts`, not a new untested rig design. The existing `transformSeed` uses block size 2×1×1 at density2, origin [.25,.5,.75] m, and pin size1³ at density4. Equivalent permitted metric geometry: solid block [10,5,5] cells at 10 cm with origin [25,50,75] cm; pin [25,25,25] cells at 1 cm. This preserves physical dimensions/origins exactly, with few enough cells and the same merged solid shapes. Preserve material identities. Keep current meters/degrees for rig/motion declarations, even when using cm authoring helpers. Representative typed declarations (names/signatures illustrative):

```typescript
const hinge = rigContract({
  key: "hinge",
  bones: [{ key: "root" }, { key: "child", parent: "root" }],
  anchors: [{ key: "socket", bone: "child" }],
});
const hingeRig = rig({
  key: "hinge_rig", contract: hinge,
  bones: [
    { key: "root", position: [1, 2, 3], rotation: [0, 0, 90] },
    { key: "child", position: [2, 1, 0], rotation: [90, 0, 0] },
  ],
  anchors: [{ key: "socket", position: [1, 0, 2], rotation: [0, 90, 0] }],
});
const shell = layer("shell", 0, [
  part("plate", block, { bone: "child", position: [0, 1, 2], rotation: [0, 90, 0] }),
]);
const trim = layer("trim", 10, [
  part("base_pin", pin, { bone: "root" }),
], [sublayer("default", [part("child_pin", pin, { bone: "child" })])]);
const hingeAsset = asset({ key: "hinge_asset", rig: hingeRig, layers: [shell, trim] });
// Variant: explicit composition, new shell + same trim, no mutation or dynamic inheritance.
const tealAsset = asset({ key: "teal_asset", rig: hingeRig, layers: [
  layer("shell", 0, [part("plate", pin, { bone: "child", position: [0, 1, 2], rotation: [0, 90, 0] })]),
  trim,
]});
const sweep = animation({
  key: "sweep", contract: hinge, duration: 1, loop: false,
  tracks: [
    rotate("child", [[0.2, [0, 170, 0]], [0.8, [0, -170, 0]]]),
    translate("child", [[0, [0, 0, 0]], [0.5, [1, 0, 0]], [1, [1, 1, 0]]], { interpolation: "step" }),
    translate("root", [[0, [0, 0, 0]], [1, [2, 0, 0]]]),
  ],
});
const sweepScene = composition({ key: "sweep_scene", instances: [
  instance("a", hingeAsset, { position: [10, 0, -2], rotation: [0, 90, 0], clip: { animation: sweep, start: 0 } }),
]});
const profile = production({
  key: "front", projection: "orthographic", elevation: 0,
  views: [{ name: "front", azimuth: 0 }],
  pixelsPerUnit: 100, fps: 1, depthRange: [-2, 2],
  lightingSpace: "world", ambient: 1, channels: ["color", "depth"],
});
```

Profile is the separate small can verification profile, not a sufficient depth range for the translated hinge; use the existing hinge/motion/production fixture profiles with their actual ranges. Preserve all explicit pose, clip start/end, loop/boundary, interpolation, event order and root-motion semantics; the above covers one path, not the entire API. For IK retain chain contract plus concrete pole/segment geometry and explicit target space (local, asset, composition); for composition retain align, follow, plant and interval/dependency semantics. Reuse existing `ResolvedTrack`, `ResolvedInstance`, `ResolvedConstraint` and production resolver validation as useful. Do not equate asset-local quarter-turn placement with arbitrary articulated transforms. The existing `hingeOracle` uses rotation offsets 170→190 (short way through 180) and Rrest×Roffset, child translation step at .5, root translation [2τ,0,0], composed placement/root/child/socket frames. It remains an independent oracle; at τ=.5 child offset [1,0,0], root offset [1,0,0], Y offset angle 180; don't change interpolation to a naïve long-way Euler lerp. Preserve loop, prestart, IK and event/constraint fixtures already in the suite. Prefer simple typed data and normal TS composition instead of designing a new animation builder DSL.

## 4. Bridge, real host, direct API and MCP

Current bridge protocol 3, 128 MiB frames, existing appearance cap 64 MiB decoded, per-patch 4096² cells and native staging cap 192 MiB, plus actual GPU max and existing render response/raw budgets. Use existing policies as baseline; validate total message and derived allocation costs before mutation, check safe dimensions/products, finite numbers, reference kinds/duplicates, missing entries, malformed map/patch data and cycles. Do not send all voxel cells as unbounded JSON integer arrays, execute arbitrary code or stringify runtime VoxelVolume/ResolvedModel. Prefer compact typed operations/maps/refs and prepared appearance base64 as now; if compact packed cell data needed, define bounded validated deterministic encoding. For repeated configured definitions only send selected graph/closure; preflight frame and memory limits before staging, fail with useful diagnostic rather than truncate. Validate shape/size at data boundary and compile using shared compiler both Bun and plugin; no ability to smuggle source code through data fields. Realize/validate both use new typed input, including direct page test API and authenticated loopback. The plugin compiles graph, plans selected target, checks appearance wire against exact plan, only then invokes existing candidate creation. Preserve previous owned key on refusal, failure, failed close and candidate loss; dispose own resources and restore unrelated selection. Current native detail ownership and renderer caches remain valid only for matching plan/owner; don't regress texture/geometry lifecycle. Existing bridge handlers accept unknown JSON and must validate before casting; unknown incompatible version/refused old source format clear error. Bump private bridge protocol when changing request schema, ensure status/hello, tests, client and distribution metadata use same value (build-dist currently hardcodes bridgeProtocol 1; correct to shared current constant). Keep authenticated loopback and existing net/fs permissions.

Direct `bun run asset` commands: preserve practical discover/describe/compatible/catalog/resolve/inspect/realize/preview/produce/release, selected typed source or reusable semantic ID, JSON flag parameters where needed for CLI, explicit profile selection. Retire `--dsl-out` rather than emit old text; optional compact inspect/debug declaration output if useful, not required. Use one selected-source evaluation service/module in Bun for CLI and existing local stdio MCP. For MCP validate/realize, replace old text snapshot input with explicitly selected trusted local workspace/entry export and optional library root/config/target/profile source as necessary; alternatively accept validated typed declaration data directly, not arbitrary inline TS text. No requirement to preserve inline text API or old MCP argument spelling. Keep get_reference/status, preview/evaluate/pose/time/playback/produce/release/persistence and failure semantics as applicable, same authorized host and owned-project behavior. Metadata/reference/status remain available without editor; if validate currently traverses bridge, ensure new path still validates domain coherently and reports connectivity truthfully. Do not create a new listener/MCP requirement for ordinary modeling. Update embedded reference topics in `src/mcp/reference{,-topics}.ts` (currently extracts EBNF and cardinality from DSL docs) to actual TypeScript API/semantics/examples; stop shipping obsolete grammar as current help. Reconcile `scripts/build-dist.ts` reference and install assets, shared protocol and version identity, reuse existing copied installation test. Source-level integration of changed distribution paths is required; external packaged consumer qualification is deferred. Document the import/API access path for authored modules in repository and the existing local MCP locus; a stable repository public authoring entry point or package self-reference is recommended, not a new external SDK distribution.

## 5. Migration order and capability retention

These are useful internal checkpoints, not milestones or approval gates:

- First establish typed declaration/config/API and compiler boundary on tiny geometry/rig/profile fixtures, typed wire + plugin validate/realize using one owned host fixture. Avoid two complete evaluators; refactor existing semantic core. Preserve negative domain checks before converting all sources.
- Integrate current physical resolver/operation library and independent appearance/config instance behavior directly into the graph. Make small can/window/shelf examples and metadata-only discovery work through actual CLI. Keep current native candidate B.
- Migrate motion/rig/appearance/composition/profile examples and test input factories; retain old numerical oracles, adapt metric geometry when not exactly representable. Migrate current CLI/MCP tooling/reference and distribution setup coherently. No source-text shim as final or test-only bridge. Remove scanner/parser, textual lowering/import readers, obsolete substitute/template binding, DSL-only fixture syntax checks and current legacy source files/routes when no longer needed. Internal module names may change or remain if useful but no active obsolete syntax path.
- Reorganize current model/operation implementation content into meaningful local source directories/shared parent definitions, including replacing current central `library/impl/index.ts` model implementations with local sources (a small intentional operation index/export is fine; no file containing unrelated model implementations). Preserve IDs/current useful operation contracts, metadata and catalog behavior; migrate active materials/palettes to TS definitions, old JSON color fields no longer authoritative. Include actual authored library and maintained TS examples in typecheck/lint without sweeping archives. Biome currently only includes src/tests/integration/scripts/root JSON and tsconfig excludes library; extend scope narrowly (TS and intended current metadata formatting; preserve one-record JSONL and explicit vocabulary formatting). Fix introduced lint warnings; existing two MCP test-only warnings may remain with location/provenance, do not suppress new issues or weaken config. No unrelated warning eradication campaign.
- Provide current practical authoring and review prompts/recipes and reference docs. Cover compact geometry map, separate configurable label, true variable-window dimensions, named shelf/support interfaces, explicit stock configuration/composition, typed profile and existing articulated example. Show legitimate local helper and deliberate shared dependency; avoid custom all-model Geometry builder, unneeded parameters, profile-specific omission, excessive global config/type abstractions. Asset-local code remains allowed; review actual legibility, dependency and intent rather than arbitrary thresholds.

The concrete discriminators in the verification seed are chosen to reveal wrong implementation despite compiling. Do not create a generic test/proof infrastructure or a parallel permanent migration harness.
