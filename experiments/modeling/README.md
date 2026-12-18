# Modeling and preview experiments

This is a disposable workspace for practical asset authoring with the existing voxel DSL, Blockbench plugin and MCP preview tools. It is not a product milestone or a proposed change to the production pipeline.

Use [the authoring guide](../../docs/AUTHORING.md), [DSL reference](../../docs/DSL.md) and [MCP guide](../../docs/MCP.md) from this branch.

Keep each experiment in its own subdirectory here. Collect the authored `.voxel` sources, representative PNG previews and brief observations about the results, including limitations or authoring friction when encountered. Record the agent/model and relevant preview settings when known. Retain intermediate iterations only when useful for understanding the result. Use Blockbench/MCP for the actual previews.

Avoid modifying product code, test fixtures or milestone documentation on this branch. Report product defects and improvement ideas as observations for separate follow-up. Use targeted DSL validation and actual visual inspection for the models; no full product regression suite is needed solely for adding experimental assets.

This branch is intended to remain separate from `main`. Close the draft PR and delete the branch when the experiments are no longer needed, after preserving any desired results elsewhere. Do not merge this collection by default. Avoid committing unnecessary large generated files; branch deletion does not guarantee immediate removal of Git objects or PR history.
