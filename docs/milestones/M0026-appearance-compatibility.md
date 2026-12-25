# Milestone — Consumer-ready appearance and composition compatibility

**ID:** M0026
**State:** draft
**Type:** feature
**Date:** 2026-12-25
**Source baseline:** main 90d93d43195017224de750628af363cf1e5d159d
**Branch:** planning/M0026-appearance-compatibility

## Implementation responsibility
Own delivery independently using this condensed context. Investigate, experiment and adapt technical recommendations while preserving product intent and permissions. Explain consequential choices and deviations. Continue independent work through difficulties; escalate genuine missing information, authorization or product decisions only. No live planner dependency or ordinary implementer guide loading.

## Goal
Enable consumers to select independently produced body, clothing and equipment using simple authored compatibility memberships, existing motion and production metadata, and consistent registered depth composition. Correct the reported profile selection defect. Addresses issue #35 and the appearance-compatibility subset of #36; interaction synchronization and recoloring remain separate.

## Architecture and invariants
- Owner decision 2026-12-25: compatibility is an author assertion, not a proof of rig or motion equivalence. Optional list of stable opaque set IDs, multiple memberships permitted. Example adult body and jacket share humanoid.adult.standard; backpack may additionally support humanoid.adult.large; child body belongs to a different set. No shared ID means no declared compatibility, not a claim of physical impossibility. No registry, inheritance, automatic assignment, rig fingerprint, motion hash or exhaustive verifier. Prefer explicit IDs independent of source paths. Validate nonempty IDs and deterministic membership representation; do not require global resolution. Preserve membership through existing TS configuration, lowering, realization and publication; per-instance metadata for compositions avoids falsely attributing one instance's memberships to another. Empty membership is valid for ordinary assets.
- Membership alone does not assert identical animation samples or profile. Retain existing selected motion identity, or expose a simple stable authored/source-qualified clip identity where currently absent; do not equate unrelated clips solely by display name. Reuse manifest frame times, loop, registration, orientation, camera, scale, depth and lighting fields. No duplicate profile descriptors. Consumer owns selection and playback; author owns visual fit and actual motion agreement. Existing spec lines 9 and 128 describe physical prerequisites, not a mandate to mechanically prove them.
- CLI source evidence: src/cli/select.ts modelRequest reads profile-source and selectBundles (lines 83–99); select scene path (lines 157–237) calls selectDefinitions with only source refs and production scale. Include external profile definitions through existing source loading, preserving workspace/library rules and target selection; profile-only source must not silently change selected geometry. Consistent diagnostics for missing/ambiguous/invalid profiles and duplicate source references. Inspect existing command and source selection contracts before choosing mechanics.
- Depth: current spec nearest quantized depth, higher semantic priority, ascending qualified layer ID. Issue #35 engine M054 observed two equal stored-depth differences between escarpment_modules and escarpment_combined, 32 px/m, elevation 35°, azimuth 315°, range [-16,16] m (quantum ~0.488 mm). Distinguish exact physical ties from unequal physical depths sharing an encoded value. Investigate actual producer raster winner and combined reference construction; retain existing depth encoding unless concrete evidence requires owner decision. For comparable registered samples with common encoding and lattice, ensure a defined reproducible precedence for equal encoded depth, consistent with producer reference where partitions retain corresponding semantic precedence. A combined reference that collapses partition identity may not preserve the same precedence; explain and verify the appropriate comparison rather than silently claiming equivalence. Preserve color/depth/component identity winner agreement within a partition. Cross-package tie ordering must use stable semantic layer priority and qualified identifiers, with consumer instance ordering for remaining ties; no arbitrary depth bias or geometric separation. Do not promise arbitrary fractional placement, runtime resampling, mixed depth ranges or rotations produce identical pixels. Consumer owns runtime compositor.
- Preserve authored partition boundaries, actual native evaluated motion, existing geometry/detailing, spatial and particle publication, CLI-owned host/private file transport, no-clobber, manifest-last, isolation and cancellation. Coherent schema changes permitted, no compatibility shims or arbitrary quotas.

