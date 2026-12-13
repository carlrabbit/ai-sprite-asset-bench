# Milestone — <Title>

**ID:** <M00XX>
**State:** draft | ready | implementing | done
**Type:** feature | migration | investigation | documentation | release

## Implementation responsibility

You own delivery of this milestone as a whole. It contains the condensed results of earlier planning: product intent, project knowledge, design rationale, findings, assumptions and expected outcomes. Use that context to think independently, investigate, experiment and adapt. Planning is informed guidance, not an infallible implementation script. Choose the technical approach that best achieves the intended outcomes within actual project constraints; explain consequential choices and discoveries for review and future planning. Continue useful work through difficulties and checkpoints; seek owner clarification only when progress genuinely needs information, authorization or a product decision you cannot reasonably establish. You do not need a live planner session.

## Goal and target capability

<Describe the coherent observable outcome. Agent-sized scope is encouraged; do not split solely because it is large for human implementation.>

## Architecture and invariants

<Document the results of rigorous change-impact analysis where material: intended behavioral changes, explicitly permitted secondary consequences or incompatibilities, protected existing contracts/invariants, and interactions among affected subsystems or operating modes. Make consequential boundaries precise; permission for a broad rewrite is not permission for unrelated changes. For consequential external or persistent mutations, identify authorized targets/actions and proportionate recovery/isolation precautions; implementation alone never implies execution authority. Explain relevant architectural alternatives and evaluation criteria; reversible experiments and better technical approaches are welcome. Investigate quality-critical internal design choices and supply recommended approaches, reasons, criteria, assumptions or reviewed seeds suited to the executor. Distinguish real requirements from recommendations; allow evidence-based technical adaptation. Translate applicable rules into concrete obligations or precise accessible authority. Do not prescribe speculative implementation mechanics or invent extra sections merely to record analysis.>

## Scope and exclusions

**In scope:** <capabilities and relevant subsystem boundaries>

**Not in scope:** <real exclusions, not a file allowlist>

## Acceptance and material obligations

- **AC-01:** <Independently deliverable observable outcome A>
- **AC-02:** <Independently deliverable observable outcome B>
- **DOC-01:** <Direct documentation/migration deliverable, only if required>

<Preserve each material obligation, including separately required non-code deliverables. For substantive implementation milestones, seed exactly these applicable IDs in `.execution/<milestone-id>.md` before `ready`. For a genuinely trivial indivisible task, explicitly record why no ledger is needed. The IDs are a completeness inventory, not a one-test-per-criterion matrix.>

## Execution obligation ledger

**Ledger:** `.execution/<milestone-id>.md` <planner-seeded for substantive implementation milestones; or briefly justify omission for a genuinely trivial indivisible task>.

<Ensure all independently deliverable acceptance obligations are represented with the same stable IDs before `ready`. Use the ledger to select outstanding work, preserve progress across detached sessions, and account for every outcome. Technical approaches may evolve; do not silently discard seeded outcomes.>

## Validation

**Milestone:** <Discriminating focused checks chosen from plausible consequential failures; when relevant, contrast allowed/disallowed cases and check cross-mode consistency or protected properties, with representative real integration fixtures. Choose checks across obligations by diagnostic value and against the authorized invariants. Name real targets/loci where material. For nontrivial verification specify distinguishing inputs/state, action, test boundary/doubles, independent oracle and relevant side effects where needed; retain material prior test guarantees and comparable measurement conditions when applicable.>

**Execution and verification feasibility:** <For substantive work: the configured executor and locus; material tool, access and permission prerequisites; implementation capability and verification route, including any design guidance or references needed for the executor to realize and assess the intended quality. Distinguish checked, documented and assumed capabilities; state authorized setup or alternative loci and routine preflights with fallbacks where needed. Resolve material gaps before `ready`. Record only material conclusions; no separate capability inventory.>

**Important risks:** <Plausible incorrect behaviors and protected-boundary violations that the chosen checks should expose; include focused mitigation where material.>

**Deferred to release:** <Packaged/installed consumer, real-repository, compatibility or platform qualification when applicable; otherwise none.>

<Only add specific release-stage or formal human gates at this milestone if explicitly justified by product behavior, project authority, or consequence risk. Expensive resumability is optional.>

## Operational instructions (if material)

<Specify or reference accepted session-entry operations, ordered post-change operations and session-exit operations, including applicable resume/correction behavior, parameters, ordering relative to validation and reporting, and failure handling. Distinguish product-completion operations from actual session cleanup; checkpoints do not trigger final verification or approval. Include only operations that apply; routine execution operations need not have independent acceptance IDs. Omit this section when none apply.>

## Documentation and other obligations (if material)

<Direct project-truth updates, optional sync hints, necessary migration/review authorization. Omit this section if empty.>

## Completion note (filled after implementation)

<Write a concise durable record here, or link to the project-defined completion record: delivered outcome, consequential technical deviations/discoveries and their rationale, focused checks/results, known limitations, and deferred release checks. No evidence-case ledger, proof register, or fingerprinted receipts by default.>
