# M0007 — Planner seed: surface-cell rendering discriminators

This is a planning-only seed, reviewed against main `9f5d114`; it is not an active test or an executed prototype. Its **physical fixture, appearance masks, effect order, contrasts and semantic oracle are the experiment contract**. The executor may adapt syntax, harness plumbing or implementation details to actual source/host APIs, explaining deviations; do not replace the experiment with unrelated artistic examples or a different rendering method.

## Fixture

Use exactly these dimensions and positions in meters; authoring intent is integer centimeters (100 cm physical wall cells, 10 cm foreground geometry, 1 cm appearance cells). Two distinct wall parts make a seam unavoidable in native realization. The wall is 4 × 3 × 1 m, its front lies at local Z=1, and its real opening is X=[1,2), Y=[1,2), through the full thickness. The sign/occluder is a physical 1 × 1 × 0.2 m blue cuboid at X=[2.5,3.5), Y=[1,2), Z=[1.2,1.4). It intentionally covers the appearance region without touching the wall. It is also our fine-resolution physical component. No texture files or extra physical detail geometry.

Use the following source as the test-only snapshot `wall.voxel` (adapt if a concrete syntax error is found, retaining geometry exactly):

```text
material concrete
    color #B0A090
material sign_blue
    color #2040C0
geometry left_wall
    size 2 3 1
    density 1
    fill concrete from 0 0 0 to 1 2 0
    remove from 1 1 0 to 1 1 0
geometry right_wall
    size 2 3 1
    density 1
    fill concrete from 0 0 0 to 1 2 0
geometry sign
    size 10 10 2
    density 10
    fill sign_blue from 0 0 0 to 9 9 1
rig_contract static_contract
    bone root parent none
rig static_rig
    contract static_contract
    bone root
        position 0 0 0
appearance combined_appearance
    rig static_rig
    layer body
        priority 0
        part left_wall
            geometry left_wall
            attach root
        part right_wall
            geometry right_wall
            attach root
            position 2 0 0
        part sign
            geometry sign
            attach root
            position 2.5 1 1.2
asset combined
    appearance combined_appearance
appearance split_appearance
    rig static_rig
    layer wall
        priority 0
        part left_wall
            geometry left_wall
            attach root
        part right_wall
            geometry right_wall
            attach root
            position 2 0 0
    layer sign
        priority 1
        part sign
            geometry sign
            attach root
            position 2.5 1 1.2
asset split
    appearance split_appearance
composition turned
    instance wall_turn
        asset combined
        position 5 0 3
        rotation 0 180 0
```

Generate a second document `profiles.voxel` with production profiles from this small table (orthographic, fps 1, depth_range -16 16, channels color and depth). For flat cases omit lighting declarations, as in the existing production seed. For lit case use lighting_space world, ambient 0.25, light direction 0 0 1 intensity 0.5. Example:

```text
production calibration
    projection orthographic
    elevation 0
    views
        front 0
        back 180
    pixels_per_unit 100
    fps 1
    depth_range -16 16
    channels
        color
        depth
```

| Profile | Azimuth(s) | Elevation | px/m | Lighting |
|---|---|---:|---:|---|
| calibration | front 0, back 180 | 0 | 100 | flat |
| front16 | front 0 | 0 | 16 | flat |
| front32 | front 0 | 0 | 32 | flat |
| turned100 | back 180 | 0 | 100 | flat |
| lit32 | oblique 45 | 30 | 32 | world directional |

Realize `wall.voxel#combined`, `wall.voxel#split` and `wall.voxel#turned` via the product. Entries are both documents. Use no external models. A native cuboid count is an observation, not an assumed constant; verify it is unchanged per target across candidates. Confirm left and right wall remain distinct native parts (not one merged cube) using source/plan and native describe.

## Common detail representation and oracle

