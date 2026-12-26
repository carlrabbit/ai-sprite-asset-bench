# Sprite production contract

**Status:** authoritative design baseline, updated 2026-12-14 (M0006 owner decisions). Concrete encoding and sampling below are planning conventions, not a released ABI. Delivered and verified by M0006 on the tested host (Blockbench Desktop 5.2.4, Windows 11). Delivered concrete conventions: sprite files `color/FFFF-DDDD-LLLL.png` and `depth/FFFF-DDDD-LLLL.png` (zero-padded frame, direction and layer indices, at least four digits), `manifest.json` written last with historical `schemaVersion` 1 (superseded by schema 3) (fields: `sourceId`, `target`, `profileId`, `profile`, `durationSeconds`, `loop`, `directions`, `frames` with `timeSeconds`/`durationSeconds`, `layers` with `id` `<instance>/<layer[/sublayer]>` and `priority`, `sprites` with `width`/`height`/`offset` (top-left pixel offset from the projected origin; null paths for empty partitions), `events`, and per-`instances` `appearanceId`, `poseId`, `bounds`, `footprint` and per-frame root/anchor `position`, unit quaternion `orientation` (x y z w, w >= 0) and `projected` pixels per direction). Depth: R = high byte, G = low byte of q = round((d - min)/(max - min) * 65535), B = 0, A = 255, uncovered pixels all zero; d is the camera-axis position relative to the shared origin in model units. The nearest covered surface is tested against the profile range in physical units before quantization, with only single-precision slack (a few ulps, proportionate to the range) at the ends; a range that single precision cannot resolve is a diagnostic (`production.depth-unrepresentable`), not data; outside fails the production (never clamped). Floats are rounded to 1e-9.

## Output and compatibility

Produce game-ready sprite sets inside Blockbench from an asset, its compatible pose/animation, or a composition, under a named production profile. Static output uses one sample. Animated output contains frames, directions and logical layer/sublayer identities. The authoring model owns the render partitions: an appearance layer's direct parts form its default partition and each named sublayer forms a separate partition, as resolved by the source declarations. Parts intended to render together belong in the same authored partition; variants can change authored partitions. A composition keeps each instance's resolved partitions distinct. Export does not merge, split, exclude, reprioritize or override these partitions, including across instances. A fixed appearance can be authored with one partition; a combined preview remains an inspection operation, not an alternative production grouping. Color-only is legitimate when selected by the profile, but is not a substitute for requested modular depth-compatible output.

Compatibility requires identical concrete rig/rest transforms, evaluated motion (including constraints), root registration, sampling schedule, resolved view names/angles/order, projection, physical scale, depth encoding and production lighting (including reference space). Semantic rig compatibility alone is insufficient. Voxel density need not match across appearance parts. Render each independent partition without pre-occluding it by other optional partitions; self-occlusion within a partition remains. For composed assets, use a common composition origin and evaluated motion for synchronized outputs. Generic runtime compositor is outside this repository.

## Shared production profiles and views

A named production declaration is a reusable configuration, independent of geometry, rigs and appearance. An agent chooses or authors the profile for a game or asset collection, then invokes production referencing that profile. A programmatic production operation (plugin and CLI) consumes one selected realized asset/pose/clip or composition and a resolved profile per call. Callers may repeat the operation with the same profile for multiple targets. The profile determines camera, scale, sampling, lighting and channels. M0021 adds ordered named orientation samples (`orientations: [{name, rotation}]`, finite Euler degrees), defaulting to identity. Each rotates the already evaluated target around the common registration origin, without reevaluating motion or changing the camera. Geometry, color/depth, crop, root and anchors share this transform; world/camera lights stay fixed and asset lights follow the transformed root. Manifest schema 3 indexes orientations independently of time, view and layer; authored bounds remain asset-relative. The profile controls these settings; viewport orientation, zoom, auto-fit and manual editor lighting are not inputs. No arbitrary executable script language is needed. A different profile is how a different angle/lighting setup is selected, not a silent asset-local camera override. Profile names alone do not prove compatibility: compare the resolved conventions and actual evaluated inputs.

All views use the profile's shared elevation in degrees above horizontal, including the endpoints -90 and +90. Azimuth in degrees is measured from the +Z side toward +X about +Y. Use exactly one of:

- `directions N`: N is a positive integer; generate views in index order i = 0..N-1, with azimuth 360*i/N.
- `views`: named entries of the form `front 0`, `front_left 45`, or any custom view name and azimuth. Preserve declaration order as the direction index; names and azimuths must be unique. Explicit azimuths are finite in [0,360), not silently wrapped. This supports nonuniform angle sets and single-view production.

