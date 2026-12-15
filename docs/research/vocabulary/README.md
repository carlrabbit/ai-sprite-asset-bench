# Initial controlled modeling vocabulary — proposal

Status: research design for owner review, 2026-12-15. This is a comprehensive first-pass vocabulary for the intended in-house physical asset library, not production schema or implementation authority. The owner wants the vocabulary designed upfront to reduce later library-wide reclassification. This proposal supersedes the earlier incremental-vocabulary suggestion, subject to owner approval. It does not expand the initial modeling scope beyond physical objects and assemblies, authorize a level editor, or require implementing every classified object. Speculative objects describe plausible or fictional physical forms, not game mechanics.

## Inventory

| Namespace | Count | Source |
|---|---:|---|
| Physical category nodes (including parents) | 824 | [Category index](categories/index.json) |
| Top-level category families | 20 | Category files |
| Descriptive facets | 20 | [Facet index](facets/index.json) |
| Canonical facet values | 546 | Individual facet files |
| Spatial primitive labels | 6 | [Primitives](spatial/primitive.json) |
| Spatial role labels | 54 | [Roles](spatial/role.json) |
| Operation/resource effect labels | 8 | [Effects](spatial/effect.json) |
| Reusable kind labels | 9 | [Kinds](spatial/kind.json) |

Every canonical entry has a concise definition. Files use standard JSON and one compact record per line for selective reading and repository scans. This record layout is a research representation, not a final manifest schema or formatter mandate. Definitions and categories are deliberately available to the planner without an application, a local host or MCP.

## 1. Taxonomy

Use one primary most-specific applicable physical category for a fixed or resolved physical model; parents match descendants automatically. A compound model is classified by the identity of the complete object, not by every component inside it. Independent components have their own classifications. Categories may also be used as broad discovery targets; they are not a physical compatibility contract. An algorithm declares relevant target categories only when useful, rather than pretending to be a physical object. Category names are stable dot-delimited IDs, not paths to model source. A valid parent node can classify a model for which a more specific leaf is not appropriate; do not invent a catch-all child for every category.

Category boundaries intentionally prioritize the modeled object's primary identity, not all its possible uses:

| Ambiguous case | Proposed interpretation |
|---|---|
| Canned food vs empty can | goods.food.preserved_food.canned_food for stocked product; containers.rigid_container.can for empty reusable vessel |
| Growing fruit vs harvested fruit | vegetation for living plant; goods.food.fresh_food.fruit for harvested edible object |
| Livestock animal vs meat | organisms for the body of the animal; goods.food for food product |
| Whole refrigerator vs compressor | appliances.refrigeration for self-contained appliance; machinery.process_equipment.compressor for an independent machine |
| Street light vs indoor lamp | infrastructure.utility_network.street_light for installation; fixtures.lighting for independent general light fixture |
| Installed wall vs individual brick | architecture.structural_component.wall for built wall; materials_resources.construction_stock.brick for stock |
| Wall-mounted shelves vs general cabinet | furniture.shelving for open shelf structure; furniture.enclosed_storage for primarily enclosed unit |
| Clinical bed vs domestic bed | medical_equipment.treatment_equipment.hospital_bed for dedicated clinical equipment; furniture.sleeping.bed for ordinary beds |
| Crop growing building vs growing installation | architecture.agricultural_building.greenhouse for building; agriculture.cultivation_system for equipment |
| Cargo vehicle vs stationary handling machine | vehicles for vehicle as a whole; machinery.handling_equipment for independent equipment |
| Natural rock vs resource stock | natural_formation for naturally represented object; materials_resources for collected or processed stock |
| Damaged identifiable object vs debris | Retain object category plus condition while identifiable as the intended object; waste_debris when discarded fragments or waste are the object |
| Normal cabinet used in a clinic | Retain furniture identity; express medical sector suitability separately |
| Humanoid body vs robot | organisms for biological body, machinery.robotics.humanoid_robot for constructed robot; speculative biological bodies can use the fictional biological category |

Cross-cutting applicability such as agricultural use, a military aesthetic, a wheeled base or cooling functionality belongs in a facet/property, not duplicated category paths. Some deliberately specialized categories (e.g. clinical equipment, agricultural implements) describe objects whose primary design differs from their general counterparts. Definitions and examples guide the choice. Avoid duplicating a model across categories solely for discovery.

## 2. Facets

Facet keys and canonical values are scoped: `style.industrial` is distinct from `sector.industrial` or `environment.industrial_site`. Each facet has a definition, intrinsic/suitability axis, cardinality and applicability group in the index. Intrinsic describes the resolved object; suitability describes contexts in which it may fit. Do not equate style with atmosphere, condition with cleanliness or maintenance, manufacturing era with current setting, material with finish, or function with algorithm compatibility. Material names classify represented constituents; concrete material resources and palettes keep their own reusable IDs.

The applicability groups are defined in [applicability.json](facets/applicability.json). They are semantic guidance, not a hard-coded per-category rule matrix: even two objects with the same category may differ in whether a facet makes sense. A natural tree has no manufacturing era, whereas an artificial tree does. Prefer explicit applicability where needed, and avoid requiring each manifest to repeat all irrelevant fields.

