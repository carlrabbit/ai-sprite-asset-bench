# Research — FRESH production authoring retrospectives (M0009 / M0010)

Status: current evidence; authoring methodology and architecture decisions reopened for discussion.

Last verified: 2026-12-16 (repository review and participant retrospectives).

Related authority: [physical authoring](../specs/physical-authoring.md), [DSL grammar](../specs/dsl-grammar.md), [project guidance](../PROJECT-GUIDANCE.md). Earlier intent and experiment rationale: [physical modeling and reusable library](physical-modeling-and-reusable-library.md), [asset authoring](asset-authoring.md).

## Question and context

Does the accepted M0008 framework naturally support economical AI-first physical voxel authoring, including reusable geometry, independent appearance detailing, spatial interfaces, discovery and composition? What caused two agents to favor other representations, and which problems actually require framework changes?

The owner challenged an initial positive completion review: native asset delivery is not sufficient evidence that the intended authoring methodology works. The original intent was spatially readable voxel geometry, modeler-owned classification/local design intent, structured physical composition, reusable procedural capabilities and independently configurable appearance, with TypeScript available for appropriate procedural implementations. M0008 authority permits several source representations; the observed choices are not automatically contract violations simply because they differ from the original aspiration. Both milestones were intended as real asset productions, not a controlled benchmark.

## Scope and evidence

Both variants independently branched from accepted M0008 `134988a788215febf5c835c2ab1ce75ae393825d`. The owner explicitly chose parallel independent production without reuse of M0009 additions rather than the earlier sequential/reuse proposal. Same historical FRESH reference and byte-identical shared production profile: orthographic, 45° elevation, 32 px/m, four cardinal views, world lighting, depth −30..30 m, color/depth. Different implementing agents, designs and responsibilities; no causal comparison of relative model or workflow performance is possible.

