# Physical modeling, reusable production library and discovery

Status: current planning research, not implementation authority. Discussions: 2026-12-14 to 2026-12-15. Baseline: main at `06c56fc70e9dcf2f05d4a624a34c155f9d89873a` (M0005). Selective research adoption; no new implementation milestone is ready.

## Question and evidence

How can the bench support economical AI authoring of physical objects and reusable variants without repeatedly solving coordinate arithmetic, spatial arrangement and low-level detailing? How can the owner, planner, implementer and eventual procedural consumers discover the same in-house production library?

The grocery-shop experiments in PRs #7, #8 and Codex commit [9241b93](https://github.com/carlrabbit/ai-sprite-asset-bench/commit/9241b932b1f8abf707ec760d83404adb43779091) showed native offscreen rendering and compilation are feasible, but the owner considered the expensive visual-analysis and manual placement workflow unsuitable for routine production. Detailed observations are preserved independently in [planning PR #9](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/9), research commit [0eea33f](https://github.com/carlrabbit/ai-sprite-asset-bench/commit/0eea33f325e2e17c68913dba16c2523b8473e36b). This follow-up supersedes the earlier *tentative* strict spatial separation between modeling and level composition as a direction for discussion, not existing product authority. No implementation or performance experiment for the new architecture has been performed.

## Reference design for the discussions

Use Claude's original FRESH grocery shop from PR #7 as the running physical design reference. The [preserved reference snapshot](references/fresh-grocery-shop/README.md) includes all twelve original DSL documents, original observations, final render job and two native preview PNGs. The snapshot is research, not a library of approved reusables. It remains unchanged even if the experimental branch is deleted.

![FRESH grocery shop with roof removed — original native preview, 45° elevation and 32 px/m](references/fresh-grocery-shop/previews/final/roof-off-e45-p32.png)

The actual reference contains a 10 × 8 m building shell, openings, furniture, stock, roof equipment, patterned floors, signage, exterior props and removable-roof appearances. It gives the discussion a concrete basis: start with building envelopes and metric grids; resolve construction and refinement; examine reusable components; discuss nested placement, population and discovery through the shelves; then address surface detail, variants and publication. Asset organization, catalog discovery and scannable metadata apply throughout.

The original gondola is a single 16/m geometry containing both shelves and products; six copies form two runs in the shop. A candidate redesign separates an empty shelf with bounded compartments, reusable products, a population algorithm and room-local arrangement. The original mixed densities and fractional dimensions provide a useful case for deciding grid alignment rather than assuming old values can be transferred unchanged. See the [component mapping and shelf case](references/fresh-grocery-shop/README.md).

Later, an independently authorized reconstruction could compare the current workflow with the new one on the same reference design. Comparable artistic usefulness and lower authoring effort are the goal, not exact pixel reproduction or a new mandatory regression workload. No implementation ordering or acceptance threshold is established here.

## Direction agreed in discussion

- Scope initial modeling to real physical objects and their assemblies; defer game-level layout and game-specific semantics. Avoid artificially separating geometry modeling, detailing, variants and spatial composition into incompatible underlying systems. Larger level composition may eventually consume the same spatial semantics without requiring the bench to implement a level editor.
- Prefer a bounded metric vocabulary and discrete, nested spatial resolutions, with coarse-to-fine agent work. The exact scale set and stage contracts need further design.
- Separate physical placement and geometry modification from appearance-only surface detailing while sharing spatial regions, local frames and procedural selection. Appearance-only details do not contribute physical occupancy or change geometric depth or silhouette. They do not require a fine-resolution physical skin or volumetric subdivision. Preserve texture-free authoring; internal realization techniques remain open (owner agreed to this direction on 2026-12-15).
- Keep general reusable production content, including complex base models and reusable detailing/construction/placement algorithms, in this repository. General means applicable to our in-house productions, not a separately marketed, versioned library. The owner explicitly rejected the overhead of a separate repository.
- Keep DSL sources file-based. Make discovery and selection deliberate capabilities accessible both to a local implementer through MCP and to a planner through repository access. Do not make a running local host or MCP connection a prerequisite for planner discovery. This does not reverse the MCP-free constraint of the past modeling experiment; direct code and commands remain useful.
- Use an in-house design vocabulary of object categories and artistic/physical properties. Optimize metadata for line-oriented planner searches; retain the property and its complete scalar or simple-list value together where practical. The owner endorsed the proposed direction, including opinionated JSON, but exact schemas, formatting and index mechanisms remain for design discussion.

