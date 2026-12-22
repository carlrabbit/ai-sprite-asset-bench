# M0020 source investigation — 2026-12-22

Baseline main 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74. Source inspection only, no executable feasibility test.

## Existing seams
- src/author/physical.ts ModelSpec includes regions, envelopes, children, partitions and physical properties. Existing EffectInput means surface detailing, not particles; avoid ambiguous API names. Reuse config schemas and geometry primitives, not ModelSpec.
- src/author/bundle.ts definitionsIn filters DOMAIN_KINDS; physicalAssetsIn traverses physical and composition instances. Visual discovery and qualified identity need explicit integration, not fake physical definitions.
- src/plugin/preview.ts SceneCube is native mesh plus world corners, color and optional detail. gatherScene derives geometry from native owned projects. renderView additionally reads owned instance rotations for lighting. Extract shared camera/framing, lighting and renderer lifecycle; introduce independent visual geometry input with explicit transforms. No native cube/project per particle. Current opaque shader alpha=1, NoBlending, DoubleSide, depth test/write; keep physical behavior unchanged.
- src/preview/production.ts frameSchedule, PNG encoder and registration-related helpers reusable. Manifest explicitly includes physical instances, rig, bounds, footprint, layers, depth range; use separate discriminated visual manifest, not null-filled physical records. Empty visual frames valid; current cropBounds failure on empty geometry needs visual-specific registered transparent frames, including wholly empty animation with explicit graphical canvas.
- docs/PHYSICAL-AUTHORING.md: trusted Bun sources and bounded roots; preserve source confinement and authorized owned-host execution. No arbitrary TS execution in editor or consumer.
- src/realize/motion.ts absolute-time and reconstructed exact boundaries precedent.

## Transparency alternatives
A. Nearest visible surface per pixel, then apply opacity: simple silhouette transparency, cannot show differently colored layers behind one another.
B. Surface alpha compositing: render only exposed voxel surfaces or explicit nonoverlapping cuboids; define whether opacity is per visible front surface or per entry/exit. Sort fragments per pixel (depth peeling or equivalent); object-center sorting insufficient for overlapping depth ranges. Avoid counting internal faces introduced by cuboid merging. Cost depends on actual overlap; no arbitrary layer cap.
C. Volume opacity along ray length: physically motivated smoke but adds volumetric semantics and sampling; not required.
Recommendation: first validate B with a small native renderer fixture; compare A for simpler visual intent. Define voxel occupancy/overlap and opacity semantics explicitly before committing to B. A is not equivalent to B. Test two colored half-alpha layers against independent source-over oracle, merged/unmerged geometry invariance, camera reversal, opaque occlusion, zero alpha, empty frame and context loss. Straight-alpha PNG; internal premultiplied accumulation; specify linear versus encoded color blending (prefer linear-light with explicit conversion). No physical transparency.

## Rotation and preview
Voxel visuals are baked at authored 3D orientations. Arbitrary 3D particle rotation cannot be reconstructed from one sprite. Distinguish authored visual rotation (sampled frames/views), runtime sprite-plane rotation and emitter frame rotation of positions/velocities. Do not promise arbitrary 3D runtime orientation without a corresponding sprite selection contract. Effect preview should compose the same published sprite resources and metadata, not silently render full 3D particle geometry at arbitrary orientations. Physical context preview can use existing opaque sprite output, with explicit review-only ordering policy, not a game engine depth contract.

## Remaining
Inspect actual catalog/CLI/MCP and host production entrypoints; resolve visual temporal geometry and alpha semantics, rotation contract, attachment batching, publication metadata and exact emission boundaries. Seed concrete references and tests. No implementation authorization.
