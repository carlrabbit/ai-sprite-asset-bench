# Research — Unified TypeScript asset authoring architecture

**Status:** owner-agreed architectural direction, 2026-12-16. Detailed implementation planning promoted in [M0011](../milestones/M0011-typescript-authoring.md), with [operative target](../specs/typescript-authoring.md). Implementation pending. M0008 is the starting delivered behavior; M0011 defines the planned replacement. This research record is not execution authorization.

**Last verified:** 2026-12-16, against the production research and owner discussion. No implementation or comparative trial of the proposed TypeScript API has been performed.

Related authority: [physical authoring](../specs/physical-authoring.md), [DSL grammar](../specs/dsl-grammar.md), [architecture](../ARCHITECTURE.md), [project guidance](../PROJECT-GUIDANCE.md). Evidence: [FRESH production authoring retrospectives](fresh-production-authoring-retrospectives.md), [earlier physical-modeling decisions](physical-modeling-and-reusable-library.md).

## Question and motivation

How should the authoring architecture evolve after M0009/M0010 exposed overlapping source formats, unnecessary geometry code, repetitive configuration, weak asset-locality and insufficient spatial legibility?

The owner proposed TypeScript multiline template literals as a way to retain spatially readable voxel maps while replacing the custom DSL grammar with ordinary typed authoring. Subsequent discussion considered native variables, expressions, configuration functions, shared candidate declarations and descriptive domain helpers. The owner agreed to the resulting direction, including evaluation, discovery, library organization, ordinary TypeScript architecture for local/shared parameter contracts, prompt/review-driven modeling quality and recursive composition.

The decision is a consolidation of the source-authoring layer, not a rejection of voxel modeling or a new renderer. The original objective remains economical AI authoring and lifetime maintenance of reusable physical assets, independent of any particular output profile. Existing research establishes the motivation but does not measure a TypeScript solution's effectiveness.

## 1. Common authoring language (agreed)

- Use ordinary executable TypeScript as the common authoritative asset-authoring language: geometry, materials/palettes, appearance, physical models, spatial composition, rigs, poses, animation and production profiles.
- Preserve predominantly declarative, spatially legible model descriptions. Ordinary typed objects, arrays, constants, arithmetic, imports/exports, local functions, configuration functions and descriptive framework helpers are appropriate. No restricted syntactic subset, custom TypeScript AST evaluator, replacement expression language or prohibition on asset-local code.
- Preserve voxel maps as spatial source data, including multiline template literals, independently resolved metric grids and existing useful constructive operations (fill/remove/replace, repetition, mirroring, templates and references). Template literals preserve whitespace; map normalization and validation belong to the domain API.
- Replace, rather than maintain indefinitely alongside TypeScript, the current authoritative custom DSL and structured physical-model JSON authoring representations. Preserve capabilities, not old syntax or internal interfaces. Do not retain generated textual DSL as an unnecessary intermediate evaluation stage. Historical production sources remain evidence, not compatibility fixtures.
- Retain standard JSON for metadata manifests and classification vocabulary and the generated JSONL discovery catalog. This is not a decision to turn all repository data or published metadata into executable code.

## 2. Authoring API and procedural responsibilities (agreed principles)

The authoring API should communicate domain intent and make common operations easy to discover and compose. Keep compact, meaningful signatures for simple operations; named configuration where positional arguments obscure meaning. Use the existing domain semantics as the starting point. Do not design a complete helper inventory upfront.

A small arithmetic expression or local helper that improves the readability of an object's design is legitimate. Model-local code is not itself a defect. Reusable procedures that represent intentional cross-asset capabilities should be identifiable, documented and shared at the appropriate scope rather than hidden in incidental shared model implementations.

Higher-level construction, placement, selection and detailing should preserve semantic operation identity/configuration through domain evaluation where useful for inspection, validation, provenance and diagnostics. Ordinary calculations and simple value helpers can evaluate immediately. The exact data structures, signatures and source-provenance mechanisms are delegated to detailed planning.

