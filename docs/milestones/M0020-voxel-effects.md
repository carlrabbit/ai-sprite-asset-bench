# M0020 — Voxel-based visual effects and particle authoring

State: planning — research captured; detailed design pending
Date: 2026-12-22
Baseline: 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74
Branch: planning/M0020-voxel-effects

## Goal
Deliver reusable visual-only voxel assets, emitter/effect metadata, deterministic evaluation, RGBA sprite production and convincing references. Preserve physical model opacity and depth contracts. See [research](../research/2026-12-22-voxel-effects.md) for owner decisions and exclusions.

## Obligations
- PRE-01: Capture research (complete).
- PRE-02: Resolve technical design, inspect affected sources, seed reference geometry/motion and numerical checks, establish feasible execution route.
- AC-01: Parameterized voxel visuals, temporal geometry/appearance and playback modes.
- AC-02: Registered RGBA production without physical metadata or depth output.
- AC-03: Declarative emitter/effect metadata and distributions, lifetime curves and variation.
- AC-04: Deterministic absolute-time evaluation, animated emitter parameters and attachment.
- AC-05: CLI/MCP discovery, resolution, preview and publication.
- AC-06: Reference effects, numerical verification and APNG/contact sheets.
- REV-01: Planner source review and owner visual acceptance.
- DOC-01: Planner documentation reconciliation and authorized closure.

## Initial technical design recommendations
Source inspection: src/author/index.ts exposes ordinary TS definitions; src/realize/motion.ts is pure absolute-time evaluation with exact reconstructed boundaries; src/plugin/preview.ts owns private WebGL renderer, opaque fragment alpha=1, separate depth shader and context-loss recovery. Keep physical path unchanged. Investigate separate visual-only geometry input to shared renderer; avoid native project rebuild per particle or frame. Trusted TS generates geometry at requested sample times outside editor; publish sampled sprite frames, not executable TS. Use existing source-qualified provenance. Distinguish graphical extent for framing from physical bounds metadata.

Recommended transparent path: explicit straight-alpha PNG output, internally premultiplied source-over accumulation, unpremultiply once before encoding, zero RGB at zero alpha. Specify color-space convention and transparent voxel surface semantics before implementation; do not assume object-center sorting handles intersecting geometry. Test overlap against independent alpha oracle, opaque regression and context-loss cleanup. No general physical transparency.

Recommended pure emitter evaluator: integrate piecewise linear/step nonnegative rate over active intervals; births at integer cumulative-count crossings with explicit start convention; bursts have separate stable IDs. Enumerate only births within maximum lifetime lookback, including preceding repetition cycles. Half-open lifetime [birth,death); no reset/kill at emitter stop. Random values keyed by seed, qualified emitter instance, cycle, birth ordinal and property. Position p=p0+v*a+0.5*g*a². Independent particle uses attachment frame at birth; attached uses current frame. No arbitrary quotas. Resolve exact boundary policy, zero-rate plateaus, simultaneous births and representability before readiness. Batch unique native attachment sample times where feasible; preserve existing native ownership.

## Planning gate
Not ready. Detailed source review of publication, authoring, host and CLI/MCP, final alpha/geometry design and concrete reference seeds pending. Model-independent planning; no persistent host changes, arbitrary quotas, routine implementer visual analysis or runtime engine implementation. Planner owns prose. Focused numerical checks and actual native integration; no release qualification. Follow pinned guide and project authority.

[Ledger](../../.execution/M0020-voxel-effects.md)
