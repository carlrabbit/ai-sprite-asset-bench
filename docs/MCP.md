# MCP server and visual preview (M0004)

A local coding agent authors ordinary `.voxel` files with its own file tools, then calls this server to validate them, realize them as native Blockbench projects and look at deterministic color previews. Compilation, native geometry and rendering stay inside the Blockbench plugin; the server is a small external Bun process that speaks MCP on stdio and forwards to the plugin over an authenticated loopback bridge. Nothing is installed or changed on your machine by the repository: every setup step below is explicit and yours to run.

```text
agent (Claude Code / Codex) --stdio MCP--> bun mcp/server.js --127.0.0.1 TCP, token--> Blockbench plugin
                                           reference + workspace reading             compile, realize, render
```

## Setup

1. **Build.** `bun install --frozen-lockfile`, then either run the server from the checkout (`bun run src/mcp/main.ts`, no build step) or build the reusable layout: `bun run build:dist` writes `dist/asset-bench/` (or `bun scripts/build-dist.ts <dir>` to any directory):

   ```text
   plugin/ai_sprite_asset_bench.js   editor plugin
   mcp/server.js                     self-contained server (SDK, reference documents and version embedded)
   reference/*.md                    the same documents as plain files
   manifest.json                     version, commit, sha256 of every file
   INSTALL.md
   ```

   The build is staged privately and is safe for an existing destination: a missing or empty directory is filled; a directory holding a previous layout (recognized by its `manifest.json`) is updated in place, replacing and removing only the files that manifest lists; anything else is refused with instructions before a byte is written (an occupied directory without our manifest, a file where an output belongs, a listed file you edited, a link or junction anywhere on the destination's path, including its ancestors, or beneath it on the path of a file the previous manifest lists; all of this is checked before any write or deletion). Unrelated files are never deleted, and a failed build leaves the destination untouched. Plugin and server are built together and carry the same version and build identity.

   The directory can be copied anywhere; the server needs only Bun and no checkout, and works from any working directory.
2. **Load the plugin** in Blockbench Desktop 5.2.x (*File → Plugins → Load Plugin from File*; use the dev profile from `bun run dev:launch` while developing, not your normal profile).
3. **Start the bridge.** Run *Start local MCP bridge...* from the editor's actions (Ctrl+K), keep or change the port (default `48731`) and choose a token of at least 8 characters. The first start asks Blockbench for the plugin's `net` permission (one-time, per plugin); refusing it leaves the bridge off and everything else working. *Autostart* remembers the port and token in the editor's local storage and restarts the bridge at the next plugin load without prompting; it only works once the permission was granted. *Stop local MCP bridge* closes the listener and every connection. Unloading the plugin does the same.
4. **Give the server the endpoint** through its environment: `AI_SPRITE_BRIDGE_TOKEN` (required), `AI_SPRITE_BRIDGE_PORT` (default 48731), `AI_SPRITE_BRIDGE_HOST` (loopback names only; anything else is refused). The token is never returned in a result and never written to the repository.
5. **Register with the agent.** This repository carries two inactive, repository-local examples that read the token from your shell environment:
   - Claude Code: [`.mcp.json`](../.mcp.json) at the repository root (project scope; Claude Code asks you to approve it the first time, `claude mcp list` shows it as pending approval until then).
   - Codex: [`.codex/config.toml`](../.codex/config.toml) (`[mcp_servers.ai-sprite-asset-bench]`, `env_vars` forwards the two variables); Codex only reads project configuration for trusted projects.

   For a copied installation, replace the arguments by the server file (`["<install dir>/mcp/server.js"]`) and keep the same environment variables. Personal or global registration (`claude mcp add --scope user ...`, `~/.codex/config.toml`) is your decision and was not done by this milestone.
6. **Remove or reload.** Delete the registration, run *Stop local MCP bridge* and unload the plugin; nothing else was installed. After rebuilding, reload the plugin from the Plugins panel (the bridge stops with the old instance; restart it or use autostart) and restart the agent's MCP server. The server reconnects by itself if only the editor side restarted.

Verified here with Claude Code 2.1.333 (it discovers `.mcp.json`) and the official SDK client; the Codex project configuration was written against Codex 0.174 documentation but not exercised, because that client only loads it for trusted projects (`codex mcp list` showed only the user-level servers).

## Authoring workflow

Read [`get_reference` topic `guide`](AUTHORING.md) first. Then: write documents → `validate` → `realize` → `preview` (orientation sheet first, then profile views) → refine and `realize` again with `replace`. Use `save` only for a derived `.bbmodel` inspection artifact; sources stay `.voxel` text. Imports and entries are explicit file lists: the server never discovers, flattens or rewrites files.

## Tools

All results carry `structuredContent` (`ok`, plus `failure {phase, code, message, diagnostics?}` when `ok` is false) and a short text rendering. Domain failures are tool results with `isError: true`; a request that does not match the input schema is an ordinary SDK/protocol error. Several clients using one editor share one generated-project registry (`key`s are editor-wide): when different repositories drive the same editor, pass explicit workspace-specific `key`s to `realize` (for example `myrepo:hero`) so a `replace` or `release` in one cannot hit another's project. The default key is derived from the target only.

Failures with phase `bridge` (`bridge.unreachable`, `bridge.closed` for a wrong token, `bridge.disconnected`, `bridge.timeout`, ...) mean the editor side is not reachable; the next call reconnects automatically.

| Tool | Input | Notes |
|---|---|---|
| `status` | none | Server/reference version and commit, bridge and editor identity when connected, capabilities, deferred functionality. Works offline. |
| `get_reference` | `topic?` | No topic: the index. Topics: `guide geometry rigging appearance motion composition production example grammar semantics production-contract compiler`. Offline. |
| `validate` | sources, `entries` | Non-mutating compile. Returns `declarations [{id, kind, name, document, line, profile?}]`, warnings, or `source.invalid` with diagnostics (`span.document/line/column`, `code`). |
| `realize` | sources, `entries`, `target {kind, id, pose?, animation?, time?}`, `staticInspection?`, `replace?`, `key?` | One generated Blockbench project per target; returns `summary.key`, counts and warnings (unsatisfied IK/alignment/constraints) and, for animated targets, the evaluated scene `sample`. A composition with motion is evaluated at `time` (default 0) unless `staticInspection`. A second realization of the same target needs `replace: true`. |
| `describe` | `key` | Counts, native identities, collections, textures. |
| `list_projects` | none | Every open project; generated ones show key, target, pose, save path. |
| `set_pose` | `key`, `pose?` | Named static pose or rest (always from rest). Ends clip evaluation of an animated project. |
| `evaluate` | `key`, `times[]`, `events?{from,to}` | Nonmutating exact-time samples (placement, root and anchor positions with unit quaternions in physical composition space, clip clocks, IK and constraint outcomes), optional event occurrences (closed interval; metadata only). |
| `set_time` | `key`, `time` | Moves the editor model to an exact time and stops interactive playback; a failed evaluation restores the previous time. |
| `save` | `key`, `path`, `overwrite?` | Native `.bbmodel`; the server creates the parent directory; replacing needs `overwrite`. Relative paths resolve against the server's working directory. |
| `open` | `path` | Opens a `.bbmodel` as an ordinary project (not owned, never source). |
| `release` | `key` | Closes only the generated project of that key. |
| `preview` | `key`, `mode?`, `profile?`, `views?`, `time?`, `times?`, `pixelsPerUnit?`, `padding?`, `sheet?`, `sheetScale?`, `includeViews?`, `outputDir?`, `outputPrefix?`, `overwrite?` | See below. |

Sources are either `snapshot: {"library/shape.voxel": "<text>"}` (inline) or `workspace: {root, files: [...]}` (files read from disk, listed explicitly, no escapes or symlink escapes, names normalized to forward slashes), plus `entries: ["main.voxel", "profiles.voxel"]`. A separate production profile document must be listed as an entry.

Example: validate, realize and orientation preview of a file workspace.

```jsonc
validate  {"workspace": {"root": "C:/work/my game", "files": ["char.voxel", "library/shape.voxel", "profiles.voxel"]}, "entries": ["char.voxel", "profiles.voxel"]}
realize   {"workspace": {...same...}, "entries": [...], "target": {"kind": "asset", "id": "char.voxel#hero"}}
preview   {"key": "asset:char.voxel#hero", "mode": "orientation", "sheet": true, "sheetScale": 2}
```

### Resources

`asset-bench://reference/index` and `asset-bench://reference/<topic>` serve the same text as `get_reference` (`text/markdown`, embedded in the server, version-matched, with sha256 provenance in `status`/the index).

## Preview semantics

The preview renders the **evaluated native Blockbench geometry** of the project the key owns, offscreen, in the editor's own WebGL context: a private renderer and render target, a clean scene built from the cuboid meshes (no grid, gizmos, outlines or selection), nearest-neighbor RGBA8 without antialiasing, binary alpha and straight color (uncovered pixels are fully transparent black). The visible viewport, its camera, selection and the other open projects are not used, and are restored (the project is selected only for the duration of the render; a posed project that needs a rest render is re-laid out at rest and put back, also on failure).

- **Camera.** Orthographic with the production contract's basis: forward axis `+Z`, anatomical left `+X`, azimuth `a` and elevation `e` give camera direction `C=(sin a cos e, sin e, cos a cos e)`, right `R=(cos a, 0, -sin a)`, up `U=C×R`; exact poles at ±90°. Scale is `pixelsPerUnit` physical-unit pixels. The image of a view is the **integer crop** of the projected extent on the origin-relative pixel lattice (floor of the minimum, ceil of the maximum, `padding` added), so every view shares origin and scale and `offset` (top-left relative to the projected origin) registers any two views of the same asset exactly.
- **Profile mode** (default): the production declaration's views (all, or a `views` subset that keeps declaration order and never changes angle or scale), its `pixels_per_unit`, elevation, ambient and any number of directional lights in `world`, `camera` or `asset` space (asset space follows each instance's evaluated root orientation). Projection is orthographic, the only projection the DSL defines. Flat (ambient 1, no lights) outputs the authored sRGB exactly; lit mode computes `linear = srgb→linear(base) × (ambient + Σ I·max(0, n·L))` per flat face, clamps and converts back. The shader is specialized to the profile's light count; there is no fixed quota, only the graphics driver's real uniform capacity, reported as `preview.too-many-lights` with the actual limit if it is ever exceeded. A profile that asks for `depth` still returns color only and says so (`preview.color-only`).
- **Orientation mode:** front, left, back, right at azimuth 0/90/180/270, elevation 0, flat color, default 64 px/unit (override with `pixelsPerUnit`), independent of any profile; assets only (`preview.orientation-requires-asset` for compositions). A contact sheet is the default and uses one common cell (the union of the four crops, so registration is common), integer nearest-neighbor `sheetScale`, an opaque dark background and built-in 5×7 labels such as `FRONT 0`.
- **Motion.** `time` / `times` (profile mode, animated projects only) evaluate each exact time with the authoritative evaluator and render it; the editor's own time is put back afterwards (`preview.restore-failed` if that cannot be done). The sheet is time-major: one row per time, one column per selected view, labels `T=<time> <view> <azimuth>`; view entries carry `timeIndex`/`time`, all share one lattice (no per-frame fitting). With `outputDir` files are `time-<timeIndex>-view-<index>-<name>.png` and `sheet.png`. A static realization (`staticInspection`, rest, pose) rejects times and carries `preview.motion-unevaluated` when it hides clips or constraints.
- **Result.** The `content` list holds text first, then real `image/png` blocks: the contact sheet (when requested/default for several views) followed by each view (omit with `includeViews: false`). `structuredContent.preview` has per-view `name`, `azimuth`, `elevation`, `pixelsPerUnit`, `width`, `height`, `offset`, `rest`, lighting and an `image` index into the image blocks; PNG bytes are never duplicated into metadata. With `outputDir` the same PNGs are written (`sheet.png`, `view-<index>-<name>.png`, optional prefix). Without `overwrite: true` files are created exclusively (`wx`): an existing destination, including one another client created a moment earlier, is reported as `preview.output-exists` and left untouched, other write errors as `preview.output-failed`; the result names any files this call had already created (there is no rollback and nothing of another caller is ever deleted). A request that would return no image at all (`includeViews: false` without a sheet) is refused with `preview.no-output`.
- **Failures** keep native state: `preview.no-geometry`, `preview.too-large` (image area budget), `preview.unknown-view`, `preview.output-exists`, plus the lifecycle codes of the operations. Preview is deterministic: the same project state yields byte-identical PNGs.

