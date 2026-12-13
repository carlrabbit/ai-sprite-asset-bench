# Blockbench platform

**Captured:** 2026-12-13. **Evidence:** earlier documentation/source review in planning; no local execution. Revalidate exact host/version and API when designing integration.

Sources: [Blockbench source](https://github.com/JannisX11/blockbench), [plugin development guide](https://www.blockbench.net/wiki/docs/plugin/), [API reference](https://web.blockbench.net/docs/), [plugin repository](https://github.com/JannisX11/blockbench-plugins).

Documented platform capabilities: desktop Electron application, JavaScript/TypeScript plugin ecosystem, Three.js rendering, geometry, textures, hierarchy and keyframe animation. Plugins are loaded as JavaScript; TypeScript build tooling and official definitions are available. The previously discussed Cube, Mesh, Group, Texture, Animation, Keyframe, Codec and Action APIs are potential entrypoints; exact signatures and version compatibility are not verified in the target environment.

Native .bbmodel is JSON, containing geometry, group hierarchy, UVs/textures, animations and editor metadata. Earlier source review identified version 5.0's separation of group definitions and outliner hierarchy. Native format is editor-oriented and not an AI authoring contract. Avoid treating the earlier illustrative JSON fragments as valid import fixtures. A direct plugin API integration may avoid relying on internal document format.

Inferred: colored voxels can map to cuboids or surface geometry, potentially coalescing adjacent equal material voxels, and named groups can represent articulated parts. No optimization algorithm or geometry strategy is selected.

Open: version pin, plugin packaging and reload route, API lifecycle, texture/color representation, persistent model ownership and whether .bbmodel is needed at all. No manual editor-to-text round trip is required. M0001 establishes technical host access only.

## M0001 execution findings (2026-12-13)

Executed against the real installed Blockbench Desktop 5.2.4 (Electron 43.4.0, Chromium 150.0.7871.224). Details and evidence: [test integration report](blockbench-test-integration.md). These are technical host facts, not design decisions.

- Desktop plugins are plain JavaScript files executed in the renderer; the plugin id is the file basename and must match the id passed to `BBPlugin.register`. A TypeScript bundle built as one browser IIFE loaded, registered, reloaded and uninstalled correctly.
- `Plugin#loadFromFile(file, false)` loads a file without the confirmation dialog and persists the plugin in the profile; `Plugin#reload()` is asynchronous; `Plugin#uninstall()` runs `onunload` and `onuninstall` and clears registries.
- The renderer exposes the editor APIs as globals (`Blockbench`, `Plugins`, `BBPlugin`, `Formats`, `Cube`, `Project`, `ModelProject`, `BarItems`, `newProject`), but no `require`/`@electron/remote` in the page's main world. A disposable Generic Model project and cube were created and inspected through these globals.
- `--userData <path>` isolates the profile in 5.2.4 (settings, cache, plugins and local storage all landed there; the default profile directory was never created). Separate profiles can run concurrently.
- The published `blockbench-types` (5.2.1) lagged the host (5.2.4) and differs slightly from the runtime/globals; compile success is not host evidence.
- Phase B (CDP suite): the CDP `Browser.close` request, sent on a browser-level session, quits the unmodified editor cleanly (exit code 0, no remaining processes, debug listener gone) while an unsaved-project prompt is avoided by closing the disposable project first. Playwright rejects the pending `send` because the connection closes under it; that is expected. Electron child processes carry the profile as `--user-data-dir=<path>` while the main process carries `--userData <path>`, so a full-argument match on either flag identifies the owned tree. `Get-NetTCPConnection` raises an `ObjectNotFound` error (not an empty result) when there are no listeners, which inspection code must distinguish from a real failure.
- Still open (unchanged): version pin, long-term plugin packaging, texture/color representation, persistent model ownership, whether .bbmodel is needed.
