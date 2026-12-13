# ADR-0036 — Planning context and autonomous implementation

Status: accepted for 1.3.0.

## Context

Guide 1.2.0 was observed in YADG, .NET AI Workbench and BlazorFlowGraph. YADG M0026 stopped with all eight obligations pending or partial, despite an explicit Office fallback and independent implementation work remaining. Workbench M0044 had a premature BLOCKED checkpoint and subsequently gained a long role clarification. BlazorFlowGraph M0012 had a real workstation prerequisite problem and ultimately completed; operational tracing discipline was inconsistent. These are observations, not controlled evidence that the guide or any model caused the failures.

The owner's clarified intent: planning should supply appropriate context and do the difficult preparatory work, not restrict the implementer's capacity to think and deviate. Planner responsibility for quality-critical design had been expressed as exclusive decision authority in several V1 documents. That is not the intended separation of responsibilities.

## Decision

Both agents reason. Planning investigates and condenses intent, knowledge, rationale, alternatives, constraints, recommendations, assumptions and meaningful verification for the intended executor. Implementation owns delivery and chooses technical approaches, including architecture and verification, informed by the planning context and live evidence. Actual product requirements, safety and execution permissions remain real constraints. Review evaluates results and consequential deviations on their merits.

Embed concise role context in each new milestone, keep the canonical execution prompt economical, use the existing ledger to drive and resume whole-capability delivery, and distinguish actual interruption from a blocker without creating a new formal status. Operational session cleanup supports rather than defines product completion. Escalate through the owner only for a specific need that cannot reasonably be resolved during implementation; continue independent work.

## Consequences

No new gate, role file, deviation register, orchestration platform or mandatory evidence machinery. Existing obligations and accepted product contracts survive. Local instructions and extension operations may need reconciliation during adoption. Effectiveness is a hypothesis to evaluate through ordinary project experience; no model-specific causal claim or controlled benchmark is implied.
