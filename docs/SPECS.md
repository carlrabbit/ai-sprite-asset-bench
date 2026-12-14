# Product specifications

**Planning baseline:** updated 2026-12-14. Product direction agreed by the owner; detailed conventions established by delegated planning. M0002 delivered the host-independent DSL and M0003 delivered native static realization; M0004 delivered MCP integration and deterministic color preview ([MCP](MCP.md)). M0005 delivered animation and composition evaluation; M0006 plans full engine-independent sprite production.

## Purpose and scope

- AI-first authoring of voxel assets using readable, deterministic spatial text. General-purpose agents are the intended authors; dedicated commercial generators are not prerequisites.
- Blockbench Desktop is the asset production environment. Geometry realization, animation evaluation, preview and production rendering take place inside Blockbench. No independent editor, Blender or external rendering pipeline.
- The authoritative authoring source is the DSL, not .bbmodel. A game or asset collection has a shared DSL workspace with reusable libraries organized through documents/imports; do not require a fixed folder layout or new library syntax. Each selected realization target (an asset or multi-asset composition) has its own derived Generic Model project, rather than one monolithic game library or one project per source document. Generated native projects may be saved/reopened as .bbmodel through Blockbench's native codec, but are temporary, disposable artifacts even when persisted. Explicit regeneration may replace an owned generated project; no automatic synchronization, cache invalidation or reverse transport of manual editor edits. Do not modify unrelated user projects/files.
- Realize voxel geometry using deterministic material-preserving merged cuboids within each geometry part; reuse the geometry decomposition/spatial algorithms as useful if surface meshing becomes necessary later. Surface meshes are not a current delivery requirement. Preserve independent bone attachments, part transforms and semantic layer/sublayer partitions. Organize native models by instance and bone hierarchy; keep render partition membership independent of the transform hierarchy (prefer native Collections where suitable).
- The final target is game-ready 2D sprites, including articulated and coordinated motion. Geometry density is independent per definition; the game needs neither voxels nor skeletons nor IK.
- Reusable rig contracts, appearances, typed geometry parameters, poses, FK/IK clips, anchors and multi-asset compositions are fundamental capabilities. For motion (M0005 A1), explicit DSL-time channel and dependency evaluation is authoritative; Blockbench evaluates actual native transformations and positional IK. Plugin-driven playback and exact timestamp PNG previews/contact sheets use that same evaluator, without a second baked native timeline. GIF/animated image encoding is deferred. Delivered by M0005 on the tested host (see [MCP](MCP.md)); GIF/animated image encoding and production publication remain later work.
- Produce compatible modular sprites using model-owned semantic layers, optional explicit sublayers and per-pixel depth. The existing authored partitions are the production units: no export-time regrouping or priority override. Publish individual lossless PNGs and a semantic JSON manifest directly to the selected filesystem destination. Preserve a deterministic common projection, registration and sampling convention. The consuming engine owns atlas packing and other texture/build/runtime optimization. Support generic spatial and animation metadata, not game mechanics.
- Author directional assets in canonical +Z forward, +Y up orientation; humanoid anatomical left is +X and right is -X. Share reusable production profiles across asset collections, with named or evenly spaced camera views and explicitly configured lighting reference space. Production is programmatically invocable without relying on the editor viewport; provide standardized orientation previews for agent inspection.
- Agent integration uses a local external Bun stdio MCP server and a thin Blockbench plugin bridge, with version-matched DSL reference knowledge, normal agent filesystem authoring, reusable per-user installation and per-consuming-repository configuration. Preview is offscreen inside Blockbench, returns actual images and optional artifacts, and does not require the application to be minimized or hidden. Full sprite production is separate from preview.
- Own project code is MIT-licensed. Honor third-party licenses and notices.

## Authoritative contracts

| Contract | Responsibility |
|---|---|
| [DSL grammar](specs/dsl-grammar.md) | Lexical and structural grammar, declarations, imports |
| [DSL semantics](specs/dsl-semantics.md) | Resolution, units, volumes, rigs, variants, animation and compositions |
| [Sprite production](specs/sprite-production.md) | Sampling, layer compatibility, color/depth, registration and metadata |
| [Architecture](ARCHITECTURE.md) | Logical boundaries, Blockbench realization, diagnostics, technical uncertainties |
| [Worked example](examples/articulated-character.md) | Non-normative coherent source bundle and expected production results |

These describe the intended product; consult the milestone index and direct implementation documentation for delivered capabilities. The examples illustrate the contract rather than define additional rules. Technical details explicitly identified as pending verification are not claims of supported host behavior.

## Boundaries and planning

No general-purpose scripting, arbitrary executable JavaScript in the DSL, recursive user functions, conditional control flow, physics simulation, game-specific behavior or runtime renderer implementation. Parameters are typed declarative substitutions, not an expression language. Do not equate generic metadata with a game entity or collision simulation contract.

The detailed authoring and production contracts are the planning baseline, not a released compatibility promise. Native static IK and realization are established by M0003 on the tested host; M0004 establishes the selected MCP/preview route and reusable installation. M0004 established the color rendering and MCP bridge path. M0005 Step 1 established comparative real-host evidence for explicit-time motion and native IK; Step 2 delivered the selected implementation (verified on the same host). Full independent-partition production rendering, depth capture, individual PNG/manifest publication and broader performance/artistic evidence remain to be established. Atlas packing and engine-specific optimization are excluded. If a concrete host limitation requires changing agreed product intent, return that trade-off to the owner rather than silently reducing the capability. Ordinary engineering details are delegated.

Plan coherent capabilities according to this full vision, without a separate disposable feasibility project or an arbitrarily restricted first product slice. This document does not authorize implementation. M0001 remains technical initialization only; its existing contract and ledger are unchanged. Subsequent product work requires ready milestones.
