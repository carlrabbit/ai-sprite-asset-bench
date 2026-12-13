# AI asset authoring

**Captured and updated:** 2026-12-13. **Status:** owner-agreed planning direction, with illustrative design proposals and unverified technical assumptions. This is planning knowledge, not an M0001 implementation contract.

**Planning update:** the language and production conventions are now specified in [project authority](../specs/dsl-grammar.md). The earlier proposals and unresolved convention questions below are retained as historical rationale, not current open requirements.

## Context and direction

Can general-purpose Claude/GPT agents author visually consistent voxel assets without specialist generation services? Prior discussion compared direct AI sprite generation, commercial 3D generators, procedural modeling and structured text. The chosen product direction is general-purpose AI authorship with deterministic processing inside Blockbench; external renderers are excluded.

The ultimate output is game-ready 2D sprites. The owner agreed that voxel density may differ per geometry definition: it is an authoring/production property, not a game-runtime voxel resolution. A common physical/world scale remains necessary for compatible appearances, rigs, anchors and sprite outputs. Finer geometry need not imply a higher final sprite resolution.

The intended source is spatially readable text, not Blockbench's internal JSON. No reverse transport of manual editor edits is required. Native .bbmodel persistence and the exact source document lifecycle remain open.

## Candidate DSL semantics

A discrete colored voxel volume is the recommended semantic model, independent of how it is described. Layer maps make local spatial changes easier to inspect than UUID/UV-heavy editor JSON. Sparse coordinates, filled regions, repetition, mirroring and references are complementary representations. Constructive add/remove/replace operations are useful for regular structures; literal maps remain useful for detailed shapes. Large dense maps scale with volume (32 cubed = 32,768 positions; 64 cubed = 262,144); actual token cost depends on content/tokenizer. Part-local maps may allow localized edits. None of these establishes actual artistic quality or LLM error rates.

Design proposals to retain for later grammar planning:

- Declarative, deterministic, spatially readable representations; locality and composition matter more than mimicking a native editor document.
- Literal cross-sections along an explicitly chosen X, Y or Z axis; repeated slice ranges as a compact representation. Define row/column orientation and indexing unambiguously later.
- Constructive geometry over discrete cells, with fills, sparse points, subtraction, replacement, mirroring, repetition and reusable references as candidates. Exact operation ordering, overlap semantics and syntax remain open.
- Separate reusable geometry and palette/material declarations from rig/assembly transforms. Geometry has its own voxel density; placement, pivots and anchors use consistent physical units.
- Separate rig, appearance and animation. Appearance binds geometry to the rig and identifies semantic render layers/sublayers independently of the transformation hierarchy. See [animation](animation-and-interactions.md) and [production](sprite-production.md).
- Treat multi-asset compositions as general authoring constructs rather than encode game-specific interaction mechanics.

Illustrative map (not a grammar or import fixture):

    geometry crate
    size 3 3 2
    palette
      W #956B43
      . empty
    slices z
      0..1
        WWW
        W.W
        WWW

Candidate domain boundaries: materials, geometry, rigs/assembly, appearances, poses/animations, compositions and production settings. These are conceptual domains; one DSL with multiple document types is a candidate, not an adopted file structure.

## Open decisions and evidence

Open: grammar and tooling, grid orientation/indexing, density units and scale conversion, palette/material properties, geometry reuse and transformation semantics, source ownership, file organization, error feedback and geometry compilation into Blockbench. Do not equate illustrative syntax with an approved contract or assume one cube per voxel is required.

The geometry/animation separation and independent density follow from the sprite-only production target; the actual artist/agent authoring quality and compilation strategy are untested. Revalidate during product design and actual asset production. No separate proof-of-concept is required by the owner; focused investigation may occur within later delivery.

**Authority impact (2026-12-13):** the agreed direction and detailed planning conventions have been promoted into the [product specifications](../specs/dsl-grammar.md) and [architecture](../ARCHITECTURE.md). Earlier tentative syntax and convention questions above are historical rationale, superseded where the authority settles them. Host feasibility and actual asset quality remain unverified. M0001 scope is unchanged.
