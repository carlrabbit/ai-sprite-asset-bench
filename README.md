# AI Sprite Asset Bench

AI-first, source-based voxel asset authoring and production of game-ready 2D sprites.

Agents author ordinary TypeScript with spatially legible voxel declarations, reusable physical models, appearance and animation. The host-independent workbench resolves these sources; Blockbench supplies native geometry, rigs and evaluated transforms (including FK/IK). Our offscreen renderer runs in the Blockbench host and produces registered color/depth sprites, including procedural surface appearance that is not baked into native files. The project is MIT-licensed; dependencies retain their respective licenses.

## Start here

- **Asset production:** choose the [task prompt](docs/prompts/README.md), read the [modeling guidance](docs/MODELING.md) and, for motion, [animation guidance](docs/ANIMATION.md) and use the [direct physical authoring CLI](docs/PHYSICAL-AUTHORING.md). Native realization/publication uses an [authorized owned host](docs/PHYSICAL-AUTHORING.md#native-execution-without-gui); no pre-running editor, GUI modeling or MCP is required.
- **Planning and review:** use the planner-led or review prompt, the [library catalog and discovery guide](library/README.md), and [review guidance](docs/REVIEW.md).
- **Technical references and framework development:** [API](docs/API.md), [specifications](docs/SPECS.md), [engineering](docs/ENGINEERING.md), [milestones](docs/MILESTONES.md) and [research](docs/RESEARCH.md). Interactive native inspection is optional; MCP and custom TCP have been removed.

The product is unreleased and in exploration. M0001 established the technical foundation; M0011 unified source authoring and M0012 refined localized appearance, orientation, placement explanations and render partition ownership. See [specifications](docs/SPECS.md), [engineering](docs/ENGINEERING.md), [milestones](docs/MILESTONES.md) and [planning research](docs/RESEARCH.md). Asset sources are ordinary TypeScript modules (M0011, see the [authoring API](docs/API.md)) compiled by the host-independent code in `src/author`, `src/authoring` and `src/domain`; the product plugin (M0003) realizes their targets as native Blockbench projects (see *Realizing assets in Blockbench* below); M0004–M0021 established offscreen previews, motion, sprite production and general rotation. M0022/M0023 consolidate the autonomous CLI and remove MCP/custom TCP. Atlas packing and engine-specific optimization remain the consuming engine's concern.

## Development (technical foundation)

Windows 11 + Bun 1.4.5 + installed Blockbench Desktop 5.2.4 (see [setup](docs/setup/blockbench-windows.md)). Restore with `bun install --frozen-lockfile`; verify with `bun run check` (static checks, unit tests and the real-host integration suite; it opens a Blockbench window briefly) or `bun run check:static` (build, typecheck, lint and fast unit tests, no host). `bun run test:unit` is the quick feedback loop; `test:integration:infrastructure` and `test:integration:blockbench` run the other two test categories separately. Commands, versions, the plugin load/reload/debug workflow and limitations are in [engineering](docs/ENGINEERING.md). Real-host tests use Playwright Core over CDP, selected from the [Phase A comparison](docs/research/blockbench-test-integration.md).

## Realizing assets in Blockbench (M0003)

`bun run build` produces two bundles: the test-only fixture `dist/m0001_fixture.js` and the product plugin `dist/ai_sprite_asset_bench.js` (plugin id `ai_sprite_asset_bench`). Load the latter in Blockbench with *File → Plugins → Load Plugin from File* (use the dev profile from `bun run dev:launch`, not your normal profile). The editor never runs source code: it receives a data-only declaration bundle, from `bun run asset` or from a file written with `bun run asset -- resolve ... --bundle-out file.json` and picked with **File → Realize asset bundle...** (then choose asset or composition, target name, optional named pose, and whether to *replace* the project this target generated earlier). Each target becomes its own Generic Model project (merged cuboids, ordinary base materials, bone groups, anchors, native IK nulls, appearance collections; procedural detail exists only in offscreen preview/production). Compositions that contain clips or constraints are refused unless *static inspection* is ticked (rest/pose only, no motion is evaluated). Programmatic use (same operations, structured diagnostics): `globalThis.AiSpriteAssetBench.realize / setPose / save / open / release / describe`. Details: [architecture](docs/ARCHITECTURE.md#host-mapping-and-rationale) and [engineering](docs/ENGINEERING.md#product-plugin-and-selective-host-tests).

## Autonomous CLI and previews (M0022/M0023)

Native commands build the matching plugin in an invocation-owned disposable Blockbench profile, use verified loopback CDP for small control messages and local files for declarations, results and preview bytes, then verify shutdown. No MCP, custom TCP, tokens or external editor sessions. The CLI grants only its staging directory and selected existing production parents. Production writes packages directly; preview and evaluate publish from staged results. No retry after uncertain dispatch; earlier confirmed batch packages remain.

```powershell
bun run asset -- help produce
bun run asset -- reference animation --format markdown
bun run asset -- produce --use model.window.frame --param width_cm=240 --out .tmp/window
bun run asset -- preview --use model.container.drink_can --mode profile --out .tmp/can.png
bun run asset -- evaluate --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --times 0,0.5,0 --joints all
bun run asset -- preview --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --profile motion_review --animate --views side --out .tmp/walk.apng
bun run asset -- batch --file .tmp/jobs.json
```

See [physical authoring](docs/PHYSICAL-AUTHORING.md) and [authoring guide](docs/AUTHORING.md).

## Voxel visual effects (M0020)

[Particle authoring and production](docs/PARTICLES.md) delivers visual-only RGBA resources, declarative emitters/effects and deterministic native previews, including animated attachments. Runtime simulation belongs to the engine. Use `bun run asset -- reference particles --format markdown`.
