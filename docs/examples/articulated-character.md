# Worked example — modular articulated character

**Non-normative design example:** 2026-12-13. A complete source bundle illustrating the grammar and semantic contract. It is executed by the unit tests (`tests/unit/dsl/example.test.ts` extracts the five documents from this file and compiles them through `src/dsl`, asserting concrete voxel and rig results; see [DSL guide](../DSL.md)). M0003–M0005 realize, evaluate and preview this example in the native editor; the full production package described below is the intended M0006 result. This intentionally exercises geometry density, imports, parameters, maps, concrete rig contracts, FK/IK, appearance variants, multi-asset composition and depth-layered production. The simple stylized proportions are illustrative, not an artistic style requirement.

## 1. Shared geometry and materials — geometry.voxel

```text
material skin
    color #C99C76
material cloth
    color #557C68
material blue_cloth
    color #5078A4
material trousers
    color #4C596C
material hair
    color #62452F
material eyes
    color #302B28
material oak
    color #9B754C

geometry block
    parameters
        width integer
        height integer
        depth integer
        surface material
    size $width $height $depth
    density 8
    fill $surface all

geometry torso
    use block
        width 4
        height 4
        depth 2
        surface skin
geometry arm
    use block
        width 1
        height 3
        depth 1
        surface skin
geometry hand
    use block
        width 1
        height 1
        depth 1
        surface skin
geometry leg
    use block
        width 2
        height 6
        depth 2
        surface trousers
geometry green_shirt
    use block
        width 4
        height 4
        depth 2
        surface cloth
geometry blue_shirt
    use block
        width 4
        height 4
        depth 2
        surface blue_cloth
geometry green_sleeve
    use block
        width 1
        height 2
        depth 1
        surface cloth
geometry blue_sleeve
    use block
        width 1
        height 2
        depth 1
        surface blue_cloth

geometry head
    size 6 6 5
    density 16
    palette
        S skin
        H hair
        E eyes
    fill skin all
    slices z
        0..3
            HHHHHH
            SSSSSS
            SSSSSS
            SSSSSS
            SSSSSS
            SSSSSS
        4
            HHHHHH
            SSSSSS
            SESSES
            SSSSSS
            SSSSSS
            SSSSSS

geometry crate
    size 3 3 3
    density 8
    fill oak all
    remove from 1 1 1 to 1 2 1
```

+Z is the face direction. Torso uses density 8 and head density 16, so their physical sizes are 0.5 x 0.5 x 0.25 and 0.375 x 0.375 x 0.3125 respectively.

## 2. Rig contract and concrete rig — humanoid.voxel

```text
rig_contract humanoid
    bone root parent none
    bone torso parent root
    bone head parent torso
    bone right_upper_arm parent torso
    bone right_forearm parent right_upper_arm
    bone right_hand parent right_forearm
    bone left_upper_arm parent torso
    bone left_forearm parent left_upper_arm
    bone left_hand parent left_forearm
    bone right_leg parent root
    bone left_leg parent root
    anchor forward on root
    anchor right_grip on right_hand
    anchor left_grip on left_hand
    ik right_arm root right_upper_arm end right_hand
    ik left_arm root left_upper_arm end left_hand

rig worker
    contract humanoid
    bone root
        position 0 0 0
    bone torso
        position 0 0.75 0
    bone head
        position 0 0.5 0
    bone right_upper_arm
        position -0.3125 0.4375 0
    bone right_forearm
        position 0 -0.375 0
    bone right_hand
        position 0 -0.375 0
    bone left_upper_arm
        position 0.3125 0.4375 0
    bone left_forearm
        position 0 -0.375 0
    bone left_hand
        position 0 -0.375 0
    bone right_leg
        position -0.125 0.75 0
    bone left_leg
        position 0.125 0.75 0
    anchor forward
        position 0 0 0
        rotation 0 0 0
    anchor right_grip
        position 0 0 0
    anchor left_grip
        position 0 0 0
    ik right_arm
        pole -0.8 0.8 -0.2
    ik left_arm
        pole 0.8 0.8 -0.2
```

The character faces +Z; anatomical right is -X and left is +X. The forward anchor marks that rest orientation without overriding the asset frame. The arm has two 0.375-unit segments and a joint at the hand origin. The leg parts are rigid in this example; the full language is not limited to this rig.

## 3. Appearance and variants — worker.voxel

```text
import "geometry.voxel" as g
import "humanoid.voxel" as h

appearance worker_green
    rig h.worker
    layer body
        priority 0
        part torso
            geometry g.torso
            attach torso
            position -0.25 0 -0.125
        part head
            geometry g.head
            attach head
            position -0.1875 0 -0.15625
        part right_upper
            geometry g.arm
            attach right_upper_arm
            position -0.0625 -0.375 -0.0625
        part right_lower
            geometry g.arm
            attach right_forearm
            position -0.0625 -0.375 -0.0625
        part right_hand
            geometry g.hand
            attach right_hand
            position -0.0625 -0.125 -0.0625
        part left_upper
            geometry g.arm
            attach left_upper_arm
            position -0.0625 -0.375 -0.0625
        part left_lower
            geometry g.arm
            attach left_forearm
            position -0.0625 -0.375 -0.0625
        part left_hand
            geometry g.hand
            attach left_hand
            position -0.0625 -0.125 -0.0625
    layer legs
        priority 20
        part right_leg
            geometry g.leg
            attach right_leg
            position -0.125 -0.75 -0.125
        part left_leg
            geometry g.leg
            attach left_leg
            position -0.125 -0.75 -0.125
    layer shirt
        priority 40
        sublayer torso
            part shirt_body
                geometry g.green_shirt
                attach torso
                position -0.25 0 -0.125
        sublayer sleeves
            part right_sleeve
                geometry g.green_sleeve
                attach right_upper_arm
                position -0.0625 -0.25 -0.0625
            part left_sleeve
                geometry g.green_sleeve
                attach left_upper_arm
                position -0.0625 -0.25 -0.0625

appearance worker_blue
    based_on worker_green
    replace layer shirt
        priority 40
        sublayer torso
            part shirt_body
                geometry g.blue_shirt
                attach torso
                position -0.25 0 -0.125
        sublayer sleeves
            part right_sleeve
                geometry g.blue_sleeve
                attach right_upper_arm
                position -0.0625 -0.25 -0.0625
            part left_sleeve
                geometry g.blue_sleeve
                attach left_upper_arm
                position -0.0625 -0.25 -0.0625

asset green_worker
    appearance worker_green
    footprint from -0.25 0 -0.125 to 0.25 0 0.125
asset blue_worker
    appearance worker_blue
    footprint from -0.25 0 -0.125 to 0.25 0 0.125
```

