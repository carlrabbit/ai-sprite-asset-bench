# Animation and interactions

**Captured:** 2026-12-13. **Evidence:** conceptual reasoning informed by Blockbench's documented hierarchy/animation facilities; not tested.

True voxel grids work for discrete geometry; articulated voxel-style objects can use independently transformed parts with pivots and parent relationships. This permits rotated parts during animation, but joint gaps and clipping can arise. Named skeletons, reusable animations and compatible geometry may reduce variation cost. Keyframe animation, attachment points, target poses, and potentially IK are candidate techniques. Rigid voxel-derived parts need not remain on the original integer grid during animation.

Examples discussed: opening a cupboard, carrying a crate, sitting on a chair, hammering, machinery, and harvesting. Coordinated character and object motion could be authored and previewed together. For a sprite-only runtime, arbitrary runtime IK is not automatically available; pre-baked synchronized animations, composited layers or another representation are alternative approaches, each with different constraints and combinatorics.

Open: source representation of geometry and motion, part identity, animation authoring format, interactions, synchronization, reusable rig conventions, editor preview/export, and whether native .bbmodel should be persistent. Owner explicitly deferred these decisions; no native serialization requirement, custom animation grammar, rig or export contract has been adopted.

Revalidate technical capabilities during product planning using [Blockbench](https://github.com/JannisX11/blockbench) and selected APIs; evaluate motion and actual produced assets during delivery.