| Evidence | Revision / date | Establishes |
|---|---|---|
| [M0009 PR #12](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/12), [source and verification README](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/productions/fresh/implementer-only/README.md), [milestone](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/docs/milestones/M0009-fresh-implementer-only.md), [ledger](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/.execution/M0009-fresh-implementer-only.md) | `38a210c3a9df877c8bf5a3cba036447e6c678ac5`, 2026-12-15 | Claude Sonnet 5.5 implementer-only; native publication after A1 |
| [M0010 PR #13](https://github.com/carlrabbit/ai-sprite-asset-bench/pull/13), [planning assembly](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/a107e256ec18f3b9fda7ff9f7575545c5e7a0c70/productions/fresh/planner-implementer/model.json), [milestone](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/a107e256ec18f3b9fda7ff9f7575545c5e7a0c70/docs/milestones/M0010-fresh-planner-implementer.md), [final README](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/productions/fresh/planner-implementer/README.md), [ledger](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/.execution/M0010-fresh-planner-implementer.md) | planner `a107e256ec18f3b9fda7ff9f7575545c5e7a0c70`; implementation `697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3`, 2026-12-15 | GPT-6.2 planner, Codex implementer (user identifies as GPT Luna; README records GPT-6); independent native publication |
| M0009 implementer retrospective (Claude Sonnet 5.5) | supplied by owner, 2026-12-16 | actual reported format-selection rule, learning from examples, difficulties and limitations of verification; early session compacted, motives partly inferred |
| M0010 planner retrospective (GPT-6.2) | supplied by owner, 2026-12-16; planner revisited `a107e256` | actual planning choices, explicit source-format recommendation, JSON generation and lack of executable environment |
| M0010 implementer retrospective and targeted follow-up (Codex) | supplied by owner, 2026-12-16 | explicit reasons for TypeScript, label representation, no DSL authoring comparison or investigation of reusable-instance appearance |
| [M0008 specification](../specs/physical-authoring.md), [prior authoring intent](physical-modeling-and-reusable-library.md) | accepted baseline above | distinguishes operative supported mechanisms from earlier authoring preferences |

Evidence classes: **observed** = directly inspected repository sources/diffs/committed images; **reported** = participant recollection, completion record or participant's own calculation (not independently rerun); **inferred** = interpretation supported by those observations; **open** = not established. Participant statements are evidence about their experience, not authoritative framework specifications. The retrospectives were elicited independently, with instructions not to inspect the other variant. Claude disclosed session compaction; the planner examined its planning revision only. A targeted follow-up to Claude was proposed but no answer was supplied. This document extracts durable evidence, not conversation transcripts.

Out of scope: redesign, implementation changes, final acceptance, library consolidation, native rerun, token/time comparisons, new artistic scoring, exhaustive model/manifest audit. Generated sprite packages and disposable verification scripts are local/ignored; repository review cannot independently certify their reported checks.

## 1. Production evidence versus methodology

| Observation | M0009 | M0010 |
|---|---|---|
| Modeling responsibility | One implementer owns global and local design | Planner authors actual assembly and contracts; implementer realizes models |
| Native publication (reported) | Actual realize/produce/release after A1, 24 color/depth pairs, six partitions | Actual realize/produce/release, 28 pairs, seven partitions |
| Profile / framework | Same profile, no framework changes | Same profile, no framework changes |
| New reusable manifests (observed) | 32 (including five stocked assemblies) | 38 |
| Generated catalog entries | 64 | 70 |
| Geometry pieces (reported) | 2,596 | 6,507 |
| Stock instances (reported) | 663 | 616 (including three delivery cartons) |
| Newly authored concrete voxel geometry (observed) | Production-local apple emblem; produce crate geometries/presets | None; only production profile is new .voxel source |
| Reusable geometry source | Mix of JSON and model-specific TS, two concrete DSL files noted above | All 38 model implementations in one TS file |
| Planner assembly | No separate modeling planner | 6,563 lines of JSON, 95 placement groups (87 stock/cargo), 30 assembly-level detailing invocations, 38 manifest seeds (planner report) |

These are descriptive facts, not scores or equivalent workloads. M0009 README's approximate new-reusable count is inconsistent with the actual 32 added manifest files. The reviewed final M0010 assembly is byte-identical to the ready planner assembly, and all 38 active manifest contracts preserve the planned metadata and parameters apart from the source-to-implementation reference change (normalized comparison). This supports composition against promised interfaces before geometry exists, but does not establish that the chosen geometry authoring workflow is good.

The actual published review images were inspected: [M0009 full](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/productions/fresh/implementer-only/previews/front-full.png), [roof off](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/productions/fresh/implementer-only/previews/front-roof-off.png); [M0010 full](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/productions/fresh/planner-implementer/previews/roof-on.png), [roof off](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/productions/fresh/planner-implementer/previews/roof-off.png). M0009 is a colorful traditional grocery; M0010 uses a restrained modern commercial palette and visibly open entrance. Both show substantial interior occlusion by facade/fixtures even without roof. M0009 images are 3x nearest-neighbor enlarged (against the unscaled evidence instruction); M0010 images at native resolution. No normalized aesthetic comparison or isolated merchandise render was performed.

Ordinary review is distinct from research: M0009 final ledger still has AC-06/DOC-01 pending despite a COMPLETE completion note; its glass-door implementation places solid leaf/kick plate across three passages despite claimed accessibility (wall-opening verification is not traversability; the circulation probe anomaly was unconfirmed). M0010 reports six warnings in new model TS; its ledger has seven done entries. Both branches remain unaccepted/open for discussion, not approved library contributions. Neither production requires immediate merge or correction as part of this research capture.

## 2. Format selection: what participants actually did and why

### M0009 implementer

Claude began by resolving the existing miniature shop and reading existing library manifests and source JSON, copying their shapes. Its reported decision heuristic was arithmetic: geometry dependent on computed parameters → trusted TypeScript; fixed geometry or only colors/counts varying → JSON; pictorial per-voxel detail → voxel DSL. Whole-slot JSON substitution cannot compute derived positions. It chose parametric doors, windows, awning, gondola, rooftop components and goods, with fixed checkout/bench/etc. and stocked assemblies in JSON. It used the DSL for the apple emblem and a six-geometry produce-crate file with `geometry_ref` presets. These are not a systematic evaluation of the DSL for arbitrary geometry. It chose few coarse pieces for tiny repeated merchandise at 32 px/m, but only inspected the final store and did not compare representations or isolate goods. Merchandise dimension parameterization was a design choice; its recollection of the exact can internals and why TS was selected for it is limited/inferred. Why it used physical colored label geometry rather than known appearance effects remains unanswered.

### M0010 planner

The planner started with the existing miniature-shop JSON pattern and wrote the actual large-to-small assembly: construction, nested regions, supported population, selection, detailing, partitions. It designed fixed physical merchandise bounds and configurable colors, avoided a parameter for every possible dimension, and delegated detailed geometry. It wrote all 38 manifest seeds but no individual geometry source. Its milestone specifically recommended “Prefer actual source JSON with pieces/children/regions and whole-slot color substitution for small product forms; use compact concrete voxel DSL for appropriate irregular fixed geometry.” The recommendation was not based on a representative geometry comparison. A default `source.json` and body/accent color parameters biased the handoff toward material substitution in physical pieces. No proven example of reusable DSL geometry with independently configurable appearance was supplied. The planner acknowledges this as a consequential planning omission, not an implementer-only issue.

### M0010 implementer and follow-up

Codex selected model-specific TypeScript for all 38 models for immediate convenience, consistency and shared geometry helpers, even for fixed forms. The variable-width window and louvered grille did involve calculations; simple cartons and boxes did not justify the same choice merely on that basis. A local `Geometry` helper provided rectangular pieces, repeated structures, colors and named regions. It consolidated exports in one `fresh.ts` file. It acknowledges going beyond the milestone's JSON recommendation and would choose declarative JSON for some fixed items in hindsight. Crucially, the targeted follow-up states that it **did not attempt** any apple, pepper or can geometry in DSL and **did not investigate** the existing appearance system's ability to fulfill reusable merchandise contracts. Convenience relative to its chosen helper is recollection; superiority over DSL is not established. It used physical label subdivision because color parameters and material pieces were familiar and convenient, not because of a demonstrated technical barrier.

### Cross-participant interpretation

- Both branches inherit a common example bias: the existing miniature-shop assembly, manifests and trusted model implementation patterns were influential. Both agents used JSON as composition language and TS for some/all geometry, but neither established a principled DSL-versus-JSON geometry choice. The three roles did not seriously evaluate direct DSL geometry as an ordinary authoring mechanism.
- Once helpers exist, adding another model to the same TS file is cheap; this suggests path dependence, not a measured advantage. The extension mechanism enabled an alternative authoring practice without necessarily violating the supported source contract.
- Planner and implementers followed different rational heuristics. Neither arbitrary prohibition of TS nor adding JSON expressions is yet justified. The product needs to decide what an agent should actually author for a physical object before changing overlapping mechanisms.
- Native success, spatial placement and planner contract preservation are useful results. They cannot establish economical voxel authoring, independent model-local appearance configuration or the adequacy of the existing source-format choice.

## 3. Concrete discriminator: the can

Both variants independently chose the same semantic ID `model.goods.can` and category `goods.food.preserved_food.canned_food`.

| | M0009 | M0010 |
|---|---|---|
| Source | [goodsCan](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/library/impl/retail.ts#L271-L288), [manifest](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/38a210c3a9df877c8bf5a3cba036447e6c678ac5/library/model/goods_can/manifest.json) | [goods generator](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/library/impl/fresh.ts#L455), [manifest](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/697cd17bbd8bbc1d2635c95c62aa8f43b5eae8b3/library/model/fresh_can/manifest.json), [planner seed](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/a107e256ec18f3b9fda7ff9f7575545c5e7a0c70/productions/fresh/planner-implementer/contracts/merchandise/can/manifest.json) |
| Default/fixed occupied dimensions | 8 × 11 × 8 cm | 9 × 12 × 9 cm |
| Geometry contract | diameter 4–16 cm; height 4–24 cm | Fixed dimensions, recorded as descriptive properties |
| Appearance contract | label_color, metal_color | body_color, accent_color |
| Physical implementation | Four overlapping cuboids: two cross-shaped metal body pieces, two overlapping colored label pieces | Three bands each made of three nonoverlapping rectangular pieces; front label replaces a body piece by subdivisions; 12 final pieces |
| Classification | steel, printed, packaging/storage; commercial/grocery, indoor suitability | steel and paper; no suitability facets |
| DSL geometry / model-local appearance effects | Neither | Neither |

M0009 implementation uses `c = max(1, floor(d / 4))` and four `P(key, min, size, material)` calls. M0010 uses `round(9, 0, 1, 9, 2, silver)`, `round(9, 1, 11, 9, 2, c)`, `round(9, 11, 12, 9, 2, silver)`; the label is `[2, 4, 7, 8, 9]` (X/Y extents and front Z plane), cut into the body by removing a piece and adding material-specific sub-boxes. Duplicate generated piece keys during label subdivision caused `lower.invalid-dsl`, fixed by renumbering (reported by implementer, final code observable). This is concrete avoidable-looking complexity from choosing geometry for an appearance change; whether the intended alternative works with the exact current binding/region contracts remains untested.

The two versions show compatible category choice in one example, not general classification agreement. M0009's indoor suitability may be overly narrow for a generic can; M0010's fixed properties are an interface promise, while catalog bounds are derived technical facts. They should not be conflated. The richer/fewer facets are descriptive differences, not a metadata quality score. Both manifests use conventional multiline parameter objects; some arrays are expanded unnecessarily relative to agreed scan-friendly formatting. The generated JSONL supports line-based retrieval but does not resolve source verbosity.

At 32 px/m a 9 cm extent is about 2.88 pixels before projection. Low visible detail motivated the agents, but physical models may be reused at other projections/scales. This does not establish that their selected representations are best.

### The unresolved appearance question

Both used appearance operations successfully for architectural surfaces. Neither demonstrated the reusable merchandise workflow: fixed independently authored geometry, named target regions, configurable colors/patterns, independently configured effects per invocation/placed instance. Codex explicitly did not test targetability or per-instance parameter binding of those effects. It reports whole-slot parameter binding and no arithmetic/interpolation in DSL; it knows planar appearance patches preserve geometry/alpha/depth. Those facts are not proof that the combination cannot satisfy the contracts. Inspect the exact M0008 binding/target semantics and test the actual supported composition before choosing an architecture. Separate base material changes, surface motifs, silhouette-changing details and parameterized geometry; not every colored geometry piece is inherently incorrect.

## 4. Authoring friction: observed or reported evidence and implications

| Area | Concrete evidence | Decision surface / uncertainty |
|---|---|---|
| Source economy | Planner reports generating repetitive 6,563-line assembly with disposable JS; Claude generated manifest JSON with Python. Repeated candidate lists and placement groups; no direct token measurements. | Formatting vs semantic repetition are different issues; consider localized composition, shared candidate/config sets and compact syntax; no format selected. |
| Parameter binding | JSON whole-slot substitutions cannot calculate positions from width; Claude used TS for geometry arithmetic, planner authorized this for windows/grilles. | Meaningful dimension parameters vs fixed models/variants, existing DSL binding, arithmetic need; do not assume computed JSON is the solution. |
| Library structure | M0009 stocked assemblies encapsulate per-tier population; M0010 deliberately keeps empty fixtures and explicit stock placement. | Both are meaningful alternatives; independent reusable population configurations may help but are not an approved design. |
| Orientation | Claude needed `orientations [[1,0,0]]` to avoid lying merchandise/roof equipment; planner corrected rear gondola support in `f9e92d9`; both read spatial source. | Clarify world/local/region axes and composition; inspect orientation defaults/diagnostics before changing them. |
| Spatial interface errors | Codex's planter region had 40 cm vertical clearance for 55 cm shrubs, causing `place.unplaced` (2/2); corrected to region-local `[70,40,65]`. | Compact inspection of region axes/support/bounds and actionable rejection reasons; no new universal collision policy. |
| Placement repetition | Claude reports one place group per compartment; reusable stocked assemblies reduce duplication. Planner handoff uses generated keys e.g. `gondola_west_row.0:front_0`. | Composition semantics and multi-region population need investigation; exact replacement not selected. |
| Region/partition semantics | Claude reports face-kind placement targets rejected, target pieces unsupported, child partition flattening, priority conflicts and implicit main partition until discovered. | Document/verify actual current semantics; parent/child ownership and priority mapping need careful design. |
| Effect contracts | Claude discovered wear center [u,v,radius], reserved '.' rows symbol, stripes period_cm/width_cm/color, region-step divisibility by diagnostics. | Quick reference plus runnable examples; source-reading friction indicates discoverability problem. |
| Appearance allocation | Planner split paving geometry to localize 1 cm cracks because finest applicable step allocates whole affected cuboid face. Its source estimate 254,000 → 33,428 patch cells; implementer reported final two crack patches of 16,800 and 14,400 cells. | Concrete appearance-resolution coupling motivates revisiting allocation independently of physical geometry; estimates and allocated cells are not runtime timings or changed-cell counts. |
| Appearance reporting | Codex struggled to distinguish allocated from marked/visually modified cells and find relevant report data without dumping full resolve output. | Compact per-effect coverage/cost summaries may help; no new report contract selected. |
| Technical verification | Claude wrote overlap/support/circulation checks, treated unreachable shelf probe as artifact without confirmation; Codex wrote disposable fit/package inspection and recomposition checks. | Existing targeted inspection recipes may reduce repeated work; preserve modeler-owned constraints, avoid blanket collision/reachability assumptions or general physics validator. |
| Tool access | Planner used GitHub files and source reading, not executable Bun CLI; could not verify full assembly or pending contracts before handoff. Claude used resolve fast, catalog check; Codex used resolve/inspect/catalog directly. | Separate accessibility of existing offline tools from missing capabilities. Planner validation against real or representative implemented contracts is worth investigating without requiring native editor for every check. |
| Native lifecycle | M0009 initially treated missing bridge as external blocker; A1 supplied existing authorized disposable host setup; M0010 seed preflight worked. Both reported native success and zero owned cleanup failures. | Operational guidance defect corrected for these runs; a supported host command/recipe could reduce friction, not evidence for a new renderer. |
| Library lint/type checking | Both temporarily linted an included copy because normal Biome excludes library; M0010 reported six warnings. | Focused checking of actual authored library sources; no unrelated suite expansion. |
| Visual feedback | M0009 authored blind until final native preview; both prioritized readable stock at target scale without isolated comparison. | Early representative source/preview check may help; avoid mandated repeated visual loops or benchmarks. |

Participants agreed the library, deterministic spatial composition, supported population, construction operations and native publication reduced manual work. Their difficulties also expose the cost of interacting representations (manifest, geometry, regions, invocation, lowered DSL, native output). The historical seed library teaches by example: both agents relied more on current manifests/sources than abstract prose. Future examples should demonstrate intended complete workflows rather than just expose mechanisms.

## 5. Research implications and unresolved decisions

The owner judged the two stores insufficient as validation of the intended authoring toolset. Preserve both independent branches as evidence and defer acceptance/consolidation pending discussion. This is a research disposition, not a new implementation contract. A straightforward merge would conflict in shared catalog/index/profile/seed paths and introduce a duplicate `model.goods.can` ID with incompatible contracts. The 70 added manifest files represent 69 distinct new IDs; a future consolidation would require an intentional choice, not silently choose a winner. Do not treat either library as a precedent yet.

### Fundamental questions first

1. What should an agent actually write to author a physical object? Decide roles of voxel DSL, structured JSON, trusted model-specific/procedural TS, composition and appearance based on practical authoring, not current implementation convenience.
2. Can fixed voxel geometry, material configuration and model-local appearance be composed through unchanged M0008 contracts, including independently configured instances inside supported population? What exact limitations exist?
3. Which properties are physical facts or design contracts, which are meaningful parameters, and which should be reusable variants? Is dimensional arithmetic necessary for the representative object?
4. Which source conventions are economical and scannable for an agent (including metadata) and which repeated configurations require semantic reuse rather than formatting? No conclusion that another language, expressions, scaffolding or code generation is required.
5. How should the planner inspect and validate actual source contracts economically before delegating the rest of a model family? What can be demonstrated using the existing offline commands?

A bounded investigation could compare actual authoring of a can (small fixed irregular shape, independent label/configuration), apple/pepper (irregular shape), bottle (silhouette and packaging), simple carton (fixed box), window (meaningful variable dimensions), shelf (named interfaces), stocked shelf (composition/population), pavement patch (fine localized appearance independent of geometry). Use representative models, actual resolve/inspection and intentional preview if it answers a visual question. Establish what works with the existing mechanisms and record precise failure cases before proposing changes. Do not rerun both stores or impose quantitative scores; these are candidate research subjects for discussion, not a ready milestone or mandatory experiment design.

Then consider established usability problems (orientation, diagnostics, inspection, repeated placement, partition composition and appearance allocation) and separately operational improvements (owned host, focused lint, reference examples, recomposition). Avoid solving symptoms with new general helpers or hard format restrictions before settling the underlying methodology. Specific fixes and final design choices remain open.

## Revalidation triggers

Revisit when geometry/appearance binding or source contracts change; when an actual representative DSL + appearance authoring attempt succeeds or fails; when discovery/inspection access changes; when participant follow-up adds material evidence; when the owner reopens library consolidation or the two production acceptance reviews. Preserve pinned revisions to distinguish original evidence from later corrections. Revalidate only decision-relevant observations.

## Authority promotion

None. No new specification, milestone, correction, canonical vocabulary, validation suite or approved source-format rule is created. Existing M0008 contracts remain operative; original intent and observed departures are evidence for future planning. The two production branches are unchanged.

## Retention

This evidence is expensive to rediscover: original sessions can compact or disappear, two independently produced branches may later be consolidated, and participant explanations qualify what the source comparison establishes. Retain the bounded findings with commit-pinned sources; no raw transcript or duplicated full production packages.
