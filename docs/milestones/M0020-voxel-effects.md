# M0020 — Voxel-based visual effects and particle authoring

State: planning — research captured; detailed design pending
Date: 2026-12-22
Baseline: 6103d520169783c6e9f14bbb0537bb42f5fd5f67 (main after accepted M0021, PR #27)
Branch: planning/M0020-voxel-effects

## Goal
Deliver reusable visual-only voxel assets, emitter/effect metadata, deterministic evaluation, RGBA sprite production and convincing references. Preserve physical model opacity and depth contracts. See [research](../research/2026-12-22-voxel-effects.md) for owner decisions and exclusions.

## Obligations
- PRE-01: Capture research (complete).
- PRE-02: Resolve technical design, inspect affected sources, seed reference geometry/motion and numerical checks, establish feasible execution route.
- AC-01: Parameterized static single-voxel particle visuals; no merging, physical semantics, independently animated visuals or playback contracts.
- AC-02: Registered static RGBA particle sprite production (including authored orientation samples) without physical metadata or depth output; correct once-per-particle alpha contributions.
- AC-03: Declarative emitter/effect metadata and distributions, normalized-age scale/opacity/color curves, motion parameters (including angular velocity), and variation.
- AC-04: Deterministic absolute-time evaluation, animated emitter parameters and attachment.
- AC-05: CLI/MCP discovery, resolution, preview and publication. Target existing scene preview renderer integration with opaque context; production-only fallback requires documented feasibility evidence and planner/owner scope review.
- AC-06: Reference effects, numerical verification and APNG/contact sheets.
- REV-01: Planner source review and owner visual acceptance.
- DOC-01: Planner documentation reconciliation and authorized closure.

## Initial technical design recommendations
Source inspection: src/author/index.ts exposes ordinary TS definitions; src/realize/motion.ts is pure absolute-time evaluation with exact reconstructed boundaries; src/plugin/preview.ts owns private WebGL renderer, opaque fragment alpha=1, separate depth shader and context-loss recovery. Keep physical path unchanged. Investigate separate visual-only geometry input to shared renderer; avoid native project rebuild per particle or frame. Trusted TS defines static visual geometry and emitter/effect contracts outside editor; publish static RGBA sprite resources and declarative evolution metadata, not executable TS. Effect review frames are evaluated at sample times. Use existing source-qualified provenance. Distinguish graphical extent for framing from physical bounds metadata.

Owner-agreed transparent path: each particle is one independently transformed solid voxel (position, rotation, scale, color, opacity). Never merge particles. In rendered scenes, composite each intersected particle once per pixel at its nearest intersection depth in source-over depth order, constrained by nearest opaque model depth. Zero opacity has no contribution or occlusion; no back/entry/exit double contribution or distance-based attenuation. Scaling does not change opacity. No general physical transparency. Prefer particle support in both production and the existing preview renderer; keep physical rendering and published depth unchanged. RGBA particle assets and review outputs have no published depth. Production-only is an allowed feasibility fallback, not the initial target. Preserve straight-alpha PNG; internal premultiplied accumulation and explicit color-space convention. Seed numerical checks for scale/rotation invariance, overlap (two half-alpha particles yield 0.75 alpha), reversed view, crossing depths, opaque occlusion, zero alpha, empty frame, unchanged opaque output and context-loss cleanup.

Recommended pure emitter evaluator: integrate piecewise linear/step nonnegative rate over active intervals; births at integer cumulative-count crossings with explicit start convention; bursts have separate stable IDs. Enumerate only births within maximum lifetime lookback, including preceding repetition cycles. Half-open lifetime [birth,death); no reset/kill at emitter stop. Random values keyed by seed, qualified emitter instance, cycle, birth ordinal and property. Position p=p0+v*a+0.5*g*a². Evaluate rotation through initial orientation and angular velocity, and scale, opacity and color through normalized-age lifetime curves; no additional particle visual clock, clips or playback modes. Specify interpolation, endpoints and base-value interaction during detailed planning. Independent particle uses attachment frame at birth; attached uses current frame. No arbitrary quotas. Resolve exact boundary policy, zero-rate plateaus, simultaneous births and representability before readiness. Batch unique native attachment sample times where feasible; preserve existing native ownership.

## Planning gate
Not ready. Detailed source review of publication, authoring, host and CLI/MCP, renderer feasibility and detailed sampling/rotation contracts and concrete reference seeds pending. M0021 is integrated; revalidate the earlier source investigation against this baseline before implementation authorization. Model-independent planning; no persistent host changes, arbitrary quotas, routine implementer visual analysis or runtime engine implementation. Planner owns prose. Focused numerical checks and actual native integration; no release qualification. Follow pinned guide and project authority.

[Ledger](../../.execution/M0020-voxel-effects.md)