Representative artifacts (generated by the `preview` group and copied here): [`seed` orientation sheet](images/m0004/seed-orientation-sheet.png), [world-lit sheet](images/m0004/seed-world-lit-sheet.png), [articulated worker orientation sheet](images/m0004/example-worker-orientation-sheet.png), [static reach composition in the eight-view `game` profile](images/m0004/example-green-reach-game-sheet.png).

## Motion evaluation

- **Time.** Continuous seconds. A composition accepts 0..duration; a standalone asset+clip accepts any finite time ≥ 0 (a loop wraps, a non-loop holds). Authored times (keys, durations, delays, constraint boundaries, events) are compared exactly: distinct representable values stay distinct however close they are, and there is no fixed absolute snapping (the early 1e-9 s policy was replaced in A2). Only *computed* arithmetic (local time `t − start`, a loop phase `t − k·D`, occurrence times) gets slack, scaled to the operands (8 ulps of the largest magnitude) so a decimal seam such as 0.2 + 3·0.1 lands on its boundary at any magnitude. A loop whose phase cannot be resolved (index above 2^50 or a nonfinite quotient) fails with `motion.time-unresolvable` instead of returning an invalid value. There is no frame quantization. Every evaluation starts from the definitions and the frozen initial placement, never from a previous sample, so order, repeats and cold seeks give identical results.
- **Native work.** Blockbench evaluates FK, the group transforms and positional IK (FABRIK) for every time through a temporary helper animation that is removed again; no native timeline is baked. IK targets in `asset`, `local` and `composition` space are converted from the native evaluated holder/instance frames. The IK tolerance is 1e-3 physical units; `status: unsatisfied` with the shortfall, expected and achieved positions is reported, never hidden.
- **Constraints.** `follow` targets the anchor's current evaluated position during the closed interval; `plant` holds the chain end where it was at the interval start with the plant itself excluded (prerequisite chains and other plants are solved at that start time, recursively); a genuine temporal cycle is `composition.plant-cycle`. Two chains writing one bone are `motion.ambiguous-write`, a dependency cycle `motion.dependency-cycle`. Initial alignment comes from the time-0 baseline and is frozen, not a persistent joint.
- **Playback (editor).** Menu actions and the *Sprite Bench playback* panel play, pause and seek one project at a time (`AiSpriteAssetBench.playback.*`): a monotonic clock, one coalesced tick at a time through the operation lane, guarded by playback generation and project identity. The panel targets the *currently selected* owned animated project only: it shows that project's actual time and duration and state immediately after realization, refreshes on selection, replacement, close, seek and unload (native Blockbench project events plus the operation/playback change signals, unsubscribed on unload), never starts or selects another project, is disabled on an unrelated or static tab, and reports a failed seek/play in the panel. Switching to another project pauses playback; release, replacement, close and unload cancel it.
- **Failures** (`phase: "motion"`): `motion.time-invalid`, `motion.not-animated`, `motion.bad-request`, `motion.time-unresolvable`, `motion.events-unresolvable`, `motion.events-too-many` (capacity: 128 Ki occurrences), `motion.response-too-large` / `preview.response-too-large` (the response would exceed the 128 MiB bridge frame; the refusal names the count that fits), `preview.state-unreliable`, `motion.evaluation-failed`, `motion.restore-failed`, `motion.ambiguous-write`, `motion.dependency-cycle`, `composition.plant-cycle`. There are no arbitrary request-count caps (the earlier 256 evaluate times, 64 preview times and 10,000 event iterations were removed); only representability, event capacity and the bridge frame bound a request, identically for MCP and direct calls. Event enumeration only visits the requested interval (never the preceding history) and a clip without events never iterates. A failed evaluation or capture puts the previous time, pose and selection back; `set_pose` from an animated to a static state restores the former animated state on failure. If the restoration itself fails both errors are reported (`motion.restore-failed`), the project's motion state is marked `valid: false` with `invalid` text and no time, stale geometry is never presented as valid (`preview.state-unreliable`), playback stops, and an explicit `set_time` / evaluate-and-restore or regeneration recovers it. A plant's `held` metadata appears only while the plant is active and never depends on cache or history.
- **Reusable boundary.** The evaluated sample (`evaluate`) is the stable data a later production step consumes: per instance placement, root bone and named anchors (position + unit quaternion, physical units, composition space), clip clock and event occurrences. The retained [temporal contact sheet](images/m0005/temporal-contact-sheet.png) shows the example `green_reach` composition at five times in two views.

