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
| Animation/composition adapter | Rest/FK/IK evaluation, dependency scheduling and sampling in actual editor |
| Production | In-editor orthographic rendering, independent partitions, channel capture, atlas packing and manifest |
| Asset operations | Agent-facing load/resolve/preview/evaluate/produce operations with structured diagnostics, independent of transport |

These are conceptual boundaries, not mandated packages, classes or a service architecture. Keep pure scanner/parser/resolver and voxel operations independently testable. The plugin owns actual model creation, animation evaluation and rendering. Do not create a separate modeling/rendering service, generic grammar engine, scripting VM, language server, or transport-dependent domain model.

## Host mapping and rationale

M0001 tested Blockbench Desktop 5.2.4, renderer JS IIFE lifecycle and real editor access; see [platform findings](research/blockbench-platform.md) for evidence, not implementation authority. Host types can lag runtime. No production geometry, IK or rendering hook was validated by the initialization fixture.

| Domain | Intended host realization | Unverified details |
|---|---|---|
| Geometry and materials | Deterministic material-preserving merged cuboids, native color textures/UV mapping | Greedy decomposition, precision, texture layout, actual native object count; surface meshes deferred |
| Rig and parts | Generic Model instance and bone hierarchy, named parts, source IDs in adapter mapping | Exact host pivot and rest-transform mapping, native round trip |
| Anchors | Named local transforms; host null/helper objects where useful | Editor representation and visibility |
| FK and poses | Host transforms/animation channels | Rotation conversion, interpolation and random-access evaluation |
| IK | Prefer native controllers and solver; adapter updates targets/poles and orders dependencies | API exposure, solver tolerance/reachability, repeatability, constraints across instances |
| Composition | One generated project with multiple asset roots, static placements/poses and alignment; later synchronized motion | Lifecycle, host project isolation, dependency ordering |
| Color/depth | Host rendering context, orthographic camera, per-partition visibility and matching color/data passes | Material overrides, depth units/readback, alpha and export hooks |

The adapter translates DSL conventions rather than leaking Blockbench units, UUIDs or native file schemas into the public language. Use the actual installed host to verify native behavior while delivering corresponding capabilities. Native IK is preferred; a small orchestration/compatibility layer is acceptable, not a commitment to implement a general solver. Do not silently downgrade IK or depth output to screenshots if host constraints arise.

Evaluate each render sample from the resolved baseline, not prior editor state. Ensure temporary helper geometry and render-state overrides do not contaminate subsequent renders or optional appearance partitions. Actual isolation and resource disposal follow host lifecycle; no specific custom isolation framework prescribed.

## Agent integration

MCP is the intended agent-facing mechanism to be designed separately from domain operations. M0003 supplies transport-independent editor-side asset operations; MCP integration is deliberately postponed to the following milestone. Existing plugins are references; an independent integration using standard SDKs is preferred but transport, server placement and dependency choices remain open. Renderer context in the tested host lacks main-world Node require; this is a real architectural constraint, not a reason to move asset production outside the editor. A thin external transport process may be considered if needed, but geometry realization, animation and rendering remain inside Blockbench. CDP used for integration testing is not a decision to expose a production CDP interface.

Return actionable structured diagnostics and artifact references/results; support standardized rest-pose orientation contact sheets for iterative agent authorship and actual production for games. Resolve named shared production profiles for programmatic individual or batch requests. Camera basis, lighting reference-space conversion and registration derive from the resolved profile and evaluated scene, never the active editor viewport. The adapter maps the canonical +Z-forward, +Y-up asset frame to host conventions; it does not silently rotate individual assets to match a view. No new scripting runtime or mandatory preview/approval workflow. Exact MCP tool schema and external permissions are deferred to integration planning.

## Engineering and validation boundaries

Use the established TypeScript/Bun/Biome and real-host CDP integration testing baseline in ENGINEERING.md. Test pure language/volume semantics without editor startup, and verify adapter/production behavior through the actual editor. Focus on the agreed observable contract and representative assets, not a separate generalized testing framework or artistic approval bureaucracy. Build implementation milestones around coherent capabilities across these boundaries; no product milestone or additional M0001 obligation is created here.

Remaining technical design questions: exact host API calls and native solver behavior, cuboid/material realization details, depth pass/readback and atlas file I/O, MCP transport and lifecycle, performance and artistic quality. The specification selects concrete initial language/production conventions while allowing equivalent internal implementation. Material product-level limitations require owner discussion; routine technical choices may be made within ready milestone scope.
