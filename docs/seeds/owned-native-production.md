# Owned native production — maintained CLI route

The temporary runner is superseded by M0022/M0023. Use authorized disposable output destinations with existing parents. From the checkout restore locked dependencies if needed (`bun install --frozen-lockfile`), then use the CLI directly. Native commands build the matching plugin in an invocation-owned disposable Blockbench profile, use verified loopback CDP for small control messages and local files for declarations, results and preview bytes, then verify shutdown. No MCP, custom TCP, tokens or external editor sessions. The CLI grants only its staging directory and selected existing production parents. Production writes packages directly; preview and evaluate publish from staged results. No retry after uncertain dispatch; earlier confirmed batch packages remain.

```powershell
bun run asset -- help produce
bun run asset -- reference animation --format markdown
bun run asset -- produce --use model.window.frame --param width_cm=240 --out .tmp/window
bun run asset -- preview --use model.container.drink_can --mode profile --out .tmp/can.png
bun run asset -- evaluate --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --times 0,0.5,0 --joints all
bun run asset -- preview --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --profile motion_review --animate --views side --out .tmp/walk.apng
bun run asset -- batch --file .tmp/jobs.json
```

Do not create a temporary launcher, attach to a normal editor, or substitute test fixtures for assigned production. See [physical authoring](../PHYSICAL-AUTHORING.md).
