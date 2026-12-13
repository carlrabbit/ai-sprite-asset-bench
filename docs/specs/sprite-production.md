# Sprite production contract

**Status:** authoritative design baseline, 2026-12-13. Concrete encoding and sampling below are delegated planning conventions, not a released ABI or verified Blockbench implementation. Rendering feasibility and performance must be established during delivery.

## Output and compatibility

Produce game-ready sprite sets inside Blockbench from an asset, its compatible pose/animation, or a composition, under a named production profile. Static output uses one sample. Animated output contains frames, directions and logical layer/sublayer identities. Combined output can be useful for inspection or fixed combinations, but independent compatible layers are the primary modular output. Color-only output is not a substitute for modular depth-compatible sprites.

Compatibility requires identical concrete rig/rest transforms, evaluated motion (including constraints), root registration, sampling schedule, directions, projection, physical scale, depth encoding and production lighting. Semantic rig compatibility alone is insufficient. Voxel density need not match across appearance parts. Render each independent partition without pre-occluding it by other optional partitions; self-occlusion within a partition remains. For composed assets, use a common composition origin and evaluated motion for synchronized outputs. Generic runtime compositor is outside this repository.

## Projection and registration

Orthographic, right-handed Y-up; direction 0 camera lies on +Z at specified elevation above horizontal. N positive directions have azimuth 360*i/N degrees about +Y (camera toward +X as azimuth increases). Elevation between -90 and +90 degrees, excluding poles where the following basis is undefined. Unit vector C from scene origin toward camera; screen-right R = normalize(Y cross C); screen-up U = C cross R. Project world point P relative to selected asset/composition origin O as x = dot(P-O,R)*pixels_per_unit, y = -dot(P-O,U)*pixels_per_unit. Pixel center lattice and image origin registration must be consistent across all partitions and frames; choose integer crop bounds on that common lattice, not independently auto-fit/scale. Metadata records crop offset relative to origin even when negative. Transparent padding may be cropped if offsets are retained; all channels use identical crop/atlas rectangles. Empty layers can be represented as empty frames with valid registration.

Lighting settings are shared for compatible layers: ambient nonnegative intensity (default 1) and zero or more directional lights (nonzero direction vector toward light, normalized, nonnegative intensity). Use consistent material color and color-space handling; lighting is not an implicit per-asset auto-adjustment. A profile with ambient 1 and no lights is flat color. Exact host lighting realization must preserve profile consistency; no promise of cross-version pixel identity. Shadows/normal/material-ID/emission channels are not required by this contract.

## Sampling and root motion

Positive fps. For duration D > 0 take timestamps i/fps for integer i >= 0 with i/fps < D, using an integer-indexed calculation rather than accumulated floating-point time. Loop output omits duplicate endpoint; nonloop output also samples exactly D as a terminal hold frame. Frames before D have duration min(next timestamp, D) - timestamp. Terminal nonloop frame has duration zero and is held at completion. Static output is one sample at t=0 with no timed playback. A composition uses its duration; no implicit global loop unless the selected production input is a looping clip. Preserve source animation events with seconds (composition-adjusted occurrences where relevant), not only quantized frame numbers; loop boundaries must not duplicate events.

Root motion remains visible relative to the unchanged origin and is recorded as evaluated root transforms per frame. Runtime must not apply the same displacement twice; an in-place clip is authored with stationary root. Do not independently recenter each frame. Export projected anchors and authored spatial metadata as described below.

## Color and depth

For opaque/cutout voxel surfaces, capture matching color+coverage and nearest-surface camera-axis depth per partition at every frame/direction. Color is lossless PNG RGBA8 sRGB with straight alpha, transparent uncovered pixels. Pixel-art coverage uses binary alpha for the core depth-resolvable surfaces. Genuinely translucent material/blending is not established by this RGB voxel contract; explicit splitting or additional ordered passes may be designed if needed, not silently approximated by a single depth value.