Canonical names and their azimuths (anatomical sides for a canonical humanoid, not viewer-relative):

| View | Azimuth |
|---|---:|
| front | 0 |
| front_left | 45 |
| left | 90 |
| back_left | 135 |
| back | 180 |
| back_right | 225 |
| right | 270 |
| front_right | 315 |

Use canonical names for matching shorthand angles; name other generated views view_i (i is the zero-based direction index). Explicit canonical names must match the corresponding azimuth; custom names are allowed. Names describe the canonical camera side, not a guarantee of which anatomy is visible at a given elevation or after authored motion. In a composition, the camera is defined in common scene axes, not separately relative to each rotated instance. A standalone asset uses its canonical asset frame as the scene frame. Runtime facing/direction selection remains outside this repository.

## Projection and registration

Orthographic, right-handed Y-up. Let a be azimuth and e elevation (convert degrees to radians in trigonometric functions). Use the following analytic camera basis, independent of any host look-at singularity:

- C = (sin(a)*cos(e), sin(e), cos(a)*cos(e)), from scene origin toward camera.
- R = (cos(a), 0, -sin(a)), screen-right.
- U = C cross R, screen-up.

At e = +90 or -90 use the exact pole vector C = (0,+1,0) or (0,-1,0). R remains defined by azimuth and U by the same cross product: azimuth now controls image rotation about the vertical viewing axis, rather than a different camera position. For direct top-down at azimuth 0, screen-right is +X and screen-up is -Z (forward +Z points down on the image). This removes the zero-length Y cross C singularity. For elevation 0, azimuth 0, screen-right is +X and screen-up +Y. Camera looks along -C; no extra per-asset roll.

Project world point P relative to selected asset/composition origin O as x = dot(P-O,R)*pixels_per_unit, y = -dot(P-O,U)*pixels_per_unit. Pixel center lattice and image origin registration must be consistent across all partitions and frames; choose integer crop bounds on that common lattice, not independently auto-fit/scale. Metadata records crop offset relative to origin even when negative. Transparent padding may be cropped if offsets are retained; all channels for a sprite use identical image dimensions, crop and registration. Empty layers can be represented as empty frames with valid registration.

## Lighting reference space

Lighting settings are shared for compatible layers: ambient nonnegative intensity (default 1) and zero or more directional lights (nonzero direction vector toward light, normalized, nonnegative intensity). A profile's lighting_space sets the frame in which its light vectors are authored; default world.

| Space | Interpretation |
|---|---|
| world | Fixed in production scene axes; independent of camera azimuth and instance orientation. For a standalone asset these are its canonical scene axes before root animation. |
| asset | Relative to the evaluated instance root orientation, including authored root motion; rotate the vector into scene space for that instance, without translation or scaling. All of its appearance partitions use the same evaluated orientation. |
| camera | Relative to the selected view's screen-right, screen-up and toward-camera axes (R,U,C); follows view rotation. |

For a composition, asset-space illumination is evaluated per instance (not per bone or layer); world and camera-space illumination are shared scene directions. A profile with ambient 1 and no lights is flat/unlit color. Use consistent material color and color-space handling; lighting is not an implicit per-asset auto-adjustment. Exact host lighting realization must preserve profile consistency; no promise of cross-version pixel identity. Shadows/normal/material-ID/emission channels are not required by this contract.

## Orientation preview

Provide a programmatically invocable standardized rest-pose orientation preview: front, left, back and right (azimuth 0, 90, 180 and 270, elevation 0), using canonical axes, consistent scale and labeled views. It is an inspection/contact sheet, independent of the selected final production profile. The agent can inspect anatomy, front direction and equipment placement, revise the source and regenerate. Software guarantees camera/rig coordinate conventions, not semantic visual recognition of arbitrary voxel shapes. No mandatory preview step, human approval or artistic scoring requirement gates production.

## Sampling and root motion

Positive fps. For duration D > 0 take timestamps i/fps for integer i >= 0 with i/fps < D, using an integer-indexed calculation rather than accumulated floating-point time. Loop output omits duplicate endpoint; nonloop output also samples exactly D as a terminal hold frame. Frames before D have duration min(next timestamp, D) - timestamp. Terminal nonloop frame has duration zero and is held at completion. Static output is one sample at t=0 with no timed playback. A composition uses its duration; no implicit global loop unless the selected production input is a looping clip. Preserve source animation events with seconds (composition-adjusted occurrences where relevant), not only quantized frame numbers; loop boundaries must not duplicate events. A standalone looping clip exports one cycle of authored events: equivalent name/payload pairs at 0 and D are represented once at 0, unmatched endpoint events at D remain at D, and the next iteration's time-0 events are not included a second time. Preserve multiplicity and declaration order of distinct events. A timed composition exports actual occurrences in its closed interval [0,D] using the authoritative M0005 event semantics, with no global wrap. A duration-zero composition has one sample at zero, including any authored motion applicable at that instant.

