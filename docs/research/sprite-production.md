# Sprite production inside Blockbench

**Captured and updated:** 2026-12-13. **Evidence:** earlier public repository/documentation review and subsequent planning discussion; no production renderer or depth export tested. Exact upstream revisions were not retained; revalidate before selecting export architecture.

References: [RenasDemirbas/BlockBenchMCP](https://github.com/RenasDemirbas/BlockBenchMCP), [Render Model](https://blockbench-plugins.readthedocs.io/en/latest/render_model/about.html), [Jason Gardner MCP](https://github.com/jasonjgardner/blockbench-mcp-plugin/), [Speaway Blockbench plugins](https://speaway.com/articles/speaway-blockbench-plugins), [Turnsprite](https://mossbackstudio.com/tools/turnsprite/).

The prior discussion identified documented viewport/offscreen screenshots, camera control, animation frame sampling and batch export options. RenasDemirbas documentation described pixel_art render/export_sheet, directional animation sheets, atlas metadata and consistent pivots/scale. These are candidate reference capabilities, not proven production guarantees; exact invocation, image quality, metadata, licensing and integration are unverified. External tools are references only, not pipeline components.

**Planning update:** the language and production conventions are now specified in [project authority](../specs/sprite-production.md). The earlier proposals and unresolved convention questions below are retained as historical rationale, not current open requirements.

## Agreed product direction

Produce actual game-ready 2D sprites entirely inside Blockbench; agent screenshots alone are insufficient. No Blender or external rendering pipeline. The owner agreed to pursue reusable animations, modular appearance and a layered sprite runtime with fixed semantic layers and per-pixel depth where feasible. Permit intentional layer splitting where needed to handle occlusion. This is the preferred design direction, not a verified renderer or a fixed runtime/shader contract.

Layer membership is orthogonal to the rig hierarchy. One semantic appearance component can involve multiple bones and can produce multiple named sublayers; multiple layers may follow the same bone. A backpack body and straps, coat panels or foreground chair armrests illustrate explicit splitting. Avoid assuming that a semantic layer always maps to one texture or a universal foreground/background partition. Actual layer names and ordering are not decided.

Each independently produced compatible layer should have synchronized color/coverage and per-pixel depth data. Fixed semantic layers establish logical composition and may provide deterministic tie-breaking; per-pixel depth resolves geometric visibility. Distinguish fixed semantic ordering from absolute painter's order: a near opaque surface should not be hidden just because another semantic layer is normally drawn later. Exact tie handling remains open.

## Compatibility and depth rationale

Independent sprite layers avoid generating each combination of clothing, body, equipment and other appearances as a single atlas. All compatible layers must correspond to the same concrete rig evaluation, animation sample time, direction, camera, scale and origin. Compatible semantic rigs with different proportions are not automatically interchangeable as already-rendered layers.

Candidate shared conventions to resolve during product design:

- Orthographic projection and identical camera orientation for corresponding directions.
- Common physical scale and pixels per world unit, independent of source geometry voxel density.
- Consistent sprite registration, crop offsets and asset origins; independent auto-fit would break compatibility.
- Consistent depth reference, units, sign, range and precision. Prefer linear camera-axis depth relative to a shared asset origin, rather than independently normalizing each sprite's depth buffer. Independent normalization makes depth comparison invalid.
- Synchronized frame sampling, frame durations, atlas placement/metadata and coverage masks for color and depth.

Depth-aware composition between separate interacting objects may be possible if their world-space origin offsets are transformed into the same depth reference. This is a potential extension, not a selected runtime contract.

## Orientation and camera configuration rationale (2026-12-13)

Independent camera selection by each agent would undermine collection consistency. The owner agreed to a canonical asset front and shared scriptable production profiles, with explicit named or evenly spaced azimuths, configurable elevation (including exact vertical), and lighting reference spaces. An oriented rig anchor can make forward direction explicit; labeled rest-pose previews help the agent inspect visual correctness without a mandatory approval gate. The mathematical camera basis and profile syntax are now specified in [production authority](../specs/sprite-production.md); anatomy conventions are in [DSL semantics](../specs/dsl-semantics.md). These are agreed design conventions, not evidence that the actual host renders them correctly.

## Limitations and alternatives

A single depth value per pixel stores one visible surface within a layer. For opaque/cutout geometry that is usually sufficient if color and depth are exported consistently and layers are not pre-occluded by absent optional components. Translucent or multilayer surfaces may require separate passes or explicit ordering. Layer splitting can address selected interleaving and transparency cases but does not automatically solve arbitrary translucency. Geometry intersections, equal-depth surfaces and coverage edges must also be considered.

Alternatives retained for comparison: fixed painter's order (simple but fails interleaving); per-frame ordering (still not per-pixel); combination-dependent occlusion masks; per-pixel depth; combined render (correct visibility for that combination but multiplicative variant cost). Fixed semantic layers with depth are the preferred direction, subject to feasible Blockbench production and practical runtime cost.

Runtime remains sprite-based: no runtime voxel data, meshes, skeletal animation or IK is required by this direction. Depth sampling may increase texture memory/bandwidth; the asset bench produces the required artifacts, not the game renderer.

## Open production decisions

Exact rendering/export implementation and Blockbench hooks for color and depth, layer partitioning and tie priority, depth encoding/precision and edge/transparency policy, rendering profile, projection angle, direction counts, resolution, lighting, animation sampling, atlas packing and metadata, compatibility contracts, performance and artistic quality remain open. Normal, material-ID/recoloring, emission and shadow channels are candidates only, not adopted requirements.

Revalidate with the installed host, actual renderer/API and representative assets when planning and delivering product capabilities. Do not impose a separate minimal static sprite milestone solely to constrain the vision.

**Authority impact (2026-12-13):** the agreed direction and detailed planning conventions have been promoted into the [product specifications](../specs/sprite-production.md) and [architecture](../ARCHITECTURE.md). Earlier tentative syntax and convention questions above are historical rationale, superseded where the authority settles them. Host feasibility and actual asset quality remain unverified. M0001 scope is unchanged.
