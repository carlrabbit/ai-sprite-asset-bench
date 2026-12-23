// The file handoff with real files: the CLI channel and the plugin's own request/result adapter,
// joined by an in-process stand-in for the CDP control call and stand-in operations.
import { afterAll, describe, expect, test } from "bun:test";
import { getEventListeners } from "node:events";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import {
  type ControlPage,
  HandoffError,
  localChannel,
} from "../../../src/cli/channel";
import {
  BadArguments,
  type EmitFile,
  type Handler,
  type Handlers,
  runLocalOperation,
} from "../../../src/plugin/local-operations";

const roots: string[] = [];
const scratch = (): string => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "channel späce 資産 "));
  roots.push(dir);
  return dir;
};
(globalThis as { requireNativeModule?: unknown }).requireNativeModule = (
  name: string,
) => (name === "fs" ? fs : path);
afterAll(() => {
  delete (globalThis as { requireNativeModule?: unknown }).requireNativeModule;
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
});

/** The editor side of the control call, recording what crossed it. */
function editor(
  handler: Handler,
  after: (directory: string) => void = () => {},
) {
  const controls: unknown[] = [];
  let runs = 0;
  const handlers = new Proxy({} as Handlers, {
    get: () => (args: unknown, emit: EmitFile) => {
      runs++;
      return handler(args, emit);
    },
  });
  (globalThis as { AiSpriteAssetBench?: unknown }).AiSpriteAssetBench = {
    runLocalOperation: (o: string, d: string) =>
      runLocalOperation(handlers, o, d),
  };
  const page: ControlPage = {
    async evaluate(fn, arg) {
      controls.push(arg);
      const ack = await fn(arg);
      controls.push(ack);
      after((arg as { directory: string }).directory);
      return ack;
    },
  };
  return { page, controls, runs: () => runs };
}

const failure = (p: Promise<unknown>): Promise<HandoffError> =>
  p.then(
    () => {
      throw new Error("expected a failure");
    },
    (e: HandoffError) => e,
  );

