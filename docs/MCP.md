# Historical MCP integration (retired)

M0004 introduced MCP and a custom authenticated TCP bridge. M0022 and M0023 remove both, including SDK, distribution, configuration and external session commands. Historical implementation and evidence remain in [M0004](milestones/M0004-mcp-preview.md) and Git history. Do not follow old setup instructions.

## Limits and waiting

Native commands build the matching plugin in an invocation-owned disposable Blockbench profile, use verified loopback CDP for small control messages and local files for declarations, results and preview bytes, then verify shutdown. No MCP, custom TCP, tokens or external editor sessions. The CLI grants only its staging directory and selected existing production parents. Production writes packages directly; preview and evaluate publish from staged results. No retry after uncertain dispatch; earlier confirmed batch packages remain.

Actual V8 string, JSON, image encoding, memory and disk limits remain. No discretionary payload or aggregate runtime quota. Individual PNG encoding still uses an internal base64 string; APNG and preview handoff use binary files. Cancellation may require owned editor shutdown; abrupt OS termination cannot guarantee cleanup. See [current CLI guide](PHYSICAL-AUTHORING.md), [authoring reference](AUTHORING.md) and [engineering](ENGINEERING.md).