Both shirts share exactly the body geometry surface dimensions to illustrate deterministic depth ties: shirt priority wins. Real garments may have different shape and finer density; priority is not a substitute for actual depth. Shirt sublayers remain independent of bone hierarchy. Both variants reuse identical body/legs outputs when animation and production inputs match.

## 4. Shared motion library — motion.voxel

```text
import "humanoid.voxel" as h

pose ready
    contract h.humanoid
    rotate head 0 0 0

animation reach
    contract h.humanoid
    duration 0.8
    loop false
    pose ready
    rotate head
        at 0.0 0 0 0
        at 0.4 0 15 0
        at 0.8 0 15 0
    target right_arm space asset
        interpolation linear
        at 0.0 -0.3125 0.4375 0
        at 0.4 -0.35 0.9 0.35
        at 0.8 -0.35 0.9 0.35
    event at 0.4 contact
```

The final hand target is about 0.46 units from the shoulder (-0.3125,1.1875,0), within the 0.75-unit chain reach; actual native solver behavior and pole stability remain unverified. FK head motion and IK arm motion are combined. The same clip references a semantic contract and can be evaluated against other compatible rigs; already-rendered layers require concrete rig equality.

## 5. Static prop, coordinated composition and production — scene.voxel

```text
import "geometry.voxel" as g
import "worker.voxel" as w
import "motion.voxel" as m

rig_contract prop
    bone root parent none
    anchor handle on root
rig crate_rig
    contract prop
    bone root
        position 0 0 0
    anchor handle
        position 0.1875 0.375 0.1875
appearance crate_appearance
    rig crate_rig
    layer body
        priority 0
        part crate
            geometry g.crate
            attach root
asset crate
    appearance crate_appearance
    bounds from 0 0 0 to 0.375 0.375 0.375

composition green_reach
    duration 0.8
    instance actor
        asset w.green_worker
        play m.reach at 0
    instance prop
        asset crate
        position -0.5375 0.525 0.1625
    follow actor.right_arm to prop.handle during 0.4..0.8

composition blue_reach
    duration 0.8
    instance actor
        asset w.blue_worker
        play m.reach at 0
    instance prop
        asset crate
        position -0.5375 0.525 0.1625
    follow actor.right_arm to prop.handle during 0.4..0.8

production game
    projection orthographic
    elevation 45
    views
        front 0
        front_left 45
        left 90
        back_left 135
        back 180
        back_right 225
        right 270
        front_right 315
    pixels_per_unit 64
    fps 10
    depth_range -4 4
    lighting_space world
    ambient 1
    channels
        color
        depth
```

Here the prop handle is at (-0.35,0.9,0.35), matching the last authored target; follow overrides the IK target during contact. A moved or animated prop could supply a moving anchor. This prop is elevated deliberately to illustrate contact rather than realistic furniture placement.

## 6. Expected production result

Select either composition and the same game profile through the production operation; repeat the call for the other composition when producing both. The explicit view list is equivalent to directions 8. The profile uses flat color (ambient 1, no directional lights); a lit profile could declare light direction and intensity in the selected lighting_space. A standardized front/left/back/right preview at elevation 0 is independent of this production profile. The nonloop duration 0.8 seconds yields eight timed frames at 0.0 through 0.7 seconds and a terminal hold at 0.8 seconds, eight viewing directions. Actor partitions: body, legs, shirt/torso, shirt/sleeves; prop partition: body. There are 9 x 8 x 5 = 360 logical layer-frame-direction entries per composition, with matching color/depth where nonempty. Each nonempty entry publishes its individual color PNG and corresponding depth PNG. Empty entries have no image files. Model-owned partitions are preserved, offsets preserve common registration, and any atlas packing occurs in the consuming engine. The second composition changes only shirt appearance, allowing the other partitions to be reused in principle; deduplication/caching is not a requirement.

At direction 0 (front), camera azimuth is 0 and elevation is 45 degrees and scale 64 pixels/unit. Depth is shared within [-4,4] and encoded using the production contract; no per-layer normalization. The shirt wins exact body depth ties by priority, while actual nearer surfaces still win where limbs and props overlap. The manifest contains frame timing, layer priorities, root/anchor samples, contact event and authored footprint/bounds. No runtime voxel or rig evaluation is needed.

This is a specification walkthrough, not evidence of executable grammar or a Blockbench-rendered asset. Future milestone validation should use real assets and the actual host, not claim success based on the document alone.
