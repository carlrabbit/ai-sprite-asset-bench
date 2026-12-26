# Voxel particles and effects

M0020 delivers visual-only single-voxel particles, declarative emitters and effects, static registered RGBA resources and deterministic previews. The game engine owns runtime simulation where needed, playback and composition; M0027 also publishes complete offline-baked effects. No physical bounds, collision, placement, billboards, emissive materials or general physical transparency.

## Authoring

Import from ai-sprite-asset-bench/author. For example:

```ts
import { particleVisual, particleEmitter, particleEffect } from "ai-sprite-asset-bench/author";
export const voxel = particleVisual({ key: "voxel", sizeCm: 10, color: "#B8B8B2", opacity: 0.65 });
export const rise = particleEmitter({
  key: "rise", visuals: [{ visual: voxel, weight: 1 }],
  duration: 1, rate: 4, lifetime: 1, velocity: [0, 0.5, 0],
  curves: { opacity: [[0, 1], [1, 0]] },
});
export const plume = particleEffect({
  key: "plume", seed: 20, emitters: [{ name: "stack", emitter: rise }],
});
```

See [executable reference sources and profiles](../productions/particle_reference/) for smoke, campfire, splash and moving steam valve. Visuals are centered voxels with positive sizeCm and optional positive aspect XYZ, sRGB color and opacity. Particle profiles specify orthographic views, orientations, elevation, pixelsPerUnit, fps and lighting, not depth. Configurable families use defineParticleVisual, defineParticleEmitter, defineParticleEffect and configureParticle. Definition identity is defining module plus key; canonical default-filled configuration identifies variants. Equal effective configurations deduplicate within a family. Catalog kinds: particle_visual, particle_emitter, particle_effect. Discover/describe families; physical compatibility and fit predicates do not apply.

## Evaluation semantics

Meters except sizeCm, seconds, degrees. Emitters select weighted visual references, duration, rate, activation gate, direction, bursts, repetition, spawn distribution (point, line, rect, box), lifetime, velocity, acceleration, rotation, angularVelocity, scale, opacity, color and normalized-age curves. Initial ranges use min/max; tracks use constants or ordered key pairs, optionally explicit interpolation. Nonconstant tracks require both endpoints; rate defaults linear, gate step, direction interpolates orientations. Continuous births occur at positive integer crossings of integrated gated rate, including earned terminal crossings. Integral over authored doubles is rounded once to nearest double (ties even); mathematically subthreshold values can round to an integer. Bursts occur in [0,duration), or at zero for duration-zero burst-only emitters. Repeat period positive and at least duration; count positive or infinite. Suppressed burst slots retain ordinal identity.

Position follows constant acceleration; spin is local-axis rotation. Lifetime is half-open [birth,death); stopping emission does not kill particles. Lifetime curves use normalized age, color interpolates in linear light, opacity multiplies base, birth and lifetime factors. Zero scale is invisible. Invalid/unrepresentable values fail. Effect context may be composition or asset with animation/pose. Attachments name an actual instance and anchor or root:true. Independent particles retain birth emitter frame; attached particles use current frame. No inherited emitter velocity. Finite context holds final pose through tail. Seeded property draws keyed by effect definition, occurrence, emitter name, cycle and stream/ordinal are order-independent; absolute-time evaluation skips irrelevant history. Engine RNG parity is not required.

## CLI

```powershell
bun run asset -- reference particles --format markdown
bun run asset -- resolve --source productions/particle_reference/smoke.ts --effect smoke --profile review
bun run asset -- inspect --source productions/particle_reference/smoke.ts --effect smoke --profile review
bun run asset -- evaluate --source productions/particle_reference/smoke.ts --effect smoke --profile review --times 0,0.5,1,0
bun run asset -- preview --source productions/particle_reference/smoke.ts --effect smoke --profile review --animate --views oblique --out .tmp/smoke.apng
bun run asset -- produce --source productions/particle_reference/smoke.ts --effect smoke --profile review --out .tmp/smoke
```

Exactly one source module and --particle or --effect export. Profile optional when unique. Resolve/inspect host-free; inspect returns logical closure. Evaluate effects only, ordered times including duplicates, optional new JSON output. Preview uses profile mode, still time default zero or animate from/to/fps/loop, views/orientations. Finite default end is horizon; infinite requires explicit to. Static visuals have no time. No multi-time sheets, no-views, ppu override or orientation mode. One still uses requested name; multiple images append orientation (when profile has several) and view; animations always append view. Produce requires new directory with existing parent. Batch accepts ordinary produce args for physical and particle jobs in one owned host. CLI occurrence default differs from review occurrence, so deterministic distributions can differ.

