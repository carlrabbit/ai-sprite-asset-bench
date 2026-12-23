// The product's own operation route on the suite's editor: the CLI's file handoff channel and
// operation functions, plus the real CLI as a separate process (which owns a separate editor).

import { expect } from "bun:test";
import { join } from "node:path";
import { mergeBundles } from "../src/author/bundle";
import { selectBundles } from "../src/author/select";
import { has, one, parseArgs } from "../src/cli/args";
import { type Caller, localChannel, OperationError } from "../src/cli/channel";
import { evaluateRequest } from "../src/cli/managed";
import {
  evaluateOperation,
  previewOperation,
  previewRequest,
  produceOperation,
  realizeOperation,
  releaseOperation,
} from "../src/cli/operations";
import { evaluateSelection } from "../src/cli/worker";
import type { LocalOperation } from "../src/handoff";
import { ROOT } from "../src/host/host";
import type { GroupContext } from "./context";

// biome-ignore lint/suspicious/noExplicitAny: operation and CLI results are navigated loosely by the tests
export type Loose = Record<string, any>;

export interface Session {
  readonly channel: Caller;
  /** One operation's result, domain failures included (its files are gone afterwards). */
  call(operation: LocalOperation, args: unknown): Promise<Loose>;
  /** The result of a successful operation. */
  ok(operation: LocalOperation, args: unknown): Promise<Loose>;
  /**
   * One source or project command in the CLI's argument syntax against a project of this editor,
   * through the product's argument handling and operations. `--key` names the project.
   */
  command(argv: readonly string[]): Promise<{ code: number; json: Loose }>;
  /** The result of a successful `command`. */
  run(...argv: string[]): Promise<Loose>;
}

export function openSession(ctx: GroupContext): Session {
  const channel = localChannel(ctx.page, ctx.exchangeDir);
  const call = async (
    operation: LocalOperation,
    args: unknown,
  ): Promise<Loose> => {
    const reply = await channel.call(operation, args);
    await reply.dispose();
    return reply.value as Loose;
  };

  const execute = async (argv: readonly string[]): Promise<Loose> => {
    const p = parseArgs(argv);
    const name = p.positional[0];
    const key = one(p, "key") as string;
    const out = one(p, "out");
    if (name === "resolve") {
      const r = await asset(argv);
      if (r.code !== 0) throw new Error(JSON.stringify(r.json));
      return r.json;
    }
    if (name === "realize") {
      const rest = argv.filter((a) => a !== "realize");
      const resolved = await evaluateSelection({
        args: rest,
        cwd: ROOT,
        repoRoot: ROOT,
      });
      if (!resolved.ok)
        throw new OperationError(resolved.code, resolved.message);
      if ("particles" in resolved)
        throw new Error("this session command realizes physical targets only");
      await realizeOperation(channel, {
        ...resolved.realize,
        key,
        ...(has(p, "static-inspection")
          ? { options: { staticInspection: true } }
          : {}),
        ...(has(p, "replace") ? { replace: true } : {}),
      });
      return { ok: true };
    }
    if (name === "evaluate")
      return {
        ok: true,
        evaluation: await evaluateOperation(channel, {
          key,
          ...evaluateRequest(p),
        }),
      };
    if (name === "preview")
      return {
        ok: true,
        ...(await previewOperation(channel, key, previewRequest(p), {
          cwd: ROOT,
          out: out as string,
          // the groups regenerate their review stills; animations stay protected
          overwrite: has(p, "overwrite") || !has(p, "animate"),
        })),
      };
    if (name === "produce")
      return {
        ok: true,
        ...(await produceOperation(
          channel,
          key,
          one(p, "profile") as string,
          join(out as string),
        )),
      };
    if (name === "release") {
      await releaseOperation(channel, key);
      return { ok: true };
    }
    throw new Error(`unknown session command '${name}'`);
  };

  const command: Session["command"] = async (argv) => {
    try {
      return { code: 0, json: await execute(argv) };
    } catch (e) {
      const code = e instanceof OperationError ? e.code : "internal";
      const extra = e instanceof OperationError ? e.extra : {};
      return {
        code: 1,
        json: {
          ok: false,
          error: { code, message: (e as Error).message, ...extra },
        },
      };
    }
  };

  return {
    channel,
    call,
    async ok(operation, args) {
      const r = await call(operation, args);
      if (r.ok === false)
        throw new Error(`${operation} failed: ${JSON.stringify(r.failure)}`);
      return r;
    },
    command,
    async run(...argv) {
      const r = await command(argv);
      if (r.code !== 0)
        throw new Error(`asset ${argv.join(" ")}: ${JSON.stringify(r.json)}`);
      return r.json;
    },
  };
}

/** The declaration bundle of trusted source modules, loaded from their real files. */
export const sourceBundle = (workspace: string, sources: readonly string[]) =>
  mergeBundles(
    selectBundles(
      workspace,
      sources.map((s) => join(workspace, s)),
      workspace,
    ),
  );

/** `bun run asset -- ...` as a separate process; editor commands own their editor. */
export async function asset(
  argv: readonly string[],
  cwd: string = ROOT,
): Promise<{ code: number; json: Loose; stdout: string }> {
  const p = Bun.spawn(
    [process.execPath, join(ROOT, "scripts", "asset.ts"), ...argv],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  const code = await p.exited;
  if (!stdout.trim())
    throw new Error(
      `no output from 'asset ${argv.join(" ")}' (exit ${code}): ${stderr}`,
    );
  expect(stderr).toBe("");
  return { code, json: JSON.parse(stdout) as Loose, stdout };
}