## Scope and exclusions
In: compatibility membership authoring/publication, simple motion identification where needed, profile-source correction, registered equal-depth precedence investigation and correction, reference verification.
Out: interaction synchronization contracts, recoloring, new rig evaluation or fingerprints, generalized compatibility validation, runtime engine changes, new geometry/DSL architecture, arbitrary raster equivalence, persistent host changes, backwards compatibility.

## Acceptance and material obligations
- **AC-01:** Author optional multiple compatibility set IDs on physical assets and publish per-instance membership without inferring compatibility.
- **AC-02:** Preserve usable motion identity and resolved production metadata for matching independent outputs; no fingerprints or generalized compatibility verifier.
- **AC-03:** Correct external profile-source selection for scene and model CLI paths with meaningful diagnostics.
- **AC-04:** Resolve and document encoded-depth tie precedence for registered independent and combined production, including cross-package ordering requirements and limitations.
- **AC-05:** Extend executable humanoid and terrain references with independent production and discriminating decoded artifact checks.
- **AC-06:** Preserve affected native, CLI, spatial, identity and particle contracts; record verification and factual handoff.
- **REV-01:** Planner technical review.
- **DOC-01:** Planner synchronizes affected project prose and closes/merges on authorization.

## Execution ledger
[Tracked ledger](../../.execution/M0026-appearance-compatibility.md). Executor owns AC; planner owns REV/DOC.

## Validation and feasibility
Use M0024 independent humanoid reference and M0025 terrain escarpment. Produce independently selected body/clothing/equipment and combined reference with common motion/profile. Decode manifests and PNGs; verify memberships (multiple, empty, disjoint, repeated instances), stable IDs across samples, matching registration/timing and actual composited color/depth against an independent test-only oracle. Include a different appearance sharing membership and an incompatible set; no expectation that metadata detects deliberately false author assertions. Exercise different profile and clip metadata. Reproduce issue #35 command with --profile-source instead of second --source, compare resolved profile and output to working source selection; include model, scene asset/composition, missing/ambiguous profile and duplicate source cases. For depth, construct contrasting coincident and near-depth same-code surfaces, different priorities, equal-priority stable IDs, reversed declaration/order, adjacent encoded depths and matching color/identity winner. Compare registered integer placement against independent encoded-depth oracle and existing escarpment reference; document exact conditions and any non-equivalent collapsed partitions. No production runtime compositor.

Checked: baseline source select.ts, plugin/motion.ts, production.ts, domain/production.ts, material identity and sprite-production spec; M0024 accepted independent composition (29,014 pixels, zero differences). Documented: prior Windows native production and test route, Blockbench 5.2.4. Assumed owner-selected Codex Luna or Claude Haiku, local Windows 11 interactive desktop, Bun, repository shell/write, PowerShell and loopback CDP. Preflight actual versions/access. Authorized repo-local dependency restore, disposable ignored outputs and owned profiles; no persistent changes. If host unavailable continue pure work and record actual blocker; no mock substitution.

During development focused affected Bun tests; at completion bun run check:static, affected infrastructure CLI checks and one consolidated native run covering production, composition, motion, spatial, terrain/continuity, particles and other groups affected by shared renderer changes (all groups if shared behavior broadly affected). Reuse unaffected evidence for narrow corrections. Record actual counts, timings, artifacts and cleanup; no arbitrary aggregate budget. No planner native run. Broad platform qualification deferred.

## Authority and documentation
AGENTS.md, docs/PROJECT-GUIDANCE.md, docs/ENGINEERING.md, docs/specs/typescript-authoring.md, docs/specs/sprite-production.md, accepted M0024/M0025 and issues #35/#36 as context (owner simplification supersedes fingerprint proposal). Pinned guide 1.3.0. Planner owns project prose synchronization; executor owns code, tests, executable references, generated metadata and factual ledger. No guide edits.

## Readiness
Draft pending focused rasterizer/source-path review and final planner readiness assessment. No implementation authorized until ready.
