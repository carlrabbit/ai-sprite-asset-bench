# In-house physical asset library

Authoritative per-reusable manifests live next to their source (`<kind>/<name>/manifest.json`; models of all kinds in `model/`). `catalog.jsonl` is generated (`bun run asset -- catalog generate`) and checked in `check:static` (`catalog check`); never edit it by hand. `vocabulary/` is the active classification (categories, facets, spatial labels). `impl/index.ts` re-exports the trusted TypeScript operations referenced by manifests. See [docs/PHYSICAL-AUTHORING.md](../docs/PHYSICAL-AUTHORING.md).
