# Modeling guidance

Recommended habits for sources that stay readable, editable and reusable. None of this restricts ordinary TypeScript; it is what tends to keep an asset easy to change.

## Make the source look like the object

- State shapes with text maps (`slices`) when the outline matters. A reader should recognize the object from its map.
- Use `fill`, `remove`, `mirror` and `repeat` when the shape is regular. Do not generate a map with loops when one operation says it.
- Give every definition a logical `key` that names the thing (`can_body`, `shelf_board`), not how it is built. Keys appear in diagnostics, editor identities and manifests.
- Put names and sizes that others change at the top of the module.

## Model at the size you mean

- Choose the coarsest cell (100, 10 or 1 cm) that states the silhouette and the features you care about, and use real dimensions.
- Keep geometry independent of any output resolution. `pixelsPerUnit`, views and lighting belong to a production profile. Refine geometry because the object needs it, not because one profile is small.
- Parts may use different cell sizes. Mix them: coarse structure, fine face or handle.

## Keep shape and appearance apart

- Give geometry material `slot`s and assign materials where it is used. Variants then differ only in assignments or in which layers they include.
- Prefer surface `effects` (patterns, wear, text) to carving color into geometry: they change appearance without changing silhouette or depth.
- Distinct slots stay distinct even when two of them currently have the same color.

## Compose, do not copy

- One component, one model. Reuse it with `use`, `positionCm` and `orientation` (named `up`/`front` directions).
- Parameterize only what really varies, with a default and limits. A single schema is the whole contract of a model.
- Attach to named regions and anchors instead of repeating coordinates.
- Use placement operations for repeated contents (shelves of goods) and pass an explicit `seed`. On a support, leave `orientations` out to stand items upright facing the front; do not add rotations to undo a default.
- Name partitions for what they mean inside the model (`structure`, `contents`). The composing model decides what to merge with `partition` or `partitionMap`; do not choose names or priorities to avoid other models. A model declaring local groups also exposes its effective default (`main` when unnamed), so explicitly map or collapse it when the parent wants one of its own groups.
- When something does not fit, read the placement `explanation` before changing sizes: it distinguishes dimensional or lattice incompatibility from observed blockers and search exhaustion. Do not treat a failed heuristic search as proof that no arrangement fits.

## Keep an asset transferable

- Keep an asset and its local geometry, materials and profiles in one folder with relative imports. Copying the folder into another production should be enough.
- Depend only on the library ids you need; do not reach into another production.

## Rigs and motion

- +Z is the front, +Y is up and a humanoid's anatomical left is +X. Fit the geometry to that, not the camera to the geometry.
- Put bone positions at joints. Replacing a part's geometry must not move a joint.
- Author motion against the rig contract so other proportions can reuse it, then re-check reach on each rig.

## Worked assets to read

- [drink can](../library/model/drink_can/): a slice map for the outline ([geometry.ts](../library/model/drink_can/geometry.ts)), and a separate [model.ts](../library/model/drink_can/model.ts) that assigns colors, a printed label panel and a mark. Changing any of them leaves occupancy and depth alone.
- [window frame](../library/model/window_frame/model.ts): one schema with defaults and limits; the pieces and the named opening follow the configured size.
- [can display](../examples/shelf_display/display.ts): a support volume and two differently configured cans placed by `placement.supported_population`, without item coordinates.

```sh
bun run asset -- describe model.container.drink_can
bun run asset -- resolve --use model.window.frame --param width_cm=240
bun run asset -- resolve --spec examples/shelf_display/display.ts --detail
```
