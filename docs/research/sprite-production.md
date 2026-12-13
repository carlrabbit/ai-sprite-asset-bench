# Sprite production inside Blockbench

**Captured:** 2026-12-13. **Evidence:** earlier public repository/documentation review; not executed. Exact upstream revisions were not retained; revalidate before selecting export architecture.

References: [RenasDemirbas/BlockBenchMCP](https://github.com/RenasDemirbas/BlockBenchMCP), [Render Model](https://blockbench-plugins.readthedocs.io/en/latest/render_model/about.html), [Jason Gardner MCP](https://github.com/jasonjgardner/blockbench-mcp-plugin/), [Speaway Blockbench plugins](https://speaway.com/articles/speaway-blockbench-plugins), [Turnsprite](https://mossbackstudio.com/tools/turnsprite/).

The prior discussion identified documented viewport/offscreen screenshots, camera control, animation frame sampling and batch export options. RenasDemirbas documentation described pixel_art render/export_sheet, directional animation sheets, atlas metadata and consistent pivots/scale. These are candidate reference capabilities, not proven production guarantees; exact invocation, image quality, metadata, licensing and integration are unverified. External tools are references only, not pipeline components.

Established owner intent: produce actual game-ready 2D sprites entirely inside Blockbench; agent screenshots alone are insufficient. No Blender or external rendering pipeline.

Potential design dimensions: transparent output, shared world scale, stable origin/pivot, orthographic camera/elevation and viewing directions, resolution, lighting, frame durations, packing/metadata, material/depth/shadow passes, atlas consistency, static/animated/interactive assets. Independent auto-fit may lead to incompatible scale. These are questions and rationale, not export acceptance criteria or a fixed profile.

Open: exact production format and renderer/export implementation, interaction layering, render profiles, game engine metadata, animation sampling, artistic quality. Decide after initialization as part of full product vision, not a minimal static export milestone.
