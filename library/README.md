# In-house physical asset library

Each reusable is a folder `<kind>/<name>/` (models of all kinds in `model/`) with its authoritative `manifest.json` next to its TypeScript source. `catalog.jsonl` is generated (`bun run asset -- catalog generate`) and checked in `check:static` (`catalog check`); never edit it by hand. `vocabulary/` is the active classification (categories, facets, spatial labels). See [docs/PHYSICAL-AUTHORING.md](../docs/PHYSICAL-AUTHORING.md).

Operation kinds (construction, placement, selection, detailing) are defined with `defineConstruction`, `definePlacement`, `defineSelection` and `defineDetailing`; their schema is the single parameter contract, and a manifest id selects the implementation. A manifest `context` entry documents per-invocation inputs and may declare `requires: "support"` (`placement.supported_population` does: its region must carry an authored support face, otherwise the invocation fails with `place.no-support`). Discovery and describe read manifests, the catalog and static metadata only; sources load when a model is resolved.

`model.container.drink_can` and `model.window.frame` are the maintained representative assets (map plus appearance; one checked schema). `examples/shelf_display` composes the can on a support.

## Discover without executing code

A repository-only planner and an equipped modeler use the same metadata. Search the tracked [catalog.jsonl](catalog.jsonl) by category, operation kind, region role, facet or ID; read each matching record as a whole. Consult the active [vocabulary](vocabulary/README.md) for canonical values and category relations. Broader categories include descendants; a preference is not a hard requirement and missing classification is not incompatibility. Repository search is useful for shortlisting, not proof of fit.

For example, find `model.window.frame` in the catalog. Its record points to `model/window_frame/manifest.json`, lists `width_cm` (integer, default 180, range 60–300), `height_cm`, `frame_cm`, `depth_cm` and material, and reports default occupied dimensions 180×120×10 cm. Follow the [manifest](model/window_frame/manifest.json) to [model.ts](model/window_frame/model.ts) to see that the opening is derived from the configured width, height and frame thickness. Default technical metadata is not a guarantee of other configurations or arbitrary fit. A planner can specify an intended opening and width, document assumptions, and delegate actual resolution and inspection to the executor:

```sh
bun run asset -- discover --category architecture.opening_assembly.window
bun run asset -- describe model.window.frame
bun run asset -- resolve --use model.window.frame --param width_cm=240 --detail
```

For operation parameters, use the same catalog/manifest/source workflow, or `describe` on the canonical operation ID. The [physical authoring guide](../docs/PHYSICAL-AUTHORING.md) explains technical compatibility, region inspection and placement explanations. Do not execute unrelated factories or hand-compute resolved evidence merely to shortlist a model.

## Contribute at the right scope

A reusable solves a meaningful in-house modeling problem independently of its first production: a can, a window family or a stocked shelf assembly with deliberate interfaces. Store branding, one-off layout, local artistic decisions and fixture arrangements specific to one production normally stay in that production's source. Do not promote every part, invent a reuse quota or pre-generalize a model. Keep dependencies local; share definitions only where genuine common intent emerges.

Assign the resulting object's primary canonical category and relevant facets deliberately; don't infer them from child models, inherit local preferences dynamically, or extend the vocabulary during production. Use a suitable broader category when no narrower existing category fits. Distinguish classification (window), descriptive property (double-glazed, if true), configuration (width), local intent (this storefront), derived occupied bounds, and an authored opening interface. Classify selectively and truthfully; use soft preferences for artistic selection and actual resolved interfaces for required fit.

Keep the manifest near its source with stable semantic IDs; use compact complete scalar/list property values on one line, deterministic ordering and compact tuples per the [physical specification](../docs/specs/physical-authoring.md). Parameter metadata comes from the source schema, not a second hand-maintained parameter contract. Regenerate and check the catalog after accepted asset changes; never edit generated records manually.

## Particle reusables

Catalog kinds particle_visual, particle_emitter and particle_effect are visual-only; physical compatibility and fit do not apply. See [particle authoring](../docs/PARTICLES.md) for configured references and selection.
