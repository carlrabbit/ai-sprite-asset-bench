# Product architecture

**Planning baseline:** updated 2026-12-14. Authority for logical boundaries and intended integration, not evidence that product components exist. [Product specifications](SPECS.md) and their linked contracts define observable behavior. M0001 is unchanged.

## Logical pipeline

```mermaid
flowchart TD
    A[DSL source workspace] --> B[Line scanner and structural parser]
    B --> C[Semantic resolver]
    C --> D[Resolved domain model]
    D --> E[Blockbench plugin adapter]
    E --> F[Realized geometry and rigs]
    F --> G[Pose animation and composition evaluation]
    G --> H[In-editor preview and production renderer]
    H --> I[Sprite atlases and manifest]
    J[Agent interface] --> K[Asset operations]
    K --> B
    K --> E
    K --> H
```

The DSL is the source of truth. Native Blockbench documents, UUIDs, editor object graphs and transient render resources are derived. Regeneration is source-driven; reverse transport of manual editor edits is not a feature. A user/agent can inspect the resulting editor model and previews, then revise the DSL.

## Workspace, project and realization ownership

A workspace is the source snapshot for a game or asset collection; reusable materials, geometry, rigs, appearances and animations are libraries at this level, using the existing document/import mechanism. A native project is a realization of a selected asset or composition, independent of how many source documents it needs. Use Generic Model (host format `free`) and the native .bbmodel codec. Persist when requested for inspection/reopening, but consider the project and file temporary derived artifacts, not a second authoritative asset library. Explicit replacement/regeneration is sufficient; do not invent synchronization services or cache policies. The caller chooses save destinations. Never overwrite unrelated projects or files implicitly.

Inside each project, an instance root/frame owns its articulated bone hierarchy. Parts attach to their owning bone with their resolved local transform; deterministic cuboid merging stays within one part and material identity (hence never crosses density, motion or partition boundaries). A geometry decomposition can be shared for repeated use of the same volume; realized native objects remain instance-local. Keep DSL identities distinct from host UUIDs and host-safe display names. Render partitions are orthogonal to the hierarchy; preserve a mapping from instance/partition/part to the native cube elements and priority. Prefer native Collections to expose those memberships without reparenting bones or accidentally selecting another partition's geometry. Exact host mappings and generated project ownership/lifecycle are established by M0003.

Use a common explicit physical-unit conversion, not the voxel density as a global scale. The DSL uses parent-local T*R and fixed-axis X then Y then Z; do not assume native stored origins or Euler order match. Verify actual world-space pivots, geometry and anchors, including nonidentity rotations, using the real host. Native model serialization is performed by Blockbench, not handwritten .bbmodel JSON. Persist native textures/rig/collections so the saved temporary model is usable on reopen. A reopened artifact is for inspection; it does not become source or require a persistent synchronization service.

## Responsibilities

| Boundary | Responsibility |
|---|---|
| Scanner | Logical lines, indentation, context-sensitive raw map rows, lexical tokens and spans |
| Structural parser | Hand-written cursor/recursive block parsing into typed syntax nodes; no host objects |
| Semantic resolver | Imports, names/types, parameter substitution, references and semantic diagnostics |
| Geometry evaluation | Deterministic voxel-cell construction and reusable geometry |
| Resolved domain model | Geometry, contract/rig, appearance, asset, pose/clip, composition and production definitions; host-independent |
| Blockbench adapter | Physical unit/axis conversion, mesh/cuboid and material realization, transform hierarchy, anchors, model lifecycle |
| Animation/composition adapter | Explicit authoritative DSL-time channel sampling and constraint dependencies; native FK/IK, evaluated scene sampling and plugin-driven playback in actual editor (M0005 A1, planned) |
| Production | In-editor orthographic rendering, independent partitions, channel capture, atlas packing and manifest |
| Asset operations | Agent-facing load/resolve/preview/evaluate/produce operations with structured diagnostics, independent of transport |