These are agreed directions for future planning. They have not been promoted into operative specifications.

## Shared spatial model and refinement

A shelf compartment, rooftop, room, wall detail area and eventual building plot are instances of a similar spatial problem: select content, determine its transformation and fit, and apply it within a bounded local region. Exact anchors remain useful for hinges, grips and connections, but fixed slots or zero-thickness planes are insufficient for variable-sized products. A shelf should express available depth and height as well as width. Candidate primary primitive: oriented placement box with local frame, extents and optional designated support face. A thin oriented box may describe a wall detail region. Combining regions, occupancy, exclusions and clearances are possible extensions; no comprehensive primitive set or compulsory overlap validation is approved.

A physical asset may expose placement regions even when empty. Variants can populate them differently (empty, stocked, damaged, abandoned) or selectively change geometry/material. Detailing uses the same spatial context but may instantiate components, add/remove geometry or replace material rather than just place an object. A crack pattern can be an appearance-only surface operation or an explicitly physical modification, depending on intended effect. The shared spatial domain does not make these effects interchangeable; see the agreed distinction below.

Candidate coarse-to-fine workflow:

| Stage | Example modeling responsibility | Candidate resolution |
|---|---|---|
| Concept and massing | Purpose, proportions, envelope, major volumes | 1 m |
| Decomposition and construction | Walls, openings, furniture, compartments, attachments | 10 cm |
| Detailing | Physical fittings or damage; separately, signage and surface appearance patterns | 1 cm candidate for fine geometry; independent appearance sampling |
| Production | Resolve variants and render profiles | Independent output pixel scale |

The owner proposed fixed metric scales (e.g. 1 cm, 10 cm, 1 m) and no arbitrary offsets or voxel sizes. The planner suggested initially exploring exactly these three levels, with 10 m as a possible future larger scale and intermediate sizes only if justified. Each decimal refinement splits one coarse cell into 1,000 fine cells. Grid-aligned integer coordinates in declared units constrain the search space; fine children can align on their own grid inside coarse regions. Do not yet choose an origin/transform representation or silently restrict skeletal animation. A possible 90-degree-only static grid rotation convention was suggested, not accepted as a rule.

A massing envelope is not necessarily solid final geometry: it can be refined into walls and voids. Small objects may begin directly at their appropriate scale. Avoid global resampling to the finest resolution. A 10 x 3 x 0.2 m wall has 6,000 dense cells at 10 cm, 6,000,000 at 1 cm, but only 300,000 samples across one 1 cm-sampled face (before compression). The latter need not be physical voxels or a materialized array. Bounded local grids, sparse representations and refinement hierarchies are alternatives; no octree or particular storage structure is selected. Cross-resolution add/remove/material override, overlapping layers, boundary alignment and meshing are material open design questions.

Candidate physical authoring vocabulary: envelope, solid, void, component, placement volume, attachment, surface region, material, pattern. These are semantic design concepts, not prescribed DSL keywords. Existing bounds, footprints, rigid bone-relative anchors, anchor alignment, compositions and independent geometry densities provide starting points; see [DSL grammar](../specs/dsl-grammar.md), [DSL semantics](../specs/dsl-semantics.md) and [asset authoring research](asset-authoring.md).

Consider a staged design framework inspired by architectural massing/schematic design/development/detailing and game-art blockout/primary/secondary/tertiary forms. A later authoring turn should receive relevant local geometry, design intent, dimensions, region contracts and reusable operations rather than the entire model. Earlier work can be revised deliberately when needed. Whether stages are formal contracts, agent turns, separate sessions or merely guidance remains open; no mandatory human approval or image quota was requested.

## Physical operations versus surface detailing (agreed direction, 2026-12-15)

The owner questioned whether detailing must participate in the same multi-resolution physical geometry as object placement, or could instead be a dedicated appearance step analogous to texture evaluation. The agreed distinction is based on the effect of an operation, not on separate incompatible spatial authoring systems.

