# DSL semantics

**Status:** authoritative planning baseline, 2026-12-13. [Grammar](dsl-grammar.md) defines syntax. This defines observable behavior, not an implementation algorithm.

## 1. Documents and resolution

The caller selects entry documents in a source workspace. Resolve explicit relative import paths against the importing file; normalize equivalent paths to the same document. No implicit directory discovery, mandatory layout, or global registry. Import aliases and local top-level declaration names must not collide. An unqualified reference resolves in its own document; alias.name resolves a declaration in that imported document (no implicit transitive export). Forward references are legal. Missing or ambiguous references, duplicate names, import cycles and semantic expansion cycles (geometry use/include or appearance based_on, etc.) are errors. Resolve against a consistent source snapshot. Declaration type must match use. Document IDs and source spans survive resolution for diagnostics. Repeated instantiation does not mutate referenced declarations.

## 2. Units and transforms

Right-handed, Y-up, +Z default forward. Positive rotation follows the right-hand rule. Angles in degrees, time in seconds, density in voxels per world unit. Voxel coordinates are integer indices; other spatial values are finite physical coordinates and may be fractional. A cell at index i along an axis covers [i/density,(i+1)/density), centered at (i+0.5)/density. Geometry origin is a physical offset subtracted from all these cell coordinates (default zero). Bounds are half-open in physical space; declared inclusive voxel regions are different.

Each bone's rest position locates its joint relative to the parent joint; its local origin is the rotation pivot. An anchor is a named rigid frame relative to its bone. A part's transform places the geometry's origin relative to its bone; geometry replacement must not move a joint. Instance transforms place the asset root frame in composition space. Column-vector convention: local transform T * R, parent world transform times child local transform. Euler rotation applies X, then Y, then Z about fixed local reference axes (matrix Rz * Ry * Rx); convert to equivalent host/quaternion representation. Compose transforms, do not add Euler vectors. Asset coordinate space is the instance's untransformed frame before its root bone transform; composition space includes instance placement. No implicit scaling with voxel density.

## 3. Geometry

Dimensions are positive integer XYZ extents; density positive. Initial volume empty. Palette symbols are single ASCII letters/digits; dot means empty and cannot be redefined. A palette may reference materials or inline RGB values. Material identity is declaration identity for named materials; identical inline RGB values share color identity. Color values are sRGB. No automatic interpolation or color reduction.

Slice orientation and exact full map dimensions:

| Fixed axis | Columns | Rows | Width x height |
|---|---|---|---|
| X | Z increasing from 0 | Y decreasing from sizeY-1 | sizeZ x sizeY |
| Y | X increasing from 0 | Z increasing from 0 | sizeX x sizeZ |
| Z | X increasing from 0 | Y decreasing from sizeY-1 | sizeX x sizeY |

Slice index/range is inclusive. Unspecified cells stay as they were (initially empty); each supplied slice writes its complete cross-section including empty dots. Multiple slice blocks and overlaps are legal; last operation wins. Reject unknown symbols, wrong map dimensions, reversed ranges and out-of-volume cells; do not clip or silently pad.

Operations execute in source order on the local grid:

- Fill and point overwrite occupied or empty cells with material. Remove sets cells empty, including already empty cells. Replace changes matching occupied materials only; nonmatching cells unchanged. All means declared volume. From/to is inclusive per axis and ordered.
- Include copies occupied cells of a resolved geometry at a destination cell offset; source origin does not shift indices for this cell-space operation. Source and target density must match; unlike-density geometry is composed as separate parts in physical space, not implicitly resampled. Source extents must fit the destination.
- Repeat snapshots the selected region, then copies its occupied cells at offset multiplied by 1 through count; count is the number of additional copies (nonnegative integer). Mirror snapshots the selected region and copies occupied cells reflected about the specified grid-boundary coordinate p on one axis: destination index = 2p - 1 - source index. p may be integer or half-integer so destination indices remain integral. Neither clears the source. Validate transformed region bounds; later writes win. Iterate repeat copies in increasing order; each copy is one-to-one.
- Geometry templates declare typed required parameters (integer, number, material). Substitute only a complete typed scalar slot in geometry fields/operations/inline palette, never string fragments, map symbols or arbitrary expressions. All parameters must be bound exactly once; no unknown bindings; integer accepted for number, not vice versa. A use declaration instantiates a concrete geometry without altering the template. Named material binding resolves in the caller's document; template-local refs resolve in the template's document. Bindings are concrete numbers or material references; the grammar does not permit a use inside an unbound template. No arithmetic, conditionals, loops or executable code.

A canonical semantic volume is discrete material cells, not necessarily a dense array or one Blockbench cube per voxel. Representation and meshing are implementation choices. Grid bounds and semantics are correctness rules, not arbitrary product size limits.

## 4. Rigs, appearances and assets

Contract has a single root, acyclic connected parent tree and uniquely named bones, anchors and IK chains in their respective categories. An anchor names its owning bone. An IK root must be a strict ancestor of its end; the chain is the unique root-to-end path. Rig provides concrete rest position/rotation per bone, anchor transforms, pole positions in asset space. Zero-length chain segments are invalid when needed for IK. Pole guides bend direction; it is not geometry.

