# Milestones

| ID | Title | State | Scope |
|---|---|---|---|
| [M0001](milestones/M0001-initialization.md) | Technical foundation and research baseline | done | Bun/TypeScript/Biome foundation, test-only plugin fixture, separated unit, infrastructure-integration and real-host (Playwright Core CDP) integration tests with composed lifecycle deadlines and verified cleanup, research baseline; no product design or features |
| [M0002](milestones/M0002-dsl.md) | Complete voxel DSL and semantic domain model | done | Full language, reference resolution, concrete voxel evaluation and typed resolved definitions; host realization and rendering excluded |
| [M0003](milestones/M0003-blockbench-realization.md) | DSL integration and native Blockbench asset realization | done | Merged cuboids, materials, articulated rigs/IK setup, static poses and compositions, temporary native projects and persistence; MCP, dynamic motion and sprite production excluded |
| [M0004](milestones/M0004-mcp-preview.md) | MCP integration and deterministic visual preview | done | Local Bun stdio MCP + plugin bridge, DSL authoring knowledge, reusable installation/config, profile-based offscreen color previews and standard rest orientation; dynamic motion/depth/atlas production deferred |
| [M0005](milestones/M0005-animation.md) | Animation and composition evaluation | delivered (A2 corrections; awaiting owner review) | Step 1 accepted; Step 2 delivered and corrected under A2 (exact time policy, safe events, selected-project panel, truthful failure state, history-free metadata, native dependency verification); production publication follows later |

Subsequent capabilities will be planned separately from the agreed product architecture.