## Rendering and publication

Native preview samples actual attachment transforms and opaque scene geometry. Each particle contributes nearest box hit per pixel; opaque depth wins ties, behind-opaque hits discarded. Remaining hits sort far to near per pixel with stable lexical identity ties, blend linear-light premultiplied source-over and encode straight sRGB RGBA. No back-face accumulation. Opaque renderer unchanged. Union crop retains registration through animation; empty preview uses registered 1px canvas. Particle illumination clamped to [0,1].

Particle manifest schemaVersion 1, kind particle_visual or particle_effect (physical uses independent schema 3). Fields: target variant ID, conventions, profile, visuals, resources, optional effectDataPath. Resource fields: visualVariantId, orientationIndex, directionIndex, colorPath, width, height, offset (top-left relative to projected particle center, y down). One static RGBA PNG per reachable variant/orientation/view. Neutral shaded white RGB tinted in linear light; base opacity baked, multiply only birth and lifetime opacity. No depth or physical fields. Effect packages add effect.json (schemaVersion 1, kind particle_effect_data, target, random, effects, emitters, visuals), resolved logical metadata without native keys or code. Manifest written last, rollback owned files on failure, no silent overwrite. APNG remains review output; complete effects can instead be published as baked PNG sequences (M0027).

## Native API

globalThis.AiSpriteAssetBench exposes evaluateParticles, previewParticles, produceParticles. Requests contain bundle, target {kind,variantId}, optional occurrenceId and contextKey (required exactly when context declared). Evaluate adds times; preview adds time or animate {from,to,fps?,loop?}, views/orientations; produce adds outputDir. Direct preview returns base64; CLI uses binary file handoff over existing CDP-controlled owned host. Context-free operations never realize projects; attached operations realize context once and release it. Native sampling restores prior state. No MCP or separate transport.

[Approved review evidence](research/references/M0020-particle-review/): four effects, APNGs and contact sheet regenerated byte-identically during final integration on Blockbench 5.2.4 / Windows 11.


## Baked effect production (M0027)

`bun run asset -- produce --source productions/particle_reference/smoke.ts --effect smoke --profile review --animate --out .tmp/smoke-baked`

Without --animate, produce retains resource/effect-data publication. With --animate, produce publishes the complete effect for every profile view and orientation; batch accepts the same options. Optional --from, --to, --fps and --loop use preview timing; finite default end includes the emission tail, infinite effects require explicit end. Zero-length nonloop intervals publish one terminal sample held for one frame interval; zero-length loops are refused. Static visuals and physical production reject these timing options. Native produceParticles accepts animate {from,to,fps?,loop?}; explicit numeric endpoints are required on that route.

Manifest schemaVersion 1, kind baked_particle_effect, target (variant ID), definitionId, seed, occurrenceId, context (null or kind/id/animation/pose/timeline with durationSeconds and bounded), conventions, resolved profile, animation {fromSeconds,toSeconds,fps,playback,playSeconds}, frames [{index,timeSeconds,durationSeconds}], sequences [{orientationIndex,directionIndex,width,height,offset,framePaths}]. Each sequence has one PNG per frame in order; indices address profile arrays. Offsets are top-left relative to projected scene origin, y down, on the existing integer lattice. Stable particle-only union canvas per sequence; empty frames retain timing and canvas, entirely empty sequences use 1x1 transparent. Durations use the preview's rounded APNG delays; playSeconds is their sum, including terminal hold for once playback. Loop omits endpoint and repeats; seamless simulation is not guaranteed.

RGBA8 is straight alpha sRGB; draw using linear-light source-over. Authored opaque context rejects hidden particles (opaque wins exact ties) but contributes no color. Match context pose, time, orientation and registration when composing; no arbitrary runtime depth interleaving. No particle depth, physical metadata, individual resources or effect.json in baked-only output. Manifest-last publication and owned-file rollback apply. Frames are encoded and written individually after crop/attachment preparation; very long intervals are not performance-qualified. Native synchronous cancellation behavior is unchanged.

[Decoded verification and review evidence](research/references/M0027-baked-particle-review/) and [execution ledger](../.execution/M0027-baked-particle-effects.md).
