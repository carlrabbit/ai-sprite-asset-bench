# Agent authoring guide (MCP)

Concise guidance served by the MCP server (`get_reference` topic `guide`, resource `asset-bench://reference/guide`). The API is described by the `api` topic; this page is the working loop and the tool conventions.

Use the repository's [task prompts](prompts/README.md) for production responsibilities; the `modeling` and `review` reference topics contain the common authoring methodology. Use MCP only when the production task permits it.

## The loop

1. **Retrieve knowledge.** `get_reference` (no topic) lists topics. Read `api` or one area slice (`geometry`, `rigging`, `appearance`, `motion`, `composition`, `production`), `models` for physical models and the library, `modeling` and `review` for working habits, and the complete `example`.
2. **Write ordinary files.** Create TypeScript modules with your usual filesystem tools. There is no source-writing tool: files are yours. Selected modules are trusted code that Bun executes.
3. **Validate.** `validate` with `workspace` (a directory) and `sources` (`"file.ts"` or `"file.ts#export"`), or with `model` for a physical model. It compiles with the same compiler `realize` uses and changes nothing in the editor. Diagnostics name the declaration and member.
4. **Realize.** `realize` a selected asset (optionally a named `pose`) or a composition. The result `key` names the generated Blockbench project; pass `replace: true` to regenerate a target that already owns a project.
5. **Look.** `preview` the key: `mode: "orientation"` for the standard front/left/back/right rest-pose sheet, or `profile: "<production>"` for the views of a production profile. Images come back as real PNG content plus metadata.
6. **Animate.** Realize an asset with `target.animation` (and optional `target.time`) or a composition; `evaluate {key, times[], events?}` returns exact scene samples (nonmutating), `set_time {key, time}` moves the editor playhead and `preview` with `time`/`times` renders a temporal contact sheet (one row per time, one column per view; images are named `time-<n>-view-<i>-<name>.png`). `set_pose` on an animated asset ends clip inspection.
7. **Refine.** Edit the sources, `validate`, `realize` with `replace`, `preview`. Optionally `save` a `.bbmodel` for inspection.

## Selecting sources

- `workspace` is a directory. Only files inside it (also after following links) are loaded from your selection; relative refs resolve against it. Modules may import their neighbors with ordinary relative imports.
- `sources` lists modules of definitions. `file.ts` selects every definition it exports, `file.ts#name` one export.
- `model` selects a physical model: a library id (`model.block`) or `file.ts#export`. With `model`, `sources` add source-owned declarations such as production profiles. `library` defaults to `<workspace>/library`; `parameters`, `variant`, `name` and `pixelsPerUnit` configure the model.
- Targets and profiles are referenced by qualified id (`workspace/preview.ts#shape`) or by a name that is unique in the compiled sources. An ambiguous name returns the qualified candidates. The id names the module that *defines* a definition: importing or re-exporting it does not move it, and two modules may use the same key.
- `.bbmodel` files are derived artifacts, never source. Textual `.voxel`/`snapshot`/`entries` inputs are rejected.

## Conventions that decide how things look

- Right-handed, Y up, **+Z is forward** (the front of an asset faces +Z); the anatomical left of a humanoid is **+X**. Fit the model to this orientation instead of compensating with a camera.
- Lengths are physical units (meters); `cellCm` sets the voxel size. One physical unit is 16 Blockbench units in the editor.
- A **rig contract** declares bones/anchors/IK chains; a **rig** gives them concrete transforms; an **appearance** attaches geometry parts to a rig's bones in prioritized layers; an **asset** selects an appearance; **poses** are static offsets from rest; a **composition** places asset instances in a common scene.
- Rotation is degrees, X then Y then Z about fixed axes. Poses add offsets to rest.

## Preview semantics

