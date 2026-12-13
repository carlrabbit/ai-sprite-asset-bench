# Planning Extension Model

## Status

Authoritative for optional reusable planning instructions, including integrations maintained by independent tool providers.

## Purpose

Profiles describe product engineering shapes. Planning extensions describe cross-cutting planning and agent-workflow obligations, independent of product shape. A provider may distribute an extension alongside agent skills: the extension tells a planner when and why a tool must be used; a skill tells an executing agent how to use it.

An extension is declarative Markdown, not executable plugin code, a package manager, a new product profile, or authorization to run external commands. The guide owns the integration mechanism; providers own concrete instructions; consuming projects choose and authorize their use.

## Registration and local resolution

Explicitly activate extensions in the consuming repository's schema-version-2 `.guide-profile.json`:

```json
{
  "planningExtensions": [
    { "id": "dotnet-ai-workbench", "version": "0.1.0" }
  ]
}
```

This is an illustrative fragment, not a complete metadata file. Missing or empty `planningExtensions` means no extensions. Each entry has a unique lower-case kebab-case ID and a nonempty explicit version. Resolve it to `.guide/extensions/<id>/EXTENSION.md` in the same repository. The document declares the matching ID and version. Track the extension and necessary companion files in Git or the accepted ZIP overlay. The repository revision pins their contents; for externally supplied extensions also record provider/source, immutable revision or equivalent exact artifact identity, and local modifications in the extension document. A provider may version extensions independently of the guide and tools.

Install, upgrade or remove extensions only as an explicitly authorized project decision; review changes and reconcile resulting operative authority. Routine planning uses the locally pinned definition, not mutable upstream content. Do not edit `.guide/system/`, auto-activate discovered files or skills, or install software merely because an extension is registered. No extension directories or metadata entries are required for non-adopters.

At the beginning of each planning or review assignment, inspect the registration, load every registered extension's local entrypoint, and determine applicability to the workflow and affected semantic scope. Load companion material only where needed. Missing, duplicate, inconsistent or unreadable registrations are planning defects: resolve them before declaring affected work ready; do not silently omit obligations. For a new repository, establish explicitly selected extensions from authorized, reviewed, pinned sources before finalizing setup planning.

## Extension contract

A document identifies ID, version, provenance where external, applicability (including conditional or scoped use), and instructions at named workflow points. Use concise actionable Markdown, optionally referencing local companion material. State mandatory versus conditional requirements, project decisions, tool/version prerequisites, ordering dependencies, failure/fallback policy, and required output or review evidence wherever material. An extension can cover multiple related tools and workflows; no fixed heading schema or code callback protocol is required.

| Workflow point | Planning responsibility |
|---|---|
| Project initialization | Resolve tool adoption, configuration, skills, installation authorization and first-milestone obligations. |
| Milestone planning | Determine applicable tools, concrete policy, executor feasibility, acceptance and proportionate checks. Includes special milestone workflows. |
| Implementation prompt generation | Include required early, session-scoped or ordered execution instructions; resolve actual commands and parameters. |
| Milestone completion | Specify required post-change operations, their order relative to final checks, scope and failure handling. Resolve any session-exit operations for normal, blocked and paused sessions. |
| Implementation review | Inspect applicable existing operational outcomes and evidence; distinguish defects from recommendations. |
| Correction prompt generation | Carry forward applicable operational instructions and reconcile material changes through amendment rules. |
| Release planning | Resolve tool-specific release activities within the authorized publication boundary. |
| Guide adoption/update, documentation sync, research adoption | Apply relevant instructions to the actual assigned workflow without manufacturing an implementation milestone. |

These are planner reasoning points, not automated hooks. Extensions may narrow applicability by workflow, component, surface, executor or actual change. The consuming project defines semantic scopes and concrete decisions in ordinary authority. Extensions must not dictate unrelated workflow actions.

## Composition and authority

Combine applicable base/shared/local profiles, registered extensions, project guidance and concrete project authority. Order and source do not confer override power. An extension cannot waive shared methodology, grant permissions, expand assigned scope, or impose release qualification as a routine milestone gate. Explicitly reconcile material conflicts before readiness; if an extension cannot be satisfied within authorized constraints, resolve or amend its applicability, establish an authorized alternative, or keep affected work in draft. A required unavailable tool is not silently optional.

Provider instructions are planning authority only through explicit project adoption. Inspect them for conflicting or excessive requirements. Resolve tool availability, actual execution locus, configuration, commands, versions, access, installation/update authorization and failure behavior under the normal executor-feasibility model. Do not assume planner and implementer have the same capabilities.

## Handoff and execution

Planning resolves applicable extension instructions into concrete, durable project engineering authority or the ready milestone, including necessary operation ordering and the local skill or other execution instructions needed by the intended executor. Do not make implementers discover extensions, read selection metadata, resolve provider policy, fetch planning files, or depend on planning chat history.

When generating an implementation or correction prompt, use the canonical execution contract (or focused correction contract). Place concrete session-entry instructions before ordinary implementation activity, at the earliest feasible point after obtaining the handoff and any required preflight. Supply concrete parameters or unambiguous derivation rules and point to durable authority for the full execution requirements. The canonical execution prompt explicitly accommodates entry, ordered completion and session-exit operations; generated correction prompts carry forward the applicable accepted operations too. An early instruction must not exist only in the chat prompt; the same obligation and its necessary operational detail must survive Git/ZIP handoff and resumption. Do not create a duplicate per-milestone prompt file. Normal completion operations belong in the durable contract; prompt reminders may be concise.

Distinguish operations triggered by completion of product changes (such as formatting before final validation) from those triggered by ending or pausing an agent session (such as stopping tracing). Where applicable, resolve session entry on fresh, resumed and correction sessions, the ordering of exit operations and final reporting, and what to do when a required operation fails or cannot run. A blocked or paused implementation does not waive applicable session-exit obligations. Product-completion operations and final validation follow actual product delivery, not the end of a session. An incomplete checkpoint requires only applicable session cleanup and any explicitly justified checkpoint operations. Extension operations support delivery; they do not create an alternate completion workflow or approval gate. If a session ended unexpectedly, apply the accepted recovery instructions on resumption; do not claim unobserved operations succeeded.

Required durable deliverables (e.g. creating tool configuration or installing repository-local skills as a milestone outcome) use ordinary acceptance IDs and the substantive obligation ledger. Routine session tracing or formatting operations are execution requirements, not independent product deliverables by default. Record meaningful outcomes in the existing completion note when required, updating it with material session-exit outcomes or unresolved failures where accessible. Apply the accepted failure policy when determining the final outcome. Do not create a new evidence registry, per-extension ledger or validation host.

Review against the accepted milestone and its effective amendments, including resolved extension obligations. A newly activated or changed extension does not retroactively alter a ready milestone, its ledger, or an ongoing correction. Reconcile material changes through authorized planning/amendment; retain the accepted obligations until explicitly changed. Completed milestones are not reopened merely because an extension changes. A direct authorized planning/documentation workflow applies its relevant instructions without manufacturing a milestone.

## Illustrative integration

A project adopts a provider's workbench extension. During setup, planning includes authorized tool configuration and skill seeding as deliverables. For code-changing work, planning records the selected formatter, its scope and invocation, and requires formatting before final affected-code validation; resulting changes remain within scope and must be reviewed. For each applicable implementation/correction session, planning supplies the tracing session key rule, start/command/stop instructions and the handling of unavailable tracing. It preserves those instructions in the handoff and includes an early reminder in the generated prompt. The provider owns actual tool commands and skill content; the consuming project's approved tool versions and policies govern execution.
