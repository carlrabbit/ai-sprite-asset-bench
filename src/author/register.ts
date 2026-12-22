// Preload entry for scripts and tests that import authoring sources directly:
// `bun --preload ai-sprite-asset-bench/author/register script.ts` (or `preload` in bunfig.toml).
// Registering before the first source is evaluated records which module created each definition,
// which source-qualified bundling needs. The CLI registers on its own.

import { registerAuthorModule } from "./load";

registerAuthorModule();