Depth is linear d = dot(P-O,C), higher is nearer, in physical world units. The same profile range [dMin,dMax] (finite, dMin < dMax) applies to all compatible frames/partitions; no independent normalization. For covered pixels encode q = round((d-dMin)/(dMax-dMin)*65535), 0..65535. Out-of-range covered values are production errors rather than silent saturation. Decode d = dMin + q*(dMax-dMin)/65535. Planning baseline storage is lossless RGBA8 PNG treated as raw data: R = high byte of q, G = low byte, B = 0, A = 255 covered or 0 uncovered; uncovered RGB zero. No sRGB conversion, filtering, premultiplication or lossy compression on depth samples. Color and depth coverage must agree. Packing into RG bytes permits conventional texture loading without relying on 16-bit PNG support; the exact Blockbench capture/readback/encoding path requires validation.

For opaque overlap, nearest quantized depth wins; on equal depth higher semantic priority wins; remaining ties resolved by a stable ascending qualified layer/sublayer identifier (lexically first wins). Draw order is not a replacement for depth. Semantic layers may be deliberately split into independent named partitions when one image is inadequate. A single surface depth cannot resolve arbitrary multilayer transparency or incompatible geometry intersections. Cross-asset depth comparison requires the same camera basis and origin offset conversion; no arbitrary world renderer behavior guaranteed.

## Atlas and metadata

Use lossless PNG atlases (or one-frame atlas) for color and depth. The actual packer, naming of files and atlas dimensions are implementation choices; color and depth corresponding page rectangles must match, without rotation or resampling. Manifest is UTF-8 JSON with a schema version. The first planning schema is version 1. Paths are relative to manifest. Stable IDs are source-qualified and unambiguous (document path and declaration/member identity); actual IDs may be structured strings with escaping, no host UUIDs as public identity.

Required semantic fields (JSON names selected for the planning contract):

| Object | Fields |
|---|---|
| Manifest | schemaVersion, sourceId, profileId, profile, durationSeconds, loop, directions, frames, pages, layers, sprites, events, instances |
| Profile | pixelsPerUnit, elevationDegrees, fps, depthMin, depthMax, ambient, lights, channels, projection |
| Direction | index, azimuthDegrees |
| Frame | index, timeSeconds, durationSeconds (null for static) |
| Page | id, width, height, colorPath, depthPath (null when color-only) |
| Layer | id, instanceId, name, sublayer (null for default), priority |
| Sprite | layerId, frameIndex, directionIndex, pageId, rect [x,y,w,h], offset [x,y] in pixels from projected origin to top-left |
| Event | instanceId, timeSeconds, name, payload (string or null) |
| Instance | id, assetId, rigId, optional bounds and footprint, samples |
| Instance sample | frameIndex, root transform in production coordinates, anchors (named position/orientation), projected anchor coordinates per direction |

All positions in scene metadata use physical units except explicitly projected pixel values; transforms use position XYZ and orientation quaternion XYZW, normalized, and direction-relative projected anchors use the same origin and lattice as sprites. Instance metadata includes evaluated placement in root transform; authored bounds/footprint remain asset-relative and clearly identified. Sprite rectangle uses integer top-left coordinates in its atlas; offset uses the common projected origin. Each applicable layer/frame/direction has an entry; empty frames use null pageId and zero rectangle (no texture read). Array order and ID references are deterministic; all index references must exist. Encode sufficient metadata to reconstruct layers, timing and registration without loading .bbmodel. No runtime game logic or collision solver in manifest.

Example of one sprite entry (not a complete manifest):

```json
{"layerId":"actor/shirt/default","frameIndex":2,"directionIndex":0,"pageId":"page0","rect":[64,0,48,96],"offset":[-24,-90]}
```

## Verification intent for future milestones

Check known projected anchors/scale, synchronized layer color/depth coverage and geometry depth ordering, common-range round-trip quantization, nonloop/loop sampling, crop registration, variant interchangeability under one rig, actual independent layer recomposition and representative coordinated motion in the real host. The game-side shader is not a deliverable. These are product contract observables; specific acceptance scenarios belong in subsequent ready milestones, not M0001. Native render hooks, depth material overrides, alpha/readback and atlas writing are unverified implementation details. If the host cannot satisfy the contract, document the evidence and discuss material product trade-offs before changing it.
