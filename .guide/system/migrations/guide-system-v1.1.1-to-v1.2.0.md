# Migration — Guide System 1.1.1 → 1.2.0

**Classification:** Minor release. Optional planning-extension composition; no required product restructuring or metadata schema-version change.

1. Install the complete unmodified `v1.2.0` snapshot after that tag exists and update the guide pin and shared-profile versions in `.guide-profile.json` together. Preserve project-local profile versions and authority. Repositories coming directly from 1.1.0 also receive the 1.1.1 editorial/clarification changes, which require no separate structural migration.
2. Missing or empty `planningExtensions` means no extensions. Do not create scaffolding or register provider integrations without explicit adoption. Existing project guidance, local profiles, tooling and skills remain valid; no automatic conversion or software installation is implied.
3. If adopting an extension, apply `meta/PLANNING-EXTENSION-MODEL.md`: review the pinned source, register and track the local definition, reconcile existing project policy, establish intended executor feasibility and durable handoff requirements. Use direct authorized changes when sufficient; plan a substantive milestone only for coordinated implementation work.
4. Existing ready and completed milestones and ledgers remain valid. Apply extension requirements to newly planned work; material changes to accepted work require explicit reconciliation/amendment. Do not backfill operational logs or acceptance IDs.

No external registry, automated hook runner or additional validation infrastructure is required.
