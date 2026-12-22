# MCP server and visual preview (M0004)

A local coding agent authors ordinary TypeScript asset sources with its own file tools, then calls this server to evaluate and validate them, realize them as native Blockbench projects and look at deterministic color previews. Compilation, native geometry and rendering stay inside the Blockbench plugin; the server is a small external Bun process that speaks MCP on stdio and forwards to the plugin over an authenticated loopback bridge. Nothing is installed or changed on your machine by the repository: every setup step below is explicit and yours to run.

```text
agent (Claude Code / Codex) --stdio MCP--> bun mcp/server.js --127.0.0.1 TCP, token--> Blockbench plugin
                                           reference + source evaluation             compile, realize, render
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

Read [`get_reference` topic `guide`](AUTHORING.md) first. Then: write modules → `validate` → `realize` → `preview` (orientation sheet first, then profile views) → refine and `realize` again with `replace`. Use `save` only for a derived `.bbmodel` inspection artifact; sources stay TypeScript. Selected modules are trusted code: the server evaluates them in a fresh Bun child process per request, with your rights, and sends only validated data to the editor.

## Tools

All results carry `structuredContent` (`ok`, plus `failure {phase, code, message, diagnostics?}` when `ok` is false) and a short text rendering. Domain failures are tool results with `isError: true`; a request that does not match the input schema is an ordinary SDK/protocol error. Several clients using one editor share one generated-project registry (`key`s are editor-wide): when different repositories drive the same editor, pass explicit workspace-specific `key`s to `realize` (for example `myrepo:hero`) so a `replace` or `release` in one cannot hit another's project. The default key is derived from the target only.

Failures with phase `bridge` (`bridge.unreachable`, `bridge.closed` for a wrong token, `bridge.disconnected`, `bridge.timeout`, ...) mean the editor side is not reachable; the next call reconnects automatically.

| Tool | Input | Notes |
|---|---|---|
| `status` | none | Server/reference version and commit, bridge and editor identity when connected, capabilities, deferred functionality. Works offline. |
| `get_reference` | `topic?` | No topic: the index. Topics: `guide api geometry rigging appearance motion animation composition production models modeling review example semantics production-contract`. Offline. |
| `validate` | source selection | Non-mutating compile. Returns `declarations [{id, kind, name, profile?}]`, warnings, or `source.invalid` with diagnostics (`declaration`, `member`, `code`). |
| `realize` | source selection, `target {kind, id, pose?, animation?, time?}`, `staticInspection?`, `replace?`, `key?` | One generated Blockbench project per target; returns `summary.key`, counts and warnings (unsatisfied IK/alignment/constraints) and, for animated targets, the evaluated scene `sample`. A composition with motion is evaluated at `time` (default 0) unless `staticInspection`. A second realization of the same target needs `replace: true`. |
| `describe` | `key` | Counts, native identities, collections, textures. |
| `list_projects` | none | Every open project; generated ones show key, target, pose, save path. |
| `set_pose` | `key`, `pose?` | Named static pose or rest (always from rest). Ends clip evaluation of an animated project. |
| `evaluate` | `key`, `times[]`, `events?{from,to}` | Nonmutating exact-time samples (placement, root and anchor positions with unit quaternions in physical composition space, clip clocks, IK and constraint outcomes), optional event occurrences (closed interval; metadata only). |
| `set_time` | `key`, `time` | Moves the editor model to an exact time and stops interactive playback; a failed evaluation restores the previous time. |
| `save` | `key`, `path`, `overwrite?` | Native `.bbmodel`; the server creates the parent directory; replacing needs `overwrite`. Relative paths resolve against the server's working directory. |
| `open` | `path` | Opens a `.bbmodel` as an ordinary project (not owned, never source). |
| `release` | `key` | Closes only the generated project of that key. |
| `produce` | `key`, `profile`, `outputDir` | Production of the sprite package for the key's target (see *Sprite production*). Returns a compact result: manifest path, counts, channels, timing. |
| `preview` | `key`, `mode?`, `profile?`, `views?`, `orientations?`, `time?`, `times?`, `pixelsPerUnit?`, `padding?`, `sheet?`, `sheetScale?`, `includeViews?`, `outputDir?`, `outputPrefix?`, `overwrite?` | See below. |

A source selection is `workspace` (directory), `sources?` (`"file.ts"` or `"file.ts#export"`), and for physical models `model` (library id or `file.ts#export`), `library?` (default `<workspace>/library`), `parameters?`, `variant?`, `name?`, `pixelsPerUnit?`. Selected files must lie inside the workspace, also after following links. Declarations from `sources` are named `workspace/<path>#<key>`. The removed textual inputs (`snapshot`, `entries`, `workspace {root, files}`) fail with `source.textual-removed`.

