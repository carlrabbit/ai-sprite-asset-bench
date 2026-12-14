// Small, immutable-by-convention source seeds. Each caller gets a fresh snapshot.
// These are authored inputs, not generated native model snapshots.
export function voxelSeed(): Record<string, string> {
  return {
    "geometry.voxel": `material red
    color #A04030
material same_red
    color #A04030
material blue
    color #3050A0
geometry solid
    size 3 3 3
    density 4
    fill red all
geometry mixed
    size 3 2 2
    density 2
    origin 0.25 0.5 0.75
    palette
        R red
        S same_red
        B blue
    slices z
        0
            RS.
            RR.
        1
            .B.
            R..
geometry empty
    size 2 2 2
    density 8
`,
  };
}

export function transformSeed(): Record<string, string> {
  return {
    "transform.voxel": `material copper
    color #B87333
material teal
    color #287F83
geometry block
    size 2 1 1
    density 2
    origin 0.25 0.5 0.75
    fill copper all
geometry pin
    size 1 1 1
    density 4
    fill teal all
rig_contract hinge
    bone root parent none
    bone child parent root
    anchor socket on child
rig hinge_rig
    contract hinge
    bone root
        position 1 2 3
        rotation 0 0 90
    bone child
        position 2 1 0
        rotation 90 0 0
    anchor socket
        position 1 0 2
        rotation 0 90 0
appearance hinge_appearance
    rig hinge_rig
    layer shell
        priority 0
        part plate
            geometry block
            attach child
            position 0 1 2
            rotation 0 90 0
    layer trim
        priority 10
        part base_pin
            geometry pin
            attach root
        sublayer default
            part child_pin
                geometry pin
                attach child
appearance teal_variant
    based_on hinge_appearance
    replace layer shell
        priority 0
        part plate
            geometry pin
            attach child
            position 0 1 2
            rotation 0 90 0
asset hinge_asset
    appearance hinge_appearance
asset teal_asset
    appearance teal_variant
pose shifted
    contract hinge
    translate child 1 0 0
    rotate child 0 0 90
rig_contract marker
    bone root parent none
    anchor plug on root
rig marker_rig
    contract marker
    bone root
        position 0 0 0
    anchor plug
        position 1 0 0
        rotation 0 0 90
appearance marker_appearance
    rig marker_rig
    layer body
        priority 0
        part pin
            geometry pin
            attach root
asset marker_asset
    appearance marker_appearance
composition pair
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
    instance b
        asset hinge_asset
        position -3 1 2
composition aligned
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
    instance marker
        asset marker_asset
        align plug to a.socket
composition posed
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
        pose shifted
    instance b
        asset hinge_asset
        position -3 1 2
`,
  };
}

export function ikSeed(): Record<string, string> {
  return {
    "ik.voxel": `material gray
    color #777777
material gold
    color #D9A441
geometry joint
    size 1 1 1
    density 4
    fill gray all
geometry tip
    size 1 1 1
    density 8
    fill gold all
rig_contract arm
    bone root parent none
    bone shoulder parent root
    bone elbow parent shoulder
    bone hand parent elbow
    bone sibling parent root
    anchor grip on hand
    ik reach root shoulder end hand
rig arm_rig
    contract arm
    bone root
        position 1 0 2
        rotation 0 90 0
    bone shoulder
        position 0 1 0
    bone elbow
        position 1 0 0
    bone hand
        position 0.75 0 0
    bone sibling
        position 0 0 1
    anchor grip
        position 0 0 0
    ik reach
        pole 3 1 2
appearance arm_appearance
    rig arm_rig
    layer body
        priority 0
        part shoulder_joint
            geometry joint
            attach shoulder
        part elbow_joint
            geometry joint
            attach elbow
        part hand_joint
            geometry joint
            attach hand
        part sibling_joint
            geometry joint
            attach sibling
    layer trim
        priority 10
        part hand_tip
            geometry tip
            attach hand
asset arm_asset
    appearance arm_appearance
pose local_target
    contract arm
    target reach space local position 1 2 0
pose asset_target
    contract arm
    target reach space asset position 1 2 1
pose scene_target
    contract arm
    target reach space composition position 2 1 4
pose unreachable
    contract arm
    target reach space local position 10 1 0
composition rest_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
composition local_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose local_target
composition asset_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose asset_target
composition target_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose scene_target
composition unreachable_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose unreachable
`,
  };
}

/**
 * IK arm plus an oriented marker (plug anchor at local (1,0,0), rotated 90 about Z), composed so
 * that an anchor moved by a named IK pose takes part in alignment (A2 evaluated-anchor cases).
 * Reuses the IK seed's arm declarations unchanged.
 */
export function alignSeed(): Record<string, string> {
  const arm = (ikSeed()["ik.voxel"] as string).split("\ncomposition ")[0];
  return {
    "align.voxel": `${arm}
rig_contract marker
    bone root parent none
    anchor plug on root
rig marker_rig
    contract marker
    bone root
        position 0 0 0
    anchor plug
        position 1 0 0
        rotation 0 0 90
appearance marker_appearance
    rig marker_rig
    layer body
        priority 0
        part pin
            geometry tip
            attach root
asset marker_asset
    appearance marker_appearance
composition grip_follow
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose asset_target
    instance tool
        asset marker_asset
        align plug to actor.grip
    instance bystander
        asset marker_asset
        position 9 9 9
composition grip_rest
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
    instance tool
        asset marker_asset
        align plug to actor.grip
composition arm_follows_post
    instance post
        asset marker_asset
        position 6 0 1
        rotation 0 90 0
    instance actor
        asset arm_asset
        pose asset_target
        align grip to post.plug
composition scene_follow
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        pose scene_target
    instance tool
        asset marker_asset
        align plug to actor.grip
composition coupled
    instance post
        asset marker_asset
        position 6 0 1
        rotation 0 90 0
    instance actor
        asset arm_asset
        pose scene_target
        align grip to post.plug
`,
  };
}
