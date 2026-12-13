# Blockbench workstation setup — Windows 11

Updated: 2026-12-13. This is a separate local provisioning procedure for M0001, not product implementation or an integration-backend decision. The owner authorizes the scoped installation by issuing the separate setup prompt. Run as the normal interactive Windows user who will execute the milestone; do not install as a service or use an unrelated cloud session.

## 1. Discover the environment

- Confirm Windows architecture and an interactive desktop, Git and Bun availability (`git --version`, `bun --version`), and the effective Git line-ending configuration (`git config --show-origin --get core.autocrlf`). Report missing Git/Bun or configuration mismatches; do not install/change them under this Blockbench-only provisioning task.
- Check for an existing Blockbench Desktop installation and running instances. Resolve the real application executable, not an installer, shortcut or portable extraction wrapper. Check Start menu shortcuts, installation metadata and ordinary installation directories if needed. Record its full local path and version in the local handoff. Do not terminate an existing user session, reset the normal profile, or modify existing models/plugins.

## 2. Install the desktop application if absent

Use the official stable Windows installer for the actual OS architecture, not the web editor, portable wrapper, nightly or beta. Reuse an existing stable installed desktop version if it is operational and supports the required development profile; if an existing installation needs replacement or upgrade, report that rather than silently changing the user's application.

The official release API identified **v5.2.4**, published 2026-11-30, as latest stable at planning time. For a fresh installation use the pinned v5.2.4 installer from [official release](https://github.com/JannisX11/blockbench/releases/tag/v5.2.4); this is a reproducible starting host, not a permanent supported product version. On x64 use Blockbench_x64_5.2.4.exe; on ARM64 use Blockbench_arm64_5.2.4.exe. Verify the SHA-256 against the official release asset digest before execution:

| Asset | SHA-256 |
|---|---|
| Blockbench_x64_5.2.4.exe | b4b33778defb2062d491b028f4502f44db02aaf80ef3b9892c1cb09358350728 |
| Blockbench_arm64_5.2.4.exe | 659ed368e14b848ac3895be4bbc2c3f4f03bc16bb5f9bb13679e8ad6820a435a |

Use a current-user installation where offered. Do not disable SmartScreen, antivirus, firewall, UAC, Electron security or execution policies; report any required interactive approval. Do not install third-party plugins, additional Electron/Node distributions, Blender or MCP servers. Do not enable prerelease updates or accept a host version change during the comparison. A previously installed suitable version can be used if documented; both candidates must use the same actual version.

Official release metadata: https://api.github.com/repos/JannisX11/blockbench/releases/latest (observed v5.2.4 on 2026-12-13). Official download page: https://www.blockbench.net/downloads.

## 3. Establish a separate development profile and launch route

The [v5.2.4 Electron entrypoint](https://github.com/JannisX11/blockbench/blob/v5.2.4/electron/main.js) explicitly handles `--userData` followed by a path before requesting the single-instance lock. Use this application-specific argument instead of assuming Chromium's `--user-data-dir` is sufficient. Verify on the installed version; source inspection is not proof of actual isolation. Use a user-writable dedicated development profile outside the repository, e.g. `%LOCALAPPDATA%\AiSpriteAssetBench\BlockbenchDev`. This is for interactive development only; automated tests will use separate fresh temporary profiles per run.

Example PowerShell (replace the path with the discovered application executable):

```powershell
$exe = 'C:\path\to\installed\Blockbench.exe'
$dev = Join-Path $env:LOCALAPPDATA 'AiSpriteAssetBench\BlockbenchDev'
New-Item -ItemType Directory -Force -Path $dev | Out-Null
& $exe --userData $dev
```

Check the actual editor opens, a blank disposable Generic Model project can be created, the 3D viewport renders and DevTools are accessible in this desktop session. Close without saving user data. Confirm the application wrote its settings/profile to the expected isolated directory and did not redirect the invocation into the normal profile or existing process. If unable to establish that safely, report the exact issue rather than changing the normal profile. Confirm the local agent can launch and close its own process. For future automation, use absolute paths and pass arguments individually (avoid quoting bugs with spaces). A dedicated local shortcut is optional, not required; do not add persistent global PATH changes or a global debug launcher.

For the local development agent, optionally set `$env:BLOCKBENCH_EXE = $exe` in the current PowerShell session to communicate the executable path; this is a proposed session-local handoff convention, not a permanently selected test configuration mechanism. M0001 will finalize repository discovery/configuration.

## 4. Prepare for both integration investigations

Confirm the agent has permission to launch GUI processes and use a local loopback connection in its execution environment; actual Playwright launch and CDP compatibility, safe per-run profile isolation, automated plugin load/unload/reload and failure cleanup are **M0001 Phase A**. Do not install Playwright globally or create the comparison harness during provisioning.

Blockbench's source and Electron document remote debugging flags; they are candidates only. See https://www.electronjs.org/docs/latest/api/command-line-switches/ and https://playwright.dev/docs/api/class-electron. Do not start a permanently debug-enabled editor, add firewall rules, open a network listener or choose the winning approach. During M0001, use temporary loopback-only debugging and close owned processes. Do not expose a CDP endpoint to other machines.

## 5. Return provisioning report

Return to the owner: actual OS/architecture, Blockbench version/distribution/source, executable path (local handoff only; no personal paths in public commits), dev profile path and launch command, observed editor/viewport and profile behavior, Git/Bun versions and effective Git line-ending configuration, available desktop/agent permissions, exact blockers and required user action if any. Record whether installation occurred and any machine changes. Close owned editor instances; leave the development profile available for interactive work. No product files, source, test harness, repository commits or permanent integration architecture changes are required. Planner reviews this report to establish M0001 readiness; actual real-host integration remains unverified until Phase A.