A clip or pose names the contract, not concrete rig. A concrete rig satisfies exactly that contract's members and hierarchy; alternative rest transforms/proportions are allowed. Compatible rigs can reuse source animation, but semantic compatibility does not guarantee reachable targets, identical poses or interchangeable rendered layers. Re-evaluate motion for each concrete rig.

An appearance names the concrete rig. A part references concrete geometry and attaches to one bone, with zero default translation/rotation. Independent geometry density is allowed. Layer names are fixed semantic slots for a given appearance family; numeric priority is explicit (higher wins depth ties). A layer's direct parts form its default render partition; named sublayers split that partition into independent outputs. Sublayers inherit semantic priority; stable sublayer ID breaks remaining ties. Part names and sublayer names are stable within the respective scope. Bone order is unrelated to layer priority.

Variants use based_on, inherit the rig and layers, add new uniquely named layers, explicitly replace or remove existing named layers in source order. No implicit merge, multiple inheritance or rig change. Assets reference an appearance (thus its concrete rig) and may declare optional axis-aligned bounds and footprint. Footprint uses XZ extents at Y=0 (both Y values zero); bounds use XYZ ordered min/max. These are authored spatial metadata, not automatic physics or collision behavior. Static assets use a one-root rig with no animation.

## 5. Poses and animation

Time is continuous seconds. Pose/clip contract must match the instance rig. Rest pose is the default for unmentioned channels. Pose provides translation and rotation offsets from rest, plus optional IK targets. Translate offset is expressed in parent-local coordinates; rotate offset is applied after rest orientation (Rrest * Roffset). Root translation/rotation is ordinary explicit motion, not implicitly discarded.

Clip duration D > 0. Keys must be in [0,D], strictly increasing per track; each track targets a unique bone/property or IK chain. For each untracked channel, use the clip base pose's value if present, otherwise the instance pose's value if present, otherwise rest. This is channel replacement, not a blend. A track's first/last value holds outside its keyed interval; translation and target positions interpolate componentwise linearly, rotation uses shortest-path quaternion interpolation between the specified endpoint orientations. Step holds prior value until next key. To express a full turn, use intermediate keys. No implicit seam blending; loop samples wrap to [0,D), nonloop samples clamp to [0,D]. Event times in [0,D] (loop events at D equivalent to 0; do not emit twice). Multiple events at a time retain declaration order.

Evaluation starts from rest and baselines at each requested time, never from last sample. Evaluate FK, then active IK targets and constraints in dependency order. A target track/pose activates its chain; composition follow/plant overrides its target during the interval. Target space: asset = asset frame; local = chain root parent's frame (asset for a root without parent); composition = common scene frame (for standalone clip, identity instance). Convert target into the solver frame at evaluation time. Pole is transformed consistently. Active IK owns solved chain rotations; FK offsets on those rotations provide starting/baseline pose rather than an independent post-IK rotation override. Off-chain transforms remain FK. Target positions constrain end-effector origin, not arbitrary end orientation. Exact solver configuration and numerical tolerance depend on verified native host behavior; report unreachable targets and unsatisfied constraints rather than silently claim exact contact. Deterministic results for identical source, host and profile are required. Disjoint independent chains can solve separately; dependent chains must respect transform dependencies. Ambiguous overlapping writes or cyclic constraints must be diagnosed, not made evaluation-order accidents.

## 6. Composition

An instance references a concrete asset and optional initial transform, pose and clip starting at a declared time >= 0. Before clip start use instance pose/rest. Clip clock is composition time minus start; clip loops or holds by its declared rule. Composition duration is nonnegative and defaults to maximum clip end or constraint end, or zero for static; explicit duration may select a shorter/longer production interval. Multiple clips/instances can share motion. No runtime game state machine.

Align places an instance so its named anchor's full initial world transform equals the target instance anchor's transform at composition time zero (after initial pose/clip evaluation). Compute instance placement via target frame times inverse own anchor frame; explicit position/rotation cannot also specify a competing placement. Alignment is initial only, not a persistent joint. Align dependencies must be acyclic.

Follow targets the named IK chain's end-effector origin at another instance's named anchor position during inclusive [start,end]. Plant holds the chain's composition-space end position at start of interval, using its baseline pose at that instant before this plant applies. Preserve the target across random-access frame evaluation; do not integrate from prior sampled frame. Constraints apply after baseline animation targets and use current dependency transforms. Overlapping competing constraints on one chain and cyclic inter-instance dependencies are errors; require valid referenced instances/chains/anchors and nonnegative ordered times. The source defines motion, not automatic collision avoidance. End-effector orientation following, advanced retargeting and blending are not established beyond the stated position contract.

## 7. Diagnostics

Report malformed structure, syntax, unknown/mismatched refs, invalid map/region, unresolved parameter, invalid contract/pose/track, conflicting or unsatisfied constraints, and production incompatibility with specific context. Distinguish parse, resolve, evaluate, host and export failures. Include file, line/column span and relevant named declaration/member; provide expected/actual information when available. Diagnostics should be usable by agents, not merely a generic editor exception. Collect independent errors where feasible; avoid cascading false errors. Invalid source cannot be presented as successfully produced game assets. A host error is not proof the DSL is invalid.

The contract intentionally excludes general-purpose execution. No new resource limits or artistic approval gates are introduced by this specification.
