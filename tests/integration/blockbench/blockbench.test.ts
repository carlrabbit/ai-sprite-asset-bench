/**
 * Permanent real-host integration suite: the installed Blockbench Desktop is started once as an
 * owned child process with a loopback Chromium debugging endpoint and a fresh disposable profile,
 * and driven through Playwright Core `chromium.connectOverCDP`. The selected scenario groups (all
 * by default) run against that single editor. Select groups with `bun run test:integration:blockbench
 * <group...>` or BLOCKBENCH_GROUPS; unknown names fail before any editor is launched.
 */
import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { makeContext } from "../../../integration/context";
import { GROUPS } from "../../../integration/groups";
import {
  MOTION_REVIEW_DIR,
  ORIENTED_REVIEW_DIR,
} from "../../../integration/review";
import { assertEditorIsolation } from "../../../integration/scenarios";
import { parseSelection } from "../../../integration/selection";
import {
  attachEditor,
  grantPluginPermissions,
  HOST_ARGS,
} from "../../../src/host/editor";
import {
  findBlockbenchExecutable,
  HangError,
  STARTUP_TIMEOUT_MS,
  supervise,
  withHost,
} from "../../../src/host/host";

const selected = parseSelection([], process.env.BLOCKBENCH_GROUPS);

test(
  `real Blockbench host: groups [${selected.join(", ")}] over CDP`,
  async () => {
    const executed: string[] = [];
    const failures: { group: string; error: unknown }[] = [];
    const { value, stop } = await withHost(
      {
        exe: findBlockbenchExecutable(),
        label: "cdp",
        // Test-owned disposable profile only: pre-grant the plugin's scoped loopback `net`
        // permission (read once at editor startup) so the bridge can start non-interactively,
        // and its `fs` permission for the run's own artifact directory (sprite production output).
        // Nothing outside the run's profile is granted.
        prepare: async (profile) => {
          await mkdir(MOTION_REVIEW_DIR, { recursive: true });
          await mkdir(ORIENTED_REVIEW_DIR, { recursive: true });
          await grantPluginPermissions(profile, [
            join(profile, "m0003-artifacts"),
            MOTION_REVIEW_DIR,
            ORIENTED_REVIEW_DIR,
          ]);
        },
        args: HOST_ARGS,
      },
      async (host) => {
        const { page } = await attachEditor(host);
        const identity = await supervise(
          "editor isolation check",
          STARTUP_TIMEOUT_MS,
          () => assertEditorIsolation(page, { expectedProfile: host.profile }),
        );
        const ctx = await makeContext(page, host.profile);
        for (const name of selected) {
          const t0 = performance.now();
          try {
            await GROUPS[name](ctx);
            executed.push(`${name} ${Math.round(performance.now() - t0)} ms`);
          } catch (error) {
            // A hung scenario may still be driving the editor: end the run, keep nothing else.
            if (error instanceof HangError) throw error;
            failures.push({ group: name, error });
            executed.push(`${name} FAILED`);
          }
        }
        return { identity, records: ctx.records };
      },
    );
    console.log(
      `host: Blockbench ${value.identity.version}; userAgent ${value.identity.userAgent}`,
    );
    console.log(`groups executed (one owned launch): ${executed.join("; ")}`);
    for (const r of value.records)
      console.log(`  ${r.group}/${r.scenario}: ${r.ms} ms`);
    console.log(
      `shutdown: ${stop.mode} in ${Math.round(stop.elapsedMs)} ms; cleanup failures: ${stop.failures.length}`,
    );
    for (const f of failures)
      console.error(`group ${f.group} failed:`, f.error);
    if (failures.length > 0)
      throw new AggregateError(
        failures.map((f) => f.error),
        `group(s) failed: ${failures.map((f) => f.group).join(", ")}`,
      );
    // Test hook for the failure-propagation probe (scripts/prove-integration-failure.ts).
    if (process.env.M0001_INJECT_FAILURE === "1")
      expect("injected failure").toBe("not reached");
  },
  // No runner timeout: every step is supervised, and the runner must not preempt cleanup.
  Number.POSITIVE_INFINITY,
);
