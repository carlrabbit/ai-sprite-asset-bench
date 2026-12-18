/**
 * Review artifacts of the oriented and retargeted references, produced through the ordinary CLI
 * source route (registered color/depth package, APNG per view, contact sheet), and one MCP
 * session over the same sources.
 */
import { expect } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeApng } from "../../tests/support/apng";
import { decodePng } from "../../tests/support/png";
import type { GroupContext } from "../context";
import { ROOT } from "../host";
import { ORIENTED_REVIEW_DIR } from "../review";
import { call, callOk, connectServer, startBridge, stopBridge } from "./mcp";
import { expectClosedPackage, readPackage } from "./production";

const P = "productions/m0019";
const PROFILE = "motion_review";
const TOKEN = "t0ken-for-tests-only-0123456789abcdef";
const VIEWS = ["side", "front", "oblique"] as const;

interface Reference {
  readonly name: string;
  readonly source: string;
  readonly target: readonly string[];
  readonly sheet: readonly number[];
  readonly sheetView: (typeof VIEWS)[number];
}

const spread = (duration: number): number[] =>
  Array.from(
    { length: 8 },
    (_, i) => Math.round(((duration * i) / 8) * 1e4) / 1e4,
  );
const composed = (
  name: string,
  source: string,
  id: string,
  sheet: readonly number[],
): Reference => ({
  name,
  source,
  target: ["--composition", id],
  sheet,
  sheetView: "oblique",
});
const carried = (
  name: string,
  asset: string,
  clip: string,
  duration: number,
): Reference => ({
  name,
  source: "locomotion",
  target: ["--asset", asset, "--animation", clip],
  sheet: spread(duration),
  sheetView: "side",
});

const REFERENCES: readonly Reference[] = [
  composed("stationary-grip", "grip", "stationary_grip", [0, 0.2, 0.4, 0.6, 1]),
  {
    ...composed(
      "cupboard-oriented",
      "cupboard",
      "cupboard_interaction_oriented",
      [0, 0.45, 0.75, 1.15, 1.55, 1.75, 2.1, 2.4],
    ),
    // the cabinet hides the hand in the oblique view
    sheetView: "side",
  },
  composed(
    "shipping-case",
    "shipping_case",
    "shipping_case_lift",
    [0, 0.5, 1, 1.5, 2],
  ),
  carried("compact-run", "compact_worker", "compact_run", 0.72),
  carried("compact-walk", "compact_worker", "compact_walk", 1),
  carried("spine-walk", "spine_worker", "spine_walk", 1),
  carried("spine-breathe", "spine_worker", "spine_breathe", 3),
];

