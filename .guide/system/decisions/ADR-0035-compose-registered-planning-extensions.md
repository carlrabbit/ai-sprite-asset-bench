# ADR-0035 — Compose Registered Planning Extensions

## Status

Accepted for 1.2.0 before its Git version tag.

## Context

Tool providers can distribute agent skills, but a skill does not require the planner to integrate the tool into setup, implementation prompts, completion or corrections. Project guidance can express this locally; engineering profiles describe product shapes rather than vendor integrations. Repeating provider policy in every project is costly and risks divergent instructions.

## Decision

Add optional, explicitly registered and locally pinned Markdown planning extensions under `.guide/extensions/<id>/EXTENSION.md`, with ID/version entries in `.guide-profile.json`. Their semantic workflow instructions compose additively with existing planning authority, without overriding methodology or expanding authorization. Providers may distribute definitions; projects own activation, review and resolved policy. The planner transfers concrete obligations to durable implementation authority and includes required early instructions in generated prompts. Ordinary implementers remain independent of planning metadata. Accepted contracts do not change automatically with an extension update or deregistration. Distinguish session-entry, ordered product-completion and session-exit operations, carrying their applicable instructions into implementation and correction handoffs.

## Consequences

No executable plugin system, registry, mandatory extension scaffolding, schema-version bump, or new proof machinery. Non-adopters retain existing behavior. Tool skills remain distinct from planning integration.
