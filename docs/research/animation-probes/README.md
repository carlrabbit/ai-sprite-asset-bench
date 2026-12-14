# M0005 Step 1 animation probes

Disposable, non-authoritative research probes for [the animation evaluation report](../animation-evaluation.md). Not part of the product, test suites or CI. Product code is imported unchanged; nothing is patched.

## Prerequisites

Windows 11, installed Blockbench Desktop 5.2.4 (the same one the integration harness uses), Bun, `bun install`. No new tools, dependencies or profile changes. Each run launches exactly one owned editor on a disposable `.tmp/cdp-*` profile through `integration/host.ts` and removes both at the end.

## Run

```powershell
bun run docs/research/animation-probes/run.ts            # all experiments, ~50 s
bun run docs/research/animation-probes/run.ts e4-composition e5-visual
```

Outputs (git-ignored): `.tmp/m0005-artifacts/results.json` (overwritten on each run, so a subset run replaces it) and PNG sheets.

## Files

| File | Role |
|---|---|
| `sampler.ts` | Host-free prototype DSL-time sampler (clock, tracks, slerp/step, events). |
| `fixtures.ts` | Authored probe DSL documents (hinge, IK in three target spaces, moving follow, plant, aligned start, invalid compositions). |
| `page.ts` | Page-side bundle (`window.M5`): open, evaluate, render, close, bake. Reuses product `compile`, `planRealization`, `buildProject`, `repose`, `inProject`, `renderView`. |
| `experiments.ts` | E1-E10 with closed-form oracles. `@ts-nocheck`: published blockbench-types lag the host. |
| `run.ts` | Bundles `page.ts`, launches the host, runs experiments, writes results. |

## Experiments

E1 host API and state restoration, E2 transforms (native Euler vs native quaternion vs explicit), E2b clock (loop/clamp/late start/snapping), E3/E3b IK in three target spaces and unreachable targets, E4 composition scheduling (follow, plant, alignment), E5 visual sheets, E6 cost and bystander isolation, E7 derived native playback, E8 coupling hazards, E9 diagnostics, E10 events.

The sibling `docs/images/m0005/` holds small copies of the evidence PNGs linked from the report.
