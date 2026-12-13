# Prompt — Plan Milestone

Convert the requested capability into a ready milestone for a disconnected implementation agent:

`{milestone}`

**Ready means:** a complete, self-contained implementation contract with resolved material decisions (or bounded experiments), a credible authorized implementation and verification route for the intended executor, and a planner-seeded obligation ledger for substantive work. Critically review the draft against the repository and executor before accepting it as ready.

Use the product repository's pinned `.guide/system/` as **planning** methodology (or this repository's root when planning guide maintenance). Consult `.guide/system/README.md` for task routing and selectively load applicable models and shared profiles. Do not use drifting upstream `main`, copy guides into project docs, or require ordinary implementers to load the snapshot.

## Objective: agent-scaled, coherent delivery

Plan the **largest coherent capability economical to implement and evaluate**. A milestone may implement an entire subsystem, cross-cutting feature or structural migration, even if it involves many edits or tests.

Apply *Executor-oriented planning* in `meta/META-GUIDE.md`: what can the configured baseline executor reasonably accomplish independently, and what must you provide to enable it to succeed? Resolve the material reasoning, design and verification gaps throughout planning; tailor the handoff to this executor, not an imagined stronger agent.

Explicitly distinguish **reversible implementation uncertainty** (cheap to experiment, discard, and retry) from **consequential risks** (irreversible data, security, public/persisted compatibility, operational impact). Prefer enabling experimentation to preemptively shrinking reversible work. Split or stage only where independent outcomes, meaningful boundaries, unresolved material decisions, or expensive failure consequences justify it.

Invest as much planning investigation and decision work as material consequences require. Optimize the total development outcome; a short plan is not a goal in itself. Prevent ambiguity, lost requirements and costly correction cycles while keeping execution and verification efficient. Apply *Methodological economy* in `meta/META-GUIDE.md`.

## Planning authority and repository inspection

Inspect enough of the target repository to understand applicable project truth:
- `AGENTS.md`, `README.md`, relevant specs, engineering rules, architecture, decisions, milestones, and representative source/tests;
- `.guide-profile.json` for applicable shared profiles, semantic scopes, execution metadata, and repository role;
- `docs/PROJECT-GUIDANCE.md` and registered `.guide/profiles/<id>/PROFILE.md` for project-local planning extensions;
- focused `docs/research/` only when relevant to material open questions;
- review or sync metadata only if relevant to this assignment.

Apply `meta/PLANNING-EXTENSION-MODEL.md`: discover registered planning extensions, resolve applicable instructions for this workflow, and preserve concrete requirements in any durable handoff and generated execution/correction prompt. Absent registration introduces no new extension obligations; previously accepted obligations remain effective until explicitly amended.

Resolve applicable base/shared/local profiles, extensions and conflicts through concrete project authority. Do not invent a new central profile to express one SDK, runtime choice, or test strategy. Research is planning evidence, never active implementation authority. Promote durable, implementation-affecting conclusions to normal project truth.

Planning is responsible for preparing the executor to succeed: establish product intent, investigate consequential architecture and semantics, affected contracts, alternatives, trade-offs, quality and verification. Distinguish actual requirements and owner-defined constraints from technical recommendations and assumptions. Supply enough rationale and concrete design support for the configured executor to make informed decisions, including when a proposed approach proves wrong. Preserve explicit authorization for persistent host changes and consequential mutations of shared/external or non-disposable targets; implementation/test permission is not permission to execute those effects against real targets.

## Active decision discovery and context transfer

Apply *Planning and implementation responsibilities* in `meta/MILESTONE-EXECUTION-MODEL.md`.

- Ask whether two competent implementers could deliver materially different quality from the same written plan. Investigate missing knowledge, criteria and consequential uncertainty: algorithms, lifecycle/concurrency, resources, recovery, interfaces and test design. Supply the conclusions, reasons, constraints and useful alternatives, not simply additional prohibitions.
- Translate project guidance and existing examples into concrete outcomes and useful context. Explain why an approach is recommended, what evidence supports it, and which assumptions may change. Reserve binding requirements for actual product constraints, not a planner preference.
- For difficult designs or lower-capability executors, give a concrete recommendation, example or reviewed technical seed. In planning-only handoffs keep seeds outside active product/test inputs. Implementers may adapt them or choose better approaches supported by evidence.

## Change-impact analysis — planning responsibility

