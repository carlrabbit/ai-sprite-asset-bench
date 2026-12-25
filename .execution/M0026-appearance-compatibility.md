# Execution Obligation Ledger — M0026

**Milestone:** docs/milestones/M0026-appearance-compatibility.md
**Updated:** 2026-12-25

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Author optional multiple compatibility set IDs on physical assets and publish per-instance membership without inferring compatibility. | done | `compatibility` on `physicalAsset` (and typed `asset`); manifest `instances[].compatibilitySets`. |
| AC-02 | Preserve usable motion identity and resolved production metadata for matching independent outputs; no fingerprints or generalized compatibility verifier. | done | `target.animationId` kept; new `instances[].clip` for composition and standalone instances. No other descriptors. |
| AC-03 | Correct external profile-source selection for scene and model CLI paths with meaningful diagnostics. | done | Scene route ignored the option; fixed, with CLI regressions (5 of 6 fail without the fix). Review correction: each `--profile-source` reference, not only its file, must provide a profile (`extra.ts#stray` beside `extra.ts#facts` was accepted); regression failed before the fix. Rerun: `check:static` pass (642 unit tests), infrastructure 143 pass, about 231 s. Native evidence reused, not rerun. |
| AC-04 | Resolve and document encoded-depth tie precedence for registered independent and combined production, including cross-package ordering requirements and limitations. | done | Precedence and limits below. Renderer and depth encoding unchanged; project prose is DOC-01. |
| AC-05 | Extend executable humanoid and terrain references with independent production and discriminating decoded artifact checks. | done | Host group `compatibility` (5 scenarios); references in `docs/research/references/M0026-compatibility-review/`. |
| AC-06 | Preserve affected native, CLI, spatial, identity and particle contracts; record verification and factual handoff. | done | Verification below. |
| AC-07 | Publish authored interaction synchronization identities, participant roles, timeline mapping and registration for independently produced participants; verify a coordinated actor/object reference. | pending | Owner-approved amendment |
| AC-08 | Preserve explicit white-base material recolorability through authoring, library resolution, lowering and realization; enforce neutral grayscale detailing. | pending | Owner-approved amendment |
| AC-09 | Publish optional recolorable-material identity rasters and dictionary with consistent visible-surface selection; verify decoded tinting and affected production contracts. | pending | Owner-approved amendment |
| REV-01 | Planner technical review. | pending | Planner-owned |
| DOC-01 | Planner synchronizes affected project prose and closes/merges on authorization. | pending | Planner-owned |

## Delivered behavior

- **Sets:** optional opaque strings. Blank ids are rejected (`asset.compatibility`); published unique and in code-unit order, `[]` when none. Nothing is resolved, inferred or verified. `resolve` shows `compatibility_sets` when non-empty. Library models selected with `--use` have no authoring field and publish `[]`.
- **Clip:** `instances[].clip` is `{animationId, startSeconds}` or `null`. `animationId` is source-qualified (`workspace/<path>#key`), so producers must use the same workspace-relative source for ids to match.
- **Schema:** still physical schema 3; the two instance fields are additive and always present. Planner may prefer a bump.
- **Profile sources:** contribute production declarations only, on both routes (the model route formerly merged every declaration). A repeated source, or one also given as `--source`, is loaded once. New `source.no-profiles` and `source.invalid-profile`; a missing file is `source.missing`.
- **Unknown or ambiguous `--profile`** for `produce` and `preview` is now reported by CLI selection, before an editor starts, as `produce.`/`preview.` `unknown-target`/`ambiguous-target`. Ambiguity is between two sources declaring one local name; the qualified id selects one.

## Depth precedence

For registered samples (same profile encoding, camera basis, origin and pixel lattice): larger stored depth, then higher layer `priority`, then ascending qualified layer id (`instance/partition`), then the consumer's own instance order (only when two packages have the same layer id). This matches the sprite-production spec and the order the engine reported in issue #35. No depth bias.

Inside one authored partition the renderer's physical visibility decides; there is no semantic precedence there. A combined asset that collapses partitions is therefore a different visibility contract.

### Issue #35, reproduced at the reported settings (32 px/m, 35°, 315°, ±16 m)

2 of 56,027 pixels differ between `escarpment_combined` and the 7 composed modules; coverage is identical.

| Pixel | Stored code | Cause |
|---|---|---|
| (255, -72) | 26233 both | Near tie: `cliff_return` is physically about 0.6 mm (1.2 codes) nearer than `ground`, both store 26233. Combined shows the nearer surface; composition takes `ground` by priority. |
| (154, -8) | 33153 both | Not a precedence matter: only the stair is involved. The pixel center lies on a cube edge and pattern boundary (x = 340.0000 cm, y = 29.998 cm), and the color differs between the two renders. Attributed to rounding under different sprite crops (inferred, not isolated by experiment). |

### Limitations

- One code at ±16 m is about 0.49 mm. Over 89,978 module samples, stored codes equal the ray oracle's in 83,780 and differ by one in 6,191; 5 are two or more codes farther and 2 have no oracle hit (edge pixels). Host-specific.
- **Exactly coincident planes in different partitions need not store equal codes.** On the oblique `slant` fixture (2,720 overlap pixels) 81 store the high-priority box one code nearer and 26 (1%) one code farther, where the lower-priority layer wins despite priority. For a layer that must cover another, author it geometrically proud (the 1 cm lattice is about 20 codes at ±16 m); priority alone is reliable only where codes are equal.
- Within one partition, exactly coincident surfaces resolve by renderer draw order: deterministic for one source and host (repeat productions were byte-identical), but reversing declaration order changed the winner. Color and identity agree.
- No claim for fractional placement, resampling, differing ranges, rotations or other hosts.

## Verification (Windows 11 Pro 10.0.26300, Blockbench 5.2.4, Bun 1.4.5)

- `bun run check:static`: pass; 642 unit tests.
- `bun run test:integration:infrastructure`: 142 pass, about 194 s (includes 6 new profile-source tests, host-free with a nonexistent editor executable).
- `bun run test:integration:blockbench` (all 21 groups, one launch): 168,115 assertions, about 1,058 s, zero cleanup failures; `compatibility` 36 s.
- Humanoid: body, clothing, equipment against combined, 29,014 pixels with no color differences; a dyed clothing variant of the same set keeps coverage, depth and component at every pixel and changes 9,388 colors, all on clothing. Still body and `layered_front` are distinguishable by existing metadata.
- The all-group run rewrote earlier tracked review folders (M0020, M0021, M0025) with new timings and line endings and removed the M0020 PNGs; all were restored unchanged.

Reproduce the references: `bun run test:integration:blockbench compatibility`. Reported case alone (create `.tmp/m26` first; repeat with `escarpment_combined`):

```
bun run asset -- produce --workspace . --source productions/terrain_reference/rock/escarpment.ts --asset escarpment_modules --profile-source productions/terrain_reference/rock/consumer-profile.ts --profile consumer --out .tmp/m26/escarpment_modules
```

## Documentation synchronization hints (planner)

- `docs/specs/sprite-production.md`: instance fields `compatibilitySets` and `clip`; consumer instance order as the last tie break; partition-only scope of the precedence; the near-tie, coincident-plane and draw-order limits above.
- `docs/specs/typescript-authoring.md` and `docs/AUTHORING.md`: `physicalAsset({ compatibility })`; `--profile-source` contributes profiles only.
- Issue #35: both items are addressed. Issue #36: compatibility selection delivered; synchronization and recoloring now included in the owner-approved amendment (AC-07–09), pending delivery.