Example: validate, realize and orientation preview.

```jsonc
validate  {"workspace": "C:/work/my game", "sources": ["char.ts", "profiles.ts"]}
realize   {"workspace": "C:/work/my game", "sources": ["char.ts", "profiles.ts"], "target": {"kind": "asset", "id": "workspace/char.ts#hero"}}
preview   {"key": "asset:workspace/char.ts#hero", "mode": "orientation", "sheet": true, "sheetScale": 2}
```

### Resources

`asset-bench://reference/index` and `asset-bench://reference/<topic>` serve the same text as `get_reference` (`text/markdown`, embedded in the server, version-matched, with sha256 provenance in `status`/the index).

## Preview semantics

`preview.context-lost` means the graphics context was lost during rendering: the request fails without returning invalid pixels, and the next request creates a fresh renderer. No automatic retry.

The preview renders the **evaluated native Blockbench geometry** of the project the key owns, offscreen, in the editor's own WebGL context: a private renderer and render target, a clean scene built from the cuboid meshes (no grid, gizmos, outlines or selection), nearest-neighbor RGBA8 without antialiasing, binary alpha and straight color (uncovered pixels are fully transparent black). The visible viewport, its camera, selection and the other open projects are not used, and are restored (the project is selected only for the duration of the render; a posed project that needs a rest render is re-laid out at rest and put back, also on failure).

