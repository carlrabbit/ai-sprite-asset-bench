# TypeScript authoring API

Asset sources are ordinary TypeScript modules. Import from `ai-sprite-asset-bench/author` (and, for reusable library operations, `ai-sprite-asset-bench/author/operations`). This page lists what the API declares; observable behavior is defined by the [domain semantics](specs/dsl-semantics.md), the [authoring contract](specs/typescript-authoring.md) and the [sprite production contract](specs/sprite-production.md).

## Sources and evaluation

Bun evaluates the selected modules; the results become a validated, data-only declaration bundle. The editor only receives that bundle. Sources are **trusted code** that runs on your machine with your rights: the evaluation is not a sandbox, so select only files you trust.

- Use any ordinary TypeScript: constants, arithmetic, imports, functions, loops. Keep sources deterministic; use a `seed` parameter for randomness.
- A definition is an immutable value with a `key` (an identifier, unique within one selected source). References between definitions are the objects themselves, not strings.
- A declaration id is `<source>#<key>`, where the source is **the module that defines the definition**, not the one that imports, re-exports or selects it. Modules inside the workspace are `workspace/<relative path>`, library modules `library/<relative path>`, anything else `external/<relative path>`. So the same definition reached through several imports is one declaration, and equal keys in different modules do not collide; keys must be unique only within their defining module. A target or production profile is `workspace/scene.ts#hero`, or just `hero` when that name is unique.
- Selected definitions bring everything they reference. `export` what you want to target.
- Textual voxel documents, JSON models and generated DSL text are not accepted.

```ts
import { fill, geometry, material } from "ai-sprite-asset-bench/author";

export const paint = material("paint", "#AA2222");

export const post = geometry({
  key: "post",
  size: [1, 8, 1],
  cellCm: 10,
  operations: [fill(paint)],
});
```

### Source initialization and qualified physical assets

CLI selection registers the Bun source loader automatically. For standalone scripts/tests importing authored modules, use `bun --preload ai-sprite-asset-bench/author/register script.ts` (or configure preload in bunfig.toml) before any authored module is evaluated. Missing provenance during qualified bundling raises `source.missing-provenance`. For intentional runtime-generated declarations use `generatedDefinitions(() => ...)`; these belong to the declaring bundle. Do not use this to disguise missing module provenance. Object spread does not preserve provenance; JS modules and node_modules are not instrumented.

Physical assets have ids `authoring/<source>#<key>`; unique local keys remain selectable, but ambiguous keys require qualification. Programmatic assembly without a locator uses `authoring#<key>`. Old physical ids are not aliases.

## Materials and slots

- `material(key, "#RRGGBB")` declares a named sRGB material.
- A material input is a material, a `"#RRGGBB"` literal, `slot(name)`, or, inside library-backed physical models, a library reference such as `"material.oak"` or `"palette.shop:floor"`.
- `slot(name)` leaves the material open. The model that uses the geometry assigns it through `materials`, so one shape serves several appearances. An unassigned slot is an error.

## Geometry

`geometry({ key, size, cellCm, originCm?, palette?, operations })`. `size` is in cells; `cellCm` is `1`, `10` or `100`; `originCm` is an integer offset subtracted from all cells. Coordinates are integer cell indices and boxes (`{ from, to }`) are inclusive. The volume starts empty and operations apply in order; later writes win.

| Operation | Effect |
|---|---|
| `fill(material, box?)` | set cells (whole volume without a box) |
| `point(material, [x,y,z])` | set one cell |
| `remove(box?)` | empty cells |
| `replace(from, to, box?)` | recolor matching occupied cells |
| `include(geometry, at?)` | copy another geometry's occupied cells (same `cellCm`) |
| `repeat(box, offset, count)` | copy the box's cells `count` more times |
| `mirror(box, axis, at)` | copy reflected about the grid boundary `at` |
| `slices(axis, n \| [from, to], map)` | draw cross-sections from a text map |

A text map is the most legible way to state a shape. Each character is one cell, `.` is empty and every other character must be a `palette` symbol. Common indentation and surrounding blank lines are ignored.

