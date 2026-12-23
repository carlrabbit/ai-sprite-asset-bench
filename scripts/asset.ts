// Entry of `bun run asset -- <command>`; see src/cli/main.ts.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../src/cli/main";

let pending: Promise<unknown> = Promise.resolve();
const code = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  repoRoot: resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  out: (t) => {
    pending = new Promise((done) => process.stdout.write(t, done));
  },
  // A managed run ends through its own cleanup: the first and any later interrupt only cancel it.
  interrupt: () => {
    const controller = new AbortController();
    for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const)
      process.on(signal, () => controller.abort());
    return controller.signal;
  },
});
await pending; // a large result must be flushed before the process ends
process.exit(code);
