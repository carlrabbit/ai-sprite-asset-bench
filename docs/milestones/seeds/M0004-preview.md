# M0004 planning seed — asymmetric preview and lighting

Purpose: independent small pixel/camera oracles for the existing DSL and real Blockbench render boundary. These inputs are planning seeds, not active test source. Grammar/semantics checked by inspection; expected maps calculated analytically, not compiled or rendered by planner. Adapt to shared fixtures during implementation. Also reuse the existing articulated-character worked example, M0003 transform and IK/alignment seeds; do not create a second large asset library.

## library/shape.voxel

```text
material red
    color #C04020
material green
    color #20A040
material blue
    color #2040C0
geometry asymmetric
    size 2 2 2
    density 1
    point red at 0 0 0
    point red at 1 0 0
    point green at 0 1 0
    point blue at 1 0 1
```

## preview.voxel

```text
import "library/shape.voxel" as s
rig_contract shape_contract
    bone root parent none
    anchor origin on root
rig shape_rig
    contract shape_contract
    bone root
        position 0 0 0
    anchor origin
        position 0 0 0
appearance shape_appearance
    rig shape_rig
    layer body
        priority 0
        part shape
            geometry s.asymmetric
            attach root
asset shape
    appearance shape_appearance
pose shifted
    contract shape_contract
    translate root 1 0 0
composition rotated_pair
    instance a
        asset shape
    instance b
        asset shape
        position 5 0 0
        rotation 0 180 0
```

## profiles.voxel

```text
production flat
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
        depth
production top
    projection orthographic
    elevation 90
    views
        overhead 0
        rotated 90
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
production bottom
    projection orthographic
    elevation -90
    views
        below 0
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
production world_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space world
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
production asset_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space asset
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
production camera_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space camera
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
```

Use snapshot keys matching the headings and entries `preview.voxel` and `profiles.voxel`. The library is reached by explicit import; verify disk acquisition preserves subdirectory key. Select `preview.voxel#shape` and `profiles.voxel#flat`. No source-wide auto discovery required.

## Exact flat color and registration oracles

Four opaque unit cubes, origin (0,0,0), physical bounds [0,2] in all axes. R=#C04020, G=#20A040, B=#2040C0, dot=transparent. Each letter represents a 4×4 block of pixels at 4 px/physical unit. Rows top to bottom, columns left to right, 8×8 occupied-bounds crop before optional integer transparent padding. Offset is integer top-left pixel coordinate relative to projected origin. Exact opaque interior samples and transparent cell interiors distinguish orientation, occlusion, row inversion, and bad color conversion. Under binary no-AA capture the entire block map should agree; don't use the renderer itself as the oracle.

| Profile/view | Camera side | Pixel rows | Crop offset |
|---|---|---|---|
| flat/front | +Z | `G.`, `RB` | (0,-8) |
| flat/left | +X | `.G`, `BR` | (-8,-8) |
| flat/back | -Z | `.G`, `RR` | (-8,-8) |
| flat/right | -X | `G.`, `RB` | (0,-8) |
| top/overhead | +Y, azimuth 0 | `GR`, `.B` | (0,0) |
| top/rotated | +Y, azimuth 90 | `.G`, `BR` | (-8,0) |
| bottom/below | -Y | `.B`, `RR` | (0,-8) |

Derivation: front looks from +Z, so blue cube at (1,0,1) obscures the red cube at (1,0,0). Back looks from -Z and reverses X; red occludes blue. Left R=-Z and right R=+Z; +Y top at az0 has R=+X, U=-Z, so +Z appears down. At az90 top has R=-Z, U=-X. Bottom sees red under green and U=+Z. Nearest covered pixels opaque, uncovered alpha zero. If padding p on all sides, dimensions 8+2p and offsets subtract p in both axes; inspect the same original projected lattice. For pose shifted, front mask unchanged and offset X increases by 4, not silently recentered; orientation rest must still give original offsets. A named subset such as back/front uses profile declaration ordering (or documented ordered selection consistent with milestone), never independently changes angle/scale. At higher PPU the same unit face scales accordingly.

## Lighting contrasts

Use interior samples, not ambiguous edges. Under world_lit, +Z front-facing surfaces in front view have full directional incidence, back-facing surfaces seen from back get no directional contribution; alpha/geometry unchanged. camera_lit in front and back: each camera-facing face gets full incidence because +camera Z maps to C; compare known material samples. asset_lit for rotated_pair viewed from +Z: instance a receives light from +Z, b's evaluated root orientation rotates local +Z to -Z, so b's +Z-facing visible surfaces get no directional contribution; world_lit lights both. Composition uses common origin/scale; no per-instance auto-fit. If checking black zero-ambient pixel sample, alpha remains 255. No intermediate color-math aesthetic formula prescribed; verify deterministic behavior consistent with documented convention. Add a root rotation contrast if the adapter separately converts root and placement. These contrasts catch world-only lighting masquerading as all spaces.

Use existing asymmetric noncommuting transform/IK seeds for stronger world transform and evaluated-pose proof. For example, the real-host IK seed hand tip has gold material and a known reachable end pivot, compare its projected native pixel region to the independent target coordinate and rest location using the chosen profile. No mandatory pixel-perfect full-model snapshot.

## Artifact and transport contrasts

For MCP use the same three source documents as in-memory snapshot and as actual disposable files in a directory with a space in its name; separate profile entry and nested library path. A broken import or invalid point should produce DSL source span and leave open project count unchanged. Return at least one real PNG as MCP image content and compare decoded pixels/metadata to direct editor operation; when file outputs requested, compare saved bytes. Reuse the current A1 temporary run directory and owned editor; no committed PNGs. 
