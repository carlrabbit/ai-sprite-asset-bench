# Engineering

## Initial technical baseline

Use strict TypeScript, Bun for dependency management/build/test scripts, and Biome for formatting/linting. Use Blockbench Desktop and its official TypeScript definitions or documented API surface as the real host. Target Windows 11 locally first; support is not established until representative validation succeeds. Public release and compatibility qualification are separate; no backward compatibility commitments exist at this stage. No CI/CD is planned initially.

Use platform-native text line endings: Git stores normalized text (`* text=auto`), working copies use native endings (Windows `core.autocrlf=true`), and Biome uses `lineEnding: "auto"`. Check effective local Git configuration; report mismatch and do not silently change persistent/global host settings. Preserve third-party snapshots byte-for-byte in Git, including their license. Keep dependency lockfiles tracked and generated/dependency/temporary artifacts ignored as appropriate.

Use direct Bun scripts where sufficient, without a separate engineering command host. M0001 establishes and documents actual commands, versions and installation/reload/debug instructions; do not presume commands already exist. No standalone product CLI is implied.

## Development and validation

Integration-first: use focused automated checks for deterministic logic where justified, and real Blockbench integration for host-dependent behavior. Typecheck/build/format/lint are cheap feedback. Use Bun's built-in test runner for unit tests and automated real Blockbench integration tests, with actual plugin lifecycle and direct editor state assertions. Keep unit and integration suites independently runnable and include both in the aggregate engineering check once initialized. A mocked Blockbench object or manual smoke check alone cannot establish automated integration compatibility. Use disposable projects and temporary output paths; avoid modifying existing user models or unrelated settings. Do not implement product validators or test infrastructure without a concrete requirement.

Baseline implementation models: latest Claude Haiku or Codex Luna, as selected by the owner. Intended execution locus is the local Windows 11 desktop under the user's account. The separate [Blockbench workstation setup](setup/blockbench-windows.md) establishes the host, executable discovery, local launch and access prerequisites before M0001. Actual host access remains unverified until the provisioning report is returned. Restore repository-local dependencies when authorized by the milestone; persistent installations, machine settings, and CI/shared infrastructure changes require explicit authorization. If a necessary tool is unavailable, document the exact blocker and continue independent work. Do not substitute cloud CI or mocks for a required real host check.

M0001 must record actual versions of Bun, TypeScript, Biome, Blockbench and type definitions, tested platform, commands and reproducible host validation route. The Blockbench version/range and permanent integration-test transport are not yet fixed. M0001 explicitly requires comparing Playwright Electron launch and CDP against the same installed editor and fixture, with reproducible results, isolation, cleanup and failure propagation. The owner/planner selects the permanent route after reviewing the comparison; the implementer may recommend but may not adopt one before an explicit amendment. A minimal technical smoke fixture may verify the plugin lifecycle, but no asset or MCP functionality may be included.

## Research and review

Research under docs/research is non-authoritative. Promote resolved operative conclusions into specifications or engineering policy before implementation relies on them. Ordinary PR review suffices; no mandatory human review registry, formal visual approval system, or validation receipts. No planning extensions are selected.