```ts
import { geometry, material, slices } from "ai-sprite-asset-bench/author";

const BODY = `
  ..BBBBB..
  BBBBBBBBB
  ..BBBBB..
`;

export const slab = geometry({
  key: "slab",
  size: [9, 2, 3],
  cellCm: 1,
  palette: { B: material("body", "#B64938") },
  operations: [slices("y", [0, 1], BODY)],
});
```

Map orientation:

| Fixed axis | Columns | Rows |
|---|---|---|
| X | Z increasing | Y decreasing from the top |
| Y | X increasing | Z increasing |
| Z | X increasing | Y decreasing from the top |

## Physical models and configuration

A physical model composes geometry, box pieces, regions, children and surface effects in integer centimeters. Models are resolved by the authoring resolver (`bun run asset`), which generates one asset and a default production profile `<name>_production`.

```ts
import { fill, geometry, model, slot } from "ai-sprite-asset-bench/author";

const panel = geometry({
  key: "panel",
  size: [6, 8, 1],
  cellCm: 10,
  operations: [fill(slot("paint"))],
});

export const sign = model({
  key: "sign",
  materials: { paint: "#2040C0" },
  geometry: [{ key: "board", geometry: panel }],
});
```

`ModelSpec` members: `pieces` (axis-aligned boxes `{key, minCm?, sizeCm, material, cellCm?}`), `geometry` (voxel geometry, optionally with its own slot `materials`), `regions` (named boxes, planar regions, faces and frames; `support: true` marks a box whose local z = 0 face carries items), `envelope`, `children`, `effects`, `partitions`, `partition`, `materials`, `intent`, `properties`, `built`.

