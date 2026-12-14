# Direct programmatic modeling and preview workflow

**No MCP and no computer use.** This experiment uses the existing repository code and commands. Do not start or configure an MCP server/bridge; do not request computer-use permissions, take desktop/window/viewport screenshots, automate mouse or keyboard input, or use UI/DOM controls. Do not use a substitute renderer or external asset pipeline.

The existing direct API is the intended route:

- Read the local DSL grammar/semantics and worked example under docs/specs/ and docs/examples/. For host-free validation call `compile(snapshot, { entries })` from `src/dsl` in a Bun script; preserve diagnostics.
- Build the plugin using `bun run build` (restore dependencies with the existing documented command if needed).
- Use the existing owned Blockbench launch and CDP infrastructure in `integration/host.ts` and `tests/integration/blockbench/blockbench.test.ts`. CDP is allowed solely as a programmatic transport to the actual plugin API, not as browser or desktop UI automation. Reuse the disposable profile, loopback-only debugger, ownership and cleanup mechanisms; never attach to or modify the owner's ordinary editor session.
- Load the plugin programmatically as `integration/context.ts` does, then call `AiSpriteAssetBench.realize({ snapshot, entries, target, key, replace })` through the existing helper or equivalent direct invocation. Use `describe` for native statistics and `preview({ key, mode, profile, ... })` for offscreen rendering. Refer to `integration/groups/preview.ts` and `src/plugin/operations.ts` for request/result shapes. Orientation mode is for assets; use named profiles for compositions.
- Write the PNG bytes from the returned `preview.views[].png` and/or `preview.sheet.png` (base64) directly to disk, as the existing preview integration group does. Inspect these actual PNG files with an ordinary image-reading tool; this is not computer use. Persist representative files and actual request settings. Never take screenshots to obtain a preview.
- Write a small, reproducible experiment-local Bun/TypeScript runner if needed. Prefer one owned editor launch per batch. Do not run unrelated test groups, create a parallel renderer, or change product infrastructure just to obtain previews.
- If the required direct operations or local image inspection cannot be executed, record the exact command, error and blocker. Do not switch to MCP, UI automation or screenshots.

`bun run test:integration:blockbench preview` is an existing focused reference/smoke command, not the command for rendering arbitrary authored models. Use the existing host helpers to drive the actual model; do not substitute fixture previews.