For substantive milestones, investigate the affected implementation and product context rigorously enough to identify and resolve:

- **Intended changes:** the requested behavior and explicit breaking changes.
- **Permitted secondary consequences:** what may regress, become temporarily invalid, or require later consumer repair as an intentional trade-off; never treat that permission as general authorization to change unrelated behavior.
- **Protected invariants:** consequential behavior and contracts that must survive, including relevant accessibility/security, data, source/artifact, persisted/public interfaces, and existing exclusions.
- **Affected interactions:** neighboring and ineligible cases, subsystem integrations, and related execution modes that must remain consistent.
- **Plausible high-impact mistakes:** defects that a positive example, aggregate green suite, or successful compilation might not detect.

Inspect relevant implementation, tests, contracts, and research; investigate competing interpretations rather than silently choosing the simplest. Resolve consequential ambiguity before `ready`, including through deep planning research where useful. Resolve unsettled product intent with the owner; equip the implementer to reason independently about technical choices, including material internal architecture and verification. Do not impose a blanket semantic-equivalence, compilability, or compatibility requirement where the product explicitly permits otherwise.

Record the material conclusions in the existing architecture/invariants, scope, acceptance, validation or referenced project-authority sections. Prioritize a complete handoff and obligation inventory over brevity.

## Implementation and verification feasibility — planning responsibility

Apply *Executor feasibility and pre-ready assessment* in `meta/MILESTONE-EXECUTION-MODEL.md` and *Executable verification is a readiness requirement* in `meta/VALIDATION-MODEL.md`. In short:

1. Assess **environmental feasibility**: identify the actual executor, locus, OS, tools, runtimes, services, repository commands, permissions and limits. Inspect and probe safely where useful.
2. Assess **implementation feasibility**: identify what this executor can reasonably derive and where material design guidance, a concrete example or reviewed seed is needed to attain the specified quality. Tool access alone does not establish competence.
3. Assess **verification feasibility**: design runnable, discriminating checks and a credible route for any required judgment, including the real integration where it decides correctness. You need not run the tests or predict how they are written.
4. Label material capability claims *checked*, *documented* or *assumed*. Resolve material gaps and missing prerequisites now, or keep the milestone in `draft`. Only a routine low-risk uncertainty may become a named initial preflight with a fallback.

A plan that relies on unavailable tools, CI access the executor does not have, unauthorized provisioning, or a mandatory check nobody can run is **not ready**, however good its acceptance criteria. Record the conclusions concisely in the existing milestone sections.

## Ready milestone contract

Produce a single primary milestone following `templates/milestones/milestone-template.md` with:

1. **Goal / target:** the observable capability and why it belongs together.
2. **Architecture and invariants:** relevant project knowledge, design rationale and recommendations, assumptions, permitted consequences, genuine constraints, protected contracts and affected interactions.
3. **Scope / exclusions:** inclusion and non-goals without a speculative edit allowlist.
4. **Acceptance:** independently verifiable outcomes covering the entire intended capability; do not compress material obligations for brevity.
5. **Validation:** high-information focused checks derived from plausible failure modes and runnable with the executor's actual tools, targets and loci, including contrasting boundaries and cross-mode invariants where material; identify consequence risks and legitimate checks deferred to release.
6. **Required authority and exceptional obligations:** only where they matter, including direct docs, local specializations, permissions, or required human judgment.

**Seed a lightweight obligation ledger by default for substantive implementation milestones**, even if the agent expects to finish in one session. Give each independently deliverable material acceptance obligation a stable ID, including direct documentation/migration work, and seed one pending row with that same ID and meaning in `.execution/<milestone-id>.md` **before** `ready`. Do not compress distinct requirements into one vague row. A genuinely trivial indivisible task may omit the ledger with a brief rationale. Use the ledger for obligation completeness and the validation plan for correctness evidence.

Include the milestone template's short implementation responsibility section in every new implementation milestone, including special workflows. Make the contract complete for the project's baseline executor without relying on planning chat history or reading the guide. Do not turn recommendations into approval gates. Do not reduce a coherent milestone merely because implementing it may be lengthy; the implementer can decompose and resume work internally.

If product intent cannot be resolved without evidence, research it or plan a focused diagnostic investigation. Technical uncertainty is often best resolved during implementation; give useful criteria and context rather than requiring permission for experiments or deviations. The planner is responsible for avoiding foreseeable knowledge gaps, not predicting every discovery.

