# Asset production prompts

These are project-local task templates for **using** the workbench, not replacing the shared agentic guide for framework engineering. Instantiate the placeholders from the authorized production brief and milestone. Read only the chosen prompt and relevant working references. Do not copy the full guides into each handoff.

| Task | Prompt |
|---|---|
| One agent designs and delivers the asset | [Implementer-only modeling](model-implementer-only.md) |
| Separate planner designs the asset and prepares implementation handoff | [Planner-led modeling](model-planner-led.md) |
| Independent planner or reviewer evaluates the delivered asset | [Asset review](review-asset.md) |

Use [modeling guidance](../MODELING.md) and [review guidance](../REVIEW.md) in both variants. A planner-led milestone uses the ordinary ready milestone/ledger and execution prompt for the implementer's handoff, rather than a fourth overlapping modeling prompt. Include actual paths, intended physical fidelity, interfaces and scoped evidence; do not make the implementer reconstruct planning discussions.

For future repeated FRESH productions, branch both variants independently from the same **accepted** framework and library baseline; use the same owner brief, reference, publication profile, permission and evidence expectations. Each may develop a different coherent design. The planner-led variant alone gets its own planner-authored handoff. Do not give either variant the other's new models or planning output. Historical M0009/M0010 assets are evidence, not the current library. Capture concrete authoring decisions and friction after delivery, separately from acceptance; use the [retrospectives](../research/fresh-production-authoring-retrospectives.md) as the question context, not as instructions to recreate past mistakes. Record actual agent/model, baseline, source and verification. Differences in design and agents preclude causal performance comparisons; no token-count or aesthetic scoring gate. A future production requires its own authorized milestone; this index does not authorize one.
