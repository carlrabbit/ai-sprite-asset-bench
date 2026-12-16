// Stdio entry point: `bun run <path>/server.js` (or src/mcp/main.ts in a development checkout).
// stdout is the MCP protocol channel; every diagnostic goes to stderr.

import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { BridgeClient } from "./client";
import { runEvaluation } from "./evaluate";
import { createMcpServer, depsFromEnv } from "./server";
import { EVALUATE_FLAG, stopEvaluations } from "./sources";

if (process.argv.includes(EVALUATE_FLAG)) await runEvaluation();

const deps = depsFromEnv();
if (!(deps.bridge instanceof BridgeClient))
  console.error(
    `[ai-sprite-asset-bench] editor bridge not configured (${deps.bridge.code}): ${deps.bridge.message}. Reference tools still work.`,
  );

serveStdio(() => createMcpServer(deps));

let stopping = false;
const shutdown = async (): Promise<void> => {
  if (stopping) return;
  stopping = true;
  // Evaluations are killed and reaped before the process goes. (A server that is terminated
  // outright runs none of this; on Windows Bun's job object still ends its children.)
  const reaped = stopEvaluations();
  if (deps.bridge instanceof BridgeClient) deps.bridge.close();
  await reaped;
  process.exit(0);
};
process.stdin.on("end", shutdown);
process.stdin.on("close", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
