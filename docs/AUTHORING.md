# Agent authoring guide (MCP)

Concise guidance served by the MCP server (`get_reference` topic `guide`, resource `asset-bench://reference/guide`). The language itself is defined by the grammar and semantics topics; this page is the working loop and the tool conventions.

## The loop

1. **Retrieve knowledge.** `get_reference` (no topic) lists topics; read `grammar`/`semantics` slices as needed (`geometry`, `rigging`, `appearance`, `motion`, `composition`, `production`) and the complete `example`. You never need the whole grammar at once.
2. **Write ordinary files.** Create `.voxel` source files with your usual filesystem tools. There is no source-writing tool: files are yours.
3. **Validate.** `validate` with `workspace: { root, files }` and `entries` (or an in-memory `snapshot`). It compiles with the same compiler `realize` uses and changes nothing in the editor. Fix diagnostics (they carry document, line and column) and repeat.
4. **Realize.** `realize` a selected `asset` (optionally a named `pose`) or a `composition`. The result `key` names the generated Blockbench project; pass `replace: true` to regenerate a target that already owns a project.
5. **Look.** `preview` the key: `mode: "orientation"` for the standard front/left/back/right rest-pose sheet, or `profile: "<production>"` for the views of a production profile you authored. Images come back as real PNG content plus metadata.
6. **Animate.** Realize an asset with `target.animation` (and optional `target.time`) or a composition; `evaluate {key, times[], events?}` returns exact scene samples (nonmutating), `set_time {key, time}` moves the editor playhead and `preview` with `time`/`times` renders a temporal contact sheet (one row per time, one column per view; images are named `time-<n>-view-<i>-<name>.png`). `set_pose` on an animated asset ends clip inspection.
7. **Refine.** Edit the sources, `validate`, `realize` with `replace`, `preview`. Optionally `save` a `.bbmodel` for inspection.

## Source and import rules

- A workspace is the set of files you list. Names are the paths relative to `workspace.root`, with `/` separators (`library/shape.voxel`). Imports are explicit: `import "library/shape.voxel" as s`. Nothing is discovered; list every file the entries need (entries plus their imports, and a separate profile file if you use one).
- `entries` are the documents compiled together; put the document with your asset/composition **and** the one with the production profile in `entries` when the profile lives in a separate file.
- Targets and profiles are referenced by qualified id (`preview.voxel#shape`) or by a name that is unique in the compiled workspace. An ambiguous name returns the qualified candidates.
- `.bbmodel` files are derived artifacts, never source.

## Conventions that decide how things look

- Right-handed, Y up, **+Z is forward** (the front of an asset faces +Z); the anatomical left of a humanoid is **+X**. Fit the model to this orientation instead of compensating with a camera.
- Lengths are physical units; `density` is voxels per unit (it is not a scale). One physical unit is 16 Blockbench units in the editor.
- A **rig contract** declares bones/anchors/IK chains; a **rig** gives them concrete transforms; an **appearance** attaches geometry parts to a rig's bones in prioritized layers; an **asset** selects an appearance; **poses** are static offsets from rest; a **composition** places asset instances in a common scene (an `align` line places an instance by anchor).
- Rotation is degrees, X then Y then Z about fixed axes. Poses add offsets to rest.

## Preview semantics

- Cameras are orthographic, defined only by a **production profile** (or the standard orientation mode): elevation, view azimuths (0 = front/+Z, 90 = left/+X, 180 = back, 270 = right), `pixels_per_unit`, lighting. Author another profile for another angle, scale or lighting; there is no camera override.
- All views of one preview share one origin (the asset or composition origin), one scale and one pixel lattice. `offset` is the integer top-left of the image relative to the projected origin; images are cropped to the occupied pixels (plus `padding`), never re-centered.
- Output is a transparent PNG (binary alpha, straight color). Flat profiles (ambient 1, no lights) return the authored sRGB colors exactly. Lit profiles use ambient plus Lambert directional lights (`world`, `asset` or `camera` space); see `production`.
- `profile` previews render the project's **current** state: the realized pose, or a composition's instance poses. `orientation` previews always render the **rest** pose of an asset and put a posed project back afterwards.
- A profile that asks for color and depth still yields a **combined color preview only**; the result says so. Preview is for inspection; use `produce` for production output.
- **Production.** `produce {key, profile, outputDir}` renders each authored layer/sublayer partition separately for every profile direction and sampled frame (individual transparent color PNGs, plus matching 16-bit depth PNGs when the profile lists `depth`) and writes `manifest.json` last into a **new** folder `outputDir` (an existing path is refused; nothing is overwritten). The folder must be inside a directory the user allowed once with the editor action *File > Allow sprite production output folder...*; otherwise the call fails with `production.permission-denied`. Partitions and their priorities come only from the model; production never regroups. Atlases are the engine's job.
- Contact sheets (`sheet`) are labeled inspection images. `sheetScale` enlarges them by an integer (nearest neighbor); each view's own `pixelsPerUnit` is unchanged.

## Limits

Animations are evaluated at exact times, never played back by the tools: there is no GIF/animated image or atlas; `produce` writes individual frames and a manifest. IK is position-only; unreachable targets, unsatisfied alignment and unsatisfied follow/plant constraints come back as warnings (with the time and the shortfall), not failures. A composition with clips or constraints is evaluated at time 0 by default; `staticInspection: true` restores the structure-only realization (rest/instance poses, no clips or constraints). Standalone clip times are any finite time ≥ 0 (a loop wraps, a non-loop holds its last pose); composition times are 0..duration. Event occurrences are reported as metadata only and are never executed.

## Tool conventions

- Domain outcomes are returned as results: `ok: false` with `failure { phase, code, message, diagnostics? }` and the MCP result flagged `isError`. Bridge/editor problems use phases `bridge` and codes `bridge.*` (editor absent, wrong token, timeout). Malformed tool input is a protocol error.
- Mutating tools never close or change anything you did not realize: `release` closes only generated projects; `save` needs `overwrite: true` to replace a file; `open` loads an existing `.bbmodel` for inspection only.
