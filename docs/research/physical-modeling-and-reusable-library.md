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

FRESH is both the concrete design reference and the first practical asset-authoring goal: remodel the store using the new framework and reusable capabilities in two sequential authoring variants, implementer-only first and planner–implementer second. Start physical asset work as the required capabilities become available; the complete architectural vision is not a prerequisite. Preserve the original as historical evidence, not a golden-image regression fixture. The owner explicitly deferred only the proposed quantitative authoring-economy evaluation, not the remodeling experiment (clarification, 2026-12-15). The accumulated benefit of the framework and its growing reusable library cannot be judged from the first few models, or even the first ten. Use the framework for actual asset production, starting with FRESH, and iteratively improve or discard aspects based on experience. No metric-collection program, model-count threshold or quantitative usefulness acceptance threshold is required. This research does not authorize implementation or the experiment itself yet.

## Direction agreed in discussion

- Scope initial modeling to real physical objects and their assemblies; defer game-level layout and game-specific semantics. Avoid artificially separating geometry modeling, detailing, variants and spatial composition into incompatible underlying systems. Larger level composition may eventually consume the same spatial semantics without requiring the bench to implement a level editor.
- Use integer centimeters for static physical authoring, initially with 100, 10 and 1 cm geometry cells. Geometry grids are component-local; placement increments are independently selected from the permitted metric scales. Coarse-to-fine work starts at a scale appropriate to the object. Preserve the existing meter-based evaluated motion and production coordinates.
- Prefer independent component construction and assembly, and defer general cross-resolution physical editing. Physical damage can initially be represented by a deliberately constructed or regenerated geometry variant. No global voxel refinement hierarchy is required for the initial design. Owner approved these design principles on 2026-12-15.
- Separate physical placement and geometry modification from appearance-only surface detailing while sharing spatial regions, local frames and procedural selection. Appearance-only details do not contribute physical occupancy or change geometric depth or silhouette. They do not require a fine-resolution physical skin or volumetric subdivision. Preserve texture-free authoring; generated internal textures (candidate B) are selected for initial rendering and native inspection following accepted M0007 (owner agreed on 2026-12-15).
- Organize modeling around a recursive physical component hierarchy, with flexible modeling activities, bounded local authoring assignments, reusable discovery before new geometry, explicit ownership of component constraints and lightweight revisions. Persist reproducible design information, not agent workflow history. Use the framework in practice, beginning with two sequential FRESH remodeling variants (implementer-only, then planner–implementer), and evolve or discard aspects based on actual use rather than requiring early comparative benchmarks (owner approved on 2026-12-15).
- Keep general reusable production content, including complex base models and reusable detailing/construction/placement algorithms, in this repository. General means applicable to our in-house productions, not a separately marketed, versioned library. The owner explicitly rejected the overhead of a separate repository.
- Reusables encapsulate solved modeling problems, can recursively consume other reusables and expose operation-specific contracts. Distinguish artistic facets, typed descriptive property bags, configurable parameters and spatial interfaces. Only expose parameters that meaningfully configure the reusable; generate physical geometry and corresponding spatial metadata together. Use stable semantic identifiers and reproducible evaluation against the same repository revision (owner agreed on 2026-12-15).
- Compose small deterministic spatial, selection, construction, placement and detailing operations. Use a FRESH-driven candidate capability inventory, with individual algorithm designs and milestone scope to be settled separately. Surface detailing is voxel-oriented: discrete metric appearance cells and textual or procedural patterns, not authored bitmap/texture files. Bitmap pattern sources are an optional future extension; generated texture realization is selected following accepted M0007 (owner approved on 2026-12-15).
- Keep DSL sources file-based. Make discovery and selection deliberate capabilities accessible through repository files and local code/CLI. Do not require a running local host or MCP connection for planner discovery, and do not introduce a new MCP dependency. Preserve the MCP-free constraint of the past modeling experiment. (Owner agreed, 2026-12-15.)
- Use the agreed initial in-house vocabulary (744 physical category nodes, 17 general facets, 424 canonical values; broad coverage, local specialization, selective classification). Use authoritative JSON manifests and a generated version-controlled JSONL catalog, initially unsharded. Discovery is deterministic; distinguish artistic preferences from technical compatibility. Optimize for line-oriented search and explicit local design intent: production profiles guide authoring, relevant preferences are deliberately propagated and persisted locally, never dynamically inherited. Owner agreed to these directions and opinionated JSON formatting on 2026-12-15; concrete schemas, formatter integration and catalog lifecycle remain detailed planning work.

- Retain the delivered M0006 sprite production architecture and model-owned partitions. The modeler owns semantic classifications, intended use, spatial interfaces and which metadata or projections to expose; the framework evaluates technical facts and provides geometric and image-based extraction capabilities. No automatic propagation of classifications, published regions or new output channels is required. Native realization of new extraction passes and exact publication contracts will be designed against concrete needs. Owner approved on 2026-12-15.

These are agreed directions for future planning. They have not been promoted into operative specifications.

## Shared spatial model and metric construction (agreed design, 2026-12-15)

The owner approved the following design principles, including deferral of general cross-resolution physical editing. They are settled for the initial physical-authoring design, not an instruction to implement or retroactively restrict existing DSL assets.

### Spatial vocabulary and hierarchy

A shelf compartment, rooftop, room and eventual building plot are instances of the same physical placement problem. Use a small semantic vocabulary over local frames and bounded spatial domains. Distinguish design intent from material occupancy.

| Concept | Meaning |
|---|---|
| Envelope | Allocated or intended extent of a component; not necessarily occupied geometry |
| Physical geometry | Actual occupied material and empty space in an independently resolved local grid |
| Component | Physical object or constituent of an assembly, with its own local frame |
| Placement volume | Bounded three-dimensional domain for additional objects, with optional designated supporting face |
| Surface region | Bounded surface-local domain for appearance effects |
| Exclusion region | Space reserved from relevant placement operations |
| Attachment frame | Exact position and orientation for alignment or connection |

An oriented box is the primary volumetric region concept. Regions are semantic physical-space metadata and need not allocate voxel cells. Component-relative regions move with their owning component. Composition is recursive: the shop contains shelves, each shelf contains compartments, and each compartment can contain product instances. Geometry, placement, construction and appearance share physical coordinates and local frames, without requiring identical storage or evaluation mechanisms. Logical construction hierarchy does not replace existing model-owned render partitions. Exact names, serialization and variant/layer ownership contracts remain to be designed; no blanket collision validation is introduced.

### Coordinates, resolution and alignment

| Geometry cell size | Density in voxels/m | Illustrative use |
|---|---:|---|
| 100 cm | 1 | Massing or very coarse construction |
| 10 cm | 10 | Structural parts and furniture |
| 1 cm | 100 | Small objects and fine physical components |

Static authoring uses integer centimeter physical dimensions and positions. The three scales constrain geometry cell sizes; geometry resolution is not synonymous with placement resolution or overall design envelope dimensions. Independent components have local grids and may be placed at integer positions on the destination region's permitted placement grid, even when not aligned to the containing object's coarse geometry grid. Use axis-aligned construction and quarter-turn orientations initially for grid-dependent static operations; do not extend that restriction to general instance orientation, skeletal animation or evaluated motion. Exact transform representation and conversion to existing meter-based evaluation remain detailed design work.

