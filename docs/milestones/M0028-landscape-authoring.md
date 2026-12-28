# M0028 — Landscape example authoring and publication

**State:** draft
**Type:** content authoring

Consumer: engine M063 Geography Bench. Use existing implementer-only asset production prompt, MODELING, PHYSICAL-AUTHORING, API, REVIEW and library discovery. No framework development. Baseline main; reconcile at start. Example art only, existing voxel terrain aesthetic, not final game art direction. Author owns decomposition, intrinsic resolution, materials and meaningful reuse. Prior meadow/escarpment examples are references, not mandatory templates.

Brief: dry volcanic hillside near Hii Flats (~60m square), exposed rock/terrace relief and accessible path; coastal Hulopoe–Manele (~40m square), sand/rock/dry ground and sparse vegetation; Koele settlement vicinity (~100m square), grading/pads/road/verge and raised terrace. Supply representative reusable terrain/vegetation assets and compatible transitions as appropriate, not entire finished landscapes. Dimensions illustrative. Actual named interface regions for assets intended to join, evaluated bounds, physical ground maps for obstruction (low cliff sight blocked, high clear; movement-only or opening case). Engine assigns roles/elevation and navigation separately. Use existing schema 3 production, iso elevation 35 degrees, common pixels/metre and lighting/depth conventions, matching produced directions for interface-critical placements; choose and document actual scale/directions after checking consumer constraints. No top-down duplicate. No runtime source geometry or new producer API.

Publish actual packages under G:\My Drive\Games\Artifacts\Sprites\Shared\Terrain using stable asset directories, per docs/SHARED-ARTIFACTS.md. Review evidence under Games/Review/SpriteBench/M0028. Keep authored sources/configuration and compact textual evidence in Git; no new images/binaries. Produce and validate natively with existing CLI; exact regeneration commands and inventory/digests, actual model interfaces and limitations. Do not change unrelated packages. Preflight mount and producer tools. Planner reviews visual and physical suitability; separate refinement requests after geography consumption. No final art direction gate.

## Obligations
- AC01 Discover existing vocabulary, author coherent example assets and source configuration for three briefs.
- AC02 Native production, inspect actual metadata/interfaces, demonstrate representative adjoining composition and physical map suitability.
- AC03 Publish complete packages at stable paths, verify inventory/digests through mount and demonstrate safe replacement of an assigned package; report sync limitations.
- DOC01 Record source, exact commands, catalog paths, profiles, provenance, review evidence and limitations; no generated binaries in Git.

Draft pending final review of production profile, publication route and ledger. No execution authorization.
