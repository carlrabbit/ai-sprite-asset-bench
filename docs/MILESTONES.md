# Milestones

| ID | Title | State | Scope |
|---|---|---|---|
| [M0001](milestones/M0001-initialization.md) | Technical foundation and research baseline | done | Bun/TypeScript/Biome foundation, test-only plugin fixture, separated unit, infrastructure-integration and real-host (Playwright Core CDP) integration tests with composed lifecycle deadlines and verified cleanup, research baseline; no product design or features |
| [M0002](milestones/M0002-dsl.md) | Complete voxel DSL and semantic domain model | done | Full language, reference resolution, concrete voxel evaluation and typed resolved definitions; host realization and rendering excluded |
| [M0003](milestones/M0003-blockbench-realization.md) | DSL integration and native Blockbench asset realization | done | Merged cuboids, materials, articulated rigs/IK setup, static poses and compositions, temporary native projects and persistence; MCP, dynamic motion and sprite production excluded |
| [M0004](milestones/M0004-mcp-preview.md) | MCP integration and deterministic visual preview | done | Local Bun stdio MCP + plugin bridge, DSL authoring knowledge, reusable installation/config, profile-based offscreen color previews and standard rest orientation; dynamic motion/depth/atlas production deferred |
| [M0005](milestones/M0005-animation.md) | Animation and composition evaluation | done | Step 1 and Step 2 delivered; A2 and A3 corrections (exact reconstructed-boundary time policy, incremental response/raw-image budgets, truthful playback status, research-independent oracle); production publication follows later |
| [M0006](milestones/M0006-sprite-production.md) | Engine-independent sprite production and publication | done | Model-owned independent partitions, native color/depth capture, profile frame sampling and registration, individual PNGs and semantic manifest, direct plugin/MCP filesystem publication; atlas packing belongs to the engine |
| [M0007](milestones/M0007-surface-detail-spike.md) | Blockbench surface-detail rendering research spike | done | All nine obligations accepted, candidate B selected; [research evidence retained in PR #10](https://github.com/carlrabbit/ai-sprite-asset-bench/blob/ead4d9edb534c594d5eb7d6345f038912dba87c3/docs/research/references/M0007-surface-detail-rendering/README.md); disposable spike, do not merge |

Subsequent capabilities will be planned separately from the agreed product architecture.
