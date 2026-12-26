# Agent authoring guide (CLI)

Concise guidance served by `bun run asset -- reference guide`. Use `reference api` for the API and `help <command>` for command options.

Use the repository's [task prompts](prompts/README.md) for production responsibilities; the `modeling` and `review` reference topics contain the common authoring methodology.

## The loop

Retrieve reference topics with `bun run asset -- reference`; author trusted TypeScript files; resolve and inspect the source; preview or evaluate when useful; produce the selected package. Each native invocation owns its editor. Refine sources rather than derived native projects.

```powershell
bun run asset -- help produce
bun run asset -- reference animation --format markdown
bun run asset -- produce --use model.window.frame --param width_cm=240 --out .tmp/window
bun run asset -- preview --use model.container.drink_can --mode profile --out .tmp/can.png
bun run asset -- evaluate --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --times 0,0.5,0 --joints all
bun run asset -- preview --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --profile motion_review --animate --views side --out .tmp/walk.apng
bun run asset -- batch --file .tmp/jobs.json
```

## Selecting sources

Use `--use` for a library ID, `--spec file.ts#export` for a model, or `--source file.ts` with `--asset` or `--composition` for articulated sources. `--workspace` bounds selected sources; `--library` selects the library root. `--param`, `--variant`, `--name` and `--profile-source` configure selection. Qualified IDs disambiguate equal local keys. Native `.bbmodel` is derived, never source.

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
- **Production.** `produce <selection> --profile <id> --out <new directory>` writes every authored partition for each orientation, view and frame, with color and optional depth/identity PNGs, spatial outputs and manifest last. Existing destinations are refused; the parent must exist. Atlases belong to the engine.
- Contact sheets (`sheet`) are labeled inspection images. `sheetScale` enlarges them by an integer (nearest neighbor); each view's own `pixelsPerUnit` is unchanged.

## Limits

Animations are evaluated at exact times, not through an authoritative playback timeline. Registered APNG color previews are available for inspection; `produce` writes individual frames and a manifest, not an atlas. IK supports positional and optional full-transform targets; unreachable targets, unsatisfied alignment and unsatisfied follow/plant constraints come back as warnings (with the time and the shortfall), not failures. A composition with clips or constraints is evaluated at time 0 by default; `staticInspection: true` restores the structure-only realization (rest/instance poses, no clips or constraints). Standalone clip times are any finite time ≥ 0 (a loop wraps, a non-loop holds its last pose); composition times are 0..duration. Event occurrences are reported as metadata only and are never executed.

## Tool conventions

Native commands build the matching plugin in an invocation-owned disposable Blockbench profile, use verified loopback CDP for small control messages and local files for declarations, results and preview bytes, then verify shutdown. No MCP, custom TCP, tokens or external editor sessions. The CLI grants only its staging directory and selected existing production parents. Production writes packages directly; preview and evaluate publish from staged results. No retry after uncertain dispatch; earlier confirmed batch packages remain.

Exit 0 = success, 1 = failure, 2 = usage. Structured diagnostics identify failed operations. Preview supports explicit `--overwrite`; evaluate and produce require new destinations. Batch is ordered, at most one lazily started host, fail-fast, with `done`, `failed`, `not_started` outcomes.

## Articulated production and numerical inspection

Select physicalAsset exports or compositions with physical instances; qualified ids disambiguate equal local keys. Use `evaluate --joints all --times ...` and optional `--instances` for actual native joint/anchor transforms and IK residuals. Use `preview --animate` for registered per-view APNG inspection; see [API](API.md) and [direct guide](PHYSICAL-AUTHORING.md#articulated-source-production). Prefer numerical feedback during motion authoring, reserving compact previews for final qualitative review. Source selection initializes the loader automatically.

### Reusing existing assets for motion

See [coordinated gondola/bottle motion](../productions/m0018/incident.ts) for independent root-only rigs, pivot-compensated transforms, shelf-relative motion followed by independent flight, and synchronized composition. See [cyclic running](../productions/m0018/run.ts) for reuse of the unchanged M0017 worker and exact rig contract, phase-based IK targets, procedural foot pitch and FK upper-body motion. Both use existing APIs and registered sprite production. The in-place run has nominal travel speed 2.0468 m/s. See [review evidence](research/references/M0018-animation-review/).

For motion design, mechanism selection, retargeting and a technique-oriented reference index, see [Animation authoring](ANIMATION.md).

## Visual effects

Use `reference particles` and [particle authoring](PARTICLES.md). Select one source module with --particle or --effect; resolve/inspect are host-free, preview/evaluate/produce own the host. Batch may mix physical and particle production. Use produce --effect ... --animate to publish complete baked RGBA sequences; optional --from/--to/--fps/--loop follow preview timing. Without --animate, individual particle resources and logical effect data are published. See [baked production](PARTICLES.md#baked-effect-production-m0027) for registration and contextual occlusion limits.

## Spatial output
Use source-owned profiles with `spatial.maps` and optional `spatial.times`; see [API](API.md#spatial-production-m0024). Static spatial-only production without native evaluation is host-free; preview rejects spatial-only profiles. Batch can mix host-free and native jobs. Results include identityFiles, mapFiles, spatialSamples, components and nativeHost. Map selection and size failures report production.map-selection and production.map-too-large. No engine-specific movement or vision rules are inferred.

For modular surfaces, use explicit shared sampling offsets as described in [continuous detailing](PHYSICAL-AUTHORING.md#continuous-detailing). Canonical-origin sprite translation is not guaranteed raster-equivalent to placed production; see [M0025 research](research/2026-12-23-modular-continuity.md).

## Consumer appearance authoring

Use `physicalAsset({ compatibility: [...] })` to declare interchangeable appearance sets, and animation `sync` entries to declare actor/object roles, shared timing and standalone placement. These are author assertions; inspect actual coordinated motion. Use `material("fabric", "#FFFFFF", { recolorable: true })` for independently tintable materials, including voxel geometry. Keep detail neutral; separate colored decoration into ordinary materials. Production automatically emits material identity rasters for relevant color partitions. Consumers resolve IDs through the dictionary and tint in linear color space. `--profile-source file.ts#export` adds profiles only, not geometry; every selected reference must provide a profile. See [TypeScript authoring](specs/typescript-authoring.md) and [sprite production](specs/sprite-production.md) for the full contracts.
