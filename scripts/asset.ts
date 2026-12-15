// Entry of `bun run asset -- <command>`; see src/cli/main.ts.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../src/cli/main";

const code = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  repoRoot: resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  out: (t) => {
    process.stdout.write(t);
  },
});
process.exit(code);