A uniform grid cannot represent a material boundary between its cell boundaries. A 25 cm thick wall, for example, can be generated with a suitable fine grid or deliberately assembled from a 20 cm coarse core and independently modeled 5 cm finishing component. The construction operation should handle the chosen decomposition rather than expecting the agent to calculate it manually. A 165 cm shelf need not have all of its geometry at 10 cm resolution. Do not silently round the historical FRESH dimensions; its original 8/16-per-meter grids and fractional dimensions remain unchanged as research evidence.

### Construction, assembly and deferred editing

Construct geometry from parameters and intended dimensions (including openings) before placing independent components. For example, generate a wall with a door opening and insert the door assembly. Physical variants can regenerate the affected component, including damaged geometry. Ordinary cosmetic cracks are surface appearance, not physical edits.

General cross-resolution physical editing is explicitly deferred from initial scope: no requirement to split a coarse cell into 1,000 fine cells, apply sparse inherited/material/empty overrides across densities, perform arbitrary mixed-resolution subtraction, or create a universal hierarchical voxel volume. Those earlier candidate mechanisms are retained only as possible future approaches if a concrete physical use case justifies reopening the decision. Independent mixed-resolution components and existing same-grid operations are not excluded. No storage architecture, octree, sparse refinement engine, general boolean/overlap solver or global resampling is selected. Construction algorithms and concrete geometry realization still need design.

### Hierarchical modeling framework (agreed design, 2026-12-15)

Organize a model by recursive physical construction, not by a fixed number of levels, voxel resolution or render partitions. FRESH may decompose into building shell, roof, interior and exterior, then into walls, openings, fixtures, placement regions and further components. A food can may require only one physical geometry and a surface appearance operation. The following activities guide authoring; they are not mandatory execution phases for each component.

| Activity | Responsibility | Persistent outcome |
|---|---|---|
| Design | Physical purpose, proportions, requirements and artistic direction | Design intent |
| Spatial decomposition | Establish envelopes, components, local frames and relationships | Physical hierarchy and constraints |
| Construction and assembly | Discover and select existing models, configure reusable operations, or author missing geometry; resolve placement | Physical model and component metadata |
| Detailing | Apply physical fittings/population and appearance operations without casually redesigning the base model | Refined model and variants |
| Production | Deterministically evaluate selected variants, partitions and profiles | Published assets |

Start at the scale appropriate to the object; a small product can begin at 1 cm. Establish major spatial relationships breadth-first, then refine sufficiently independent components flexibly, including depth-first completion when useful. Do not require a global pass at every permitted resolution. Existing reusables can bypass activities already resolved. Massing envelopes express intent rather than forcing an initial solid voxel block.

Discover compatible reusables before authoring new geometry: select and place an existing model, configure a parametric model or construction operation, or author a missing physical model if the library cannot satisfy the assignment. The authoring agent consumes planner-designed reusable algorithms rather than reinventing them. A detailing activity may include physical assembly (e.g. stocking shelves or placing roof equipment); activity names do not change the physical versus appearance-only effect semantics.

#### Component contracts and ownership

A parent design specifies required physical dimensions, allocated envelopes, interface relationships and other constraints. A component owns its internal construction, local regions and implementation of those interfaces. Derive evaluated transforms and occupied bounds from resolved models where practical rather than maintaining redundant copies. A door opening and the door inserted into it should reference common dimensions, not independently maintained conflicting specifications.

For FRESH, a front-wall assignment may reference a 950 x 325 x 25 cm envelope, required entrance/window openings, material preferences and intended exterior/interior detail regions. These are illustrative reference dimensions and constraints, not a new schema. A gondola assignment could request an empty double-sided steel shelf at deliberately redesigned centimeter-aligned dimensions of 80 x 160 x 120 cm (depth, height, length), with bounded compartment volumes on both sides. Stock population and shelf-run arrangement can be separate assignments; they need not inspect or recreate the shelf structure.

Propagate relevant production or parent design-profile preferences deliberately during authoring (e.g. style, materials, condition, palette), and persist the applicable local design intent explicitly with the component. Do not dynamically inherit or resolve preferences along ancestor chains. A component may use different artistic preferences but must not silently enlarge its allocated space or change an opening dimension. Distinguish acceptable repetition of local preferences from duplicate authoritative physical dimensions or generated regions. Changes to a production profile do not retroactively change authored components; revisions are deliberate. See the agreed design-profile direction below.

#### Local authoring context and revision

Use bounded authoring assignments that communicate the objective, relevant physical constraints, applicable design preferences, expected result and scope. Provide the current component's design/source, relevant parent relationships and neighboring interfaces/occupied extents when needed. Retrieve reusable candidates and operation documentation selectively. Avoid loading entire models, catalogs, animation/production contracts or repeated previews for unrelated work. Context locality is a default for economical access, not an artificial prohibition on requesting further information.

Several related components may share one turn if economical; no separate session per component or mandatory stage gate. Earlier decisions remain revisable. If a compatible reusable does not fit, consider another candidate, configure a parametric model, author the missing component, or explicitly propose a revision to the parent constraint. Do not silently relocate adjacent components or expand a region. Use lightweight change descriptions rather than per-asset approval systems, task ledgers or automatic dependency-management infrastructure.

Persist design intent, hierarchy, constraints, reusable references/parameters, region definitions and detailing operations/seeds needed to reproduce and modify the model. Do not routinely persist reasoning transcripts, intermediate prompts, abandoned attempts, per-turn logs or repeated preview observations. Keep design information close to sources and compatible with agent-scannable formatting. Exact DSL/JSON division, context packaging and concrete file schemas remain open.

#### Practical evolution, not an early measurement program

The owner explicitly deferred the proposed quantitative authoring-economy evaluation. The growing library and accumulated production experience are fundamental to the expected benefits; early isolated comparisons cannot establish the full value. Adopt the framework in actual asset work, beginning with the FRESH remodeling experiment, identify concrete friction through use, and iteratively improve, simplify or discard aspects as appropriate. Retain the experiment as the first practical goal and use its results to guide subsequent work; do not make a quantitative proof of framework usefulness its purpose. Do not mandate comparative token measurements, image-call counts, manual-coordinate counts, reuse metrics, benchmark runs or a fixed number of models before reconsidering the framework. A later focused investigation may be justified by a real unresolved problem, but is not a default deliverable or gate. Ordinary economical technical correctness verification of implemented capabilities remains distinct from this deferred authoring evaluation.

Existing bounds, footprints, rigid bone-relative anchors, anchor alignment, compositions and independent geometry densities are starting points; see [DSL grammar](../specs/dsl-grammar.md), [DSL semantics](../specs/dsl-semantics.md) and [asset authoring research](asset-authoring.md).

## Physical operations versus surface detailing (agreed direction, 2026-12-15)

The owner questioned whether detailing must participate in the same multi-resolution physical geometry as object placement, or could instead be a dedicated appearance step analogous to texture evaluation. The agreed distinction is based on the effect of an operation, not on separate incompatible spatial authoring systems.

| Operation class | Result | Physical occupancy, silhouette and geometric depth |
|---|---|---|
| Object placement | Instantiate a physical model or component in a spatial domain (e.g. a window, lamp or roof condenser) | Can change |
| Physical modification | Add/remove occupied geometry or change its material (e.g. broken masonry or a genuinely open crack) | Occupancy changes can alter silhouette and depth; material-only changes need not |
| Appearance-only surface detailing | Evaluate a spatial appearance pattern on an existing surface (e.g. dirt, paint, lettering, hairline cracks) | Unchanged |