The owner explicitly rejected trying to prevent asset-local code in advance. Improve the modeling prompts and review prompts instead: evaluate spatial legibility, local changeability, meaningful dependencies, reusable fidelity, use of available domain capabilities and whether a custom algorithm is warranted. Modelers should be able to exercise judgment; repeated genuine gaps inform later deliberate capability design. Do not introduce policy machinery that bans normal TypeScript or measures compliance by counting functions/lines.

Illustrative, not a proposed exact API:

```typescript
const height = 12;
const rimHeight = 1;
const bodyHeight = height - 2 * rimHeight;
const footprint = `
    ...MMM...
    .MMMMMMM.
    .MMMMMMM.
    MMMMMMMMM
    MMMMMMMMM
    MMMMMMMMM
    .MMMMMMM.
    .MMMMMMM.
    ...MMM...
`;

// A typed geometry declaration can reuse the literal footprint and
// compute local extents. A domain extrusion helper may describe the
// operation without hiding the shape behind a custom generator.
```

The example shows the intended qualities, not executable framework syntax or a complete can.

## 3. Evaluation (agreed)

Load and evaluate ordinary trusted TypeScript modules through the existing Bun environment. Declarations and configured models resolve into the same domain representation. Feed domain evaluation directly, without generating the old DSL text. Retain the existing semantic resolution, spatial/appearance/animation evaluation, Blockbench realization, resource ownership/lifecycle and registered sprite publication capabilities wherever applicable; adapt internals coherently as needed.

Require deterministic evaluation for equivalent inputs, explicit seeded randomness and no persistent side effects in ordinary model evaluation. Type checking is not a substitute for runtime domain validation (map sizes and palette references, actual occupied bounds, region interfaces, reference cycles, appearance constraints and other semantic checks). Maintain useful diagnostics and meaningful source/instance provenance. Trust is an in-house authoring assumption, not a sandbox guarantee. Exact module loading, caching, dependency discovery, validation and error reporting mechanics are technical planning matters; do not invent a separate compiler or parser just to recreate TypeScript.

Metadata-only discovery remains independent of executing unrelated model modules. The existing CLI/programmatic access and native publication route remain; no new planner execution environment or required MCP dependency.

## 4. Discovery and parameter ownership (agreed)

Retain the canonical classification vocabulary, stable semantic IDs independent of paths, authoritative per-reusable JSON manifests near sources, generated tracked JSONL catalog, metadata-only repository/CLI discovery, deterministic category/facet matching, distinction between soft preferences and actual technical compatibility, and modeler-owned classification/local design intent. Preserve economical scan-friendly metadata formatting. TypeScript exports become the authoring references; exact reference encoding is detailed design.

Treat configuration types as ordinary code architecture. Start with a model-local configuration (for example `WindowConfig`) when only one model needs it. Promote the common contract to the relevant parent folder when genuinely shared by multiple windows; further differentiate meaningful families, e.g. fixed/non-opening versus opening windows, when their contracts diverge. Do not predefine a universal configuration for all possible models or automatically share types merely because models occupy the same category. The same locality rule applies to other common source definitions.

A fixed model may export a typed declaration; a configurable model may export a typed function. Both resolve to the same usable model. Use native TypeScript configuration and local arithmetic rather than custom whole-slot substitutions or a second parameter language. Keep meaningful configuration separate from descriptive properties, promised interfaces and derived technical facts. Prefer fixed models or explicit composition of variants when variability is not part of the model's intended contract.

Avoid manually maintaining duplicate parameter contracts in JSON and TypeScript. The architectural objective is a single authoritative contract with planner-readable discovery metadata, including meaningful names/types/defaults/constraints as needed, without executing arbitrary model sources during metadata-only discovery. TypeScript type information is erased at runtime, so the exact representation and generation/verification strategy require technical design. Local/shared type ownership is settled; the extraction/metadata contract is deliberately not selected. Do not assume TypeScript types alone supply all runtime defaults, descriptions or constraints.