async function cli(
  port: number,
  args: readonly string[],
): Promise<Record<string, unknown>> {
  const p = Bun.spawn([process.execPath, "run", "scripts/asset.ts", ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      AI_SPRITE_BRIDGE_PORT: String(port),
      AI_SPRITE_BRIDGE_TOKEN: TOKEN,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  if ((await p.exited) !== 0)
    throw new Error(
      `asset ${args.join(" ")}: ${stdout.slice(0, 2000)}${stderr}`,
    );
  expect(stdout).not.toContain(TOKEN);
  return JSON.parse(stdout) as Record<string, unknown>;
}

async function produceReference(
  ctx: GroupContext,
  r: Reference,
): Promise<void> {
  const port = await startBridge(ctx, TOKEN);
  try {
    const source = `${P}/${r.source}.ts`;
    const key = `m0019-${r.name}`;
    const profile = ["--profile", PROFILE];
    const apng = join(ORIENTED_REVIEW_DIR, "apng", `${r.name}.apng`);
    const sheet = join(ORIENTED_REVIEW_DIR, "sheets", `${r.name}.png`);
    const out = join(ORIENTED_REVIEW_DIR, "packages", r.name);
    await mkdir(join(ORIENTED_REVIEW_DIR, "packages"), { recursive: true });
    await cli(port, ["resolve", "--source", source, ...r.target.slice(0, 2)]);
    await cli(port, ["realize", "--source", source, ...r.target, "--key", key]);
    const animated = (await cli(port, [
      "preview",
      "--key",
      key,
      "--out",
      apng,
      "--animate",
      ...profile,
      "--views",
      VIEWS.join(","),
    ])) as {
      animations: {
        file: string;
        view: string;
        width: number;
        height: number;
        offset: number[];
        timing: {
          fps: number;
          loop: boolean;
          playSeconds: number;
          frames: unknown[];
        };
      }[];
    };
    expect(animated.animations.map((a) => a.view)).toEqual([...VIEWS]);
    for (const a of animated.animations) {
      const file = decodeApng(await readFile(a.file));
      expect(file.frames.length).toBe(a.timing.frames.length);
      // something moves
      expect(
        new Set(
          file.frames.map((f) => Buffer.from(f.image.data).toString("base64")),
        ).size,
      ).toBeGreaterThan(1);
    }
    await cli(port, [
      "preview",
      "--key",
      key,
      "--out",
      sheet,
      ...profile,
      "--views",
      r.sheetView,
      "--times",
      r.sheet.join(","),
      "--sheet",
      "--no-views",
    ]);
    expect(
      decodePng(new Uint8Array(await readFile(sheet))).width,
    ).toBeGreaterThan(8);
    await cli(port, ["produce", "--key", key, ...profile, "--out", out]);
    const pkg = await readPackage(out);
    await expectClosedPackage(pkg);
    await cli(port, ["release", "--key", key]);

    const rel = (f: string) =>
      f.slice(ORIENTED_REVIEW_DIR.length + 1).replaceAll("\\", "/");
    await mkdir(join(ORIENTED_REVIEW_DIR, "references"), { recursive: true });
    await writeFile(
      join(ORIENTED_REVIEW_DIR, "references", `${r.name}.json`),
      `${JSON.stringify(
        {
          name: r.name,
          source,
          target: r.target.join(" "),
          profile: PROFILE,
          animations: animated.animations.map((a) => ({
            view: a.view,
            file: rel(a.file),
            width: a.width,
            height: a.height,
            offset: a.offset,
            frames: a.timing.frames.length,
            fps: a.timing.fps,
            loop: a.timing.loop,
            seconds: a.timing.playSeconds,
          })),
          contact_sheet: {
            file: rel(sheet),
            view: r.sheetView,
            times: r.sheet,
          },
          package: {
            frames: pkg.manifest.frames.length,
            directions: pkg.manifest.directions.length,
            layers: pkg.manifest.layers.length,
          },
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await stopBridge(ctx);
  }
}

async function mcpRoute(ctx: GroupContext): Promise<void> {
  const port = await startBridge(ctx, TOKEN);
  const c = await connectServer({
    AI_SPRITE_BRIDGE_PORT: String(port),
    AI_SPRITE_BRIDGE_TOKEN: TOKEN,
  });
  try {
    const src = { workspace: ROOT, sources: [`${P}/cupboard.ts`] };
    await callOk(c, "validate", src);
    const r = await callOk(c, "realize", {
      ...src,
      target: { kind: "composition", id: "cupboard_interaction_oriented" },
    });
    const key: string = r.structuredContent?.summary.key;
    const ev = await callOk(c, "evaluate", {
      key,
      times: [1.15],
      inspect: { instances: ["actor"], joints: ["left_hand"] },
    });
    const text = JSON.stringify(ev.structuredContent);
    expect(text).toContain('"orientationError"');
    expect(text).toContain('"left_grip"');
    await callOk(c, "release", { key });

    // the same diagnostics through MCP: an unmet goal is reported, a cycle is refused
    const far = await callOk(c, "realize", {
      workspace: ROOT,
      sources: [`${P}/grip.ts`],
      target: { kind: "composition", id: "stationary_grip_unreachable" },
    });
    const farKey: string = far.structuredContent?.summary.key;
    const unmet = await callOk(c, "evaluate", {
      key: farKey,
      times: [1],
      inspect: { instances: ["actor"], joints: ["left_hand"] },
    });
    expect(JSON.stringify(unmet.structuredContent)).toContain('"unsatisfied"');
    await callOk(c, "release", { key: farKey });
    const cycle = await call(c, "realize", {
      workspace: ROOT,
      sources: ["integration/fixtures/oriented_cycle.ts"],
      target: { kind: "composition", id: "oriented_cycle" },
    });
    expect(cycle.isError).toBe(true);
    expect(JSON.stringify(cycle.structuredContent)).toContain("cycle");
  } finally {
    await c.close();
    await stopBridge(ctx);
  }
}

export async function orientedReference(ctx: GroupContext): Promise<void> {
  for (const r of REFERENCES)
    await ctx.scenario(
      "oriented",
      `reference production through the CLI: ${r.name}`,
      () => produceReference(ctx, r),
    );
  await ctx.scenario(
    "oriented",
    "MCP: oriented follow evaluated from selected sources",
    () => mcpRoute(ctx),
  );
}