These are conceptual boundaries, not mandated packages, classes or a service architecture. Keep pure scanner/parser/resolver and voxel operations independently testable. The plugin owns actual model creation, animation evaluation and rendering. Do not create a separate modeling/rendering service, generic grammar engine, scripting VM, language server, or transport-dependent domain model.

## Host mapping and rationale

M0001 tested Blockbench Desktop 5.2.4, renderer JS IIFE lifecycle and real editor access; see [platform findings](research/blockbench-platform.md) for evidence, not implementation authority. Host types can lag runtime. No production geometry, IK or rendering hook was validated by the initialization fixture.

| Domain | Host realization (verified on Blockbench Desktop 5.2.4, M0003) | Still unverified |
|---|---|---|
| Geometry and materials | Greedy merged cuboids per material (x, then y, then z growth; ids never merge). One 16x16 solid opaque texture per material identity (`mat:<id>`, identical RGB keeps distinct identities), face uv 0,0,16,16. Scale: 16 Blockbench units per physical unit | Surface meshes; textures beyond solid colour |
| Rig and parts | Generic Model (free format). Bone = group; origin, cube `from/to/origin`, locator and null positions are *unrotated global* coordinates (parent origin plus local offset); rotation is degrees, euler order ZYX, equal to the DSL Rz*Ry*Rx with no sign flips; rotation is applied about each node's own origin. Part rotation is a cube rotation about the part origin. Names encode source identity (`inst/bone`, `inst/@anchor`, `inst/<partition>:<part>#k`) | Other formats |
| Anchors | Locators with rotation, named `inst/@anchor` | Visibility toggles |
| FK and poses | Static pose is baked into native group/cube coordinates; switching pose rewrites every coordinate from the rest plan | Animation channels / playback (out of scope) |
| IK | Native NullObjects: controller (`ik_target` end, `ik_source` chain root, `ik_pole`); controller is a child of the chain root's parent, pole a child of the instance frame. Static solve: a temporary zero-length animation with one zero keyframe, `displayIK()` (FABRIK), the resulting group quaternion converted to ZYX degrees and baked, animation removed. Measured end error about 6e-5 physical units (accepted tolerance 1e-3); bend toward the pole confirmed; the host nudges the pole by 0.0017 native units. Unreachable targets return `ok` with warning `realize.ik-unsatisfied` and the residual error | Solving across instances. Position-only IK (end-bone orientation unconstrained) is the agreed contract, not a gap |
| Composition | One project per target, one frame group per instance, alignment `P = targetAnchorFrame * inverse(ownAnchorFrame)` using the *evaluated* anchor frames (FK plus the native IK result of both participants, see below); clips/constraints are preserved in the result as unevaluated and refused unless static inspection is requested | Synchronized motion (later milestone) |
| Appearance | Native Collections named `inst:<partition>@<priority>`, membership exact and independent of bones | Collection visibility semantics for rendering |
| Persistence | `Codecs.project.compile({ bitmaps: true })` then `Blockbench.writeFile` (success only after the write call confirmed); `.bbmodel` embeds PNG data URLs; collections, IK links and uuids survive reopen via `Blockbench.read` + `loadModelFile` | Large-model save time |
| Color/depth | Not implemented | All: later milestone |

Ownership: a registry keyed by target (kind plus qualified id) maps to the generated project. Guarantees (A2):