A detail region is a logical domain on or associated with a physical surface, not necessarily a separate geometry part, a thin solid box, or a permanent centimeter-resolution skin. Logical regions may overlap (for example general weathering and a ground-level moisture band). The geometry retains its own resolution. Appearance sampling can use an independent spatial scale; a 1 m voxel face has 10,000 potential 1 cm surface samples, compared with 1,000,000 volumetric cells for the entire voxel. Neither count requires dense allocation. Procedural evaluation can avoid materializing a complete surface grid. Physical damage may initially be constructed or regenerated as a geometry variant; general cross-resolution editing is deferred.

The conceptual production flow resolves physical geometry and base material, evaluates appearance detail against the owning surface, and produces lit, visibility-correct color with the existing geometric depth and coverage. A detail is not an unconditional overlay on the completed sprite: a cupboard must still occlude the wall behind it, and openings and removed physical components must not acquire floating details. The detail belongs to the target surface/partition and follows its transforms and visibility. These semantics are independent of renderer implementation; the initial mechanism is candidate B as recorded below.

Potential surface-operation inputs include surface-local position, orientation/normal, existing material, parameters and deterministic seed. Outputs describe appearance rather than occupied cells. For initial scope, use planar surface regions with a shared two-dimensional local coordinate frame in physical units (U/V), continuous across underlying physical voxel boundaries, and a discrete metric appearance-cell grid within that frame. Coordinates do not restart per voxel. A 10 cm physical wall grid can carry 1 cm appearance cells without physical subdivision. These cells have no thickness, occupancy, independent depth or coverage; they modify existing surface appearance only. Surface operations consume local position, base/current appearance and parameters, with deterministic variation where needed. Compose effects in explicit application order (e.g. brick pattern, weathering, cracks). More complex surface mapping, exact cell-grid alignment, sample/effect contracts, sampling/filtering at production pixel resolution and native Blockbench realization remain detailed design work. No authored bitmap or texture files, image-loading pipeline or font engine are required initially. Imported bitmaps may later be an optional pattern source, not a foundational representation. Use TypeScript-generated in-memory appearance textures for the initial rendering mechanism (M0007 candidate B); native editor inspection also uses generated textures. No new export channel is selected.

FRESH provides concrete examples in the preserved source: checkerboard floor tiles and the worn path in `shell.voxel`, plaster stains and pavement markings, lettering in `facade.voxel`, and the striped awning. These are candidates for appearance operations without physical refinement. A pavement seam or brick chip may instead be physical if its depth or silhouette matters; window frames, fittings and equipment remain physical. At 32 px/m a 1 cm feature spans only 0.32 pixels on a face parallel to the image plane, so the appearance sampling problem differs from the physical grid problem. This is an analytical motivation, not measured render or token savings.

This resolves the conceptual distinction and initial spatial/appearance design while leaving exact operation interfaces, sampling and production integration details for subsequent design. General cross-resolution physical editing is out of initial scope. Do not require all details to become fine voxels or require a universal fine-resolution surface layer.

### M0007 rendering investigation — accepted decision (2026-12-15)

See the [durable investigation archive](references/M0007-surface-detail-rendering/README.md) for the actual reports, numerical comparisons, screenshots, native inspection model and experiment seeds. All nine obligations (offscreen and A1) are accepted. A, B and C all worked in the bounded real-host fixture; candidate **B (TypeScript-generated data textures sampled before lighting)** is selected for initial production because it preserves a single authoring algorithm language and supports both renderer consumers, not because measured speed proved superior. For native Blockbench, derive opaque generated texture data from the same appearance cells (inherit uses base material) and map relevant faces in the continuous physical domain using per-face UVs derived from native geometry. The reopened native model was visually inspected successfully. No authored bitmap sources or additional physical geometry. A is a possible future optimization; C is not selected. Exact effect interfaces, renderer resource lifecycle and caching, sampling/filtering, more general surface mapping and native integration remain planning tasks; editor lighting differs from offscreen. The spike code is not merged.

## Procedural modeling capabilities (agreed direction, 2026-12-15)

Prefer small, composable, deterministic TypeScript operations to a monolithic asset generator or general optimization solver. Shared spatial operations work on regions and frames, not physical voxel subdivision. Reusable algorithms consume relevant explicit inputs and deterministic seeds where applicable; they do not depend on editor state or crawl the whole repository. An asset author configures and composes planner-designed capabilities; the implementer delivers and technically verifies them. The inventory below is the agreed candidate starting point for remodeling FRESH, not a commitment that every entry is a prerequisite or a complete algorithm specification. Exact algorithms, contracts, implementation order and economical correctness evidence belong to individual milestone planning.

### Shared spatial utilities

Transform between local frames, align to support faces or attachment frames, fit objects to bounded regions, subdivide logical regions, inset by margins, reserve space and repeat positions. These are shared TypeScript functions and need not each be separately discoverable library entries. Logical subdivision never implies allocation or subdivision of physical voxels.

### Selection and placement

Selection receives eligible candidates after discovery and compatibility filtering. Keep selection distinct from spatial arrangement while permitting cooperation when choosing alternatives to fit. Initial selection strategies: uniform, weighted (explicit weights) and grouped (coherent groups, e.g. one product kind per shelf row rather than a random kind at every position). Reproducible selection and arrangement use explicit candidate inputs and seeds.

| Candidate placement capability | FRESH application | Intended behavior |
|---|---|---|
| Linear arrangement | Shelving runs | Repeat along a local axis, respecting object dimensions, spacing and alignment; requested count or fill available length |
| Grid arrangement | Interior fixtures | Arrange along two axes while preserving object dimensions, spacing and explicitly reserved aisles |
| Boundary arrangement | Wall shelves, refrigeration | Align along selected eligible boundaries, respecting reserved openings and other constraints |
| Supported population | Stocking compartments | Arrange products in predictable rows on a designated supporting face; account for width, depth, height, eligible orientations and allocated space |
| Seeded distribution | Roof equipment, clutter | Vary positions within bounds and exclusions with reproducible, bounded placement attempts |

Placement returns independent model references and local transforms, not a merged global voxel grid. Respect applicable margins, placement increments, support and exclusion regions and already allocated space as required by the operation. Do not silently resize models to fit. Return useful information about unplaced items or insufficient capacity rather than retrying indefinitely. Exact failure and partial-result semantics, candidate ordering, orientation and fit algorithms are open. Prefer simple predictable heuristics; optimal three-dimensional packing, automatic room layout and navigation are out of initial scope. No blanket collision solver or global validation requirement is introduced.

### Construction

Generate physical geometry together with relevant spatial metadata using parameters expressing meaningful design intent. Candidate general constructions for FRESH:

| Capability | Application |
|---|---|
| Rectangular solid or slab | Foundation, floors, panels |
| Wall with openings | Building shell and corresponding opening regions |
| Frame | Door and window frames |
| Shelving structure | Boards, supports, bounded compartments and supporting faces |
| Rectangular enclosure | Cabinets, crates and machine housings |

Retain existing DSL fill, repeat, mirror and template operations for concrete geometry. Do not introduce a specialized generator for every object category, or general cross-resolution physical editing.

### Voxel-oriented surface details

The owner clarified that the primary authoring representation must remain voxel-oriented rather than conventional bitmap/texture authoring. Treat details as two-dimensional discrete appearance cells in the target surface's metric U/V domain. These are not physical voxels. Point, fill, repeat, replace, pattern and procedural generation are candidate operations analogous to familiar voxel DSL concepts. Both authored textual patterns and procedural algorithms produce or evaluate the same logical discrete appearance representation. A dense grid is not required: individual cells, rectangular regions, repeated patterns or procedural evaluation may be economical representations. Exact DSL syntax and storage remain open.

