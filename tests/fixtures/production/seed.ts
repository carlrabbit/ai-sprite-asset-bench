// M0006 production seed: a tiny authored asset whose partitions have independently known depths.
// Expected pixels, depths and metadata are derived by hand from this source (and the camera
// contract), never from the renderer.
//
// Front view (azimuth 0, elevation 0, +Z toward the camera, screen-right +X, 4 pixels per unit),
// cells are 1 unit, the image is 8 x 4 pixels at offset [0, -4]:
//
//        x in [0,1]  (pixels 0..3)                    x in [1,2]  (pixels 4..7)
//   body   front cell, green, face z=3  (q 57343)      rear slab, red, face z=1 (q 40959)
//          (hides the rear slab's left half)
//   cover  -                                           blue cell z in [1,2], face z=2 (q 49151)
//   decal  a (yellow) and b (magenta) cells z in [2,3], face z=3, coplanar with body.front
//
// priorities: body 0, cover 1, decal 2 (sublayers a and b inherit it). Back view (azimuth 180):
// screen-right is -X, depth is -z: the rear slab is nearest everywhere in `body`, hiding its own
// front cell, so the same partition shows different color and depth than from the front.

export const MATERIAL_RGB: Record<string, [number, number, number]> = {
  red: [0xc0, 0x40, 0x20],
  green: [0x20, 0xa0, 0x40],
  blue: [0x20, 0x40, 0xc0],
  yellow: [0xe0, 0xc0, 0x20],
  magenta: [0xc0, 0x20, 0xc0],
};

export function productionSeed(): Record<string, string> {
  return {
    "library/cells.voxel": `material red
    color #C04020
material green
    color #20A040
material blue
    color #2040C0
material yellow
    color #E0C020
material magenta
    color #C020C0
geometry slab
    size 2 1 1
    density 1
    point red at 0 0 0
    point red at 1 0 0
geometry green_cell
    size 1 1 1
    density 1
    point green at 0 0 0
geometry blue_cell
    size 1 1 1
    density 1
    point blue at 0 0 0
geometry yellow_cell
    size 1 1 1
    density 1
    point yellow at 0 0 0
geometry magenta_cell
    size 1 1 1
    density 1
    point magenta at 0 0 0
`,
    "stack.voxel": `import "library/cells.voxel" as c
rig_contract stack_contract
    bone root parent none
    anchor origin on root
rig stack_rig
    contract stack_contract
    bone root
        position 0 0 0
    anchor origin
        position 0 0 0
appearance stack_appearance
    rig stack_rig
    layer body
        priority 0
        part rear
            geometry c.slab
            attach root
            position 0 0 0
        part front
            geometry c.green_cell
            attach root
            position 0 0 2
    layer cover
        priority 1
        part cover_cell
            geometry c.blue_cell
            attach root
            position 1 0 1
    layer decal
        priority 2
        sublayer b
            part b_cell
                geometry c.magenta_cell
                attach root
                position 0 0 2
        sublayer a
            part a_cell
                geometry c.yellow_cell
                attach root
                position 0 0 2
asset stack
    appearance stack_appearance
// Moves the root +2 in X over 0.8 s (looping: one cycle; events pair at 0 and 0.8).
animation drift
    contract stack_contract
    duration 0.8
    loop true
    translate root
        at 0 0 0 0
        at 0.8 2 0 0
    event at 0 step "L"
    event at 0.4 mid
    event at 0.8 step "L"
    event at 0.8 end
animation drift_once
    contract stack_contract
    duration 0.8
    loop false
    translate root
        at 0 0 0 0
        at 0.8 2 0 0
// Moves the root toward the camera: the front faces leave a [-4, 4] depth range after frame 0.
animation approach
    contract stack_contract
    duration 0.8
    loop false
    translate root
        at 0 0 0 0
        at 0.8 0 0 3
`,
    "profiles.voxel": `production sprites
    projection orthographic
    elevation 0
    views
        front 0
        back 180
    pixels_per_unit 4
    fps 2.5
    depth_range -4 4
    channels
        color
        depth
production sprites_color
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range -4 4
    channels
        color
production narrow
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range -1 1
    channels
        color
        depth
production oblique
    projection orthographic
    elevation 30
    views
        iso 45
    pixels_per_unit 8
    fps 2.5
    depth_range -4 4
    channels
        color
        depth
production edge_out
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range -4 2.99999
    channels
        color
        depth
production edge_on
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range -4 3
    channels
        color
        depth
production collapsed
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range 1 1.00000001
    channels
        color
        depth
production occluded_far
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 4
    fps 2.5
    depth_range 0.5 3.5
    channels
        color
        depth
`,
  };
}

export const PRODUCTION_ENTRIES = ["stack.voxel", "profiles.voxel"] as const;

/** Test-only profile for the unchanged worked example: two directions, low scale, 2.5 fps. */
export const EXAMPLE_PROFILE = `production quick
    projection orthographic
    elevation 45
    views
        front 0
        back 180
    pixels_per_unit 8
    fps 2.5
    depth_range -4 4
    lighting_space world
    ambient 1
    channels
        color
        depth
`;