## Limitations (delivered scope)

Color previews only: no depth, no layer/partition separation, atlas, manifest, GIF/animated image or full production output. A visible Blockbench window is expected; hidden or minimized operation is untested. One editor instance per bridge port; several MCP clients may connect to it (operations are serialized by the plugin). Tested only on Windows 11, Blockbench 5.2.4, Bun 1.4.5, `@modelcontextprotocol/server` 2.5.0. The bridge protocol (version 2; adds `evaluate`, `set_time` and temporal `preview`) is private to the matching plugin/server pair: the `hello` handshake exposes both versions, and `status` reports the server/plugin identity (version plus build commit) with a `compatibility` verdict: `matched` (same version and the same clean commit), `unverified` or `mismatch` (different version or different clean commits: replace both from one build). Dirty, development and unknown/missing build identities are always `unverified`, even when the strings are equal, because they cannot prove the same sources (two different uncommitted states share one `+dirty` label); build both from one clean commit for a verified match. `unverified` is diagnostic only and blocks nothing. A different bridge protocol number is refused by the handshake itself (`bridge.protocol-mismatch`). Reference text is only as version-matched as that verdict says.

## Technical findings

- Plugin code can use Node's `net` only through the plugin-scoped `requireNativeModule`; the permission is stored per plugin id in `<profile>/plugin_permissions.json` and read once at editor start. Tests pre-seed it only in their disposable profile; without it the bridge reports `bridge.permission-denied` immediately and without a prompt (verified).
- Bridge lifecycle: the plugin tracks a listener from the moment it is created (overlapping starts are refused, `stop`/unload during a pending listen cancels it, a late listen callback never publishes a stopped bridge, a busy port leaves a recoverable state); the client ignores late events of obsolete sockets, so a reconnected connection is never torn down by its predecessor.
- Unselected projects have no mesh geometry, so previews select the owned project and restore the selection; the editor's orbit controls also perturb cameras at ~1e-14, so camera restoration is verified with a 1e-9 tolerance.
- Blockbench 5.2.4 bundles THREE r129 (no color management): the preview shader performs the sRGB/linear conversions explicitly and independent of the editor's settings.
- SDK: the stable v2 packages `@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.5.0 (with `zod` 4) are used; the v1 `@modelcontextprotocol/sdk` is not. Input and output are zod schemas; results are unions of success and structured failure.

## Validation commands

```powershell
bun test tests/unit/preview tests/unit/bridge-protocol.test.ts tests/unit/bridge-version.test.ts tests/unit/mcp.test.ts   # pure math, framing, identity, workspace, reference
bun test tests/integration/infrastructure/mcp-client.test.ts tests/integration/infrastructure/mcp-output.test.ts   # real TCP client lifecycle and output files (infrastructure category)
bun run test:integration:blockbench preview                                              # rendering against independent oracles
bun run test:integration:blockbench mcp                                                  # real SDK client + server + bridge + installation layout
bun run check:static                                                                     # build, typecheck, lint, unit tests
```