| Candidate detail capability | Intended effect and FRESH use |
|---|---|
| Regular patterns | Repeated discrete checkerboard floor tiles, brick/mortar patterns and awning stripes; share periodic-pattern utilities where useful |
| Material variation | Controlled deterministic cell color variation for plaster, concrete, paint, metal or wood; expose meaningful intensity and physical feature size rather than unnecessary internal noise knobs |
| Localized wear and weathering | Position-dependent moisture, dirt, scuffing and paint wear using a target region and intended intensity distribution |
| Branching cracks | Connected discrete cell paths with controlled directional changes and branches; appearance-only unless a separately constructed physical damage variant is requested |
| Lettering and symbols | Reusable textual discrete-cell alphabet, glyphs and authored logo patterns arranged on a signboard at a selected physical cell size |

For example, a letter can be represented as a textual 5-by-7 pattern (X is a marked appearance cell, dot is unchanged):

```text
XXXXX
X....
X....
XXXX.
X....
X....
X....
```

No bitmap files, font rendering engine or external image assets are needed for lettering. Logos and other authored shapes use the same pattern mechanism. Bitmap import may later be added as another source of discrete patterns, but is not part of initial scope. Internal generated textures are the selected initial rendering mechanism (M0007); they are not a requirement for maintained asset files.

For cracks, prepare a reproducible connected cell pattern in physical surface coordinates, with useful parameters such as intended length, width, branching intensity and seed where appropriate. For more complex effects, distinguish preparation (e.g. seeded paths or stain distribution, glyph layout) from evaluation at a surface cell/sample. Generate prepared patterns once per configured operation rather than independently for each sample or view. Simple periodic patterns may not need separate preparation. Keep the same pattern across viewing directions and frames, following the owning component's transforms. No requirement for two separate public functions for every operation.

Apply effects in explicit author-defined order, passing the current appearance to the next operation; do not introduce a general material graph, complex blending system or arbitrary shader graphs. Preserve base geometry, visibility, depth and coverage. Non-planar mapping is deferred. The initial generated-texture mechanism is selected; exact production realization contracts and sampling/filtering remain open.

## Modeling integration, publication and extraction (agreed direction, 2026-12-15)

The owner clarified that the modeler knows the intended use of the asset and decides what metadata and projections are meaningful. The framework provides the means to extract and evaluate information correctly, not a policy deciding what the resulting model means or how the engine uses it. Character clothing and dynamically fillable shelf regions are motivating future applications. The owner accepted this narrower integration direction and extensible geometric and image-based extraction capabilities.

### Retain existing sprite production