- **Project context.** Blockbench's globals (`Project`, `Texture.all`, `Outliner`, `Canvas`) always refer to the *selected* project, and `ModelProject#select()` returns false when it cannot switch (for example a locked project). Every native mutation therefore runs after `activate(project)`, which checks the project is still open, selects it and verifies the selection, and again after each await (texture loading). A new candidate is accepted only if it did not exist before the creation call and is the selected project; otherwise the operation fails with `lifecycle.project-context` and nothing is named or populated. Operations on an existing owned project (`setPose`, `save`) select it, run, then give the prior unrelated selection back; a failed selection never touches either project. Product operations are serialized (a later call waits for the earlier one); this is a plain promise chain, not a concurrency framework.
- **Closure.** `close(true)` is asynchronous and can return false or reject. Release and replacement await it and then check the project is no longer open before ownership is dropped. Replacement builds the candidate first; if the old project cannot be closed, the candidate is disposed, the old project stays open and owned and the failure is `lifecycle.close-failed`. A candidate that cannot be disposed is reported in `failure.leftoverProjects` together with the original failure. A failed close never alters the project's saved state (force-close already skips the save prompt). Unrelated projects are never closed or marked saved. Unloading the plugin clears the registry but never closes projects.
- **Final activation.** Before the previous project is closed, after it is closed and before success is returned, the candidate is checked to still exist. A candidate that vanished is `lifecycle.candidate-lost` (the previous project is not closed if the loss is seen before; if it was already closed no generated project remains and ownership is dropped). A candidate that is open but cannot be selected stays owned and the result carries warning `lifecycle.not-selected`.
- **Persistence.** Save needs a `.bbmodel` path and explicit `overwrite` for an existing file. `Blockbench.read` only calls back on success and logs the failure, so absence is established from the logged error code (ENOENT); any other read failure is reported (`persistence.destination-unknown`) instead of being treated as "absent". Open validates that the file is a native project, calls the host loader and verifies that the selected project's `save_path` is the requested file (a matching already-open project is reselected); content the host rejects returns `persistence.open-failed`, closes any project the attempt created and restores the previous selection. Generated textures are in-memory (internal) bitmaps, which the native codec always embeds; `bitmaps: true` additionally guarantees embedding independent of the global embed-textures setting (verified with the setting off).
- **Static alignment.** Placement by alignment must use the anchor frame the editor actually evaluates. The plan is first laid out with FK anchor frames and solved natively; the actual native anchor world frames (full rotation and position, relative to the instance frame) of both participants are then read, the composition is re-planned with those frames (`planRealization(..., evaluatedAnchors)`), the layout is rewritten and the IK solved again. The pass repeats while the used and evaluated frames differ, at most four re-placements; the state after the last one is measured too, so the outcome and the reported residual always describe the returned native state (pure loop in `src/realize/settle.ts`). Asset- and local-space IK targets of either participant settle in one extra pass. When the aligned instance's placement and its own composition-space IK target depend on each other no consistent placement need exist; the result then carries `realize.alignment-unconverged` with the actual final discrepancy rather than claiming alignment (the limit is not proof of inconsistency). Clip-dependent alignment remains `realize.alignment-unevaluated-motion`.


The adapter translates DSL conventions rather than leaking Blockbench units, UUIDs or native file schemas into the public language. Use the actual installed host to verify native behavior while delivering corresponding capabilities. Native IK is preferred; a small orchestration/compatibility layer is acceptable, not a commitment to implement a general solver. Do not silently downgrade IK or depth output to screenshots if host constraints arise.

Evaluate each render sample from the resolved baseline, not prior editor state. Ensure temporary helper geometry and render-state overrides do not contaminate subsequent renders or optional appearance partitions. Actual isolation and resource disposal follow host lifecycle; no specific custom isolation framework prescribed.

## Motion evaluation direction (M0005 A1, planned; not delivered)

Owner accepted the [Step 1 investigation](research/animation-evaluation.md) and selected one explicit DSL-time evaluator for clip clocks, channel precedence, shortest-path rotations and composition dependencies, delegating actual native transformations and positional IK to Blockbench. Native timelines are not the authority; the tested default Euler path differs from the DSL, per-animator quaternion interpolation still snaps near keys, and native tracks cannot express the agreed clip/constraint schedule. Temporary native IK helper animations are allowed, but do not bake a second timeline or let one play on top of evaluated poses.