| Operation class | Result | Physical occupancy, silhouette and geometric depth |
|---|---|---|
| Object placement | Instantiate a physical model or component in a spatial domain (e.g. a window, lamp or roof condenser) | Can change |
| Physical modification | Add/remove occupied geometry or change its material (e.g. broken masonry or a genuinely open crack) | Occupancy changes can alter silhouette and depth; material-only changes need not |
| Appearance-only surface detailing | Evaluate a spatial appearance pattern on an existing surface (e.g. dirt, paint, lettering, hairline cracks) | Unchanged |

A detail region is a logical domain on or associated with a physical surface, not necessarily a separate geometry part, a thin solid box, or a permanent centimeter-resolution skin. Logical regions may overlap (for example general weathering and a ground-level moisture band). The geometry retains its own resolution. Appearance sampling can use an independent spatial scale; a 1 m voxel face has 10,000 potential 1 cm surface samples, compared with 1,000,000 volumetric cells for the entire voxel. Neither count requires dense allocation. Procedural evaluation can avoid materializing a complete surface grid. Actual physical modifications may still require localized refinement; their semantics and storage remain to be designed.

The conceptual production flow resolves physical geometry and base material, evaluates appearance detail against the owning surface, and produces lit, visibility-correct color with the existing geometric depth and coverage. A detail is not an unconditional overlay on the completed sprite: a cupboard must still occlude the wall behind it, and openings and removed physical components must not acquire floating details. The detail belongs to the target surface/partition and follows its transforms and visibility. This is a semantic direction, not a mandate for a particular shader or render-pass implementation.

Potential surface-operation inputs include surface-local position, orientation/normal, existing material, parameters and deterministic seed. Outputs describe appearance rather than occupied cells. The surface mapping, effect vocabulary, overlap/ordering semantics, sampling/filtering at production pixel resolution and the native Blockbench realization mechanism remain open. Texture-free authoring remains the direction; whether internally generated textures, shaders, a CPU sampling path or other realization mechanisms are appropriate is not settled. No user-authored texture pipeline or new export channel is selected.

FRESH provides concrete examples in the preserved source: checkerboard floor tiles and the worn path in `shell.voxel`, plaster stains and pavement markings, lettering in `facade.voxel`, and the striped awning. These are candidates for appearance operations without physical refinement. A pavement seam or brick chip may instead be physical if its depth or silhouette matters; window frames, fittings and equipment remain physical. At 32 px/m a 1 cm feature spans only 0.32 pixels on a face parallel to the image plane, so the appearance sampling problem differs from the physical grid problem. This is an analytical motivation, not measured render or token savings.

This resolves the conceptual distinction while leaving the exact physical grid, cross-resolution refinement, surface representation, operation contracts and rendering mechanism for subsequent design. Do not require all details to become fine voxels or require a universal fine-resolution surface layer.

## Procedural selection and publication

Ordinary deterministic TypeScript algorithms are a candidate for packing, rows, fitting and other spatial selection. Shader-inspired functions may be useful for position-dependent material variation, noise and surface detail; GPU execution is not assumed. Potential inputs include region frame/extents, resolution, normal/orientation, eligible candidates, occupancy, seed and parameters. Outputs might be instances/transforms, physical voxel/material modifications or appearance-only surface effects. Define compatible input and output contracts, deterministic seed/ordering semantics, composition and conflicts before implementation. A crack generator is a planner-designed product capability implemented and verified by an implementer, not something an asset author should reinvent in every experiment.