Appearance cells are surface-local, discrete metric samples, not physical voxels and not author-supplied bitmaps. Target only the **front face of the owning two wall parts**, not every cube of the same material, back/side faces, sign or opening. The wall-local physical origin for this region is (0,0,1); U along +X, V along +Y. Use the same region frame for both wall parts. For a world sample, recover owning instance-local meters using the evaluated root transform and HOST_SCALE (not each native cube's own UV or a world-space fixed pattern). For this static fixture all wall parts attach to root; do not generalize to arbitrary bones. Select the local +Z surface at local Z=1 and restrict to the wall's native meshes. A small numerical tolerance for the plane check is appropriate; no 3D decal geometry. Neither face projection nor appearance cells allocate a physical skin. Back and side faces must retain base material.

Define u=floor(100*localX), v=floor(100*localY), valid 0<=u<400 and 0<=v<300. Evaluate at fragment/pixel centers, nearest appearance cell, no antialiasing/mipmaps/filtering for this spike. No seed needed for these deterministic masks. Out-of-domain samples and cells with no effect retain base color.

```ts
// Independent integer-space definition, not derived from a GPU result.
// Bounds are half-open in cm; negative and out-of-domain coordinates have no effects.
const A = (u: number, v: number) =>
  u >= 25 && u < 375 && v >= 75 && v < 225;
const B = (u: number, v: number) =>
  (u >= 50 && u < 350 && v >= 145 && v < 155) ||
  (u >= 20 && u < 380 && v === 240 + Math.floor((u - 20) / 10));
// A is an ochre rectangular band (#D0A040).
// B is a dark calibrated overlap stripe plus 1 cm stepped crack (#603020).
// Apply A then B: B wins where both match. Reverse means A wins at overlaps.
// A/B are opaque replacements of pre-lighting sRGB, not alpha blending.
```

This small crack deliberately crosses the U=200 cm seam between independently realized wall parts. There is no need to implement the future reusable crack generator or stochastic wear system. The broad stripe makes effect precedence and occlusion measurable at gameplay resolutions; the 1 cm crack makes high-resolution continuity measurable.

**Analytic front calibration oracle:** combined, 100 px/m, no padding, 400 × 300, offset [0,-300]; screen-right +X, top-first rows. For cell (u,v) the image pixel is (u,299-v). Every pixel center lies in its corresponding centimeter cell. The nearest wall depth is 1 m (q=34815), nearest sign depth is 1.4 m (q=35635) in the shared [-16,16] range. Decode RG16 as high byte R, low byte G, B=0, A=255 on covered pixels. The opening is RGBA=(0,0,0,0) in both channels.

| Cell (u,v) | Baseline RGB | A then B RGB | B then A RGB | Depth |
|---|---|---|---|---|
| 10,10 | B0A090 | B0A090 | B0A090 | wall |
| 60,100 | B0A090 | D0A040 | D0A040 | wall |
| 60,150 | B0A090 | 603020 | D0A040 | wall |
| 150,150 | transparent | transparent | transparent | uncovered |
| 300,150 | 2040C0 | 2040C0 | 2040C0 | sign |
| 225,150 | B0A090 | 603020 | D0A040 | wall |
| 199,257 | B0A090 | 603020 | 603020 | wall |
| 200,258 | B0A090 | 603020 | 603020 | wall |
| 200,257 | B0A090 | B0A090 | B0A090 | wall |

Use a compact aggregate CPU oracle for the entire front calibration raster if economical: for each (u,v), first apply sign coverage, then hole coverage, then the wall's base or ordered masks; check actual RGBA and depth bytes, report mismatch count and first few mismatches (not an assertion/log per pixel). This oracle is independent of candidate rendering and should not call the candidate shader/texture generator. Known analytic geometry supplies the expected masks; an off-by-one result at a pixel center is not acceptable. Compare full depth bytes and alpha/crop metadata to baseline in all cases. For back of the untransformed combined model, appearance enabled must equal the baseline (including color); the far sign is visible through the opening only if its projection actually intersects it, not required. For turned100, local front maps to camera azimuth 180 with translation [5,0,3]; expected image-space color/coverage match unturned front calibration for the corresponding mode/order (crop origin translated, width/height unchanged). Expected offset [-500,-300]; wall depth=-2 m, sign=-1.6 m, from world transform, not old depth. Use independent projection math and known transformed sample positions if native floating point changes crop at a boundary; report any deviation rather than silently registering different images. Depth invariant is candidate vs same transformed baseline, not vs untransformed depth.

For lit32 compare a few analytically projected interior samples away from cell/geometry boundaries: on +Z face lighting factor .25+.5=.75, convert the *post-detail* sRGB color to linear, multiply by .75, convert back (±1 RGB byte); no effect on sign/side faces beyond normal lighting. Use the same existing camera basis convention, but calculate expected colors from the known formula and mask, not a candidate render. Preserve unchanged alpha and depth. At 16/32 px/m a 1 cm feature can be missed; characterize that, do not implement a filter or enlarge the pattern to force visibility.

## Candidate designs (prescribed comparators)

All use actual owned native meshes and the existing private Blockbench/Three.js render path (`src/plugin/preview.ts`), not a substitute renderer. Baseline is unchanged production color/depth. Add a disposable, direct CDP-configured test seam for off/A/B/C and order; it is not a product DSL/API or MCP extension. Default off. Reset in finally. Keep identical fixture, scene transforms, camera, crop, lighting and depth shader. Do not patch depth output to match.

- **A — direct color shader:** use varying world position already available, transform to owning root-local meters via inverse evaluated root transform, compute integer U/V cells and mask A/B in the fragment shader. Assign the resulting sRGB base before the existing linear lighting calculation. Owner identity and local front-face/domain checks must exclude the sign and non-target faces. Material cache keys must distinguish per-instance/owner/region uniforms; do not reuse the wrong transform because two cubes have the same material.
- **B — generated cell texture:** CPU TypeScript builds a transient 400x300 RGBA8 data array from the integer masks and chosen order (U increases right, V increases upward; explicit row orientation); RGB replacement, A=255 for modified cells and 0 for inherit. Upload a Three.js DataTexture (or equivalent host-supported in-memory texture), nearest min/mag, no mipmaps, no automatic sRGB conversion (bytes already represent sRGB), sample at cell centers, select original base if alpha=0. Shader uses the same ownership/front-local mapping and lighting as A. Record 480,000 raw bytes for the array, actual allocation/upload timing and any additional copies if observable. Do not create or retain texture/bitmap source files. Dispose transient GPU objects; never dispose native shared materials/textures.
- **C — separate detail pass:** draw normal color/physical depth first; then render only the owning wall native mesh geometry again, one pass for A and one for B, in the chosen order, into the same target using the same camera/matrices. Mask/front check and discard outside effect; pre-light sRGB replacement through the same lighting code. Preserve base color and depth: `autoClear=false` for overlay passes, depth test enabled using EqualDepth (exact same geometry and vertex transforms), depthWrite=false, no blending, no polygon/normal offset, no new cube or physical plane. Restore renderer state in finally **before** the ordinary separate RG16 depth capture; retain the normal clear for depth. Explicit pass order, not incidental mesh insertion order. If host API limitations make exact equality unreliable, document the concrete failure and compare within the prescribed candidate; do not disguise it with depth-disabled overlays or a physical nudge. Exact coplanar unrelated geometry ownership is not established by this fixture: same-depth ties could require explicit ownership/stencil/ID support; record this limitation rather than generalizing. No new stencil pipeline in this spike.

Native Blockbench preview material and our production shader are different. As a bounded separate feasibility observation, inspect the existing native texture and face UV APIs (`realizer.ts`); optionally use the generated B array as in-memory canvas/data URL on **one existing right-wall face** of a separate disposable instance, set the corresponding UV interval, inspect native face/material assignment programmatically, then close it. Do not require screenshots, GUI rendering, save/reopen, native-editor visual parity or a second renderer. Report whether source inspection only or actual API probe; no claim of visually verified native viewport parity.

## Focused case schedule

Use the ordinary direct `produce` operation on the same host for real PNGs and metadata; combined has one partition so normal production establishes native occlusion and matched color/depth. Split has two partitions, and actual production establishes partition identity/registration. For each case compare mode with off for the same target/profile. Reuse an existing baseline if identical. Suggested order per fixture (one session, sequential, no per-case rebuild or launch):

| Case | Target / profile | Modes | Evidence |
|---|---|---|---|
| K1 | combined / calibration | off, A, B, C normal order | front oracle, back negative, depth/alpha/crop equality, seam, opening, sign; actual timings |
| K2 | combined / calibration | A, B, C reversed order; reuse K1 off | precedence and unchanged depth; reuse back contrast |
| K3 | turned / turned100 | off, A, B, C normal | local frame stability and transformed depth |
| K4 | combined / lit32 | off, A, B, C normal | post-detail lighting, oblique visibility; actual timings |
| K5 | combined / front16 and front32 | off, A, B normal | pixel sampling/aliasing evidence; C uses A mask evaluation, no extra low-res matrix |
| K6 | split / front32 | off, A, B, C normal | actual manifest partition keys, priorities, crop offsets; sign sprite color/depth unchanged, wall detailed; test-only depth recomposition at overlapping known points matches combined K5 A/B; for C compare the same numeric expectations, not a new whole-view render |

25 produce invocations in this schedule (counting K5 twice and K1/K2 multi-view as one invocation each; one more ordinary preview smoke call is sufficient). K1–K6 are bounded evidence requirements, not a regression suite or an invitation to add axes. Run a small direct preview of combined at front32 with one viable candidate and compare with its one-partition production output after accounting for the documented crop/padding; if all candidates fail, record baseline preview and concrete failures instead. Decode with `tests/support/png.ts` (actual module import is `tests/support/png`), compare decoded bytes rather than encoder-dependent PNG hashes. Inspect only representative resulting PNGs for obvious seams or aliasing. Do not run artistic refinement loops.

Retain a compact report and approximately 8 representative native **color** PNGs (baseline calibration front, A/B/C calibration front normal when available, A/B front16, one lit oblique, one split/turned example), plus small evidence excerpts if necessary to explain a failed case. Avoid contact sheets that upscale or hide actual resolution, large JSON dumps, raw buffers and complete packages in Git. Retain all intermediate artifacts in owned scratch only, save the compact evidence outside the disposed profile before cleanup. Exact measurements are exploratory: record host/GPU/Three version if available, production invocation elapsed times (separate host startup), CPU texture generation time, render-pass counts, and known buffer/texture bytes; distinguish CPU submission timing from completed GPU readback and publication. Use the existing timings; no new benchmark framework, no mandatory repetitions. Do not infer cross-model/token or GPU-scale performance from one workstation.