Build on the static planner and native scene adapter. Evaluate each time from immutable baselines, freeze time-zero full-frame initial alignment, solve chain/frame dependencies (including upstream transform changes and plant start-time prerequisites) and report actual final residuals. Use current evaluated native roots/anchors and fixed scene registration for a reusable sample boundary shared by interactive plugin play/pause/seek, explicit timestamp evaluation, native offscreen preview and future production. Interactive playback uses the authoritative evaluator, not native playhead semantics or accumulated incremental transforms. Batch multiple capture times under one selected-project context, protect ownership and prior state, and serialize against playback. No separate renderer, editor, motion format or second importer. Standalone asset+clip and authored compositions are intended; static/rest inspection remains available. Native saves remain disposable evaluated snapshots. Exact timestamp PNGs and temporal sheets are selected; animated image encoding and full export remain later work.

The investigation verified ordinary explicit samples, native solver target spaces, moving follow, isolated plant, time-zero alignment and PNG capture, but not a production dependency scheduler, interacting plant semantics, plugin playback lifecycle or complete failure restoration. Those are Step 2 verification targets. See the [ready milestone](milestones/M0005-animation.md) for design guidance and acceptance; implementation may adapt internal technical mechanisms without changing the product contract.

## Agent integration

Owner-agreed direction (M0004 planning, 2026-12-14): a local external Bun stdio MCP server using the official TypeScript SDK, with a thin local connection to the Blockbench plugin's domain operations. The agent starts the server; no persistent daemon, production CDP, public registry or remote service is required. Plugin-scoped native require is distinct from renderer main-world global require (see platform research); use permission-controlled local communication, and keep direct editor operations usable without MCP. The server handles protocol, caller-selected source-file acquisition, version-matched reference resources and ordinary reference retrieval tool, and delivery of structured results/images. Actual compilation, native geometry, evaluation and rendering remain inside Blockbench. Agents author ordinary DSL files with their filesystem tools; no native editing/JavaScript execution tools. Provide reusable per-user installation and per-consuming-repository configuration with direct development-checkout use. Delivered by M0004: SDK 2.5.0 over stdio, a length-prefixed JSON bridge on 127.0.0.1 with a shared-token handshake and a fixed operation allowlist, the plugin-scoped `net` permission requested only by the explicit start action; see [MCP](MCP.md).

Preview is a transport-independent operation over evaluated native scenes inside Blockbench using independent offscreen rendering, not the visible viewport or a second model importer/renderer. M0004 delivers deterministic profile-based combined static color PNGs and a standardized labeled rest orientation contact sheet, with real MCP image content and optional requested artifacts. Projection, lighting, physical scale, view identity and origin-relative registration follow the production contract; no second camera language. A visible Blockbench window suffices; minimized/hidden operation is not required. Preserve native state and unrelated projects. M0004 delivered this on the tested host (details and findings in [MCP and preview](MCP.md)); the renderer is a private WebGL pass over the evaluated cuboid meshes, not the viewport. M0005 A1 plans synchronized motion sampling and exact timestamp inspection; full independent partition color/depth, atlases and manifest remain subsequent product work. Return actionable structured diagnostics and artifact references/results; do not claim unevaluated motion or preview color as production-complete output. No new scripting runtime or mandatory preview/approval workflow.

## Engineering and validation boundaries

Use the established TypeScript/Bun/Biome and real-host CDP integration testing baseline in ENGINEERING.md. Test pure language/volume semantics without editor startup, and verify adapter/production behavior through the actual editor. Focus on the agreed observable contract and representative assets, not a separate generalized testing framework or artistic approval bureaucracy. Build implementation milestones around coherent capabilities across these boundaries; no product milestone or additional M0001 obligation is created here.

Remaining technical design questions: exact host API calls and native solver behavior, cuboid/material realization details, depth pass/readback and atlas file I/O, MCP transport and lifecycle, performance and artistic quality. The specification selects concrete initial language/production conventions while allowing equivalent internal implementation. Material product-level limitations require owner discussion; routine technical choices may be made within ready milestone scope.