- Cameras are orthographic, defined only by a **production profile** (or the standard orientation mode): elevation, named target orientations (identity default), view azimuths (0 = front/+Z, 90 = left/+X, 180 = back, 270 = right), `pixelsPerUnit`, lighting. Author another profile for another angle, scale or lighting; there is no camera override.
- All views of one preview share one origin (the asset or composition origin), one scale and one pixel lattice. `offset` is the integer top-left of the image relative to the projected origin; images are cropped to the occupied pixels (plus `padding`), never re-centered.
- Output is a transparent PNG (binary alpha, straight color). Flat profiles (ambient 1, no lights) return the authored sRGB colors exactly. Lit profiles use ambient plus Lambert directional lights (`world`, `asset` or `camera` space); see `production`.
- `profile` previews render the project's **current** state: the realized pose, or a composition's instance poses. `orientation` previews always render the **rest** pose of an asset and put a posed project back afterwards.
- A profile that asks for color and depth still yields a **combined color preview only**; the result says so. Preview is for inspection; use `produce` for production output.
- Surface appearance of physical models (patterns, wear, text) is drawn by preview and production only; the editor viewport and saved `.bbmodel` files show base materials.
- **Production.** `produce {key, profile, outputDir}` renders each authored layer/sublayer partition separately for every profile orientation, direction and sampled frame (individual transparent color PNGs, plus matching 16-bit depth PNGs when the profile lists `depth`) and writes `manifest.json` last into a **new** folder `outputDir` (an existing path is refused; nothing is overwritten). The folder must be inside a directory the user allowed once with the editor action *File > Allow sprite production output folder...*; otherwise the call fails with `production.permission-denied`. Partitions and their priorities come only from the model; production never regroups. Atlases are the engine's job.
- Contact sheets (`sheet`) are labeled inspection images. `sheetScale` enlarges them by an integer (nearest neighbor); each view's own `pixelsPerUnit` is unchanged.

## Limits

Animations are evaluated at exact times, not through an authoritative playback timeline. Registered APNG color previews are available for inspection; `produce` writes individual frames and a manifest, not an atlas. IK supports positional and optional full-transform targets; unreachable targets, unsatisfied alignment and unsatisfied follow/plant constraints come back as warnings (with the time and the shortfall), not failures. A composition with clips or constraints is evaluated at time 0 by default; `staticInspection: true` restores the structure-only realization (rest/instance poses, no clips or constraints). Standalone clip times are any finite time ≥ 0 (a loop wraps, a non-loop holds its last pose); composition times are 0..duration. Event occurrences are reported as metadata only and are never executed.

## Tool conventions

- Domain outcomes are returned as results: `ok: false` with `failure { phase, code, message, diagnostics? }` and the MCP result flagged `isError`. Bridge/editor problems use phases `bridge` and codes `bridge.*` (editor absent, wrong token, timeout). Malformed tool input is a protocol error.
- Mutating tools never close or change anything you did not realize: `release` closes only generated projects; `save` needs `overwrite: true` to replace a file; `open` loads an existing `.bbmodel` for inspection only.

## Articulated production and numerical inspection

Select physicalAsset exports or compositions with physical instances; qualified ids disambiguate equal local keys. Use evaluate with inspect.joints and selected times/instances for actual native joint/anchor transforms and IK residuals. Use preview.animate for registered per-view APNG inspection (image/png); see [API](API.md) and [direct guide](PHYSICAL-AUTHORING.md#articulated-source-production). Prefer numerical feedback during motion authoring, reserving compact previews for final qualitative review. Source selection initializes the loader automatically.

### Reusing existing assets for motion

See [coordinated gondola/bottle motion](../productions/m0018/incident.ts) for independent root-only rigs, pivot-compensated transforms, shelf-relative motion followed by independent flight, and synchronized composition. See [cyclic running](../productions/m0018/run.ts) for reuse of the unchanged M0017 worker and exact rig contract, phase-based IK targets, procedural foot pitch and FK upper-body motion. Both use existing APIs and registered sprite production. The in-place run has nominal travel speed 2.0468 m/s. See [review evidence](research/references/M0018-animation-review/).

For motion design, mechanism selection, retargeting and a technique-oriented reference index, see [Animation authoring](ANIMATION.md).