Proposed classification semantics:

- A listed intrinsic value is a known characteristic of that resolved variant; a listed suitability value is an asserted compatible context. Multiple values are allowed only for a multi-valued facet. An asset may contribute to several atmospheres or settings without belonging exclusively to one.
- Distinguish not applicable from not yet classified. Omission means unspecified unless applicability establishes that the facet does not apply. Explicit not-applicable status can be represented if needed; do not add fake `unknown`, `any`, or `not_applicable` values to each facet. Exact manifest encoding remains open.
- No negative inference from omission for soft preferences. An unclassified asset is not thereby artistically incompatible. Conversely unknown required physical compatibility cannot be assumed satisfied.
- For configurable generators, distinguish properties of a resolved configuration from supported capabilities or ranges. Do not label every generated variant with all possible conditions/materials of its generator.
- Mixed assembly facets should describe the assembly meaningfully, not blindly union all child facets. Use component-specific discovery for the detailed constituent information.
- Broad intrinsic material labels (e.g. metal) and narrow ones (e.g. steel) are not synonyms. A future query expansion relation may support broad material matching; no unrecorded hierarchy or inference is assumed.
- Facet IDs are canonical English snake_case. Synonyms can be added as aliases or text-search aids without changing classification. No bulk synonyms list is proposed in this pass because alias semantics and normalization need review; definitions are authoritative for classification.

The size class is an optional derived facet: maximum physical extent, not the geometry cell size or gameplay sprite resolution. Its proposed labels and boundaries are illustrative; numeric dimensions remain authoritative. Do not interpret its label as a fit or handling guarantee.

## 3. Spatial and operation vocabulary

The four files under [spatial/](spatial/) separate primitives, role labels, effects and reusable kinds. A role is a semantic interpretation of a generic primitive, not a new independent geometry representation. For example, a shelf support is a support face, a roof support is a support face, and a storage volume is a placement volume. Ancestor role matching can help discovery; actual dimensions, transform, designated supporting face, orientation, applicability and effect contract determine whether a particular operation can execute. A named storage volume alone does not prove that a suitable support face exists.

The vocabulary does not require every region to allocate voxels, invent new geometry edit operations, assign gameplay interaction behavior, or introduce collisions or a level editor. No generic cross-resolution physical editing effect is included. Physical assembly, appearance-only effects and selection remain distinct. A detail region is planar initially; its grid is discrete appearance cells rather than physical voxels. Existing animation anchors and render partitions are not replaced by these names.

The `selection` reusable kind is included as a proposed explicit catalog classification because we agreed to separate candidate selection from placement and already identified reusable selection strategies. It does not imply a new mandatory implementation or interface family beyond those strategies. Resource kinds and effects are included for discovery but do not require a universal executable interface.

## 4. Typed descriptive property bags

Keep category-specific descriptive properties outside the closed shared facets. A numeric count, dimension, orientation count or capability flag is not an enumerated tag and is not automatically a parameter. Proposed conventions: stable snake_case keys, typed scalar or compact array values, explicit units in measured keys where appropriate, concise meaning at the reusable/category contract, and resolved values derived where possible. Example: `sides: 2`, `shelf_count: 5`, `adjustable: true`. The real region and support metadata, not these properties, determine stocking compatibility.

The comprehensive upfront vocabulary deliberately covers cross-library classification axes, not every possible quantitative property or configuration knob. A new category-specific property can still require a targeted review of that category if it is to be used as a discovery criterion. No universal central property registry or mandatory global property list is introduced. Whether shared domain property definitions should be stored in category-local research files or actual manifest schemas remains open.

## 5. Evolution and reevaluation

Freeze canonical meanings deliberately when adopting the vocabulary. Additions must be explicit planning decisions rather than authoring agents inventing tags ad hoc. The cost of review depends on the change: aliases and nonsemantic definition clarifications need no reclassification; a new leaf category affects objects classified under its parent (and possible boundary peers); a new intrinsic or suitability value affects the applicable objects for that facet; a new facet can affect the entire applicable library; a changed meaning or removed ID requires checking all affected records and references. A new value does not automatically make old assignments wrong, but it can make previously adequate classifications incomplete. Record the affected scope and resolve it deliberately before relying on the new value for exhaustive discovery. No automatic reclassification or mandatory whole-library scan for unrelated changes.

## 6. FRESH and next productions

[Worked classification examples](examples.json) cover FRESH and a handful of contrasting assets. These are illustrative research records, not manifests of real library assets. FRESH is the first practical modeling goal, but coverage includes everyday physical objects, infrastructure, biological bodies, vegetation, farming, machinery and speculative physical technology. The additional categories do not authorize corresponding implementations. The taxonomy is a broad designed starting set, not a claim of exhaustive coverage of every real object or every cultural design tradition.

Open for owner review: category boundaries, facet independence, value naming and granularity, spatial role naming, derived scale labels, and applicability semantics. Exact metadata schemas, index lifecycle, ranking, discovery operations, aliases, inheritance rules, formatter integration and production publication remain separate design questions. Do not treat these research files as approved operative vocabulary until reviewed and promoted.