A child has a `key` and one of `use` (a model, configurable model, configured use or library id), `inline` (a nested `ModelSpec`) or `place` (a placement operation with candidates); plus `parameters`, `variant`, `materials`, `positionCm`, `rotation` or `orientation` (`{up, front}` as `"+x"`, `"-x"`, `"+y"`, ... in parent directions), `attach`, `partition`, `partitionMap`, `expose`, `intent`. A region takes `frame: {up, front}` or `rotation`; a placement candidate takes `orientations` containing `{up, front}` or Euler degree triples in region directions (`"+u"`, `"-v"`, `"+w"`, ...). `partition` and `partitionMap` belong to the child, also for placed children. A locally structured child exposes its effective default, including implicit `main`; an unstructured child inherits the containing default. See [orientation](PHYSICAL-AUTHORING.md#orientation-and-supported-placement), [placement explanations](PHYSICAL-AUTHORING.md#placement-explanations) and [partitions](PHYSICAL-AUTHORING.md#partitions).

### Parameters

One schema gives the static type, the runtime check and the discovery metadata. Discovery reads the schema and never runs the factory.

```ts
import { configure, defineModel, integer } from "ai-sprite-asset-bench/author";

export const windowFrame = defineModel(
  {
    widthCm: integer({ default: 180, min: 60, max: 300 }),
    heightCm: integer({ default: 120, min: 60 }),
  },
  (p) => ({
    pieces: [
      { key: "sill", sizeCm: [p.widthCm, 5, 10], material: "#B0A090" },
    ],
  }),
  { variants: { wide: { widthCm: 240 } } },
);

export const narrow = configure(windowFrame, { widthCm: 120 });
```

Descriptors: `integer`, `number`, `bool`, `string`, `seed`, `list`, `object`, `reference`, `choice(values)`. Each takes `default`, `required`, `description`; numbers take `min` and `max`. A parameter with a default or `required: true` is non-optional inside the factory.

## Rigging

- `rigContract({ key, bones, anchors?, chains? })`: the named skeleton, without transforms.
- `rig({ key, contract, bones, anchors?, chains? })`: concrete rest positions, anchor transforms and chain poles.

- `jointRig({key, joints, anchors?, chains?})` creates a rig and its exact contract from rows [name, parent-or-null, absolute rest position in cm]. Joint offsets are converted to meters; anchor positions and chain poles use domain units (meters). The resulting rig exposes its contract.

## Appearance and assets

`physicalAsset({key, model, parameters?, variant?, rig?, bindings?, anchors?})` wraps a physical model or configured use. Without rig it is static. With rig, bindings map component paths (empty string for root, e.g. door/leaf or bolts.0) to bones; descendants inherit the nearest binding, otherwise root. Anchors map contract anchor names to authored frame regions (root id or component/path:id); the component must follow the anchor bone. Rest placement is preserved; partitions and localized effects remain independent of rig hierarchy. `instance` accepts physical assets directly.

- `part(name, geometry, { attach, position?, rotation? })` places a geometry's origin relative to a bone.
- `layer(name, priority, parts, sublayers?)` and `sublayer(name, parts)` define the render partitions. Production never regroups them.
- `appearance({ key, rig, layers })` and `asset({ key, appearance, bounds?, footprint? })`.

A variant is ordinary TypeScript: build the layer list you want, reusing the same parts.

Physical models describe surface detail with ordered `effects`: `{ region, use: "detailing.pattern", parameters }` (also `variation`, `wear`, `crack`, `text`). Effects color a planar region's discrete cell grid; they never change geometry, depth or silhouette, and an effect that touches no face is an error.

## Motion

- `pose({ key, contract, rotations?, translations?, targets? })`: offsets from rest, plus optional IK targets.
- `animation({ key, contract, duration, loop, basePose?, tracks?, events? })`.
- Tracks: `rotate(bone, keys)`, `translate(bone, keys)`, `reach(chain, space, keys)` with `space` one of `local`, `asset`, `composition`. Keys are `[seconds, [x, y, z]]`; `{ interpolation: "step" }` holds values.

Motion names the exact contract, so every rig of that contract can use it. Explicit adaptation to another compatible contract uses `retargetClip`.

- `orientedReach(chain, space, keys, {anchor?, interpolation?})`: keys `[seconds, position, orientation]`, orientation Euler degrees; optional anchor must belong to terminal bone. Without anchor the terminal frame is targeted. Pose targets likewise accept `orientation` and `anchor`. Position-only reach is unchanged.
- `retargetClip({key, clip, source, target, joints, translations?, chains?, replace?})` copies tracks, base pose and events into a target-contract clip. `sameJoints(names)` constructs explicit identity correspondences; `eulerBasis(degrees)` constructs a proper rotation matrix. Joint rules `{to,basis?}` or `{split:[{to,weight}],basis?}`; translation rules `{scale?}` (root defaults to unit scale; every other translated joint requires explicit scale). Chain rules `{to,intent:"external",anchors?}` or `{to,intent:"anatomical",reference:{source,target},scale,basis?,orientation?,anchors?}`. Anatomical orientation rule `{source,target,basis}` uses Euler reference orientations and a separate proper rotation basis. External intent preserves target coordinates and orientation in the declared space, including actor-relative targets. Replacement rules `{channels,tracks,rationale}` explicitly replace geometry-dependent channels. See [animation guidance](ANIMATION.md) and [semantics](specs/dsl-semantics.md#5-poses-and-animation).

### Motion authoring and inspection helpers

`easedPoseKeys(waypoints, perSegment?)` generates eased full-frame keys; `composePose(parent,child)` and `invertPose(pose)` operate on `{position,rotation}` rigid frames.

Time is seconds, motion distances meters, angles degrees. `cyclePhase`, `smoothstep`, `periodicKeys(duration, {samples, breakpoints?}, value)`, `easedKeys(waypoints, perSegment?)` generate explicit keys. `stepOffset(phase, {duty, halfStroke, lift})` returns [dy,dz]; `nominalSpeed(step,duration)`, `stepBreakpoints(duty,offset?)`, `twoBoneJoint` and `pitchBetween` support source-authored gait geometry, not a second solver.

Use actual evaluated samples (request joints when needed) with `offsetOf`, `distanceBetween`, `jointIn`, `anchorIn`, `axisOf`, `drift`, `segmentDrift`, `poseGap`, `stanceSlip`, `worstResidual`. Sample positions are scene-space meters, rotations unit quaternions (x,y,z,w); poseGap rotation is radians. Helpers measure, not evaluate, motion. See [reference sources](../productions/motion_reference/) and [native checks](../integration/groups/articulation.ts).

## Composition

`composition({ key, instances, duration?, constraints? })` places assets in a common frame.

- `instance(name, asset, { position?, rotation?, pose?, play?, align? })`; `play: { animation, start }`.
- `follow(instance, chain, { instance, anchor }, start, end)` and `plant(instance, chain, start, end)`. Oriented follow adds a final `{anchor, offset?: {position?, rotation?}}` argument (source terminal anchor and target-local rigid mating pose); see the [cupboard source](../productions/m0019/cupboard.ts) for exact usage. Plant remains positional.

## Production

`production({ key, elevation, views | directions, orientations?, pixelsPerUnit, fps, depthRange, channels, ambient?, lightingSpace?, lights? })` describes orthographic cameras and output channels (`color`, `depth`, `identity`). `rotation` and production orientation rotations are finite Euler degree triples (fixed X, Y, Z; Rz Ry Rx). Production `orientations: [{name, rotation}]` defaults to one identity sample and rotates the evaluated target about the scene origin. Scale, views and lighting belong to the profile, never to the asset: add another profile instead of editing geometry for another resolution. Add profiles to a physical model with `--profile-source` (CLI).

## Diagnostics

Failures carry `severity`, `phase`, `code`, `message` and, when known, the `declaration` id and `member` (operation, bone, track), with `expected`, `actual` and `related`. There are no source line numbers: the sources are ordinary TypeScript, so use declaration and member names to find the cause. Type errors are found by your TypeScript compiler; every value is checked again at run time.

## Particles

See [particle API and semantics](PARTICLES.md) for particleVisual, particleEmitter, particleEffect, configurable families, particle profiles and native operations. Particle definitions are not physical models. Native produceParticles accepts optional animate {from,to,fps?,loop?} for baked_particle_effect packages; omit it for resource publication. See [baked effect production](PARTICLES.md#baked-effect-production-m0027) for the manifest and playback contract.

## Spatial production (M0024)

Add `spatial: {times?, maps?}` to production profiles. Times are seconds, distinct and nonnegative. Map declarations use `{name, space: "ground", cellSize, select: [{component: "wall"}, {region: "interior"}]}` (cellSize in meters), or `space: "sprite"` without cellSize, with views. Each selector names exactly one component path (subtree) or region ref, optionally `instance`; root component path is the empty string. Nested region refs are `component/path:id`. Names are consumer-defined, not gameplay policy. For spatial-only output omit channels; omit views for ground-only output. Example: `production({key:"physical", spatial:{maps:[{name:"footprint",space:"ground",cellSize:0.1,select:[{component:""}]}]}})`. Static targets without native evaluation run host-free. See [schema 3 contract](specs/sprite-production.md#spatial-production-and-component-identity-m0024).

## Continuous detailing parameters (M0025)

Continuous detailing (M0025): `sample_offset_cm: [u,v]` defaults to zero and shifts the pattern sampling coordinates, not the physical region or local clipping rectangle. Supported by pattern checker, stripes, brick (fill is constant) and variation; rows rejects it and other effects do not declare it. Checker/brick `origin_cm` and stripes `phase_cm` are relative to the shifted pattern coordinates; rows/text origins remain local. Exact subdivision invariance requires matching lattice step, aligned sampling coordinates, parameters, base appearance and layer order. Offsets and derived cell indices must be exactly representable safe integers; variation hashes feature indices and seed modulo 2^32. Geometry fit and compatible boundary profiles remain author-owned; use existing frames and regions. Appearance stays bound through rigid transforms.

Operation discovery (`asset describe`) exposes declared parameter metadata. Validation includes `effect.unsupported-option`, `effect.unrepresentable`, `effect.bad-palette`.
