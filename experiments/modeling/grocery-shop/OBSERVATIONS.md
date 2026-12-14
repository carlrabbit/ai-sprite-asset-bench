# ChatGPT experiment — evidence status

Authored a complete first-pass source bundle on 2026-12-14 using ChatGPT GPT-6.2. This is the independent design, not the result of the agent-led PR.

## Evidence available

- Five .voxel source documents, 23 concrete geometry definitions, 8 base assets plus one roof-off variant (building, pavement, shelf, checkout, cooler, crate, bin, person), four compositions and seven named preview profiles.
- During source construction, checked that each geometry operation has ordered positive extents on its declared voxel grid, references a known material, maps into its computed bounding volume, and leaves each geometry nonempty. Summed 1,505,364 bounded grid cells and 112,224 occupied cells across unique geometry definitions (386 fill/remove operations). These are authoring-time checks, not results from the product compiler, mesher or Blockbench.
- Reviewed syntax against the repository's DSL grammar and worked example. No product files modified, no external reference assets used.

## Blocker / remaining evidence

This chat does not have access to the user's running Blockbench desktop or local MCP bridge. The actual DSL compiler has **not** been run here; the files are not yet compiler-validated. No actual Blockbench model, preview PNG, visual inspection or iteration exists yet. Do not treat this PR as verified or game-ready. There is deliberately no substitute external render.

For a local follow-up, use the exact source as committed first. Run MCP status, validate the five-file workspace with scene.voxel as entry, realize and capture representative profiles listed in CHATGPT-DESIGN.md. Record diagnostics and unmodified first-pass previews before any corrections so that the comparison with the agent-led experiment remains meaningful. If needed, put corrections/visual iterations in separate commits. No product changes or full regression suite.
