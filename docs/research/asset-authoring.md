# AI asset authoring

**Captured:** 2026-12-13. **Status:** planning evidence and proposals, not tested.

Question: Can general-purpose Claude/GPT agents author visually consistent voxel assets without specialist generation services? Prior discussion compared direct AI sprite generation, commercial 3D generators, procedural modeling and structured text. The selected product direction is general-purpose AI authorship with deterministic processing inside Blockbench; external renderers are excluded.

Inferred: A grid is a natural discrete representation of position and color. Layer maps make local spatial changes easier to inspect than UUID/UV-heavy editor JSON. Sparse coordinates, filled regions, repetition, mirroring and references are alternative or complementary representations. Large dense maps scale with volume (32 cubed = 32,768 positions; 64 cubed = 262,144); actual token cost depends on content/tokenizer. Part-local maps may allow localized edits. None of these establishes actual artistic quality or LLM error rates.

Illustrative earlier map (not syntax proposal or contract):

    asset crate
    size 3 3 2
    palette
      W #956B43
      . empty
    layer 0
      WWW
      W.W
      WWW
    layer 1
      WWW
      W.W
      WWW

Open: grammar and tooling, grid orientation/resolution, palette/material semantics, representation of large/sparse regions, parts, reusable geometry and error feedback. No round-trip transport of manual editor edits is required. Do not assume the .bbmodel file is a source of truth; evaluate geometry, animation and asset lifecycle together.

Revalidate during product design and actual asset production. No separate proof-of-concept is required by the owner; focused investigation may occur within later delivery.