describe("file handoff", () => {
  test("large requests, results and binary files never cross the control call", async () => {
    const big = "é日😀".repeat(200_000);
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 251);
    const e = editor((args, emit) => ({
      echoed: (args as { text: string }).text,
      file: emit("png", bytes),
    }));
    const root = scratch();
    const reply = await localChannel(e.page, root).call("preview", {
      text: big,
    });
    const value = reply.value as { echoed: string; file: string };
    expect(value.echoed).toBe(big);
    expect(new Uint8Array(fs.readFileSync(reply.file(value.file)))).toEqual(
      bytes,
    );
    expect(() => reply.file("request.json")).toThrow(HandoffError);
    expect(JSON.stringify(e.controls).length).toBeLessThan(
      2 * root.length + 300,
    );
    await reply.dispose();
    expect(fs.readdirSync(root)).toEqual([]);
  });

  test("every call has its own directory", async () => {
    const root = scratch();
    const channel = localChannel(editor((a) => a).page, root);
    const [a, b] = await Promise.all([
      channel.call("release", { n: 1 }),
      channel.call("release", { n: 2 }),
    ]);
    expect([a.value, b.value]).toEqual([{ n: 1 }, { n: 2 }]);
    expect(fs.readdirSync(root)).toHaveLength(2);
  });

  test("malformed arguments are certain; a failing operation is not", async () => {
    const bad = editor(() => {
      throw new BadArguments("no key");
    });
    const e = await failure(
      localChannel(bad.page, scratch()).call("produce", {}),
    );
    expect([e.code, e.dispatched]).toEqual(["operation.bad-arguments", false]);
    const broken = editor(() => {
      throw new Error("x".repeat(100_000));
    });
    const f = await failure(
      localChannel(broken.page, scratch()).call("produce", {}),
    );
    expect([f.code, f.dispatched]).toEqual(["operation.internal-error", true]);
    // the long diagnosis came through the result file, not the control call
    expect(f.message.length).toBeGreaterThan(100_000);
    expect(JSON.stringify(broken.controls).length).toBeLessThan(2_000);
  });

  test("a result that cannot be serialized is reported, not left out", async () => {
    const e = editor(() => ({
      toJSON() {
        throw new RangeError("Invalid string length");
      },
    }));
    const f = await failure(
      localChannel(e.page, scratch()).call("evaluate", {}),
    );
    expect(f.code).toBe("operation.result-too-large");
  });

  test("an unserializable request is refused before dispatch", async () => {
    const e = editor(() => ({}));
    const f = await failure(
      localChannel(e.page, scratch()).call("realize", {
        toJSON() {
          throw new RangeError("Invalid string length");
        },
      }),
    );
    expect([f.code, f.dispatched]).toEqual([
      "operation.request-too-large",
      false,
    ]);
    expect(e.controls).toEqual([]);
  });

  test("missing, stale, malformed, empty or truncated results never succeed", async () => {
    const result = (d: string) => path.join(d, "result.json");
    const rewrite = (d: string, change: Record<string, unknown>) =>
      fs.writeFileSync(
        result(d),
        JSON.stringify({
          ...JSON.parse(fs.readFileSync(result(d), "utf8")),
          ...change,
        }),
      );
    const damage: [string, (d: string) => void][] = [
      ["missing", (d) => fs.rmSync(result(d))],
      ["malformed", (d) => fs.writeFileSync(result(d), '{"id":')],
      ["another request's", (d) => rewrite(d, { id: "earlier" })],
      ["another operation's", (d) => rewrite(d, { operation: "release" })],
      ["empty", (d) => rewrite(d, { outcome: null })],
      ["undescribed error", (d) => rewrite(d, { error: {} })],
      ["null error", (d) => rewrite(d, { error: null })],
      [
        "empty file",
        (d) => {
          fs.truncateSync(path.join(d, "file-0.png"), 0);
          rewrite(d, { files: { "file-0.png": 0 } });
        },
      ],
      ["truncated file", (d) => fs.truncateSync(path.join(d, "file-0.png"), 1)],
      ["missing file", (d) => fs.rmSync(path.join(d, "file-0.png"))],
      ["escaping name", (d) => rewrite(d, { files: { "../x.png": 1 } })],
    ];
    for (const [what, hurt] of damage) {
      const e = editor(
        (_, emit) => ({ file: emit("png", new Uint8Array(8)) }),
        hurt,
      );
      const f = await failure(
        localChannel(e.page, scratch()).call("produce", {}),
      );
      expect({ what, code: f.code, dispatched: f.dispatched }).toEqual({
        what,
        code: "operation.result-invalid",
        dispatched: true,
      });
      expect(e.runs()).toBe(1);
    }
  });

  test("cancellation before dispatch reaches no editor", async () => {
    const e = editor(() => ({}));
    const cancel = new AbortController();
    cancel.abort();
    const f = await failure(
      localChannel(e.page, scratch()).call(
        "produce",
        {},
        { signal: cancel.signal },
      ),
    );
    expect([f.code, f.dispatched]).toEqual(["cancelled", false]);
    expect(e.runs()).toBe(0);
  });

  test("cancelling or losing the editor while waiting is uncertain and runs once", async () => {
    for (const how of ["cancel", "lost", "rejected"] as const) {
      let lose: (why: string) => void = () => {};
      const lost = new Promise<string>((r) => {
        lose = r;
      });
      const cancel = new AbortController();
      let dispatched = 0;
      const page: ControlPage = {
        evaluate() {
          dispatched++;
          if (how === "cancel") cancel.abort();
          if (how === "lost") lose("the editor process exited");
          return how === "rejected"
            ? Promise.reject(new Error("Target closed"))
            : new Promise<never>(() => {});
        },
      };
      const root = scratch();
      const f = await failure(
        localChannel(page, root, lost).call(
          "produce",
          {},
          { signal: cancel.signal },
        ),
      );
      expect({ how, dispatched: f.dispatched, runs: dispatched }).toEqual({
        how,
        dispatched: true,
        runs: 1,
      });
      expect(f.message).toMatch(/may have run/);
      expect(getEventListeners(cancel.signal, "abort")).toHaveLength(0);
      // nothing is removed under a possibly running operation
      expect(fs.readdirSync(root)).toHaveLength(1);
    }
  });

  test("the plugin refuses an unknown operation, a mismatched request and a used directory", async () => {
    let runs = 0;
    const handlers = new Proxy({} as Handlers, {
      get: () => () => ++runs,
    });
    const dir = scratch();
    const request = (operation: string) =>
      fs.writeFileSync(
        path.join(dir, "request.json"),
        JSON.stringify({ id: "1", operation, args: {} }),
      );
    request("release");
    for (const [operation, directory] of [
      ["shell", dir],
      ["produce", dir],
      ["release", path.join(dir, "absent")],
      ["release", "relative"],
    ] as const)
      expect(
        (await runLocalOperation(handlers, operation, directory)).completed,
      ).toBe(false);
    expect(runs).toBe(0);
    expect((await runLocalOperation(handlers, "release", dir)).completed).toBe(
      true,
    );
    expect((await runLocalOperation(handlers, "release", dir)).completed).toBe(
      false,
    );
    expect(runs).toBe(1);
  });
});
