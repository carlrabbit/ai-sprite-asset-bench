# Milestones

| ID | Title | State | Scope |
|---|---|---|---|
| [M0001](milestones/M0001-initialization.md) | Technical foundation and research baseline | done | Bun/TypeScript/Biome foundation, test-only plugin fixture, separated unit, infrastructure-integration and real-host (Playwright Core CDP) integration tests with composed lifecycle deadlines and verified cleanup, research baseline; no product design or features |
| [M0002](milestones/M0002-dsl.md) | Complete voxel DSL and semantic domain model | done | Full language, reference resolution, concrete voxel evaluation and typed resolved definitions; host realization and rendering excluded |
| [M0003](milestones/M0003-blockbench-realization.md) | DSL integration and native Blockbench asset realization | done | Merged cuboids, materials, articulated rigs/IK setup, static poses and compositions, temporary native projects and persistence; MCP, dynamic motion and sprite production excluded |
| [M0004](milestones/M0004-mcp-preview.md) | MCP integration and deterministic visual preview | done | Local Bun stdio MCP + plugin bridge, DSL authoring knowledge, reusable installation/config, profile-based offscreen color previews and standard rest orientation; dynamic motion/depth/atlas production deferred |
| [M0005](milestones/M0005-animation.md) | Animation and composition evaluation | done | Step 1 and Step 2 delivered; A2 and A3 corrections (exact reconstructed-boundary time policy, incremental response/raw-image budgets, truthful playback status, research-independent oracle); production publication follows later |
| [M0006](milestones/M0006-sprite-production.md) | Engine-independent sprite production and publication | done | Model-owned independent partitions, native color/depth capture, profile frame sampling and registration, individual PNGs and semantic manifest, direct plugin/MCP filesystem publication; atlas packing belongs to the engine |
| [M0007](research/references/M0007-surface-detail-rendering/README.md) | Blockbench surface-detail rendering research | done | Accepted disposable native offscreen comparison and viewport/embedded persistence investigation; candidate B selected; archived evidence only, no spike implementation merged |
| [M0008](milestones/M0008-physical-asset-authoring.md) | Complete physical asset authoring framework | done | Combined metric modeling, reusables/discovery, construction/placement/selection, appearance-cell detailing, native B realization, direct authoring and production integration; completed through A3 and final path-confinement correction; all 12 obligations accepted (2026-12-15) |

| [M0010](milestones/M0010-fresh-planner-implementer.md) | FRESH planner–implementer production | ready | Independent production from accepted M0008; planner-authored global design, assembly and reusable contracts; implementer geometry, integration, native publication and focused verification |

M0009 FRESH implementer-only proceeds on its independent planning PR from the same M0008 baseline; its implementation and results are not part of this branch.
