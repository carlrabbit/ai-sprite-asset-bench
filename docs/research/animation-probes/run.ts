// M0005 Step 1 research runner (disposable). Reproduce with:
//   bun run docs/research/animation-probes/run.ts [experiment ...]
// Launches ONE owned Blockbench Desktop editor on a fresh disposable profile through the repository's
// existing integration harness, bundles page.ts, runs the selected experiments and writes
//   .tmp/m0005-artifacts/results.json and PNG evidence (ignored by Git).
// See README.md for prerequisites and the experiment list.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import {
  awaitDebugEndpoint,
  findBlockbenchExecutable,
  ROOT,
  STARTUP_TIMEOUT_MS,
  waitFor,
  withHost,
} from "../../../integration/host";
import { installProbe } from "../../../integration/probe";
import { EXPERIMENTS, type Lab } from "./experiments";

const ART = join(ROOT, ".tmp", "m0005-artifacts");
const wanted = process.argv.slice(2);

const built = await Bun.build({
  entrypoints: [join(import.meta.dir, "page.ts")],
  target: "browser",
  format: "iife",
});
if (!built.success) {
  console.error(built.logs.join("\n"));
  process.exit(1);
}
const pageBundle = await (built.outputs[0] as Blob).text();
await mkdir(ART, { recursive: true });

const results: Record<string, unknown> = {};
const { value, stop } = await withHost(
  {
    exe: findBlockbenchExecutable(),
    label: "cdp",
    runBudgetMs: 600_000,
    args: ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"],
  },
  async (host) => {
    const port = await awaitDebugEndpoint(host);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: STARTUP_TIMEOUT_MS,
    });
    host.release = () => browser.close();
    host.graceful = async () => {
      const session = await browser.newBrowserCDPSession();
      await session.send("Browser.close");
    };
    const page: Page = await waitFor(
      "editor renderer page",
      async () => {
        for (const c of browser.contexts())
          for (const p of c.pages())
            if (
              await p
                .evaluate(() => typeof Blockbench !== "undefined")
                .catch(() => false)
            )
              return p;
        return undefined;
      },
      STARTUP_TIMEOUT_MS,
    );
    await installProbe(page);
    await page.evaluate(pageBundle);
    const lab: Lab = {
      page,
      art: ART,
      profile: host.profile,
      log: (...a) => console.log(...a),
    };
    for (const [name, fn] of Object.entries(EXPERIMENTS)) {
      if (wanted.length && !wanted.includes(name)) continue;
      const t0 = performance.now();
      try {
        results[name] = await fn(lab);
      } catch (e) {
        results[name] = { error: String(e instanceof Error ? e.stack : e) };
        console.error(`experiment ${name} failed:`, e);
      }
      console.log(`== ${name}: ${Math.round(performance.now() - t0)} ms`);
    }
    return results;
  },
);
void value;
await writeFile(join(ART, "results.json"), JSON.stringify(results, null, 1));
console.log(
  `shutdown ${stop.mode} ${Math.round(stop.elapsedMs)} ms; cleanup failures ${stop.failures.length}; results in ${ART}`,
);
