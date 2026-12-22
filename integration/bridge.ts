// The product bridge in the suite's editor, and its two real clients: the bridge client and the
// asset CLI as a separate process.

import { expect } from "bun:test";
import { join } from "node:path";
import { mergeBundles } from "../src/author/bundle";
import { selectBundles } from "../src/author/select";
import { BridgeClient } from "../src/bridge-client/client";
import { ROOT } from "../src/host/host";
import type { ProductApi } from "../src/plugin/ai_sprite_asset_bench";
import type { GroupContext } from "./context";

export const TOKEN = "t0ken-for-tests-only-0123456789abcdef";

const bridgeApi = (page: GroupContext["page"], fn: string, arg?: unknown) =>
  page.evaluate(
    async ([f, a]) => {
      const api = (globalThis as unknown as { AiSpriteAssetBench: ProductApi })
        .AiSpriteAssetBench.bridge;
      return await (
        api as unknown as Record<string, (x: unknown) => Promise<unknown>>
      )[f as string]?.(a);
    },
    [fn, arg] as const,
  );

export async function startBridge(
  ctx: GroupContext,
  token = TOKEN,
  port = 0,
): Promise<number> {
  const r = (await bridgeApi(ctx.page, "start", { port, token })) as {
    port: number;
  };
  return r.port;
}
export const stopBridge = (ctx: GroupContext) => bridgeApi(ctx.page, "stop");
export const bridgeStatus = (ctx: GroupContext) =>
  bridgeApi(ctx.page, "status") as Promise<{
    listening: boolean;
    port: number | null;
    connections: number;
    authenticated: number;
  }>;

// biome-ignore lint/suspicious/noExplicitAny: operation and CLI results are navigated loosely by the tests
export type Loose = Record<string, any>;

export interface Client {
  /** The operation's result, domain failures included. */
  call(op: string, args?: unknown): Promise<Loose>;
  /** The result of a successful operation. */
  ok(op: string, args?: unknown): Promise<Loose>;
  close(): void;
}

export function connectClient(port: number, token = TOKEN): Client {
  const client = new BridgeClient({ host: "127.0.0.1", port, token });
  const call = async (op: string, args?: unknown): Promise<Loose> =>
    (await client.call(op, args)) as Loose;
  return {
    call,
    async ok(op, args) {
      const r = await call(op, args);
      if (r.ok === false)
        throw new Error(`${op} failed: ${JSON.stringify(r.failure)}`);
      return r;
    },
    close: () => client.close(),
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

/** `bun run asset -- ...` as a separate process against the suite's bridge. */
export async function cli(
  port: number,
  args: readonly string[],
  token = TOKEN,
): Promise<{ code: number; json: Loose }> {
  const p = Bun.spawn(
    [process.execPath, join(ROOT, "scripts", "asset.ts"), ...args],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: token,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  const code = await p.exited;
  if (!out.trim())
    throw new Error(
      `no output from 'asset ${args.join(" ")}' (exit ${code}): ${err}`,
    );
  expect(out).not.toContain(token);
  return { code, json: JSON.parse(out) as Loose };
}

export async function cliOk(
  port: number,
  args: readonly string[],
  token = TOKEN,
): Promise<Loose> {
  const r = await cli(port, args, token);
  if (r.code !== 0)
    throw new Error(`asset ${args.join(" ")}: ${JSON.stringify(r.json)}`);
  return r.json;
}
