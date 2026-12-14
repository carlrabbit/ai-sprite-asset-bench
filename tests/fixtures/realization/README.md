# M0003 realization test seeds

These small source snapshots are authored planning fixtures for unit and real-host tests. Import the functions from [seeds.ts](seeds.ts); each returns fresh source strings, without filesystem fixtures or editor dependencies. They are not product assets, a native golden file library or a separate verification framework. Use the actual DSL compiler and product operation. The existing five-document worked example remains the representative integrated seed; move/re-export its current extractor to shared fixtures if helpful, rather than duplicating it.

## Voxel seed (geometry.voxel)

- `solid`: 27 red cells, exactly one box [0,0,0] to [3,3,3) (upper endpoint exclusive), density 4, physical size (0.75,0.75,0.75).
- `mixed`: dimensions (3,2,2), density 2, physical origin offset (0.25,0.5,0.75). Exact occupied coordinate/material pairs (declaration IDs prefixed with geometry.voxel#): red at (0,1,0), (0,0,0), (1,0,0), (0,0,1); same_red at (1,1,0); blue at (1,1,1). Six cells, three material identities even though two have equal RGB. Full volume physical extent is [-0.25,-0.5,-0.75] to [1.25,0.5,0.25). Reconstruct the union of boxes and count each cell exactly once; do not require a particular optimal decomposition for the mixed case.
- `empty`: no occupied cells, no boxes. Repeat pure decomposition calls to check deterministic output. Inputs are tiny; additional hollow or sparse contrast can be inline if needed.

## Transform seed (transform.voxel)

Right-handed physical coordinates and fixed-axis Euler convention as in DSL semantics. Compare actual native points/frames converted back to physical units, not stored editor fields or adapter-computed expected values. In these fixtures all rotations are exact quarter-turns, so allow only ordinary host floating point error. Selected independent expectations:

| Observation                                       | Expected physical value                              |
| ------------------------------------------------- | ---------------------------------------------------- |
| block local lo, hi (two opposite labeled corners) | (-0.25,-0.5,-0.75), (0.75,0,-0.25)                   |
| standalone root pivot                             | (1,2,3)                                              |
| standalone child pivot                            | (0,4,3)                                              |
| standalone plate origin                           | (2,4,4)                                              |
| standalone plate transformed lo corner            | (2.25,3.25,3.5)                                      |
| standalone plate transformed hi corner            | (1.25,3.75,4)                                        |
| standalone socket position                        | (2,5,3)                                              |
| standalone socket basis X,Y,Z                     | (-1,0,0), (0,0,1), (0,1,0)                           |
| pair.a root pivot                                 | (13,2,-3)                                            |
| pair.a child pivot                                | (13,4,-2)                                            |
| pair.a plate lo corner                            | (13.5,3.25,-4.25)                                    |
| pair.a socket position                            | (13,5,-4)                                            |
| pair.a socket basis X,Y,Z                         | (0,0,1), (1,0,0), (0,1,0)                            |
| pair.b child pivot                                | (-3,5,5)                                             |
| pair.b socket position                            | (-1,6,5)                                             |
| aligned.marker instance origin                    | (14,5,-4)                                            |
| aligned.marker plug frame                         | same position and all basis axes as aligned.a.socket |
| posed.a child pivot                               | (13,5,-2)                                            |
| posed.a socket position                           | (14,5,-4)                                            |
| posed.b socket position                           | (-1,6,5), unchanged                                  |

Derivation: root Rz90 maps (x,y,z) to (-y,x,z); child world rotation Rz90*Rx90 maps to (z,x,y); plate/socket world rotation Rz90*Rx90*Ry90 maps to (-x,z,y). Instance a maps (x,y,z) to (z+10,y,-x-2). Pose adds (1,0,0) in the root frame and postmultiplies child's rest rotation by Rz90. Alignment multiplies the target frame by inverse own plug frame; marker placement basis X,Y,Z is (-1,0,0),(0,0,1),(0,1,0), hence marker origin is target position plus (1,0,0). Compare the actual frame basis vectors or equivalent quaternions up to sign, not Euler component equality.

Partition IDs shell, trim, trim/default contain plate, base_pin, child_pin respectively; trim and trim/default share priority 10. Membership spans root and child for the semantic trim layer, and explicit default is not the direct partition. The variant replaces only shell, using pin (density 4, teal) instead of block (density 2, copper); trim stays unchanged. Two instances share source names but not native identities. Test regeneration with the same target ID after a small source edit (e.g. change copper color or replace the plate geometry reference); do not introduce a separate regeneration seed unless a concrete need arises.

## IK seed (ik.voxel)

Chain shoulder -> elbow -> hand has physical segment lengths 1 and 0.75. Rest shoulder, elbow, hand in asset space: (1,1,2), (1,1,1), (1,1,0.25). Root rotation Ry90 and position (1,0,2) give nonidentity target-local space. Instance rotation Rz90 and position (4,0,3) give a separate nonidentity composition space.

| Observation                                               | Expected physical value |
| --------------------------------------------------------- | ----------------------- |
| rest_scene shoulder                                       | (3,1,5)                 |
| rest_scene elbow                                          | (3,1,4)                 |
| rest_scene hand/grip                                      | (3,1,3.25)              |
| sibling, all scenes                                       | (4,2,5)                 |
| pole, composition space                                   | (3,3,5)                 |
| local_scene / asset_scene / target_scene hand/grip target | (2,1,4)                 |
| unreachable target in composition space                   | (3,1,-5)                |

The reachable target is sqrt(2) from the shoulder, strictly within the 1.75 maximum reach, and the pole is not collinear. All three target declarations describe the same physical point; compare endpoint and pole-side consistency, actual segment lengths, unchanged sibling and restoration to rest. A correct bend is toward the pole's positive composition Y direction (elbow Y > 1 in the ideal pole plane, subject to measured native tolerance). Do not require an exact quaternion or joint location from a particular solver implementation. Unreachable target lies 10 units from the shoulder, exceeding total reach; require a meaningful unsatisfied diagnostic, not exact contact.

The host tolerance is to be measured against the actual installed Blockbench, documented and proportionate; these expected physical targets are not an arbitrary new product validation threshold.

## Generated artifacts

Use fresh source snapshots and disposable native projects per independently runnable scenario. Save .bbmodel and any needed textures under that run's owned ignored .tmp directory; never commit them or use a previously generated file as a prerequisite. Persistence tests create and reopen their own file. Reuse the editor process and loaded product plugin across selected groups where safe, but do not share mutable project state or rely on scenario order. See M0003 A1 and engineering policy for selective execution.

## Additional independently derived values (M0003)

Hand-derived while writing the host oracles (not produced by the implementation): standalone posed child pivot (0,5,3), socket (2,5,4), posed basis X->(0,0,1), Y->(-1,0,0), Z->(0,-1,0), standalone sibling (2,0,2), unposed plate low corner (-0.75,4.25,5.5). Source note: the point declaration syntax is `point a at 0 0 0`. No mistakes were found in the supplied seeds or expected tables; the real host agreed with every README value (IK end error about 6e-5 physical units).
