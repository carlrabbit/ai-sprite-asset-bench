# AI Sprite Asset Bench

AI-first voxel asset authoring and production of game-ready 2D sprites entirely within Blockbench.

The intended workflow uses text-based spatial representations that general-purpose AI agents can author and revise. Blockbench provides the modeling, animation and rendering environment. The project is MIT-licensed; dependencies retain their respective licenses.

The product is in exploration. M0001 establishes the technical development foundation only. See [specifications](docs/SPECS.md), [engineering](docs/ENGINEERING.md), [milestones](docs/MILESTONES.md) and [planning research](docs/RESEARCH.md). M0002 adds the host-independent voxel DSL compiler in `src/dsl` (see the [DSL guide](docs/DSL.md)); no editor, rendering or motion features exist yet.

## Development (technical foundation)

Windows 11 + Bun 1.4.5 + installed Blockbench Desktop 5.2.4 (see [setup](docs/setup/blockbench-windows.md)). Restore with `bun install --frozen-lockfile`; verify with `bun run check` (static checks, unit tests and the real-host integration suite; it opens a Blockbench window briefly) or `bun run check:static` (build, typecheck, lint and fast unit tests, no host). `bun run test:unit` is the quick feedback loop; `test:integration:infrastructure` and `test:integration:blockbench` run the other two test categories separately. Commands, versions, the plugin load/reload/debug workflow and limitations are in [engineering](docs/ENGINEERING.md). Real-host tests use Playwright Core over CDP, selected from the [Phase A comparison](docs/research/blockbench-test-integration.md).