- **Camera.** Orthographic with the production contract's basis: forward axis `+Z`, anatomical left `+X`, azimuth `a` and elevation `e` give camera direction `C=(sin a cos e, sin e, cos a cos e)`, right `R=(cos a, 0, -sin a)`, up `U=C×R`; exact poles at ±90°. Scale is `pixelsPerUnit` physical-unit pixels. The image of a view is the **integer crop** of the projected extent on the origin-relative pixel lattice (floor of the minimum, ceil of the maximum, `padding` added), so every view shares origin and scale and `offset` (top-left relative to the projected origin) registers any two views of the same asset exactly.
- **Profile mode** (default): the production declaration's views (all, or a `views` subset that keeps declaration order and never changes angle or scale), its named whole-target orientations (all or an `orientations` name subset in declaration order), `pixelsPerUnit`, elevation, ambient and any number of directional lights in `world`, `camera` or `asset` space (asset space follows each instance's evaluated root orientation). Projection is orthographic, the only projection the domain defines. Flat (ambient 1, no lights) outputs the authored sRGB exactly; lit mode computes `linear = srgb→linear(base) × (ambient + Σ I·max(0, n·L))` per flat face, clamps and converts back. The shader is specialized to the profile's light count; there is no fixed quota, only the graphics driver's real uniform capacity, reported as `preview.too-many-lights` with the actual limit if it is ever exceeded. A profile that asks for `depth` still returns color only and says so (`preview.color-only`).
- **Orientation mode:** front, left, back, right at azimuth 0/90/180/270, elevation 0, flat color, default 64 px/unit (override with `pixelsPerUnit`), independent of any profile; assets only (`preview.orientation-requires-asset` for compositions). A contact sheet is the default and uses one common cell (the union of the four crops, so registration is common), integer nearest-neighbor `sheetScale`, an opaque dark background and built-in 5×7 labels such as `FRONT 0`.
- **Motion.** `time` / `times` (profile mode, animated projects only) evaluate each exact time with the authoritative evaluator and render it; the editor's own time is put back afterwards (`preview.restore-failed` if that cannot be done). The sheet is time-major: one row per time, one column per selected view, labels `T=<time> <view> <azimuth>`; view entries carry `timeIndex`/`time`, all share one lattice (no per-frame fitting). With `outputDir` files are `time-<timeIndex>-view-<index>-<name>.png` and `sheet.png`. A static realization (`staticInspection`, rest, pose) rejects times and carries `preview.motion-unevaluated` when it hides clips or constraints.
- **Result.** The `content` list holds text first, then real `image/png` blocks: the contact sheet (when requested/default for several views) followed by each view (omit with `includeViews: false`). `structuredContent.preview` has per-view `name`, `azimuth`, `elevation`, `pixelsPerUnit`, `width`, `height`, `offset`, `rest`, lighting and an `image` index into the image blocks; PNG bytes are never duplicated into metadata. With `outputDir` the same PNGs are written (`sheet.png`, `view-<index>-<name>.png`, optional prefix). Without `overwrite: true` files are created exclusively (`wx`): an existing destination, including one another client created a moment earlier, is reported as `preview.output-exists` and left untouched, other write errors as `preview.output-failed`; the result names any files this call had already created (there is no rollback and nothing of another caller is ever deleted). A request that would return no image at all (`includeViews: false` without a sheet) is refused with `preview.no-output`.
- **Failures** keep native state: `preview.no-geometry`, `preview.too-large` (wider or taller than the renderer's real maximum texture size), `preview.response-too-large`, `preview.unknown-view`, `preview.output-exists`, plus the lifecycle codes of the operations. Preview is deterministic: the same project state yields byte-identical PNGs.

Representative artifacts (generated by the `preview` group and copied here): [`seed` orientation sheet](images/m0004/seed-orientation-sheet.png), [world-lit sheet](images/m0004/seed-world-lit-sheet.png), [articulated worker orientation sheet](images/m0004/example-worker-orientation-sheet.png), [static reach composition in the eight-view `game` profile](images/m0004/example-green-reach-game-sheet.png).

## Motion evaluation

- **Time.** Continuous seconds. A composition accepts 0..duration; a standalone asset+clip accepts any finite time ≥ 0 (a loop wraps, a non-loop holds). Every time comparison is exact: there is no snapping, grid or epsilon (the 1e-9 s snap of Step 2 and the operand-scaled window of A2 are both gone). Authored boundaries (clip end, keys, loop seams, event times) are *reconstructed in scene time* as `start + k·D + x` — the same expression everywhere — and the requested time is compared with that representable value, and a loop iteration is the one whose reconstructed interval `[seam(k), seam(k+1))` contains the requested time (so for a 0.1 s loop started at 0.3 s, 0.9 s is iteration 5 because the sixth seam reconstructs to 0.9000000000000001; the end of an iteration and the start of the next share that one timestamp, for clocks and events alike), so `0.2 + 3·0.1` is the third seam of a 0.1 s loop started at 0.2 s, while one ulp below it is the end of the previous iteration; a nonloop clip of 1e-9 s requested exactly at its start 1e6 s is at local time 0 (not holding), a loop at 1e15 s with a 1 s period is iteration 1e15 at phase 0, and an event at 0.5 s is not in the zero-width interval one ulp below it. Unavoidable: boundaries closer together than the spacing of doubles at the scene time reconstruct to the same value and cannot be told apart. A loop whose phase cannot be resolved (index above 2^50 or a nonfinite quotient) fails with `motion.time-unresolvable` instead of returning an invalid value. There is no frame quantization. Every evaluation starts from the definitions and the frozen initial placement, never from a previous sample, so order, repeats and cold seeks give identical results.
- **Native work.** Blockbench evaluates FK, the group transforms and native positional IK (FABRIK), with optional terminal orientation correction, for every time through a temporary helper animation that is removed again; no native timeline is baked. IK targets in `asset`, `local` and `composition` space are converted from the native evaluated holder/instance frames. The IK tolerance is 1e-3 physical units; `status: unsatisfied` with the shortfall, expected and achieved positions is reported, never hidden. Oriented outcomes additionally report the terminal anchor, target/end unit quaternions, pivotError in meters and orientationError in radians (angular tolerance 0.01 rad). See [motion API](API.md#motion).
- **Constraints.** `follow` targets the anchor's current evaluated position during the closed interval (or its full frame with oriented follow and optional mating offset); `plant` holds the chain end where it was at the interval start with the plant itself excluded (prerequisite chains and other plants are solved at that start time, recursively); a genuine temporal cycle is `composition.plant-cycle`. Two chains writing one bone are `motion.ambiguous-write`, a dependency cycle `motion.dependency-cycle`. Initial alignment comes from the time-0 baseline and is frozen, not a persistent joint.
- **Playback (editor).** Menu actions and the *Sprite Bench playback* panel play, pause and seek one project at a time (`AiSpriteAssetBench.playback.*`): a monotonic clock, one coalesced tick at a time through the operation lane, guarded by playback generation and project identity. The panel targets the *currently selected* owned animated project only: it shows that project's actual time and duration and state immediately after realization, refreshes on selection, replacement, close, seek and unload (native Blockbench project events plus the operation/playback change signals, unsubscribed on unload), never starts or selects another project, is disabled on an unrelated or static tab, and reports a failed seek/play in the panel. Switching to another project pauses playback; release, replacement, close and unload cancel it.
- **Failures** (`phase: "motion"`): `motion.time-invalid`, `motion.not-animated`, `motion.bad-request`, `motion.time-unresolvable`, `motion.events-unresolvable`, `motion.events-too-many` (the estimated serialized occurrences alone exceed one response), `motion.response-too-large` / `preview.response-too-large` (the response would not fit one bridge frame; the refusal names the count that fits), `preview.state-unreliable`, `motion.evaluation-failed`, `motion.restore-failed`, `motion.ambiguous-write`, `motion.dependency-cycle`, `composition.plant-cycle`. There are no arbitrary request-count caps (the earlier 256 evaluate times, 64 preview times and 10,000 event iterations were removed); only representability bounds a request, identically for MCP and direct calls (see *Limits and waiting*). The frame bound is enforced *while the response accumulates*: the serialized length of each sample, event batch, per-view image and the contact sheet is added to a running total against the editor's longest string minus a 1 Mi-character envelope allowance, the serialized result is verified once more at the end, and the first contribution that passes the limit refuses the request (`motion.response-too-large` / `preview.response-too-large`, with the count that fits) after the previous state is restored. Event occurrences are estimated from the UTF-8 size of the JSON form of their names and payloads (escaping counted) before they are allocated. Each rendered image (a view or the contact sheet) is one raw RGBA buffer, checked from its dimensions before it is allocated; there is no total over a request. Unneeded evaluation plans are not retained across samples. Event enumeration only visits the requested interval (never the preceding history) and a clip without events never iterates. A failed evaluation or capture puts the previous time, pose and selection back; `set_pose` from an animated to a static state restores the former animated state on failure. If the restoration itself fails both errors are reported (`motion.restore-failed`), the project's motion state is marked `valid: false` with `invalid` text and no time, stale geometry is never presented as valid (`preview.state-unreliable`), playback stops, and an explicit `set_time` / evaluate-and-restore or regeneration recovers it. A plant's `held` metadata appears only while the plant is active and never depends on cache or history. Playback status honors the same marker: while the state is unreliable `status()` has `valid: false`, `invalid` (the reason, also given as `reason`) and no `time`; the internally recorded time is used only as the recovery start of an explicit play, and a successful seek makes the status valid again.
- **Reusable boundary.** The evaluated sample (`evaluate`) is the stable data a later production step consumes: per instance placement, root bone and named anchors (position + unit quaternion, physical units, composition space), clip clock and event occurrences. The retained [temporal contact sheet](images/m0005/temporal-contact-sheet.png) shows the example `green_reach` composition at five times in two views.

## Sprite production

`produce {key, profile, outputDir}` samples the generated project's target with the existing native evaluator and the offscreen renderer, then writes a package into `outputDir`:

```
outputDir/
  manifest.json                 schemaVersion 2, written last
  color/FFFF-OOOO-DDDD-LLLL.png      one transparent sRGB PNG per frame F, orientation O, direction D, layer L (cropped)
  depth/FFFF-OOOO-DDDD-LLLL.png      only when the profile channels include depth
```

- **Sampling.** Frame i is at i/fps while < duration. A loop omits the endpoint; a nonloop clip or composition adds a terminal frame at exactly the duration with duration 0; a static target is one untimed frame. Standalone-clip events are those of one cycle; composition events are all occurrences in [0, duration].
- **Partitions.** Each model layer/sublayer (`<instance>/<layer>[/<sublayer>]`) is rendered on its own with intra-partition occlusion. `manifest.layers` gives priority; the engine composites by priority and depth. Physical-model partitions appear as layers (qualified names are encoded, e.g. `shelf/contents` as `p_5_shelf_8_contents`).
- **Depth decoding.** Pixel (R,G,B,A): all zero is uncovered; otherwise q = R*256+G and d = min + q/65535*(max-min) with min/max from `manifest.profile.depthMin/depthMax` (camera-axis units, shared across all sprites). Nearest visible surface wins. The range is checked on the physical depth BEFORE quantization (4.00001 in [-4, 4] is rejected although it would round to 65535) for the nearest visible surface only; a few single-precision ulps of slack (2^-21 times the largest magnitude of the range ends and the partition's coordinates, never more than a fraction of the range) are accepted as the nearest end sample. A range single precision cannot resolve (narrower than 8 such tolerances, e.g. [1, 1.00000001], whose endpoints coincide as 32-bit floats) fails with `production.depth-unrepresentable`, naming the narrowest usable width: widen depthRange. Out of range fails the call instead of clamping.
- **Registration.** Sprite `offset` is the top-left pixel relative to the projected world origin; anchors and roots carry `projected` pixel positions per direction.
- **Permission.** The plugin may write only below a folder the user allowed through *File > Allow sprite production output folder...* (stored by Blockbench in `plugin_permissions.json`). Without it the call fails with `production.permission-denied`, naming that action; the bridge and MCP never show dialogs. Tests seed the permission only in their disposable profile.
- **Output safety.** The destination must not exist. The call creates the folder, writes images with exclusive-create, publishes `manifest.json` last and on any failure removes only what it created (leftovers are listed in `failure.incompleteOutput`). Production restores the previous project time, selection and playback.
- **Resources.** One frame/direction/partition is rendered, encoded and written at a time. Each sprite buffer is checked from its dimensions before it is allocated. The manifest is one JSON document, so its actual serialized size (identifiers and escaped event payloads included, running total) must fit one string; it is checked before the first image for the fixed parts and after every frame, and event enumeration receives the same byte limit. A file this call created but only partially wrote is removed with the rest, or listed in `failure.incompleteOutput`. A failed selection before evaluation leaves an existing unreliable-state marker untouched; only a successful native restoration clears it.

## Limits and waiting

There are no product quotas on model size, nesting, declarations, appearance, rows, directions, events or output. A request fails only where something cannot exist or cannot be carried, with a diagnostic naming it:

| Limit | Value | Where it comes from |
|---|---|---|
| A request the editor receives, its reply, a package manifest, one appearance layer's cells (base64) | 2^29 - 24 = 536,870,888 UTF-16 code units (not bytes) | V8 `String::kMaxLength` in the editor; checked against Blockbench 5.2.4 by the `lifecycle` group |
| One bridge frame | 2^32 - 1 bytes of UTF-8 | The 4-byte length prefix |
| A frame before authentication | 64 KiB | Only `hello` is accepted then; stops a process without the token from making the editor buffer gigabytes |
| Voxel volume, one raw image | 2^32 bytes (4 per cell or pixel) | Bun `node:buffer` `constants.MAX_LENGTH`, where sources are evaluated |
| View or patch width and height | The renderer's maximum texture size | Graphics hardware |
| Lights in a profile | The driver's fragment uniform capacity | Graphics hardware |
| Loop iteration index | 2^50 | Scene time is a double |
| Nesting depth of components | The runtime's call stack (`model.too-deep`) | Runtime |

Bun, which runs the CLI and this server, holds longer strings than the editor, so the server checks a request against the editor's limit before sending it. The editor can refuse a buffer well below 2^32 bytes, and memory can run out below any of these; that fails the request like any other error and keeps the previous project.

Neither source evaluation nor bridge requests have a deadline of their own; `status` still gives up after 15 s, and the bridge client accepts an explicit `requestTimeoutMs` from callers that want one. MCP hosts usually apply their own request timeout; raise it in the host if a large `produce` needs longer.

### Cancellation and shutdown

- Cancelling an MCP request during source evaluation kills the evaluation process. Nothing has reached the editor.
- Cancelling while the server waits for the editor **ends the wait only**. A request that was already sent keeps running in the editor and can still change projects or write a production package; later requests queue behind it. Check `list_projects` or the output folder before repeating a mutating operation. A cancelled `preview` writes no `outputDir` files.
- A lost bridge connection ends every wait on it.
- When the host closes the server (stdin ends, or SIGINT/SIGTERM), running evaluations are killed and have exited before the server does. A server terminated outright runs no code; on Windows Bun still ends its child processes.
- A client of the bridge waits for the `hello` reply before sending anything else.

## Limitations (delivered scope)

Production writes only individual PNGs and the manifest; no atlas, GIF/animated image or engine-specific format, and no export-time regrouping. Production on a static-inspection moving composition is refused. A visible Blockbench window is expected; hidden or minimized operation is untested. One editor instance per bridge port; several MCP clients may connect to it (operations are serialized by the plugin). Tested only on Windows 11, Blockbench 5.2.4, Bun 1.4.5, `@modelcontextprotocol/server` 2.5.0. The bridge protocol (version 6: declaration bundle, local appearance wire 3 and orientation sampling) is private to the matching plugin/server pair: the `hello` handshake exposes both versions, and `status` reports the server/plugin identity (version plus build commit) with a `compatibility` verdict: `matched` (same version and the same clean commit), `unverified` or `mismatch` (different version or different clean commits: replace both from one build). Dirty, development and unknown/missing build identities are always `unverified`, even when the strings are equal, because they cannot prove the same sources (two different uncommitted states share one `+dirty` label); build both from one clean commit for a verified match. `unverified` is diagnostic only and blocks nothing. A different bridge protocol number is refused by the handshake itself (`bridge.protocol-mismatch`). Reference text is only as version-matched as that verdict says.

## Technical findings

- Plugin code can use Node's `net` only through the plugin-scoped `requireNativeModule`; the permission is stored per plugin id in `<profile>/plugin_permissions.json` and read once at editor start. Tests pre-seed it only in their disposable profile; without it the bridge reports `bridge.permission-denied` immediately and without a prompt (verified).
- Bridge lifecycle: the plugin tracks a listener from the moment it is created (overlapping starts are refused, `stop`/unload during a pending listen cancels it, a late listen callback never publishes a stopped bridge, a busy port leaves a recoverable state); the client ignores late events of obsolete sockets, so a reconnected connection is never torn down by its predecessor.
- Unselected projects have no mesh geometry, so previews select the owned project and restore the selection; the editor's orbit controls also perturb cameras at ~1e-14, so camera restoration is verified with a 1e-9 tolerance.
- Blockbench 5.2.4 bundles THREE r129 (no color management): the preview shader performs the sRGB/linear conversions explicitly and independent of the editor's settings.
- SDK: the stable v2 packages `@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.5.0 (with `zod` 4) are used; the v1 `@modelcontextprotocol/sdk` is not. Input and output are zod schemas; results are unions of success and structured failure.

## Validation commands

```powershell
bun test tests/unit/preview tests/unit/bridge-protocol.test.ts tests/unit/bridge-version.test.ts tests/unit/mcp.test.ts   # pure math, framing, identity, reference
bun test tests/integration/infrastructure/mcp-client.test.ts tests/integration/infrastructure/mcp-output.test.ts   # real TCP client lifecycle and output files (infrastructure category)
bun run test:integration:blockbench production preview                                   # production package (depth/partitions/registration/MCP route) and previews in one editor launch
bun run test:integration:blockbench mcp                                                  # real SDK client + server + bridge + installation layout
bun run check:static                                                                     # build, typecheck, lint, unit tests
```

## Direct (non-MCP) authoring

The same editor bridge serves the repository command `bun run asset` (see [Physical authoring guide](PHYSICAL-AUTHORING.md)): start the bridge (steps 1-3 above) and set `AI_SPRITE_BRIDGE_PORT` / `AI_SPRITE_BRIDGE_TOKEN` in the shell. Realize requests may carry an optional `authoring` extension (localized appearance layers and face bindings, version 2); the appearance is drawn by preview and production only, never written into the native project. Placement shortfalls are reported as `sourceWarnings` with structured `details`, and `requireAll` failures carry the same `details` in the diagnostics. In A4 the explanation includes observed rejection categories, `item_overlaps` (rejection events), one representative `blocker`, and `failed_items` for seeded searches; see the [placement explanation fields](PHYSICAL-AUTHORING.md#placement-explanations).