## 5. Asset and library organization (agreed)

Use independently maintainable asset directories as the normal ownership boundary. Keep simple models in one source file plus manifest; split complex models into meaningful local files when useful. Share geometry, appearance, configuration or procedures at the narrowest common parent where reuse genuinely emerges. General operations, materials and other intentionally reusable assets may be explicit dependencies. Avoid unrelated model implementations or private helpers as incidental dependencies, such as the multi-model merchandise source from M0010.

Illustrative tree (exact path conventions are delegated):

```text
library/
    models/
        goods/
            cans/
                geometry.ts       # only if actually shared
                tomatoes/
                    manifest.json
                    model.ts
                beans/
                    manifest.json
                    model.ts
        windows/
            fixed/
                config.ts         # only if actually shared
                shopfront/
                    manifest.json
                    model.ts
    operations/
        construction/
        placement/
        selection/
        detailing/
    materials/
    vocabulary/
    catalog.jsonl
```

Portability means a selected model or declared group can be transferred to a compatible library with its manifest, authoritative source and explicit intentional dependency closure. It does not imply dependency-free assets or an automatic migration utility. An asset-local artistic change should not require reconstructing or modifying unrelated models. Source organization is reviewed as normal code architecture, not imposed as an inflexible one-file-per-model rule. Keep the general in-house library in this repository.

## 6. Composition (agreed)

Recursive composition is the central modeling mechanism. Physical composition (body, lid, base), appearance composition (material assignments and surface details) and spatial composition (goods in shelves, fixtures in stores, stores in larger assemblies) use one common typed authoring system, with distinct semantic responsibilities. Do not flatten these distinctions into a universal untyped object or a proliferation of separate authoring languages.

### Geometry and appearance

- Geometry owns physical occupancy, dimensions, silhouette, independent local grids, named material slots/roles and authored physical/spatial interfaces as appropriate. Appearance configures materials and ordered surface effects independently of occupancy.
- Geometry, material configuration and appearance effects are semantically distinct, independently composable and reusable. Separate files only where complexity or actual reuse justifies it.
- Reuse the same physical shape with different meaningful appearances. A tomato can and bean can may compose shared physical geometry while exposing separate product identities, labels and classifications. A larger can may use another geometry or meaningful dimensional configuration. Configuration is not mandatory for all reuse.
- Changing a label, fading, scratches or another appearance-only detail must not require physical subdivision, new occupancy, silhouette/alpha/depth changes or a custom geometry generator. Physical changes remain physical modeling decisions. Preserve ordered appearance effects, partial/overlapping regions, independent appearance-cell resolution and the accepted native texture realization path. Local appearance customization must not mutate the source reusable model.
- Use explicit composition and configuration, not dynamic design-profile inheritance or a new generalized model inheritance system. Preserve established animation/appearance variant capabilities; ordinary TypeScript composition may express them without retaining the old syntax.
- Reusable physical and appearance fidelity is independent of the current production profile. The target pixels per meter, projection, viewing angle or output crop must not determine whether meaningful object detail exists in general library source. Production-local choices and derived simplification are distinct; no automatic LOD system or maximal-detail mandate is selected.

Illustrative relationship, not an actual API:

```typescript
const geometry = canGeometry;
const appearance = {
    materials: { metal: silver, body: tomatoRed },
    details: [label(/* named surface region, graphic, text */)]
};
const tomatoCan = model({ geometry, appearance });
```

The required outcome is independent configurable appearance for reusable instances, including instances placed procedurally. Exact material slot binding, region targeting, invocation-local overrides and effect composition are detailed design questions. Do not assume current M0008 supports the complete workflow: neither production demonstrated it.

### Spatial composition

