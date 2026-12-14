# Modeling authoring improvements

**Captured:** 2026-12-14. **Status:** current planning research; owner identified necessary improvement areas after initial asset-authoring experiments. Algorithm choices, product interfaces, priorities between improvement areas and delivery scope remain open. No implementation authority.

## Question and conclusion

Can general-purpose AI agents author complex, coherent voxel-derived game assets with the existing DSL, compiler and native Blockbench preview pipeline at an acceptable total cost?

The initial grocery-shop/mall-inspired work demonstrates that the existing path can produce actual models and preview images. It does not establish an economical authoring workflow. The owner's assessment on 2026-12-14 is that the current approach is not feasible for routine use: agents spend too much effort on visual analysis and low-level spatial construction, and arranging items in a larger scene is unnecessarily difficult. This is a reason to improve the authoring abstractions, not to discard the DSL or native rendering architecture on current evidence.

The desired direction is to let agents express modeling and placement intent, use reusable deterministic capabilities for spatial work, and leave visual inspection primarily for artistic judgments by the owner/planner. The agent need not solve the same geometry or layout problem from scratch for each asset.

## Evidence and limits

Baseline: main at `06c56fc70e9dcf2f05d4a624a34c155f9d89873a` (M0005 merged). The original design brief was a roughly 10 x 8 m neighborhood grocery, original geometry, mixed 8/16 voxels per meter, roof-on/off and reference-person configurations. The source of inspiration was a voxel shop/mall reference, not imported artwork. The disposable PRs may be deleted; preserve the material findings here rather than making future planning depend on retaining their PNGs or branches.