Root motion remains visible relative to the unchanged origin and is recorded as evaluated root transforms per frame. Runtime must not apply the same displacement twice; an in-place clip is authored with stationary root. Do not independently recenter each frame. Export projected anchors and authored spatial metadata as described below.

## Color and depth

For opaque/cutout voxel surfaces, capture matching color+coverage and nearest-surface camera-axis depth per partition at every frame/orientation/direction. Color is lossless PNG RGBA8 sRGB with straight alpha, transparent uncovered pixels. Pixel-art coverage uses binary alpha for the core depth-resolvable surfaces. Genuinely translucent material/blending is not established by this RGB voxel contract; explicit splitting or additional ordered passes may be designed if needed, not silently approximated by a single depth value.

Depth is linear d = dot(P-O,C), higher is nearer, in physical world units. The same profile range [dMin,dMax] (finite, dMin < dMax) applies to all compatible frames/partitions; no independent normalization. For covered pixels encode q = round((d-dMin)/(dMax-dMin)*65535), 0..65535. Out-of-range covered values are production errors rather than silent saturation. Decode d = dMin + q*(dMax-dMin)/65535. Planning baseline storage is lossless RGBA8 PNG treated as raw data: R = high byte of q, G = low byte, B = 0, A = 255 covered or 0 uncovered; uncovered RGB zero. No sRGB conversion, filtering, premultiplication or lossy compression on depth samples. Color and depth coverage must agree. Packing into RG bytes permits conventional texture loading without relying on 16-bit PNG support; the exact Blockbench capture/readback/encoding path requires validation.

For registered opaque overlap across partitions, larger encoded depth wins; on equal depth higher semantic priority wins; remaining ties resolve by ascending qualified layer/sublayer identifier (lexically first wins), then stable consumer instance order if identifiers coincide across packages. Draw order is not a replacement for depth. Semantic layers may be deliberately split into independent named partitions when one image is inadequate. A single surface depth cannot resolve arbitrary multilayer transparency or incompatible geometry intersections. Cross-asset depth comparison requires the same camera basis and origin offset conversion; no arbitrary world renderer behavior guaranteed.

## Sprite package and metadata

Publish individual lossless PNG files and one UTF-8 JSON manifest per selected target/profile in a caller-selected output directory. Each nonempty partition/frame/orientation/direction has its own color PNG and, when requested, matching depth PNG. Images are not packed, rotated, resized, deduplicated or resampled by production. Filename/layout conventions are implementation choices; the consumer uses manifest-relative paths, not filename parsing. The package is derived from the realized source selection and contains enough data for a game-side importer without .bbmodel, the voxel source or native rig evaluation. Atlas packing, texture deduplication, GPU-specific compression, loading and batching belong to the consuming engine's asset build/import pipeline, not this repository. No runtime compositor or asset registry is delivered.

The current physical manifest schema is 3 (M0024); schemas 1 and 2 are historical, without compatibility shims. Paths are relative to the manifest. Stable IDs are source-qualified and unambiguous (document path and declaration/member identity); actual IDs may be structured strings with escaping, no host UUIDs as public identity. Required semantic fields (JSON names selected for the planning contract):

| Object | Fields |
|---|---|
| Manifest | schemaVersion, sourceId, target, profileId, profile, durationSeconds, loop, directions, orientations, frames, layers, sprites, events, instances, identity, components, regions, spatial, visual |
| Target | kind (asset or composition), poseId (null if none), animationId (null if none; composition clips are defined by the composition) |
| Profile | pixelsPerUnit, elevationDegrees, fps, depthMin, depthMax, ambient, lightingSpace, lights, channels, projection |
| Direction | index, name, azimuthDegrees |
| Frame | index, timeSeconds, durationSeconds (null for static) |
| Layer | id, instanceId, name, sublayer (null for default), priority |
| Sprite | layerId, frameIndex, orientationIndex, directionIndex, colorPath, depthPath (null when color-only), width, height, offset [x,y] in pixels from projected origin to top-left |
| Event | instanceId, timeSeconds, name, payload (string or null) |
| Instance | id, assetId, rigId, optional bounds and footprint, samples |
| Instance sample | frameIndex, orientationIndex, root transform in production coordinates, anchors (named position/orientation), projected anchor coordinates per direction |