Use the delivered M0006 contract ([merged PR #6](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/6)) as the integration baseline. Resolve authored models, parameters, variants, procedural construction/placement and surface appearance into compatible physical/evaluated inputs. Preserve existing production profiles, camera/projection, physical scale, common registration, animation sampling, model-owned appearance layer/sublayer partitions and color/depth publication. Retain individual PNG output and manifest; atlas packing and runtime composition remain consuming-engine responsibilities. The artistic production design profile is not the existing sprite production profile.

Logical physical hierarchy is independent of render partitions. The modeler decides how an authored assembly contributes to its partitions; a consumed reusable does not automatically require a separate published sprite. Existing composition instances retain their distinct resolved partitions under the M0006 contract. The exporter does not invent grouping, splitting or priority policy.

### Modeler-owned semantics and technical evaluation

The modeler explicitly authors the classification, design meaning and intended interfaces of the resulting asset, including a new assembly as a whole. Do not derive vocabulary classifications or suitability by combining component tags, infer gameplay semantics, or automatically propagate consumed reusables' semantic metadata. Technical information (e.g. actual dimensions, evaluated transforms, generated region geometry and projection results) can be calculated from authoritative source or resolved configuration. An authored algorithm can explicitly define semantic outputs; these are not automatic classification inference.

A shelf construction reusable can supply compartment regions to its consumer. The modeler decides whether to populate them during authoring, expose some or all of them for later dynamic placement, define different interfaces or expose none. Neither the existence of a compartment nor the absence of placed products implies a runtime storage capability. Classification of an empty, stocked or damaged shelf belongs to the modeler. Preserve the means to retrieve and transform region geometry without prescribing which region roles are public.

Keep discovery metadata, local authoring intent and publication metadata conceptually distinct. Do not automatically copy artistic preferences, classifications, parameters or procedural instructions into the published manifest. Which additional information is extracted and published is a modeler decision within the provided capabilities. Existing required M0006 output metadata is unchanged.

### Extensible technical extraction

Enable extraction for selected physical geometry, spatial regions, frames and render partitions in physical, projected or rasterized form as appropriate. Reuse the selected production profile's projection, physical scale, camera-axis depth, registration origin and sampling conventions; do not silently substitute viewport settings or independently normalized coordinates. Evaluate against the selected resolved configuration, component transforms, frame and direction where applicable.

| Conceptual operation family | Purpose |
|---|---|
| Transform | Resolve local coordinates, orientations and regions into a selected physical frame |
| Project | Compute points, surfaces or volume projections and camera-relative depth |
| Rasterize | Obtain pixel masks of selected geometry or regions |
| Capture | Extract image-based information from a rendered selection |
| Publish | Package selected results with appropriate registration information |

These are capability families, not mandated APIs, output schemas, passes or an implementation backlog. Geometric projection alone does not establish visibility. A projected region mask may differ from a visible region mask after specified occlusion. Existing physical depth images are not semantic render-order images. Candidate future extractions include projected supporting surfaces, region/visibility masks, component or partition ID maps and authored compositing priority/render-order maps. Clothing and dynamic shelf placement may need different combinations. Do not prescribe projected corner counts, polygons, depth ranges, mask encodings, map channels, priority semantics or region exposure policy now. Design the necessary concrete capabilities with the owner against real production requirements.

Appearance-only surface effects contribute to the owning surface's color and respect its transforms, lighting and visibility; they do not create independent occupancy, silhouette, geometric depth, coverage or mandatory sprite layers. Native Blockbench realization of planar appearance detail was verified by M0007 in a bounded fixture; additional masks, ID maps and order maps are not yet verified. Mathematical coordinate/projection operations do not depend on host rendering support. Verify only the newly implemented technical behavior and integration as needed; do not duplicate the full existing production test matrix for each authoring operation.

No new gameplay semantics, runtime compositor, universal extraction API, mandatory extra publication channels or specific projected metadata schema is authorized. The existing operative M0006 specification is not amended by this research.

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

### Reusable kinds and recursive composition (agreed design, 2026-12-15)

| Kind | Responsibility | FRESH example |
|---|---|---|
| Fixed model | Supply existing physical geometry and spatial interfaces | Ventilation unit |
| Parametric model | Resolve configurable physical object | Gondola shelf |
| Assembly | Coordinate reusable components and operations | Shop entrance or stocked shelving system |
| Construction algorithm | Generate physical geometry and related metadata | Wall with openings |
| Placement algorithm | Arrange eligible physical models in a spatial domain | Shelf population |
| Detailing algorithm | Evaluate appearance-only surface effects | Weathering or cracks |

Materials and palettes are reusable resources, not executable modeling capabilities. The kinds have distinct responsibilities; do not require one universal executable interface. A reusable may recursively consume other models, assemblies, resources and algorithms. A stocked shelving system can configure a shelf construction capability, select products, arrange instances in the generated compartments and apply price-label appearance effects. A consumer need not understand internal geometry construction.

Fixed and parametric models resolve to the same usable physical representation. A generator owns the relationship between parameters, geometry, occupied extents, placement volumes, attachment frames and surface regions. Consumers should not have to recalculate generated spatial metadata. Keep parameters (configuration), variants (alternative resolved configuration or appearance) and instances (placement of a resolved model/variant) distinct. Higher-level parameterized variants may resolve into existing appearance variants and render partitions; they do not replace the existing evaluator's semantics.

### Properties, facets, parameters and spatial contracts

The owner identified that the earlier shelf-count and double-sided parameter examples conflated descriptive characteristics with configuration. The agreed distinction is:

| Information | Purpose |
|---|---|
| Common identity/category and artistic facets | Discovery, e.g. industrial, plain, worn |
| Common physical dimensions | Measurable resolved extents |
| Typed descriptive property bag | Domain-specific characteristics, e.g. sides, shelf count, adjustable |
| Reusable-specific parameter definitions and invocation values | Explicitly supported configuration inputs |
| Spatial interfaces | Provided or required region/attachment capabilities and applicable effects |

Do not add shelf-specific fields to the general schema or encode numeric values as tags such as `shelf_count_5`. Typed property values support equality, range and other meaningful comparisons. Qualitative tags remain useful for artistic and semantic classification. No central exhaustive registry of domain-specific properties is required; common names can evolve within categories through practical reuse.

Illustrative fixed-model manifest fragment (not a settled schema; dimensions in XYZ order):

```json
{
  "id": "furniture.shelf.commercial",
  "category": "furniture.shelving",
  "styles": ["plain", "industrial"],
  "materials": ["steel"],
  "dimensions_cm": [80, 160, 120],
  "properties": {
    "sides": 2,
    "shelf_count": 5,
    "adjustable": true
  }
}
```

A fixed model has no configuration parameters merely because it has properties. A gondola generator may always be double-sided; it need not expose a switch. A configurable shelf generator could accept shelf count, but may instead accept preferred compartment height and derive the count from the construction constraints. Prefer parameters expressing useful physical/design intent over implementation knobs. A small typed parameter vocabulary (lengths/dimensions, counts, booleans, enumerations, references, normalized factors and seeds where applicable) is sufficient initially; each reusable defines the parameters it actually supports, their meaning, units, defaults and execution constraints. No universal constraint language or arbitrary validation regime is selected.

Derive technical descriptive properties from the generator result where practical; do not independently maintain conflicting parameters, properties and geometry. Semantic classifications and intended interfaces are authored by the modeler, not inferred or automatically propagated from consumed reusables. For fixed models, genuinely authored characteristics can be described directly. A stocking algorithm consumes actual compartment volumes and support faces, not a redundant shelf-count property or a double-sided tag. Technical compatibility depends on physical fit and provided/required spatial interfaces, independently of artistic preferences. A placement algorithm requiring a bounded storage volume with a supporting face can apply to cupboards, racks and refrigerators without enumerating every category. Exact metadata schemas, property-name conventions, parameter types/encoding and compatibility matching belong to detailed contract and discovery design.

### Operation-specific contracts

Construction takes explicit physical parameters and relevant context and returns resolved physical geometry/components plus associated spatial metadata. Placement takes a region, eligible candidate models and relevant parameters and returns model references with local transforms; preserve independent component geometry rather than merging it into a global voxel grid. Detailing consumes discrete surface-local appearance cells/samples, current/base appearance and parameters, producing appearance effects without changing physical occupancy, coverage or depth; preparation is separate where useful. These are semantic contracts, not final TypeScript signatures.

Keep discovery, physical compatibility filtering, artistic selection and spatial arrangement distinguishable. A placement operation receives relevant candidates and spatial context instead of crawling the repository or interpreting the complete design vocabulary. Selection and arrangement may cooperate where fitting requires choosing alternatives. The candidate capabilities and guiding semantics are recorded in the procedural modeling section; exact algorithm designs and execution contracts remain for milestone planning.

Use the voxel DSL for concrete authored geometry, rigs and appearances; TypeScript for procedural operations; structured JSON for discovery metadata, preferences and invocation data. Prefer producing compatible semantic model representations over arbitrary DSL string concatenation. Whether to extend the existing semantic model or introduce an intermediate authoring representation is open. Retain the existing evaluation, animation and native Blockbench production architecture wherever practical. The same repository revision, reusable, parameters, candidate inputs and seed where applicable should resolve reproducibly without depending on mutable editor state.

### Library identity and organization

A reusable can occupy a coherent directory with its manifest, DSL or TypeScript source, private helpers, examples and representative previews as needed. Simple models may require only a manifest and source. Use stable semantic identifiers independent of filesystem paths. Recursive dependencies resolve against the same repository revision; no separate package release, independent library versioning or package-management system is necessary for in-house use. Exact path conventions and manifest schemas remain open for discovery/metadata design.

Distinguish general library content from production-specific assets and disposable experiments. Reuse should be encouraged through discovery before new authoring; promoting a production-specific asset to general library content should be deliberate, not automatic. Planner designs general algorithms; implementer delivers and verifies them; artistic authors consume them and may author new physical assets. Reuse correctness tests should be proportional; avoid aesthetic scoring, blanket regression workloads and arbitrary validation requirements.

Open: actual paths and package boundaries, identifier syntax and dependency resolution mechanics, ownership/promotion workflow, concrete parameter and variant schemas, semantic model integration, source versus generated assets, and organization of production-specific work. Do not conflate file paths, category hierarchy and stable reusable identifiers.

## In-house production design vocabulary

The owner prefers a comprehensive vocabulary designed upfront, before the reusable library is populated, because additions to shared classifications can require reevaluation of existing models. This supersedes the earlier proposal to evolve a small vocabulary incrementally. Extensibility remains necessary, but authors should not invent canonical terms ad hoc. A proposed initial vocabulary is now maintained separately in [vocabulary research](vocabulary/README.md), for owner review.

The revised proposal includes 744 physical category nodes across 20 families, 17 descriptive facets with 424 canonical values, and unchanged structured spatial-role, effect and reusable-kind labels. The owner prefers breadth over speculative category depth, a small stable set of general facets, and local category specialization once existing library content justifies it. New classification aspects are proposals requiring explicit agreement. Unapproved value groups and production mode were removed; scale, quality, manufacturing, form, completion and decay are not general facets in this revision. Preserve meaningful local properties and resolved metadata instead of adding redundant classifications. The existing Western orientation of design styles is acceptable to the owner. Category identity, intrinsic characteristics, contextual suitability, technical spatial capabilities and typed domain-specific properties are distinct. Property bags and reusable-specific configuration parameters remain extensible; the proposal is not an exhaustive registry of every measurable property. Stable canonical definitions, selective retrieval, classification guidance and change-impact review are described alongside worked FRESH examples.

The owner accepted the revised vocabulary on 2026-12-15 as the initial baseline for future implementation planning. Do not commission another vocabulary review or classification experiment as a prerequisite; remodel FRESH and revise deliberately when actual production warrants it. A comprehensive classification scope does not expand implementation scope. Physical compatibility still depends on resolved dimensions and spatial interfaces, not artistic tags. The agreed directions remain research until promoted into operative specifications; exact schemas, aliases and concrete APIs remain open.

## Discovery and local design intent (agreed direction, 2026-12-15)

### Authoritative metadata and generated catalog

Keep authoritative per-reusable JSON manifests in version control, readable without an application or local host. Generate a compact JSONL discovery catalog from the authoritative sources; commit it alongside the manifests for planner access through GitHub. Start with a single catalog, sharding only when actual retrieval becomes impractical. Do not maintain a second catalog by hand. Derive technical metadata from authoritative model declarations or resolved configurations where practical rather than duplicate facts. Distinguish intrinsic properties of resolved configurations from supported capabilities and ranges of parametric reusables.

The exact manifest and index schemas, generation command, freshness/check lifecycle, pagination and GitHub retrieval integration remain detailed implementation planning work. Verify actual GitHub retrieval behavior rather than assuming a cross-property search interface. The generated index is a search representation, not a second authority for model data.

### Deterministic discovery and compatibility

| Operation | Agreed direction |
|---|---|
| Category matching | Match the specified category and its descendants |
| Material matching | Match the specified material and narrower materials via broader relationships |
| Facet matching | Match canonical values |
| Property matching | Typed equality and range comparisons where meaningful |
| Physical and technical compatibility | Use actual dimensions, applicable region/attachment interfaces and required operation effects; unknown required compatibility is not a successful match |
| Preference matching | Prefer applicable matching candidates without necessarily excluding others; missing artistic metadata is not evidence of incompatibility |

Keep discovery, compatibility, artistic selection and arrangement distinct. Agents can inspect a compact candidate set and make artistic choices; procedural consumers can use explicit deterministic selection strategies. No embeddings, vector database, automatic classification, semantic search infrastructure, sophisticated ranking, preference weighting or vocabulary migration tooling initially. This does not remove previously agreed explicit weighted candidate selection as a procedural strategy; it does not introduce global artistic preference weights.

### Production profiles as authoring inputs, not inheritance

A production design profile communicates shared artistic direction. During decomposition and local authoring, choose the relevant preferences for each component, adapt them as needed, and persist the resulting local intent close to the source. Local design metadata must be independently retrievable and searchable without traversing ancestor profiles. Do not dynamically inherit, merge or resolve profile values at evaluation time. No absent/replace/clear inheritance language or profile resolution engine is required. This direction supersedes the earlier tentative inheritance approach.

Illustrative production profile:

```json
{
  "preferred_styles": ["industrial", "utilitarian"],
  "preferred_conditions": ["worn"],
  "preferred_materials": ["steel", "concrete"],
  "palette": "commercial-muted"
}
```

Illustrative local shelf design intent, deliberately selected and persisted during authoring:

```json
{
  "preferred_styles": ["industrial", "utilitarian"],
  "preferred_conditions": ["intact"],
  "preferred_materials": ["steel"],
  "palette": "commercial-muted"
}
```

These are preference records, not assertions about the resolved model's actual classification, and not final manifest schemas. A profile change does not implicitly modify existing authored models or their local intent. Physical parent constraints, allocated space, attachment relationships and opening dimensions remain separate and authoritative. Duplicating relevant artistic preferences is acceptable; duplicating independent authoritative physical facts is not. Reusable classification describes the resolved object or supported configurations independently of production-specific preferences.

## Planner and implementer access

Provide the following conceptual capabilities through existing code and CLI; they need not each be a separate command. The planner can retrieve equivalent information directly from repository files. A running application, local host or new MCP dependency is not required.

| Capability | Responsibility |
|---|---|
| vocabulary | Retrieve relevant classification definitions |
| discover | Find compact reusable candidate records |
| describe | Retrieve detailed metadata and supported parameters |
| compatible | Establish technical applicability |
| examples | Retrieve representative usage |
| preview | Retrieve an existing representative preview |

Retrieve deeper source, examples and representative previews only when useful. Local code/CLI and repository-facing discovery use the same authoritative information and matching semantics. Exact API, access paths and technical integration are future milestone design; no new rendering/preview generation dependency is implied.

## File formats and agent-oriented formatting

The owner identified a concrete issue: conventional expanded JSON/YAML arrays separate a property name from its values across lines, making scans such as a search for both preferred_conditions and damaged less effective. The requirement concerns the repository's textual representation, not a new data interchange dialect.

TOML naturally expresses compact key-value pairs, but permits multiline arrays. YAML flow arrays can do the same, but unrestricted YAML formatting can reintroduce the problem. Standard JSON with opinionated formatting is the preferred direction from discussion: simple runtime parsing, schema tooling and no need for a new dialect; TOML's comment support remains a trade-off. JSONL is the agreed generated catalog representation with one complete compact record per line, distinct from readable authoritative per-reusable manifests. No parser, formatter or search backend was benchmarked in this discussion.

Illustrative manifest (not schema or final naming):

```json
{
  "id": "furniture.shelf.wooden",
  "kind": "model",
  "category": "shelf",
  "styles": ["rustic", "plain"],
  "atmospheres": ["cozy"],
  "condition": "intact",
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
  "categories": ["architecture.structural_component.wall", "architecture.structural_component.floor"],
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

Agreed formatting principles: one semantic property per line; compact scalar arrays and coordinate tuples; expand complex records across lines; deterministic property ordering (possibly schema-defined); avoid wrapping solely for line width; consistent whitespace and platform-native line endings. Large arrays and exceptional values require a considered policy. Preserve standard JSON semantics. Do not assume existing formatters can express this layout; inspect their actual configuration and assess a narrowly scoped deterministic formatter only if necessary. No repository-wide formatter migration is implied.

Illustrative generated catalog index:

```jsonl
{"id":"shelf.wooden","category":"furniture.shelving","styles":["rustic"],"atmospheres":["cozy"]}
{"id":"shelf.steel","category":"furniture.shelving","styles":["plain","industrial"]}
{"id":"wall.concrete","category":"architecture.structural_component.wall","materials":["concrete"]}
{"id":"cracks.branching","kind":"detailing","categories":["architecture.structural_component.wall","architecture.structural_component.floor"]}
```

A local textual scan can combine predicates on each record, e.g. `rg '"category":"furniture.shelving"' catalog.jsonl | rg '"cozy"'`. Programmatic selection should parse records, not use regex as a compatibility engine. Track the generated index for planner access, initially as one catalog. Resolve when/how it is regenerated and checked, and how stale records are avoided, in detailed milestone planning. Shard only if actual retrieval warrants it. Do not make agents maintain redundant metadata by hand.

Agreed formats: existing DSL for model geometry; TypeScript for procedural algorithms; opinionated standard JSON for manifests, vocabulary and design profiles/local intent; generated version-controlled JSONL for planner search; Markdown for rationale; standard JSON for published metadata according to the eventual publication contract. Exact schema, key names, formatting scope, line-length exceptions, existing-tool integration, index format and lifecycle are open.

## FRESH remodeling experiment (agreed direction, 2026-12-15)

Treat FRESH as the first genuine asset production using the new modeling framework, with an experimental mindset rather than a quantitative benchmark. The primary goal is a complete, reusable, game-ready grocery store; identify practical friction while producing it. Use the preserved original FRESH as design reference and retain its overall complexity (shell, openings, floor, roof and rooftop equipment, shelving and stock, refrigeration, checkout, exterior, signage, appearances and production). Do not require pixel-identical reproduction or impose aesthetic scoring.

### Two sequential authoring variants

The owner approved the experiment direction with one change: exercise both workflows because the framework is designed for planner and implementer access. Run implementer-only first, then planner–implementer. Each produces a remodeled FRESH asset, not merely a report.

| Variant | Modeling responsibilities |
|---|---|
| 1 — Implementer-only | One primary modeling agent owns the design, decomposition, local assignments, discovery, physical authoring, classification, assembly, detail and publication. There is no separate modeling planner preparing its component work. |
| 2 — Planner–implementer | A modeling planner uses repository-facing discovery and local design context to establish the store design, physical decomposition, component contracts and bounded authoring assignments. The implementer executes the modeling assignments through the provided framework and library, makes local modeling decisions within those contracts and reports issues. Use the ordinary planner/implementer handoff and revision approach; do not require a separate session for every component. |

The distinction is the division of modeling work, not permission to redesign the framework. In both variants the modeling agents consume the already planner-designed procedural capabilities. Framework architecture and general algorithm design remain separate planned development. Modeling agents may author missing physical models and assemblies, choose artistic classifications, create relevant local descriptive properties, and configure/compose existing operations. Do not silently add or replace general procedural algorithms or canonical vocabulary entries to finish an asset.

Use the same historical FRESH reference and the same agreed modeling principles. Preserve the two results separately. The exact starting framework/library revisions, branch isolation, reuse of library assets from the first variant in the second, agent/model selection and handoff mechanics are decisions for concrete experiment planning; record the actual starting conditions so observations are interpretable. No controlled A/B benchmark, requirement to reset the library, matched resource budget or numerical comparison is selected.

### Production-driven implementation and library growth

FRESH guides framework milestone sequencing. Start authoring physical library assets once the necessary capabilities are available; progressively assemble the store as other capabilities arrive. No need to wait for unrelated extraction passes or the entire candidate algorithm inventory. An extensive prebuilt library is not a prerequisite. Discover suitable existing assets first, create missing physical models as needed, and deliberately distinguish generally reusable content (e.g. doors, shelves, groceries) from store-specific design and branding. Update the generated catalog for new reusables. The experiment is not a license to promote every production-specific asset into the general library.

Use the flexible recursive modeling activities already agreed: establish design, decompose, discover or author reusable content, construct and populate, detail, and publish. These activities are not a mandatory sequential workflow. Provide the original reference, relevant framework documentation, repository/library access and programmatic modeling and preview commands. No MCP dependency, screenshots, GUI interaction or computer use. Native programmatically generated previews remain available for intentional artistic inspection; prefer structured spatial and evaluated information for technical reasoning.

### Deficiencies and results

Distinguish missing physical library content (author it) from missing framework capability or incorrect operation (record the gap or defect). Use an existing parent category rather than inventing a canonical specialization. Record concrete DSL/API friction and ambiguous framework behavior. If a substantial deficiency warrants interrupting the work, plan the framework correction separately and resume the same model with its accumulated work preserved. Do not let the modeling agent silently implement an alternative general algorithm that conceals the gap.

For each variant, aim for a reproducible and modifiable complete FRESH model, appropriate new reusable physical models, explicit local design metadata, an updated discovery catalog where needed, and published sprites using the existing pipeline. Capture concise observations about concrete issues and their practical consequences. Ordinary focused technical correctness verification remains distinct from evaluating authoring economy. Do not require command transcripts, per-turn logs, a mandatory preview count, token comparisons, time targets, reuse percentages, pixel comparisons, minimum asset counts or separate maintained experiment infrastructure.

Completion means the two remodeled stores and their reusable assets can be reproduced, modified and published, and material framework deficiencies encountered have been identified. Use the results and continued asset production to iteratively improve or discard framework aspects. The experiment itself and its implementation sequencing will be planned under the normal milestone process; this research agreement is not execution authorization.

## Proposed implementation roadmap (2026-12-15)

The eight conceptual design topics are settled. Organize implementation into coherent capabilities, not one milestone per discussion topic or algorithm. This is a proposed sequence for owner review, not a set of ready milestones, an execution authorization or a reservation of official milestone IDs. Main has completed M0001–M0006. M0007 is already used by the separate disposable [surface-detail rendering investigation, PR #11](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/11) (completed and accepted, including A1; evidence revision `31d07e24ca0fb871fde3ef5bd75c246cd8b6b444`). Candidate B is selected; see the [durable research archive](references/M0007-surface-detail-rendering/README.md). Do not merge the spike's experimental implementation. Use the reviewed findings in later planning rather than duplicate its investigation.

### Sequence and capability boundaries

| Provisional ID | Coherent outcome | Dependencies |
|---|---|---|
| M0008 | Physical modeling foundation | Existing M0001–M0006 |
| M0009 | Reusable library and discovery | M0008 resolved physical contracts |
| M0010 | Procedural construction and placement | M0008 spatial contracts and M0009 reusable consumption |
| M0011 | Surface detailing | M0008 surface/geometry contracts, M0009 reusable operation contracts, reviewed M0007 evidence |
| M0012 | FRESH remodeling — implementer-only | Necessary framework capabilities from M0008–M0011 |
| M0013 | FRESH remodeling — planner–implementer | M0012 experience/results and any separately planned necessary corrections |

M0010 and M0011 may be planned independently once their shared contracts are settled; this does not authorize parallel changes to a shared branch. Start reusable physical asset authoring for FRESH as soon as the relevant capabilities exist, rather than wait for all four framework milestones or all candidate operations. Treat M0012 as completion of the implementer-only store and its observations; initial authoring can precede that milestone's completion work when separately authorized. Run the planner–implementer variant second. The sequence can adapt if concrete capability boundaries or observed implementation risks justify it.

### M0008 — Physical modeling foundation

Deliver a coherent static physical authoring and resolved representation: integer-centimeter coordinates, 100/10/1 cm independent local geometry grids, placement increments, recursive component hierarchy, local frames and transforms, oriented spatial primitives and modeler-authored interfaces. Preserve meter-based motion/production, current geometry and rig semantics, model-owned render partitions, existing composition semantics and M0006 production. No general cross-resolution physical editing, mandatory collision solver, level editor or new runtime compositor.

Provide a basic programmatic authoring/structured inspection path through existing code and CLI as appropriate, including native realization/publication of an authored assembly. Avoid requiring each modeler to write a bespoke runner. A representative vertical slice is a wall/opening/window assembly with independent mixed-resolution geometry and a correctly transformed spatial region, realized and published through existing code. This is a candidate technical fixture, not a required new library asset.

Planning must resolve physical representation and numeric boundary rules, how authored components lower into the existing semantic model, source/DSL/JSON boundaries, stable instance/frame identity, compatibility with existing animation and appearance partitions, and concrete inspection/operation access. Prefer extending the existing evaluator rather than building a parallel renderer or animation evaluator. Establish the exact affected contracts and discriminating verification before ready.

### M0009 — Reusable library and discovery

Deliver the coherent in-house reusable authoring/consumption and discovery workflow: stable semantic IDs, local source organization, fixed/configurable models and assemblies, recursive references, operation/resource declarations, typed descriptive property bags, meaningful reusable-specific parameters, explicit local design intent, authored semantic classification, authoritative manifests and generated tracked JSONL catalog. Distinguish resolved variant metadata from supported capabilities and preserve physical interfaces independently of artistic preferences. Deterministic category/material hierarchy matching, canonical facet matching and typed property comparisons; separate technical compatibility and soft preferences. No dynamic profile inheritance, MCP dependency, semantic search infrastructure, automatic classification or independent package versioning.

Make repository-facing discovery practical and provide corresponding local code/CLI operations. Representative outcome: discover an appropriate reusable, inspect supported parameters and spatial interfaces, instantiate it into a physical assembly, and retrieve evaluated technical information. The planner still needs to design concrete manifest and invocation schemas, dependency and reference semantics, formatter interaction, catalog generation/freshness and exact discovery contracts. No obligation to populate an extensive physical asset library before actual FRESH authoring.

### M0010 — Procedural construction and placement

Deliver the composable FRESH-driven physical operation families using M0008 spatial semantics and M0009 reusable consumption. Start from the agreed candidate inventory: local-frame transforms, alignment, region fit/insets/subdivision/reservations; physical slabs, walls with openings, frames, shelving and enclosures; linear/grid/boundary/supported population and seeded distribution; uniform, weighted and grouped selection. Keep the algorithms distinct from asset-specific artistic decisions and do not require optimal packing, generalized automatic layout, navigation or blanket collision checking.

Planner designs each algorithm and meaningful parameter/result contract, including deterministic ordering, exclusions, fitting, failure/partial results and representative discriminators. Implementer owns technical delivery and may adapt the recommended approach within the agreed semantics. Modeling agents consume the capabilities. Exact inventory and grouping remain detailed planning decisions, not a blanket acceptance checklist. Representative outcome: build a shelf, arrange copies and stock selected compartments with appropriately sized independent physical goods, without hand-calculating every transform. Most algorithm correctness is host-independent; use a representative native integration path rather than native rendering for every combination.

### M0011 — Surface detailing

Deliver the agreed planar metric appearance-cell representation and ordered effects without physical voxel subdivision or authored bitmap/texture source files. Candidate reusable effects: regular patterns, deterministic material variation, localized wear, branching cracks and textual glyph/symbol patterns. Use selected M0007 candidate B: TypeScript-generated appearance data textures sampled before lighting and native generated textures with per-face UV mapping. The spike establishes bounded real-host viability and save/reopen, not broad scalability or a finished production design. Resolve cell-grid/effect contracts, preparation versus evaluation, sampling, native ownership/transforms and lifecycle, production/native inspection interactions and individual algorithms in planning.

Representative outcome: apply ordered effects to a coarse wall or floor across underlying physical cell/cuboid boundaries; existing color output changes where intended, while physical geometry, coverage and geometric depth remain unchanged, and an opening or foreground object correctly occludes the detail. Preserve existing production semantics. No mandatory new channels, imported bitmaps, nonplanar mapping or generalized material graph.

### M0012 and M0013 — Two FRESH authoring variants

Complete the implementer-only model first, then the planner–implementer model under the agreed experiment direction above. Progressive library growth is part of production, not a separate feature-completeness target. Both variants should yield separately preserved usable, reproducible store models, relevant reusable physical assets and published sprites; use concise observations of actual friction. Record starting framework/library revisions, actual authoring arrangement and reuse conditions; decide whether to reuse the first variant's library work and whether corrections intervene during concrete experiment planning. No controlled A/B resource budget, numerical evaluation, golden-image fixture or mandatory comparison.

### Cross-cutting boundaries and economical verification

Publication integration is a responsibility of each affected capability, not a seventh independent framework milestone. Preserve M0006 and add only the integration needed by the current outcome. Extensible geometric/image-based extraction remains an agreed architectural direction; implement additional region masks, component maps or semantic order maps only when a concrete production requirement warrants a planned capability. Do not make them prerequisites for FRESH by default.

Use the current repository's existing Bun/TypeScript and separated pure/infrastructure/native-host verification infrastructure. Plan a small number of discriminating checks around genuinely changed contracts and plausible defects; prefer pure verification of spatial/algorithmic behavior and representative real-host scenarios for native behavior. Reuse accepted existing evidence where unaffected. No blanket production matrix for every reusable, no new benchmark infrastructure, no automatic visual-quality gate. Concrete verification commands, prerequisites, independent oracles, protected behaviors and affected checks belong to each ready milestone; this roadmap is not a test prescription.

### Transition from research to implementation

PR #9 preserves earlier modeling experiment observations; PR #10 contains the later agreed direction and preserved FRESH reference. Reconcile their research index changes and superseded tentative proposals without losing historical evidence. PR #10 originated before M0006 delivery; plan on the current main including the delivered individual-PNG/partition contract, not the earlier atlas proposal. The reviewed M0007 findings are curated in the [durable research archive](references/M0007-surface-detail-rendering/README.md) separately from its disposable experimental code; reconcile M0007 as completed research in the official milestone index when integrating on current main. Do not merge, close, delete or rewrite any of these branches merely because this roadmap is recorded.

After owner agreement on the roadmap, promote the relevant agreed product direction into operative project authority and prepare the first framework milestone against current main using the pinned Agentic Project Guide 1.3.0. Resolve material representation and technical choices, inspect relevant implementation/tests, design economical verification, check executor feasibility, seed the obligation ledger and review readiness before handoff. Do not prematurely mark all six milestones ready or finalize acceptance obligations for capabilities whose detailed design is still open. Reassess downstream scope and IDs as milestones are actually planned. No new product authority or implementation is introduced by this proposed roadmap.

## Decision surface for future milestone planning

| Area | To settle before implementation |
|---|---|
| Spatial representation | Agreed integer-centimeter coordinates, 100/10/1 cm cells, local component grids and region-based placement; resolve exact contracts and construction/realization semantics. General cross-resolution editing deferred. |
| Surface detailing | Agreed planar physical-unit U/V domains with discrete appearance cells, textual/procedural patterns, explicit application order and preparation where useful; bitmap imports deferred, candidate B selected with native generated texture mapping; exact effect/sampling contracts and production realization details open |
| Modeling process | Agreed recursive hierarchy, flexible activities, component constraints, local context, lightweight revision and persistence; resolve concrete authoring interfaces and file contracts |
| Reusables | Agreed kinds, recursive reuse, stable semantic IDs, typed property bags distinct from reusable-specific parameters, spatial interfaces and separate operation contracts; resolve exact schemas, dependency mechanics and semantic representation integration |
| Procedural operations | Agreed candidate FRESH-driven spatial utilities, placement/selection strategies, constructions and discrete surface effects; design concrete algorithms and execution contracts, and settle individual milestone scope |
| Discovery | Agreed initial [vocabulary](vocabulary/README.md), authoritative manifests, generated tracked JSONL, deterministic matching, separate technical compatibility and preferences, explicit local design intent without dynamic inheritance, repository and code/CLI access. Resolve concrete contracts, schema and catalog lifecycle in milestone planning. |
| Formats | Agreed standard JSON with one semantic property per line, compact scalar arrays and tuples, deterministic ordering, platform-native line endings and JSONL catalog records. Resolve exact formatting scope, exceptions, formatter integration, schemas and freshness. |
| Publication | Agreed retention of M0006, modeler-owned semantic classification and metadata selection, technical evaluation and extensible physical/projected/rasterized extraction. Design specific extraction contracts, native realization and output representations against concrete production needs; no mandatory new channels. |
| Practical evolution and verification | Agreed: two sequential FRESH remodeling variants, implementer-only then planner–implementer. Progressive authoring as capabilities become available, production-driven library growth, separate planned framework corrections and lightweight observations. Resolve concrete experiment starting conditions and sequencing during milestone planning. Dedicated quantitative authoring-economy measurement deferred; retain focused technical correctness verification. |

Resolve choices with the owner, then promote the agreed operative contracts into specifications/architecture/engineering documents and plan one or more appropriately scoped milestones. Do not treat this list as implementation tasks, impose unagreed rules, or assume a single milestone must deliver all topics. Revalidate when the spatial model, publication contract, runtime/formatter or discovery access path changes, or new experiment evidence contradicts the present conclusions. No product authority changed in this research-only PR; normal implementation remains governed by existing authority.
