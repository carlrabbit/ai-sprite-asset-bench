# Prompt — Review a Milestone Implementation and Prepare Focused Corrections

Review the implementation or pull request for:

`{milestone-or-pr}`

Use the ready milestone, its referenced project authority, changed code/tests, relevant existing checks, and—for substantive work—the planner-seeded `.execution/<milestone-id>.md` obligation ledger. When an exact accepted planning-baseline commit is supplied, distinguish that handoff from later branch/PR changes and check material contract changes were reconciled rather than silently substituted. This is **engineering review**, not automatically a formal human-acceptance gate. Do not require the implementation agent to read the pinned guide snapshot or external upstream repository.

Apply `meta/PLANNING-EXTENSION-MODEL.md`: discover registered planning extensions, resolve applicable instructions for this workflow, and preserve concrete requirements in any durable handoff and generated execution/correction prompt. Absent registration introduces no new extension obligations; previously accepted obligations remain effective until explicitly amended. Review the accepted contract and amendments rather than retroactively imposing newly registered or changed extensions. Include applicable accepted session-entry, ordered completion and session-exit obligations in correction prompts, with early instructions placed before ordinary correction activity.

## Objective

Determine whether the intended **whole coherent capability** is delivered within its authorized change boundaries. Examine intended behavior, expressly permitted consequences, protected invariants, related modes/integrations, architecture, documentation, and plausible defects. A build or green happy-path suite does not establish that protected boundaries survived; look for high-information boundary or cross-mode evidence where material. Do not treat intentionally permitted breakage as a defect, nor require an exhaustive test matrix.

For a substantive milestone, compare the ledger's effective obligation IDs with the current milestone, account for superseded entries through their replacements, and inspect whether **each material deliverable is actually present**. A `done` status without the deliverable is not completion; a missing or compressed obligation is a real handoff defect. This is completeness accounting, not a requirement for one test or proof artifact per row.

Evaluate consequential technical choices on their merits: intended behavior, actual constraints, rationale, evidence and cost, whether or not they follow a planning recommendation. A better internal design or equivalent verification route is not a defect merely because it differs from planning. Record useful discoveries in normal project truth. Review at agent scale. Do not penalize a broad but coherent change merely because it contains many edits or would be large for a human team.

## Findings

For each actionable finding, give:
- the concrete defect and relevant file/location;
- its observable consequence or contract violation and severity;
- the **smallest credible focused verification** of its correction.

Distinguish actual defects from stylistic suggestions, speculative risks and release-only qualification. Prioritize by consequence and likelihood; select focused checks across obligations by diagnostic value.

## Corrections without process inflation

If asked for a correction prompt, direct the implementer to fix **all substantiated findings** within the existing milestone contract, using focused tests and small representative integration fixtures. Reuse existing obligations and mechanisms for defect repairs; apply the amendment and validation rules below when a material change is justified.

Add a lasting regression test when a reproducible bug can plausibly recur and a small deterministic check is economical. Otherwise a disposable focused check and review may be adequate. If inherited validation obligations are excessive, recommend deleting or reducing them; sunk effort is not a reason to preserve them.

Expand the milestone contract or require stronger validation **only** for a newly demonstrated material product risk, an explicit product requirement, or a truly changed public/integration boundary. Explain that justification. Package, installed-consumer, real-repository dogfood, and broad compatibility checks normally remain at release readiness.

## Correction planning and amendments

Apply *Correction discipline* and *Retrospective planner feedback* in `meta/MILESTONE-EXECUTION-MODEL.md`. In short:

- Before writing a correction, inspect the current milestone and any amendments, relevant project authority, the actual branch and ledger, and your findings. For material or recurring findings, classify the cause (real requirement violated, inadequate context or rationale, incorrect planner recommendation/assumption, missing quality-critical design support, feasibility error, incomplete obligations, or implementation failure). Improve the missing knowledge and guidance, including nontrivial test oracles where needed; do not convert every finding into an implementer restriction.
- If the existing contract and obligations are sufficient, write a focused correction prompt.
- If a genuine product requirement changes, or corrective outcomes are not covered by the existing obligations, the correction needs a versioned **amendment**. Writing it is planning work: if you have planning and write authority for this milestone, you act as planner for the amendment and follow the planning rules; otherwise propose the amendment and its ledger changes to the planner instead of claiming they were applied. Obtain authority for scope changes. Keep the original handoff, existing obligation IDs and implementation progress, and reference the exact amended revision in a short execution instruction.

## Retrospective planner feedback (only if warranted)

If concrete later evidence shows a material omission or costly over-specification in the **ready planning handoff** or an avoidable miss or overreach by an **earlier implementation reviewer**, add one line to the project's planner feedback log as the execution model describes. This applies even in a first review when it establishes that planning omitted a material requirement. Do not log ordinary implementation defects, unforeseeable failures, hypothetical risks, or entries that only show a review happened. In a read-only review, propose the line instead.

## Outcome

Report **Accept**, **Corrections required**, or **Blocked on material decision**. Cite exact evidence from code and checks for findings; acknowledge unverified areas without manufacturing defects. When corrections are required, provide a concise actionable correction prompt (or an amendment handoff when required) for the implementer and the specific focused rechecks. Do not require an independent approval subsystem unless the milestone explicitly needs human judgment.