All positions in scene metadata use physical units except explicitly projected pixel values; transforms use position XYZ and orientation quaternion XYZW, normalized, and direction-relative projected anchors use the same origin and lattice as sprites. Instance metadata includes evaluated placement in root transform; authored bounds/footprint remain asset-relative and clearly identified. Sprite dimensions and offset use the common projected origin. Each applicable layer/frame/orientation/direction has exactly one entry; empty frames use null colorPath and depthPath, zero width and height, and a defined offset (zero when no occupied extent). Array order and ID references are deterministic; all index references must exist. Stable semantic layer names and priorities remain available across variants; identical source rig/profile IDs alone are not proof of interchangeability. No runtime game logic or collision solver in manifest.

Example of one sprite entry (not a complete manifest):

```json
{"layerId":"actor/shirt/torso","frameIndex":2,"orientationIndex":0,"directionIndex":0,"colorPath":"color/0002-0000-0000-0002.png","depthPath":"depth/0002-0000-0000-0002.png","width":48,"height":96,"offset":[-24,-90]}
```

Production uses the selected source pose/clip/composition over its defined sampling interval, independently of the editor's current playhead, selection, visibility or viewport; a structure-only inspection of a moving composition cannot be exported as evaluated motion. Write the package directly to disk and return its manifest location, compact production counts and diagnostics, not the image payloads. The caller supplies an explicit destination. Do not silently overwrite an existing package or unrelated files; a failed write/capture must not leave a manifest claiming that an incomplete package succeeded. Ordinary output management is part of production, not an asset registry or deployment service.

## Verification intent for future milestones

Check canonical front/side identity with an asymmetric reference asset, equivalent shorthand and explicit views, nonuniform named views, exact top-down/bottom-up basis and azimuth-dependent image rotation, matching profile selection across assets, lighting reference-space behavior, standardized orientation previews, known projected anchors/scale, synchronized layer color/depth coverage and geometry depth ordering, common-range round-trip quantization, nonloop/loop sampling, crop registration, variant interchangeability under one rig, actual independent layer recomposition and representative coordinated motion in the real host. The game-side shader is not a deliverable. These are product contract observables; specific acceptance scenarios belong in subsequent ready milestones, not M0001. Native render hooks, depth material overrides, alpha/readback and individual PNG writing are unverified implementation details. If the host cannot satisfy the contract, document the evidence and discuss material product trade-offs before changing it.

## Animated color inspection (M0017)

APNG preview is per selected view, using actual evaluated temporal samples, profile lighting and origin-relative union crop with transparent padding. Looping previews omit the terminal duplicate and repeat; nonloop previews include the exact endpoint held for one interval. Delays use positive representable 16-bit fractions with quantization reported; rates above 65535 fps and delays above 65535 s are refused. Canvas representation is checked before padding, without arbitrary frame quotas; aggregate padded-frame memory is not preflighted. APNG does not replace individual color/depth PNGs or manifests. The CLI publishes binary APNG files.

## Particle packages (M0020)

