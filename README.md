# AI Sprite Asset Bench

AI-first voxel asset authoring and production of game-ready 2D sprites entirely within Blockbench.

The intended workflow uses text-based spatial representations that general-purpose AI agents can author and revise. Blockbench provides the modeling, animation and rendering environment. The project is MIT-licensed; dependencies retain their respective licenses.

The product is in exploration. M0001 establishes the technical development foundation only. See [specifications](docs/SPECS.md), [engineering](docs/ENGINEERING.md), [milestones](docs/MILESTONES.md) and [planning research](docs/RESEARCH.md). M0002 adds the host-independent voxel DSL compiler in `src/dsl` (see the [DSL guide](docs/DSL.md)); the product plugin (M0003) realizes DSL targets as native Blockbench projects (see *Realizing DSL assets in Blockbench* below); rendering and motion playback do not exist yet.

## Development (technical foundation)

Windows 11 + Bun 1.4.5 + installed Blockbench Desktop 5.2.4 (see [setup](docs/setup/blockbench-windows.md)). Restore with `bun install --frozen-lockfile`; verify with `bun run check` (static checks, unit tests and the real-host integration suite; it opens a Blockbench window briefly) or `bun run check:static` (build, typecheck, lint and fast unit tests, no host). `bun run test:unit` is the quick feedback loop; `test:integration:infrastructure` and `test:integration:blockbench` run the other two test categories separately. Commands, versions, the plugin load/reload/debug workflow and limitations are in [engineering](docs/ENGINEERING.md). Real-host tests use Playwright Core over CDP, selected from the [Phase A comparison](docs/research/blockbench-test-integration.md).

## Realizing DSL assets in Blockbench (M0003)

`bun run build` produces two bundles: the test-only fixture `dist/m0001_fixture.js` and the product plugin `dist/ai_sprite_asset_bench.js` (plugin id `ai_sprite_asset_bench`). Load the latter in Blockbench with *File → Plugins → Load Plugin from File* (use the dev profile from `bun run dev:launch`, not your normal profile). It adds **File → Realize voxel DSL target...**: pick the workspace's `.voxel` files, then choose the entry document, asset or composition, target name (or qualified `doc#name`), optional named pose, and whether to *replace* the project this target generated earlier. Each target becomes its own Generic Model project (merged cuboids, one solid texture per material, bone groups, anchors, native IK nulls, appearance collections). Compositions that contain clips or constraints are refused unless *static inspection* is ticked (rest/pose only, no motion is evaluated). Programmatic use (same operations, structured diagnostics): `globalThis.AiSpriteAssetBench.realize / setPose / save / open / release / describe`. Details: [architecture](docs/ARCHITECTURE.md#host-mapping-and-rationale) and [engineering](docs/ENGINEERING.md#product-plugin-and-selective-host-tests).