## Validation policy

Use `meta/VALIDATION-MODEL.md`, including *Planner-owned verification design*. **Design** checks from the plausible wrong behaviors found in change-impact analysis; a passing happy path may not tell correct from incorrect behavior. For nontrivial checks, decide what makes them discriminating instead of leaving it to the executor. Select a small number of high-information checks, such as adjacent ineligible inputs or cross-mode consistency where material, without a default case matrix or per-obligation mapping.
- During implementation: affected build, static feedback, targeted tests.
- At milestone completion: focused behavioral checks and a few representative integration fixtures; review architecture and protected invariants.
- At release: final package/installed tool/real consumer, compatibility, broader operational and platform qualification where required.

A real integration boundary may matter at milestone stage even when installed-product qualification does not. State exceptional earlier consumer tests only where packaging/installation is itself the milestone outcome, project authority mandates it, or the risk of deferring is material.

Reuse relevant current evidence and choose checks across obligations by diagnostic value; add fingerprinting/sharding infrastructure only when repeated validation cost justifies it. Use the target/locus/platform detail necessary for meaningful real-boundary checks; integration need not run in CI. Authorized execution is not permission for new machine software or CI infrastructure.

For reviews/corrections, prefer concrete defects and minimal focused rechecks within the existing contract; expand it only under the correction rules.

## Project documentation and transport

Update engineering/specification/decision authority only when required to fix project truth. Add `.guide-sync/pending/` hints only for genuinely deferred documentation changes. Do not duplicate the implementation prompt in the package. Project-local planning research is optional and non-authoritative.

Follow `meta/HANDOFF-TRANSPORT-MODEL.md`. Prefer an authorized dedicated Git planning branch when practical; otherwise deliver a repository-relative ZIP overlay. A Git handoff identifies the **exact accepted planning-baseline commit SHA**, not just the branch/PR, and whether implementation continues there or branches from that commit. A ZIP identifies its target repository/base revision when known and any move/deletion instructions. Planning commits, PRs, merges, and implementation are separate actions; transport is not a second contract.

Provide the primary milestone path, affected authority documents, actual Git branch/commit or ZIP instructions, key validation expectations, deferred release checks, required human-review obligations if any, and a concise handoff using `templates/prompts/execute-milestone.md`. Do not promise a file artifact or PR that has not been created.

## Planner-owned readiness review

Critically review and revise your **initial draft** against the actual repository and intended executor before handing it over as ready. Imagine the configured baseline executor receiving only the milestone and referenced project truth: where could it misunderstand the target, choose a poor design, produce insufficient quality or incorrectly conclude that it is done? Revise the contract to address material failure paths. Then review conformance with project authority as described in `meta/MILESTONE-EXECUTION-MODEL.md`. This is your own review, not a separate artifact or approval. Use the following as review lenses, not a substitute for that reasoning:
- product intent, actual requirements, semantic, compatibility, security and scope constraints are clear; material architectural and technical/verification recommendations have sound rationale, assumptions, evidence and useful evaluation criteria; the executor has enough context to reason independently;
- affected behavior/contracts have been investigated, with intended changes, tolerated secondary consequences, protected invariants, and interactions made unambiguous where material;
- plausible consequential failures that a happy path or build might miss have been considered when selecting discriminating checks;
- the outcome is coherent and appropriately ambitious for agent execution;
- acceptance is observable and covers the actual requested capability;
- validation is proportionate and release qualification is properly separated;
- each milestone check can run at its stated locus with the tools, access and authority it needs, or is a well-defined focused check for the implementer to write; checked, documented and assumed capabilities are not conflated; remaining low-risk preflights have a first step and a fallback;
- applicable extension instructions are resolved, durable, executable at the intended locus, and carried into generated prompts where early instructions are required;
- the designated executor can independently realize and evaluate the intended quality using the ready milestone, project truth and authorized verification route;
- every material deliverable obligation has survived into the seeded ledger when applicable, without creating validation-host, receipt, test-mapping, or human-review ceremony.

Resolve material weaknesses before declaring readiness; provide the missing planning work or resolve the prerequisite rather than transferring it to implementation.

Do not confuse implementation uncertainty with missing product intent. Clarify genuine unresolved product requirements with the owner; support independent technical reasoning rather than demanding approval for ordinary adaptation.
