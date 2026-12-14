# Experimental physical scale and sampling

These are trial conventions for the modeling experiments, not product validation rules or a permanent game specification.

- One DSL physical unit represents one meter. Use Y up, +Z front, and ground Y=0. Center the shop's horizontal footprint on the origin; keep the same registration for variants.
- Reference adult height: 1.75 m. Build around credible physical dimensions; exaggerate selected features when readability warrants it, recording the choice.
- Start at 8 voxels/m (12.5 cm) for architecture, 16 voxels/m (6.25 cm) for detail. 4/m may be useful for very large structural pieces; 32/m for small details only when visible. Different geometry parts can use different densities.
- Prefer tightly bounded volumes and reusable geometry. The compiler uses dense volumes: doubling density across a fixed physical volume increases its cell count eightfold. Do not equate voxel density with output pixel resolution.
- Compare orthographic previews at 8, 16 and 32 pixels/m at the same camera/lighting. Compare elevations 30, 45, 60 and 90 degrees at a consistent scale; use the standard cardinal orientation sheet separately. Use an oblique azimuth (e.g. 45 degrees) for the angle comparison and front/side views when useful. These are exploratory profiles, not mandatory product defaults.
- Keep shared origin, scale and lighting for roof-on/off and reference-person comparisons. Label previews with the actual settings; contact-sheet enlargement does not change render resolution.