Preserve physical placement regions and attachment frames through composition, variants and publication. Where appropriate, project them into sprite pixels using the actual production camera, resolution, registration origin and crop offset; directional and animated outputs can differ by view/frame. A projected volume is not generally representable by one 2D rectangle; preserve relevant depth/physical data to avoid ambiguous placement and occlusion. Determine whether publication should emit projected points, polygons, corners, depth ranges or a derived form, and how existing production channels and layer contracts interact. Existing sprite production work (PR #6) is not amended by this research.

## Integrated reusable library

A possible layout (illustrative, not a filesystem contract):

```text
src/                        # modeling, composition, discovery, rendering infrastructure
library/
    models/                 # architecture, furniture, goods, vegetation, machinery
    construction/           # walls, windows, roofs, stairs
    detailing/              # cracks, wear, corrosion
    placement/              # rows, packing, distribution
    materials/
    palettes/
experiments/
```

Reusable kinds may include fixed and parametric base models, component assemblies, construction algorithms, detailing algorithms, placement algorithms, materials and palettes. A complex reusable may have an entire directory with DSL files, TypeScript, compact metadata, usage examples and representative previews. No separate package release or repository is necessary for in-house use. A repository revision pins content and infrastructure together.

Distinguish general library content from production-specific assets and disposable experiments. Reuse should be encouraged through discovery before new authoring; promoting a production-specific asset to general library content should be deliberate, not automatic. Planner designs general algorithms; implementer delivers and verifies them; artistic authors consume them and may author new physical assets. Reuse correctness tests should be proportional; avoid aesthetic scoring, blanket regression workloads and arbitrary validation requirements.

Open: actual paths and package boundaries, identifiers and references for multi-file reusables, ownership/promotion workflow, reuse dependencies, parameterization and variant contracts, source versus generated assets, and organization of production-specific work. Do not conflate file paths, category hierarchy and stable reusable identifiers.

## In-house production design vocabulary

The owner suggested categories such as wall, floor, street and canned food and descriptors such as cozy, plain and apocalyptic. The proposed faceted vocabulary keeps several independent aspects available for discovery and selection:

| Facet | Illustrative values |
|---|---|
| Reusable kind | model, parametric model, construction, detailing, placement, material, palette, assembly |
| Physical category | architecture/wall, architecture/floor, furniture/shelf, goods/food/canned food |
| Style | cozy, plain, rustic, industrial, futuristic |
| Setting | apocalyptic, contemporary, rural, urban |
| Condition | intact, worn, damaged, abandoned |
| Material | wood, concrete, steel, glass |
| Function / environment | storage, seating, refrigeration; indoor, outdoor |
| Physical/technical metadata | dimensions, supported resolutions, placement regions, inputs, outputs, effects |

Categories can use a modest hierarchy; independent facets are multi-valued where useful. An apocalyptic setting may contain cozy furniture, and a futuristic machine may be damaged. Evolve a small controlled vocabulary with actual productions rather than invent a comprehensive ontology. Do not embed subjective artistic tags in the core voxel representation. Physical compatibility and algorithm requirements should be structured, not mere descriptive tags. Decide whether dimensions, bounds, region information and supported resolutions can be derived from authoritative model declarations instead of manually duplicating them.

Discovery asks what reusable content exists; selection asks which candidates meet physical/technical constraints and artistic preferences. Deterministic fit and applicability differ from flexible artistic preferences. Initially consider structured filters, category traversal and ordinary text search rather than embeddings or vector infrastructure. A production design profile may carry preferred style/condition/material, setting and palette through coarse-to-fine authoring; individual components may override preferences. No specific ranking, taxonomy or inheritance policy is settled.

## Planner and implementer access

Authoritative metadata should be version-controlled and readable without an application or local host. The planner should be able to retrieve compact relevant records via GitHub rather than open hundreds of DSL files. Local MCP, CLI and TypeScript consumers should use the same metadata and selection semantics. The past direct-rendering experiments do not establish that MCP is inappropriate for discovery; these are separate concerns.

Candidate operations: discover, vocabulary, describe, compatible, examples, preview. Discovery should return compact references and relevant facets; deeper source, parameter descriptions, examples and representative previews are retrieved only when needed. Exact API, index construction, pagination, ranking and access paths require design. Avoid a manually maintained duplicate catalog. Verify actual planner/GitHub search behavior before relying on indexing or cross-property query functionality.

## File formats and agent-oriented formatting

The owner identified a concrete issue: conventional expanded JSON/YAML arrays separate a property name from its values across lines, making scans such as a search for both preferred_conditions and damaged less effective. The requirement concerns the repository's textual representation, not a new data interchange dialect.

TOML naturally expresses compact key-value pairs, but permits multiline arrays. YAML flow arrays can do the same, but unrestricted YAML formatting can reintroduce the problem. Standard JSON with opinionated formatting is the preferred direction from discussion: simple runtime parsing, schema tooling and no need for a new dialect; TOML's comment support remains a trade-off. JSONL is a candidate for a generated catalog index with one complete compact record per line, distinct from readable authoritative per-reusable manifests. No parser, formatter or search backend was benchmarked in this discussion.

Illustrative manifest (not schema or final naming):

```json
{
  "id": "furniture.shelf.wooden",
  "kind": "model",
  "category": "shelf",
  "styles": ["cozy", "rustic", "plain"],
  "conditions": ["intact", "worn"],
  "materials": ["wood"],
  "dimensions_cm": [120, 40, 180],
  "resolutions_cm": [1, 10],
  "placement_regions": ["storage"],
  "source": "shelf.voxel"
}
```

Illustrative appearance-only algorithm record (a physically subtractive crack would have a distinct effect contract):

```json
{
  "id": "detailing.cracks.branching",
  "kind": "detailing",
  "categories": ["wall", "floor"],
  "materials": ["concrete", "plaster"],
  "conditions": ["worn", "damaged"],
  "resolution_cm": 1,
  "requires": ["surface_region"],
  "effects": ["surface_appearance"],
  "source": "cracks.ts"
}
```

Illustrative design profile:

```json
{
  "setting": "apocalyptic",
  "preferred_styles": ["plain", "industrial"],
  "preferred_conditions": ["worn", "damaged"],
  "preferred_materials": ["concrete", "steel", "brick"],
  "palette": "muted-urban"
}
```

Candidate formatting principles: one semantic property per line; compact scalar arrays and coordinate tuples; expand complex records across lines; deterministic property ordering (possibly schema-defined); avoid wrapping solely for line width; consistent whitespace and platform-native line endings. Large arrays and exceptional values require a considered policy. Preserve standard JSON semantics. Do not assume existing formatters can express this layout; inspect their actual configuration and assess a narrowly scoped deterministic formatter only if necessary. No repository-wide formatter migration is implied.

Candidate generated catalog index:

```jsonl
{"id":"shelf.wooden","category":"shelf","styles":["cozy","rustic"]}
{"id":"shelf.steel","category":"shelf","styles":["plain","industrial"]}
{"id":"wall.concrete","category":"wall","materials":["concrete"]}
{"id":"cracks.branching","kind":"detailing","categories":["wall","floor"]}
```

A local textual scan can combine predicates on each record, e.g. `rg '"category":"shelf"' catalog.jsonl | rg '"cozy"'`. Programmatic selection should parse records, not use regex as a compatibility engine. Resolve whether the generated index is tracked for planner access, when/how it is regenerated and checked, whether shards or smaller summaries are needed, and how stale records are avoided. Do not make agents maintain redundant metadata by hand.

Proposed formats: existing DSL for model geometry; TypeScript for procedural algorithms; opinionated JSON for manifests, vocabulary and design profiles; optionally generated JSONL for planner search; Markdown for rationale; standard JSON for published metadata according to the eventual publication contract. Exact schema, key names, formatting scope, line-length exceptions, existing-tool integration, index format and lifecycle are open.

## Decision surface for future milestone planning

| Area | To settle before implementation |
|---|---|
| Spatial representation | Exact scale set, integer coordinates, grid alignment/rotation, regions, cross-resolution precedence and mesh/occupancy semantics |
| Surface detailing | Surface domains and mapping, appearance effect/ordering contract, sampling and native realization; physical versus appearance-only distinction already agreed |
| Modeling process | Physical vocabulary, stage boundaries, local context, refinement and revision rules |
| Reusables | Directory/package layout, IDs, dependency/parameter contracts, library versus production content |
| Procedural operations | Planner-designed construction, placement and detailing contracts and specific algorithms; deterministic selection |
| Discovery | Facets, hierarchy, derived versus authored metadata, compatibility/preferences, shared MCP and repository-facing access |
| Formats | Standard JSON formatting scope, existing formatter interaction, manifest/index schemas and index freshness |
| Publication | Physical and projected metadata, variant/frame/view transformations, depth/layer interaction |
| Validation economy | Focused correctness evidence for designed algorithms; later authoring experiments evaluate economical consumption rather than inventing algorithms |

Resolve choices with the owner, then promote the agreed operative contracts into specifications/architecture/engineering documents and plan one or more appropriately scoped milestones. Do not treat this list as implementation tasks, impose unagreed rules, or assume a single milestone must deliver all topics. Revalidate when the spatial model, publication contract, runtime/formatter or discovery access path changes, or new experiment evidence contradicts the present conclusions. No product authority changed in this research-only PR; normal implementation remains governed by existing authority.
