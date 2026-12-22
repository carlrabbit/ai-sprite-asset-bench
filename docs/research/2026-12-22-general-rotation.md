# General rotation — owner direction, 2026-12-22

Prioritize general rotation support before M0020 visual effects. This is a framework capability, not a particle-specific extension.

Investigate arbitrary rigid component orientations while retaining local voxel geometry and integer-centimeter authoring; existing skeletal animation already supports arbitrary rotations. Examine placement, region frames, occupancy/intersection, bounds/footprints, appearance bindings, geometry merging, native realization and depth output. Distinguish authored component transforms, animated transforms and production orientation sampling. Investigate configurable sampling of model orientations in addition to camera directions and animation time, relative orientation equivalences and lighting, metadata for sprite selection and actual resource costs. Do not imply continuous exact orientation from finite sprites.

No decision yet on spatial algorithm, public rotation representation, automatic placement search, sampling lattice or compatibility changes. Inspect sources and seed concrete numerical and visual references before implementation readiness. M0020 remains planning and should consume the accepted general capability.
