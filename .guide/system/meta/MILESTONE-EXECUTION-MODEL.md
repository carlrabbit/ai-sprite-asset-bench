# Milestone Execution Model

## Status

Authoritative for milestone sizing, readiness, implementation ownership, execution outcomes, and completion. See [Validation Model](VALIDATION-MODEL.md) for assurance boundaries. This model replaces ADR-0019/ADR-0026/ADR-0027 proof machinery while preserving the lossless planner-seeded obligation inventory, as specified by ADR-0033.

## Purpose and economics

Plan **coherent capabilities at agent scale**. Invest the planning effort needed to resolve material decisions, prevent ambiguity and missed obligations, and reduce correction cycles. Optimize the **total outcome and downstream execution cost**. A disposable implementation branch can be cheaper than incremental delivery and extensive proof machinery. Apply [methodological economy](META-GUIDE.md#methodological-economy) throughout.

The default planning question is: *What is the largest coherent capability we can implement, evaluate, and, if necessary, discard at acceptable cost?*

- A milestone may span substantial refactoring, cross-component implementation, or a complete subsystem.
- Keep a coherent capability together even when it spans many files, requires hours of agent execution, or would be large for a human developer.
- Split when the outcomes are independent, the capability becomes semantically incoherent, a material decision requires separate investigation, or failure consequences make a smaller boundary economically preferable.
- Scope remains bounded by product intent and authority, not by a prescribed number of edits, tests, or work packages.
- Evaluate implementation risk separately from consequence risk. Reversible attempts may be ambitious; irreversible data, security, public-contract, or operational consequences require stronger controls.

Experimentation, disposable prototypes, and competing candidate implementations are allowed within the agreed capability and environment authority. The executor may discard a proposed approach, including a planner-recommended architecture or verification method, and adopt a better one when the intended outcome and genuine project constraints remain satisfied. Planning recommendations are not permission gates.

**Destructive execution authority:** Authorization to implement a destructive capability is not authorization to execute its effects on non-disposable data, shared resources, or external systems. Access to a connection string, credentials, or executable commands does not itself grant target-specific execution permission. Mutating those targets requires explicit authorization for the target and action, with isolation, backup/recovery, or rollback precautions proportionate to the consequences. Without that authority, use authorized disposable environments and report the blocked external operation; do not block otherwise safe implementation work.

## Lifecycle and readiness

Coding milestones follow:

`draft/planning -> ready -> implementing -> done`

Planning is responsible for making the implementer sufficiently informed to deliver the intended capability independently. Investigate change impact, affected contracts, technical alternatives, trade-offs and executor feasibility before `ready`. Resolve product intent and consequential ambiguity with the owner as needed. Provide concrete design and verification guidance where the executor would otherwise lack the knowledge to make sound decisions. Distinguish genuine requirements (including owner decisions, externally meaningful contracts, safety and execution authorization) from recommended solution choices, assumptions and evidence. Internal architecture is not automatically a binding requirement.

The milestone is the condensed result of planning, not a prescription of every action. Implementation may refine or replace recommendations, even material technical ones, when the live evidence supports a better solution consistent with product intent. The implementer owns that reasoning and explains consequential changes at review. When product intent or an actual constraint must change, or necessary information or authorization cannot reasonably be obtained, clarify the specific issue with the owner while continuing independent work. The planner need not be present during execution.

A ready milestone contains its own short implementation responsibility context (see the milestone template), so a detached or resumed implementer receives the same mandate without relying on prompt wording. Project-local guidance and profiles apply during planning; their implementation-relevant conclusions belong in the milestone or referenced project truth.

## Change-impact investigation and readiness

For a **substantive code or system change**, planning must investigate the materially affected existing behavior and contracts before deciding the milestone is ready. Make the following distinctions explicit in the milestone or its referenced operative project authority wherever they affect correct implementation:

- **Intended changes:** capabilities, semantics, interfaces, or behavior that must become different.
- **Permitted consequences:** tolerated secondary changes, accepted incompatibilities, or intentionally temporary limitations (for example, a change that may require subsequent consumer repair). Permission for one consequence is not permission for unrelated breakage.
- **Protected invariants:** existing behavior and properties that must remain intact, such as relevant data integrity, security/access boundaries, public or persisted contracts, and source/artifact integrity.
- **Affected interactions:** neighboring behavior, similar-but-ineligible inputs, related operating modes (such as preview/check versus mutation), and integration surfaces that could disagree or regress.
- **Plausible material failures:** incorrect interpretations or defects that ordinary successful examples or a passing build could miss; identify which deserve discriminating checks.

This is an **investigation and decision obligation**. Inspect relevant code, tests, specifications, documentation and evidence as deeply as needed. Resolve consequential ambiguities in the ready contract. Record material conclusions in existing milestone sections or project authority; the ledger inventories deliverable outcomes, not individual invariants. Choose verification under the Validation Model. The implementation agent remains free to improve or replace proposed technical mechanisms while preserving actual requirements and constraints. Not all changes require semantic equivalence or compilable intermediate artifacts: the explicitly authorized contract determines what is protected.

## Executor feasibility and pre-ready assessment

For every **substantive milestone**, apply [executor-oriented planning](META-GUIDE.md#executor-oriented-planning) to the configured baseline model and actual execution environment. Assess three distinct aspects before `ready`:

- **Environmental feasibility:** the executor has the tools, access, authority and resources to perform the work.
- **Implementation feasibility:** the executor can realize the intended outcome at the required quality using the condensed planning context and its own reasoning. Supply the rationale, design recommendations, constraints, examples or reviewed seeds needed to bridge material knowledge gaps.
- **Verification feasibility:** the executor can obtain the required evidence and distinguish acceptable from materially incorrect results using the specified checks, criteria or reference artifacts. Where required judgment exceeds its capabilities, provide a credible authorized review route.

Use relevant evidence from project authority, prior comparable work, tool capabilities and safe probes where useful; distinguish assumptions from established facts. Neither access to software nor a model name establishes task-specific competence. No general model benchmark or separate capability inventory is required.

- **Inspect what matters for this milestone:** repository commands and source/test layout; toolchain, SDK, runtime and OS/architecture; desktop or browser capability; services, network reach, credentials and permissions; disposable fixtures; time and resource limits.
- **Label each material capability** as *checked* (observed directly), *documented* (stated by a current authoritative source) or *assumed*. The planner's machine is not the implementer's machine, and a CI runner or remote host that exists is not necessarily one the assigned agent can use. Probe when you have safe access. Never report a documented or likely capability as checked. A short prose statement covering the material capabilities is enough; this is not a per-item table.
- **Define executable milestone verification:** the existing commands or the focused checks to be written, the real targets and execution locus where they matter, permitted setup and isolation, and the access needed to run them. Tests may be written during implementation; they need not exist or run at planning time.
- **Resolve missing prerequisites before `ready`:** find an authorized provisioning step or an available alternative executor or locus, or keep the milestone in `draft`. Only a routine, low-risk uncertainty may become an initial executor preflight, and it needs a stated fallback. Missing access never justifies moving required milestone checks to release or replacing a required real boundary with a mock.
- **Review your own draft before `ready`** from two perspectives: (1) *target state* — mentally hand the contract to the configured executor, without the planning conversation. Identify where it could reasonably misunderstand the outcome, choose an inferior design, fail to realize the expected quality or accept a defective result. Resolve material weaknesses in the contract rather than merely confirming that its sections exist. (2) *conformance* — check project authority, existing contracts and conventions, ownership, existing evidence, obligation coverage and the quality of any seeds. Fix what you find. This is the planner's existing self-review, not a separate reviewer or gate.

Record the conclusions and remaining preflights in the existing milestone sections. Leave technical realization and evidence-based adaptation to the executor.

Example: the designated Windows executor's SDK and local build route are established by current project authority. An isolated test database is documented and authorized; only its routine availability at execution time is uncertain. Specify a connection preflight and an already-authorized equivalent disposable fallback (or report a blocker if it fails). In contrast, an unverified ability to access the only required real integration target leaves the milestone in `draft`.

## The ready contract

Use [the milestone template](../templates/milestones/milestone-template.md). A ready milestone ordinarily needs:

1. **Goal and target capability:** observable end state.
2. **Architecture and invariants:** project knowledge, design rationale, recommended approaches and assumptions, intended behavioral changes, permitted consequences, affected interactions, and protected contracts established by change-impact analysis.
3. **Scope and exclusions:** meaningful limits; not an exhaustive file allowlist.
4. **Acceptance:** independently deliverable, verifiable outcomes; not a test-case inventory or artificially compressed summary.
5. **Validation and execution feasibility:** discriminating checks for plausible consequential defects and boundary violations, with the executor capabilities, prerequisites and loci needed to run them; explicitly identify any exceptional milestone-stage qualification.

Reference only project authority needed to implement the change. Include documentation impact, migration, or required human judgment where material. The acceptance contract must preserve all independently deliverable, material obligations; do not collapse distinct outcomes merely to shorten the document. For a substantive milestone, assign stable IDs to those obligations (including required documentation or migration deliverables) and seed the same IDs in a lightweight execution ledger before `ready`. A genuinely trivial, indivisible task may omit a ledger with a short rationale. Use the ledger for deliverable accounting and the Validation Model to select checks.

**Completeness and correctness are separate concerns.** The obligation inventory prevents the executor from losing planned work; focused validation establishes credible behavior. One test or architectural inspection may support multiple outcomes. A passing test suite alone never excuses ignoring an obligation it does not cover.

## Planning and implementation responsibilities

Planning and implementation are both reasoning activities. Planning prepares the implementer to succeed; implementation makes the intended capability work. Review evaluates the resulting solution, including what was learned during implementation.

### Planner responsibility

- Establish the intended product outcome, why it matters, relevant non-goals, meaningful constraints and acceptable trade-offs.
- Investigate affected code and behavior, architecture, interfaces, existing evidence, alternatives, risks and realistic implementation/verification capability. Resolve product ambiguity rather than leaving the executor to guess.
- Provide the context needed for good technical judgment: difficult algorithms, state/concurrency/lifecycle, recovery, resource ownership, persistence, performance, abstractions and test oracles as relevant. For a lower-capability executor, include concrete recommended approaches, examples or reviewed seeds instead of relying on abstract aspirations.
- Distinguish requirements from recommendations and assumptions. Explain why a choice matters, alternatives rejected and conditions that would invalidate the recommendation, when that knowledge is useful. A proposed mechanism is not binding merely because planning invested in it.
- Condense the results into the milestone or relevant project truth; do not make the implementer reconstruct planning from conversation, research archives or the guide.

Ask whether two competent implementers could deliver materially different quality under the written plan. If so, investigate the missing knowledge, decision criteria or product ambiguity and supply what the intended executor needs. Deep planning is valuable when it reduces uncertainty, not when it merely increases prescriptions. For example, Office automation access does not establish ability to design a professional document: provide a representative visual reference, relevant design principles and a feasible inspection method.

**Technical seeds.** Provide a concrete algorithm, state operation, integration pattern or representative test when it helps convey a difficult design. State its purpose, assumptions, actual constraints, and whether it was compiled or run. Seeds are adaptable starting points, not proof or active product patches in a planning-only handoff. Ordinary well-understood work needs no seed.

### Implementer responsibility

The implementer owns the entire delivery and its technical realization: investigation, decomposition, algorithms and architecture, supporting changes, disposable experiments and verification. Use planning recommendations as informed starting points, not defaults requiring permission to depart from. Evaluate alternatives against product intent, actual project constraints, quality, cost and evidence. A meaningful improvement is welcome even when the planner did not anticipate it. Explain consequential deviations, changed assumptions and evidence in the existing milestone completion note or normal project documentation; no separate deviation register or prior approval for ordinary technical adaptation.

Respect actual requirements: owner-defined product outcomes, protected contracts, expressly required architectural properties, security and safety constraints, and permissions for external/shared or persistent environmental changes. Do not silently drop deliverables, weaken correctness, or redefine product intent. If achieving the outcome requires changing a genuine product requirement, committing the project to consequences outside the assigned scope, or obtaining unavailable authorization or information, present the concrete issue, evidence and alternatives to the owner. Continue independent authorized work. The owner mediates planning feedback; no live planner session is a prerequisite.

Evaluate technical choices in their wider project context: dependency maintenance and licensing, persistence and migration impact, architectural consistency, and effects of repository-wide settings on unrelated components, where relevant. The planner supplies known constraints and trade-offs that the executor needs for this judgment; the implementer investigates newly discovered consequences. An explicitly required project-wide policy or protected external contract remains a real constraint. Record consequential new technical decisions and findings in normal project truth where appropriate, so review and future planning can use them. Returning knowledge to planning does not return execution control to planning.

Ordinary implementers read the milestone, referenced project truth and relevant code/tests. They do not need the guide repository, planning research corpus or planning conversation.

## Planner-seeded obligation ledger and execution progress

For every **substantive implementation milestone**, planning seeds a compact `.execution/<milestone-id>.md` ledger **before** declaring `ready`. Its purpose is lossless transfer of material work obligations, not proof collection. This default does not depend on expected elapsed time or whether the implementer is likely to be interrupted. Omission is appropriate only for a genuinely trivial, indivisible task where a second inventory provides no benefit; record that decision briefly in the milestone.

- Seed one pending entry per independently deliverable material milestone obligation, retaining the same stable ID and meaning as the milestone. Include direct documentation, migration, and setup deliverables where they are part of acceptance; do not generate rows for speculative implementation steps or each possible test.
- Planning seeds the intended outcomes; implementation keeps their accounting truthful. The implementer may decompose work, add discovered tasks, reopen entries, and show that several obligations are satisfied by the same solution. If an obligation appears redundant or incorrectly formulated, record the evidence and its relationship to the intended outcome rather than silently dropping it. Preserve stable IDs and original meanings. Changes to the intended outcome or applicability of an actual requirement need explicit reconciliation with the owner and a recorded amendment (see [Correction discipline](#correction-discipline)); internal decomposition and alternate technical realization do not.
- During implementation, keep entries current (`pending` / `in progress` / `done` / `blocked` / `reopened` / `superseded`) and use the ledger for optional resume information. It is operational state subordinate to the ready milestone, not an independent source of policy.
- The ledger keeps every ID ever issued (the history). The **effective** obligations are the entries that are not `superseded`; they must match the obligation IDs of the current, possibly amended milestone. A `superseded` entry names the IDs that replace it and is accounted for by them; it never hides unfinished work.
- Before `COMPLETE`, reconcile the effective obligations with the current milestone and account for each entry against the delivered result. Every effective obligation must be `done`. An entry is `done` only when the actual outcome is present; a green aggregate test or assertion of completion alone is insufficient. Use unfinished entries to drive the next implementation steps. A blocked entry does not block independent work; an interrupted session preserves unfinished entries for continuation.

Use [the compact ledger template](../templates/milestones/execution-ledger-template.md) for completeness accounting; keep correctness evidence separate under the Validation Model. Per-obligation proof machinery is outside the default ledger contract. Keep the current ledger accessible to the next executor and reviewer through implementation and review, including across checkout or transport changes. A local ignored copy alone is insufficient for a detached handoff unless its current contents are reliably transferred; use the existing tracked ledger or an explicitly durable equivalent transfer. Afterward retain or archive per project policy, with a short durable milestone completion note.

## Completion and review

The ledger drives execution: reconcile current progress, work on outstanding obligations, investigate and adapt, and repeat until the whole capability is delivered. Internal checkpoints are not approval or completion gates. Product-completion operations and final aggregate checks belong near actual delivery; session cleanup is separate and does not trigger product closeout merely because an execution session ends.

Completion establishes that the delivered capability meets the milestone's acceptance contract with credible evidence, not that its distributable product has completed release qualification.

At completion:
- reconcile planned obligation IDs to the ledger, ensure every applicable deliverable is actually complete, and inspect the resulting behavior against every substantive outcome and invariant;
- run focused automated checks and a small number of representative integrations appropriate to actual risks;
- identify any known gaps and release-only checks that have been deferred;
- update direct documentation or migration material explicitly in scope;
- write a short **durable completion note** in the milestone or a project-defined completion record, then report the implementation, validation performed and results, and residual risks. Summarize the outcome and material evidence rather than mapping proof to every criterion.

Select checks by diagnostic value across acceptance clauses and reuse current results when still relevant. A brief review of architecture and behavior is usually sufficient; mandatory independent human sign-off requires an explicit reason.

Release preparation owns final package/installation/consumer, compatibility, cross-platform, and operational qualification of the integrated release candidate unless the milestone itself is about those boundaries or a material risk justifies earlier qualification.

### Correction discipline

Review findings must describe concrete defects, why they matter, and a **smallest credible focused verification** of the repair. Keep the existing contract and focused verification by default. Simplify disproportionate inherited validation. Expand the contract only for a newly demonstrated material risk or an explicitly requested product change. Add a small lasting regression check for a recurring, deterministic defect when worthwhile; otherwise a focused disposable verification may suffice. Use [the canonical review/correction prompt](../templates/prompts/review-milestone.md) when a separate reviewer prepares correction instructions.

Review technical deviations on their merits against intent, constraints and evidence, not fidelity to the planner's preferred mechanism. For material or recurring findings, first classify the cause: a real requirement was violated; context, rationale or design support was inadequate; an assumption or recommendation was wrong; feasibility was misjudged; obligations were incomplete; or implementation reasoning or execution was deficient. Fix the cause instead of repeating an inadequate instruction. Before writing corrections, inspect the current milestone (with any amendments), relevant authority, the actual branch and ledger, and the findings. Keep unaffected decisions and still-valid evidence.

If the existing contract and obligations are sufficient, use a short correction prompt. If the correction changes an actual product requirement or adds independently deliverable outcomes the obligation inventory does not cover, write a versioned **amendment** to the milestone in the authorized working branch (or reconciled repository state) before handoff, even when the overall goal is unchanged.

**An amendment is planning work.** A reviewer who writes one acts as planner for that amendment and follows the planning rules in this model. A reviewer without planning or write authority proposes the amendment to the planner instead. When writing an amendment:

- keep the original handoff and its history; do not rewrite the original transport;
- keep existing obligation IDs and their meanings; refine a coarse obligation into traceable sub-IDs (for example `AC-03.1`) or add new IDs, and record them in the existing ledger as the [ledger template](../templates/milestones/execution-ledger-template.md) describes;
- identify the amendment in the ledger by a local label, and give the exact amended revision (for example the commit SHA) in the execution instruction instead of restating the amendment in chat;
- get authorization for material scope changes, and open a new milestone only for an independent delivery outcome.

A defect repair alone needs no new ID. Record amendments in the existing milestone and ledger. The implementer confirms ledger statuses against live results, not against earlier claims.

Example: a regression in delivered transformation support reopens AC-03 directly. If review instead establishes that the contract omitted independently deliverable syntax and semantic transformation requirements, the authorized planner amends AC-03 into AC-03.1 and AC-03.2, marks the parent superseded, and records the local amendment label A1. The executor receives the exact amended revision and completes both effective obligations.

### Retrospective planner feedback

When later evidence shows a material omission or material over-specification in a ready milestone (**PLAN**) or an avoidable miss or overreach in an earlier implementation review (**REVIEW**), append one line to the target repository's plain-text planner feedback log. The default path is `docs/agent-feedback/planner.log`; a project may set a different path in `docs/PROJECT-GUIDANCE.md`. Create the file with its first entry. Use one line per miss:

```text
YYYY-MM-DD | <milestone-or-PR> | <PLAN-or-REVIEW> | <specific observable miss> | <evidence reference>
```

Record the observable miss that the planner or earlier reviewer could reasonably have seen, with concrete evidence rather than a guessed root cause.

Example (illustrative identifiers): `2026-11-28 | M0042 | PLAN | Reset test specified page one as its initial state, so missing reset behavior would pass | PR #42 review: test PaginationReset`.

Over-specification counts as a planning miss when it demonstrably cost effort or quality, for example a prescribed internal mechanism the implementer had to work around, or mandated checks that added cost without diagnostic value. Stylistic preference for a different design is not a miss.

Whether to log depends on whose miss it was, not on when it was found: a first review that establishes a material planning omission logs a `PLAN` line, while ordinary implementation defects (normal review output), unforeseeable failures and hypothetical risks are not logged. The log is optional retrospective data: it is not milestone context, acceptance evidence or a gate, and nobody is required to read or analyze it. Do not backfill past milestones. In a read-only review, propose the line instead of writing it.

### Terminal execution outcomes

- **COMPLETE** — acceptance is credibly met, proportionate milestone validation succeeded, and required documentation/review is satisfied.
- **AWAITING HUMAN REVIEW** — remaining work is only a specifically required human decision.
- **BLOCKED** — an essential external dependency, authorization, missing information or unresolved product decision prevents further meaningful authorized progress. Record the affected obligations, evidence, reasonable attempted remedies and specific help needed. Continue independent work before reporting this outcome.
If execution actually ends before any of these outcomes, report the incomplete session in plain language: what happened, what remains, and the next useful step. Preserve progress for resumption. An incomplete report is not a milestone outcome, an approval request, or a reason to end useful work.

These describe milestone delivery dispositions, not a mandatory classification of every session; they do not add lifecycle states. An agent must not declare completion solely because it built successfully, nor continue adding infrastructure after the milestone is adequately established.

## Workflow types and review

Normal feature, migration, diagnostic, documentation synchronization, and release-readiness work can use dedicated planning prompts where their delivery boundary differs. Special prompts apply the same substantive-milestone ledger and proportionate validation rules.

Milestone-scoped human review is optional unless required by the project or milestone. Approved reviews are historical decisions, not rolling approval of future changes. See [Human Review Model](HUMAN-REVIEW-MODEL.md).

Validation **depth** (focused, integration, release), **target**, and **locus** (local, CI, remote) remain independent. See [Validation Model](VALIDATION-MODEL.md).
