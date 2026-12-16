# In-house physical asset library

Each reusable is a folder `<kind>/<name>/` (models of all kinds in `model/`) with its authoritative `manifest.json` next to its TypeScript source. `catalog.jsonl` is generated (`bun run asset -- catalog generate`) and checked in `check:static` (`catalog check`); never edit it by hand. `vocabulary/` is the active classification (categories, facets, spatial labels). See [docs/PHYSICAL-AUTHORING.md](../docs/PHYSICAL-AUTHORING.md).

Operation kinds (construction, placement, selection, detailing) are defined with `defineConstruction`, `definePlacement`, `defineSelection` and `defineDetailing`; their schema is the single parameter contract, and a manifest id selects the implementation. A manifest `context` entry documents per-invocation inputs and may declare `requires: "support"` (`placement.supported_population` does: its region must carry an authored support face, otherwise the invocation fails with `place.no-support`). Discovery and describe read manifests, the catalog and static metadata only; sources load when a model is resolved.

`model.container.drink_can` and `model.window.frame` are the maintained representative assets (map plus appearance; one checked schema). `examples/shelf_display` composes the can on a support.