[Particle publication contract](../PARTICLES.md#rendering-and-publication) defines separate discriminated schema 1 RGBA-only resource packages, effect metadata and M0027 baked_particle_effect packages. Baked packages contain registered particle-only PNG sequences, shared sample times/durations and resolved profile/context metadata. Authored opaque context occludes without contributing color; composite over matching context in linear light. No runtime particle depth interleaving. Physical schema 3 is independent of particle schema 1. Particle preview depth is transient, never published; no physical metadata or runtime simulation is supplied.

## Spatial production and component identity (M0024)

Physical packages use schema 3. Optional identity PNGs share color/depth dimensions, offset, coverage and nearest visible component within each partition, including coincident surfaces. RGB encodes the unsigned 24-bit package-local component ID (R high, B low), alpha 255 for coverage; background all zero. IDs are stable across samples, not across revisions; use qualified instance/component paths for semantic identity. No cross-partition occlusion or per-component mask files. The component dictionary records parent, asset, instance, path, own materials and partitions; the region dictionary records owner, qualified ref, kind, role, support, size and carrier bone.

`spatial.times` lists distinct nonnegative seconds within the target time domain; omitted uses the visual frame schedule (static time zero). Physical samples index time and orientation, never camera or partition. They contain evaluated roots, anchors, subtree bounds (null without geometry), region transforms, vertices and bounds in meters. Existing instance rest bounds remain asset-relative. Native FK/IK and inherited carrier bindings are respected. Visual regions index frame, orientation and direction; origin and convex outline use the shared pixel lattice, not the sprite crop. Axes x/y/z are projected right/down pixel displacement per meter of local axis, zero when parallel to camera. Frame regions have no outline. Visual samples need not have matching physical samples.

Named maps union explicit existing component subtrees and regions, optionally scoped to an instance. Ground maps use cellSizeMeters, columns +X and rows +Z from scene origin; sprite maps use the production pixel lattice and visual frame schedule. Entries contain offset, width, height, cells and relative path (null and zero size for empty). PNG set cells opaque white, unset all zero. Geometry is projected irrespective of visibility; frame-only and edge-on shapes have no area. Maps may extend beyond color crop. Coverage uses convex projected geometry and positive-area cell overlap, excluding boundary-only contact within numerical uncertainty. Coordinates near grid lines snap within 2e-9 m scaled to lattice units plus 64 machine epsilons times coordinate magnitude; widths/overlaps within uncertainty may be treated as contact. Near-parallel edges amplify crossing uncertainty; untested native single-precision fallback may exceed it. No AABB filling, free-space subtraction, gameplay semantics or height bands.

Spatial-only profiles omit visual channels and may omit camera settings; static targets without native evaluation can publish host-free, skipping native appearance-detail preparation. Timed targets use fps or explicit spatial times. Shared sample times evaluate once; schedule size is checked against a lower bound derived from manifest representation, with running manifest budget thereafter. Very large representable schedules can still consume substantial memory. Preview requires visual output. Exclusive destination, cleanup and manifest-last remain mandatory.

Independent body/clothing/equipment production was verified against a combined reference (29,014 pixels, zero differences). Use common rig/motion/profile and compare actual registration, root/anchor samples, timing and depth; no separate rig-contract ID or runtime compositor. Select geometry through TypeScript configuration; partitionMap regroups but does not exclude geometry. See `productions/spatial_reference/` and the M0024 ledger.

## Consumer appearance composition (M0026)

Physical schema 3 is retained with additive fields. Each instance publishes `compatibilitySets` (unique opaque authored IDs in code-unit order, empty if none), `clip` (null or {animationId, startSeconds}), and `sync` (empty if none). Shared set membership is an author assertion, not a proof of matching rigs, motion or profiles; compare clip identity and resolved production conventions separately. Animation IDs are source-qualified; independent producers must use consistent source naming.

Synchronization entries contain setId, role, startSeconds, durationSeconds, loop, position and rotationDegrees. At shared time T use local time T minus startSeconds; hold the first sample before zero, hold the terminal sample after duration for nonlooping clips, or repeat looping clips. Position and Euler rotation degrees place a standalone asset origin in the shared frame; composition instances are already placed, so do not apply these again. Rotated standalone participants need matching profile orientations. Different rigs and sampling rates are valid; authors own contact and timing agreement.

For color production with recolorable materials, the manifest has `recolor: {encoding, background, materials: [{id, materialId}]}`, `sprites[].recolorPath` and `counts.recolorFiles`. RGB24 IDs are package-local, assigned in ascending material identity order, zero means no tint; alpha follows color coverage, uncovered pixels are zero. Only partitions containing recolorable materials emit the raster; absent paths and absent dictionary are null. Material IDs are declaration identities, not RGB values or component IDs. Library materials retain their module-qualified identity across producers; local declarations retain their source identity, runtime-generated declarations are asset-local. Renaming or moving declarations changes identity. The raster shares color crop, lattice and visible winner, including ordinary occluders writing zero. Decode sRGB to linear, multiply by linear tint, encode sRGB; zero-ID pixels, alpha and depth remain unchanged. White base and neutral detailing are required; baked saturation cannot be recovered.

Within a partition native physical visibility decides; exactly coincident surfaces can depend on draw order. Across partitions priority applies only to equal stored codes. Even coincident planes can quantize differently due to native raster precision; author covering surfaces geometrically proud when coverage is essential. Collapsing partitions changes the visibility contract. Registered comparisons require common encoding, camera basis, origin and pixel lattice; no equivalence guarantee for fractional placement, resampling, mixed ranges, rotations or hosts. M0026 reproduced two color discrepancies among 56,027 escarpment pixels with identical coverage: one near-depth tie and one edge/pattern boundary (crop rounding inferred). No depth bias or renderer change. See [execution evidence](../../.execution/M0026-appearance-compatibility.md) and [decoded reference evidence](../research/references/M0026-compatibility-review/evidence.json).