| Evidence | What it establishes |
|---|---|
| [Agent-led PR #7](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/7), observed head `cfbbe845a982da1001d2091e309388c02eacaab0`, `experiments/modeling/grocery-shop/OBSERVATIONS.md` | Claude Code agent reports clean compilation, 67 geometry declarations and about 115k occupied voxels, 2,934 native cubes for the full shop. It authored and inspected intermediate and final images. Reported realization about 2–3 s, first preview about 3 s, subsequent previews 0.1–0.2 s. These are reported local measurements, not independently reproduced benchmarks. |
| [Planner-authored PR #8](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/8), observed head `90c0fb98c884947546c747182077af713c6dff74`, same observation path | The evaluator reports the original five-document MOSS Market source compiled with 90 declarations and zero diagnostics; five targets realized successfully in Blockbench 5.2.4, and 30 actual PNGs were collected. The closed composition contained 536 native cubes. The original source was not corrected or redesigned during evaluation. |
| Owner feedback, 2026-12-14 | Multiple agents attempted computer use/screenshots; subsequent feedback identified expensive visual analysis, difficulty arranging objects and missing street/surface-detail capabilities. The owner judged the current authoring approach infeasible. These are qualitative observations, not a measured token-cost or comparative quality benchmark. |
| Experiment process correction | No MCP and no computer use for these experiments. PR #7 reports two early desktop screenshots showing only a locked Windows screen and subsequent use of direct API only. Both committed reports describe successful programmatic rendering through the existing owned Blockbench/CDP infrastructure and direct plugin API, writing offscreen PNG bytes to files. This demonstrates a route without GUI interaction; it does not mandate removing MCP from the product. |

The initial experiment instructions encouraged repeated visual review and a broad preview matrix. They also failed to make the non-GUI path explicit and initially directed agents toward MCP. Those choices contributed to the evaluation conditions; they should not be carried forward uncritically. Neither the number of generated images nor renderer timings measures the actual model's multimodal inference cost. No reliable token totals, matched cost comparison, or representative game-wide asset-quality threshold were established.

The PR #7 report specifically identifies manual arithmetic for fixture placement, pivots/rotation correction, lack of overlap/clearance inspection, verbose patterns and limitations of DSL template arithmetic. The existing compiler diagnostics and appearance variants were useful. Do not infer that a general-purpose language embedded in the DSL or mandatory validation is therefore necessary.

## Necessary improvement areas

These are topics to resolve through product planning, not an instruction to an implementer to choose algorithms or perform open-ended experiments.

### Surface detailing and texture-free voxel decals

The current massing/regular geometry operations are insufficiently economical for fine irregular detail such as cracks in asphalt. Investigate representations and reusable procedural operations that make surface detailing practical without introducing a texture-based asset pipeline.

- Use a cracked street as a motivating concrete case: a simple base road surface, localized thin branching cracks and material variation, potentially repairs, potholes or edge damage. Separate color/material-only markings from real height or occupancy changes.
- Consider a voxel decal as a reusable surface pattern or operation, not a traditional texture decal. Candidates include replacing surface material, fitting a higher-density voxel pattern to a coarse surface, additive relief and subtractive geometry. Stains, markings, weathering, moss and brick/plaster deterioration illustrate potential reuse; none is a separately approved feature.
- Resolve the coordinate/attachment representation, density relationships and how patterns conform to the target surface. Determine how to avoid coplanar faces, protrusions, clipping or gaps, how overlays compose and how results survive at the intended sprite pixel scale. Existing mixed density and color-only preview support are relevant but do not establish this capability.
- A crack generator is an ordinary reusable product capability to be designed by the planner, implemented and verified by an implementer. Its parameters, algorithm (including branching and irregularity), geometry/material semantics and integration are still design work. Having an asset agent consume the resulting operation economically is a later authoring experiment.

### Semantic spatial placement

The grocery/mall problem exposed the cost of calculating individual positions, orientations, occupied bounds and clearances manually. A reusable placement system should express intent at a useful spatial level and compute concrete transforms programmatically.

- Investigate point/anchor, line, grid/rows, boundary, surface, region and path placement where justified by real use cases. Examples: shelf rows with aisle spacing, refrigeration along a wall, goods on shelf tiers, props on pavement, equipment on a roof. These are candidate primitives, not an approved exhaustive API.
- Explore hierarchical placement and local coordinate frames: a shelf placed in a room may expose surfaces on which products are placed; attachments may reference named locations. Reuse existing physical units, asset bounds/footprints, anchors and composition alignment where appropriate. Explicit usable surfaces, clearances or placement regions may be needed beyond current metadata.
- Resolve orientation, pivot/origin handling, margins/spacing, fit, exclusions, deterministic repetition/variation and what to do when requested objects cannot fit. Investigate useful structured placement feedback (e.g. positions, occupied bounds and overlaps) rather than asking agents to infer them from images. Do not equate such inspection with a compulsory validation subsystem or automatic physical collision simulation.
- Distinguish asset-local assembly/attachment metadata from game-level arrangement. A mall is a scene; whether the bench should resolve scene-wide layouts or only supply reusable assets and placement metadata for a separate level-design tool remains a product boundary to settle explicitly. Do not assume a level editor or scene layout solver is already in scope.

### Economical authoring interfaces and procedural capabilities

The current DSL is a useful deterministic concrete representation; direct low-level DSL authoring of every detail is not necessarily the appropriate abstraction for agents. The future planner should design reusable operations and a concise interface for consuming them.

- Compare extending the DSL, a programmatic authoring interface, or a combination that lowers to the existing model/compiler. No choice or grammar change is approved here. Keep deterministic, reproducible outputs and source ownership in view. Avoid forcing asset agents to create throwaway implementations, repeat coordinate arithmetic or invent a new generator for each model.
- Favor high-level parameters and semantic descriptions where appropriate, while retaining direct voxel operations for cases that need them. Consider how agents discover and use available capabilities with limited context; avoid trading image-analysis cost for large amounts of per-asset code and debugging.
- Existing direct programmatic realization/preview path is evidence that GUI automation is unnecessary for the tested workflow. No new transport, CLI, framework or product code is specified by this note.

### Reduce expensive visual feedback

Repeated image interpretation is not an economical substitute for deterministic spatial reasoning. Concentrate visual review on appearance, silhouette, material/readability and selected final results, primarily for owner/planner review. Agent-side visual analysis should be optional when the authoring problem can instead be addressed through code or structured data.

- Investigate targeted, inexpensive inspection results for mathematically answerable questions: dimensions, relative placements, clearances, occupied regions, bounds and relevant counts/diagnostics. Reuse existing compiler, model and plugin information first. Do not impose new mandatory artistic scoring, blanket overlap checks, validation gates, or a fixed preview quota.
- Keep representative offscreen PNGs available for human review and focused visual questions. Avoid broad preview matrices or iterative image analysis as a routine requirement for every authored asset.
- In later authoring experiments, distinguish generation/render time from agent reasoning, code authoring, debugging, tool calls and multimodal inference cost. Where practical, compare similar tasks and record available per-agent usage and visual outcomes. No numeric acceptance threshold or cross-model normalization is established by the current observations.

## Planning and experimentation boundary

The owner clarified that the planner designs the algorithms and abstractions following discussion of requirements and trade-offs with the owner. The implementer delivers and technically verifies those capabilities against a ready milestone. Writing a crack generator or placement algorithm is product development, not an experiment in whether an AI can author a model. A focused technical investigation may support an unresolved technical choice when necessary; it is not a default prerequisite for established algorithms.

Asset-authoring experiments are instead used to evaluate whether general-purpose agents can consume the existing or improved interfaces economically, produce useful assets, and avoid unnecessary visual analysis or per-asset algorithm development. The owner/planner evaluates visual results. Giving authoring agents unrestricted coding freedom is not the proposed solution.

## Revalidation and authority impact

Revalidate when designing surface-detail operations, placement semantics, authoring interfaces or revised asset experiments, or when new measured authoring evidence contradicts the present qualitative conclusion. Existing authority and implementation remain unchanged. See [asset authoring rationale](asset-authoring.md), [DSL grammar](../specs/dsl-grammar.md), [DSL semantics](../specs/dsl-semantics.md), [DSL implementation guide](../DSL.md), [architecture](../ARCHITECTURE.md) and [engineering](../ENGINEERING.md) for the existing baseline. The new research records necessary improvement topics and durable evidence; it does not authorize implementation, set priorities, create a milestone or decide the unresolved scope. Promote agreed designs to project authority during later planning.