Preserve recursive physical model ownership, explicit component references and local transforms, 100/10/1 cm local metric grids, authored boxes/planar regions/support/attachment frames and actual occupied geometry. No general cross-resolution editing or inferred use. A parent owns allocated space and interface constraints; the child owns construction. Do not silently resize or reposition an asset to fit.

A shelf exposes a support interface; independent products expose geometry/bounds; an existing placement/selection operation composes them without inspecting their internals. Shared candidate sets and configuration objects can remove semantic repetition using normal TypeScript. More readable orientation expressions and typed region references are plausible API improvements; their exact contracts remain open.

### Semantic identity, ownership and publication

Retain component instance identity, hierarchy, local configuration, region interfaces, applied effect identity/order and model-owned render partition provenance through evaluation as far as required for inspection and error diagnosis. Flatten only at downstream boundaries where needed. Keep model-owned partitions and independent instance/partition output semantics; do not make publication regroup models or silently take ownership of appearance. Preserve existing depth/alpha/registration, production profile selection, game-ready sprite outputs and engine ownership of runtime atlas/composition.

Rigging, animation, poses, IK/FK, spatial composition and production profiles use the common TypeScript source representation while preserving their established domain semantics. Their precise authoring APIs are delegated, not new feature scope.

## 7. Planner and review methodology (agreed)

The planner's usual lack of executable environment is a normal planning constraint. Use repository-facing manifests, types, examples, catalog and known semantics; delegate executable verification, implementation-dependent calculations and detailed realization to an equipped implementer with clear acceptance conditions. A planner may author useful actual declarations and contracts, but should not unnecessarily duplicate the computations the tools or implementer own.

Modeling and review prompts need deliberate improvement alongside the authoring API: guide authors toward profile-independent asset fidelity, meaningful local configuration, spatial readability, clear dependency boundaries, independent appearance and established reusable capabilities. Review actual sources for these properties rather than accepting a rendered package alone. Existing examples strongly influence agent behavior; future examples should demonstrate complete, intended workflows. No mandatory comprehensive visual-analysis loop, token benchmark or syntax restriction follows.

## 8. Open design work and boundaries

Architectural direction is settled. Detailed planning should decide the actual domain types and compact helper signatures, module export/reference and runtime parameter/discovery contracts, material/effect composition and instance overrides, semantic provenance, orientation and spatial inspection improvements, source/lint/typecheck conventions, and the coherent replacement of the custom DSL/JSON authoring layer. Preserve all agreed capabilities; no legacy compatibility adapters unless explicitly justified later. Existing reports of appearance allocation coupling, placement repetition, diagnostics, partitions and lint friction remain evidence for deciding which corrections belong in that scope; not every suggestion is automatically approved.

Representative assets such as a can, apple, window, shelf and stocked assembly may inform API design and verification, including shape readability, local edits, selective transfer, independent configurable appearance and publication under different profiles. No separate research spike, full store remake, quantitative comparison, new milestone count or exact test matrix is authorized by this decision. Plan the largest coherent capability under the guide, with focused economic verification. Do not use the historical M0009/M0010 library additions as automatically accepted examples.

## Authority promotion and retention

The owner agreed to the target architecture in the 2026-12-16 discussion. The direction is retained here as a durable planning decision with rationale. Operative target requirements have now been promoted to project specifications/architecture/engineering and the ready M0011 milestone; those documents stand on their own. M0008 is the delivered migration baseline. No production PR acceptance, library consolidation, code edits or implementation execution is implied by this research record. Revalidate only if material authoring evidence contradicts the chosen approach or the owner reopens the decision. Retain this record because it explains the departure from the former source-format decisions and the intended lifecycle properties of the replacement.


**Planning handoff (2026-12-16):** M0011 is the coherent replacement milestone on PR #14, with a planner-seeded ledger and concrete typed-boundary/configuration/migration and verification seeds. It promotes the agreed direction without adopting the unresolved research suggestions as additional product scope. No M0009/M0010 merge or remodelling is required.
