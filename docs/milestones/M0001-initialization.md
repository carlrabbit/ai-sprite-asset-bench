# Milestone — Technical foundation and research baseline

**ID:** M0001  
**State:** draft  
**Type:** migration (greenfield engineering initialization)

## Implementation responsibility

You own delivery of this milestone as a whole. It contains the condensed results of earlier planning: product intent, project knowledge, design rationale, findings, assumptions and expected outcomes. Use that context to think independently, investigate, experiment and adapt. Planning is informed guidance, not an infallible implementation script. Choose the technical approach that best achieves the intended outcomes within actual project constraints; explain consequential choices and discoveries for review and future planning. Continue useful work through difficulties and checkpoints; seek owner clarification only when progress genuinely needs information, authorization or a product decision you cannot reasonably establish. You do not need a live planner session.

## Goal and target capability

Establish a usable TypeScript development foundation for an AI-first voxel asset bench hosted in Blockbench Desktop. A future implementer must be able to restore dependencies, build/check the project, load/reload a technical plugin fixture in the actual editor, and understand the development/debug/validation route. Preserve the existing design discussion as selective planning evidence. No product feature is to be designed or implemented here.

## Authority and boundaries

Read root AGENTS.md, docs/ENGINEERING.md, docs/SPECS.md, docs/TERMINOLOGY.md and the ledger. docs/PROJECT-GUIDANCE.md is for planning; docs/research/ is non-authoritative and relevant only to this milestone's explicit research reconciliation. The guide snapshot and initial research were installed by planning; preserve their roles and scope.

Existing main contains the MIT license only. Protect it. No compatibility or migration obligations for an existing product. The required host is real Blockbench Desktop, not an external 3D renderer. Our code is MIT; do not import third-party GPL code merely to bootstrap. The platform and type definitions should be versioned/documented; establish the actual host load path before claiming success. No production architecture decisions, including source ownership, format, animation, MCP implementation or export, are delegated to this milestone.

Recommended approach: a single strict TypeScript/Bun project with Biome, direct scripts and minimal host-load fixture only as needed. Use documented plugin lifecycle, not custom server or graphical harness. The fixture can be a disposable test-only plugin or empty lifecycle entrypoint and must not expose product operations. Choose technical packaging and script organization based on actual runtime requirements; do not add a generic build framework, CI, or new public API.

## Scope and exclusions

In scope: engineering configuration and lockfile, toolchain checks, platform-native text settings, official Blockbench API/types, reproducible build and local plugin load/reload/debug path, proportionate development/integration validation, documentation and research baseline reconciliation.

Out of scope: designing or implementing voxel formats, geometry, rendering, animation, interaction, MCP servers/tools, product UI, export, production validation, general-purpose asset frameworks, runtime libraries, CI/CD, release packaging, or a separate proof-of-concept asset pipeline. No external renderer. Do not install persistent software or change global machine settings without authorization.

## Acceptance and material obligations

- **AC-01:** Reproducible strict TypeScript/Bun development configuration, dependency manifest and lockfile; documented versions and a successful build/typecheck. No product functionality.
- **AC-02:** Biome formatting/linting and platform-native line-ending policy, appropriate ignore rules, and documented effective Git configuration check. Do not silently change host settings.
- **AC-03:** Established Blockbench Desktop plugin development integration, official API/type dependencies, documented local installation/load, reload, and debugging workflow. Verify a minimal technical fixture against the actual host; no product features or third-party MCP runtime dependency.
- **AC-04:** Focused, reproducible development/validation commands and a demonstrated real-host integration check, with isolation and cleanup. Use ordinary Bun scripts and proportionate checks; no bespoke infrastructure unless truly necessary for the agreed outcome.
- **DOC-01:** Reconcile engineering authority and README with the delivered configuration, actual tool versions, tested platform, commands, real integration procedure, prerequisites and limitations; preserve agreed product boundaries and pinned guide.
- **DOC-02:** Preserve and review the planner-adopted research baseline, including provenance, uncertainty and unresolved product decisions; update only material technical findings from initialization, not product design. No transcript archive or speculative requirements.

## Execution obligation ledger

Ledger: .execution/M0001-initialization.md. All material outcomes are seeded. Update it as work progresses.

## Validation

- Restore from lockfile using Bun, run documented strict typecheck/build and Biome checks. Verify output can load in the chosen host environment; a successful compile alone is insufficient.
- Confirm Git normalization policy and effective Windows working-copy behavior on representative project text; record mismatches without mutating persistent settings without authorization.
- In the actual authorized local Blockbench Desktop, load a disposable minimal plugin fixture, verify its registration/load, unload/reload and expected lifecycle behavior using editor UI/logs or an equivalent direct observable check. Check that the fixture can be removed and leaves existing assets untouched. The test target is an actual installed editor, not mocked globals. Use a disposable project/profile or authorized temporary plugin path. Record host version, observed result and reproducible commands/procedure; do not claim a supported platform without evidence.
- Review project docs/research against agreed scope and inspect the change set for accidentally introduced product features or infrastructure. No formal per-obligation evidence registry.

**Feasibility:** Repository and license verified by planning. Intended execution locus is local Windows 11 desktop; local Codex proposed, exact baseline model and actual Bun/Blockbench versions, editor access and persistent provisioning permissions not yet confirmed. Project-local dependency restoration is acceptable within the authorized repository. Persistent installs/settings and shared infrastructure are not authorized by this draft. Before ready, confirm executor/model, actual editor and toolchain access (or an explicitly authorized provisioning route), and real host validation capability. Missing essential real-host access cannot be waived or replaced with mocks/CI. Routine availability after confirmation may be checked at session start; if absent, continue independent work and report the concrete blocked operation.

**Risks:** TypeScript types can diverge from the real host; bundle loading/lifecycle may fail despite successful compilation; native line endings may be inconsistent; a technical fixture may accidentally become product architecture. The actual host smoke and scope review discriminate these failures.

**Deferred to release:** packaging/distribution, public compatibility matrix and consumer qualification; no release or artistic validation in M0001.

## Completion note

To be filled after execution: delivered technical foundation, actual versions and validation results, material technical deviations/findings, limitations, and deferred checks. Update milestone state and index consistently when appropriate. No mandatory human gate.
