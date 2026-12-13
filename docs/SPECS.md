# Product scope

## Established intent (2026-12-13)

- Focus on voxel assets and Blockbench. Do not build an independent asset editor.
- Enable AI-first asset authoring with spatially readable textual representations of voxel geometry and colors. General-purpose AI agents are the intended authors; dedicated commercial asset generation services are not a prerequisite.
- Produce game-ready 2D sprites, not just screenshots for visual agent feedback. Actual asset production and rendering must remain within Blockbench; no Blender or separate renderer.
- The intended product includes animation and coordinated interactions; their architecture and formats remain open.
- No reverse transport of manual editor edits back into the AI authoring representation is required.
- The project's own code is MIT-licensed. Reuse third-party software only under compatible terms; preserve required notices.

## Not decided

The authoring grammar and resolution, geometry representation details, articulation and animation design, persistent asset ownership (including any role for .bbmodel), MCP transport and implementation, plugin dependency choices, rendering/export contract, runtime metadata, and the complete product delivery scope must be discussed during subsequent product planning. The examples and preferences in research are not requirements.

Do not constrain later planning to a minimal feature slice. Plan coherent product capabilities according to the agreed vision; do not require a separate disposable feasibility project merely to prove established techniques.

M0001 is technical initialization only; it does not design or implement any of these product capabilities.
