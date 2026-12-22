/**
 * Review artifacts of the oriented and retargeted references, produced through the ordinary CLI
 * source route (registered color/depth package, APNG per view, contact sheet), and one CLI
 * session over the same sources.
 */
import { expect } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeApng } from "../../tests/support/apng";
import { decodePng } from "../../tests/support/png";
import { cli, cliOk, startBridge, stopBridge } from "../bridge";
import type { GroupContext } from "../context";
import { ORIENTED_REVIEW_DIR } from "../review";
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
    await cliOk(port, ["resolve", "--source", source, ...r.target.slice(0, 2)]);
    await cliOk(port, [
      "realize",
      "--source",
      source,
      ...r.target,
      "--key",
      key,
    ]);
    const animated = (await cliOk(port, [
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
    await cliOk(port, [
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
    await cliOk(port, ["produce", "--key", key, ...profile, "--out", out]);
    const pkg = await readPackage(out);
    await expectClosedPackage(pkg);
    await cliOk(port, ["release", "--key", key]);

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

async function cliRoute(ctx: GroupContext): Promise<void> {
  const port = await startBridge(ctx, TOKEN);
  const run = (...args: string[]) => cliOk(port, args, TOKEN);
  const evaluated = async (key: string, time: string): Promise<string> =>
    JSON.stringify(
      await run(
        "evaluate",
        "--key",
        key,
        "--times",
        time,
        "--instances",
        "actor",
        "--joints",
        "left_hand",
      ),
    );
  try {
    await run(
      "realize",
      "--source",
      `${P}/cupboard.ts`,
      "--composition",
      "cupboard_interaction_oriented",
      "--key",
      "follow",
    );
    const text = await evaluated("follow", "1.15");
    expect(text).toContain('"orientationError"');
    expect(text).toContain('"left_grip"');
    await run("release", "--key", "follow");

    // the same route's diagnostics: an unmet goal is reported, a cycle is refused
    await run(
      "realize",
      "--source",
      `${P}/grip.ts`,
      "--composition",
      "stationary_grip_unreachable",
      "--key",
      "far",
    );
    expect(await evaluated("far", "1")).toContain('"unsatisfied"');
    await run("release", "--key", "far");
    const cycle = await cli(
      port,
      [
        "realize",
        "--source",
        "integration/fixtures/oriented_cycle.ts",
        "--composition",
        "oriented_cycle",
        "--key",
        "cycle",
      ],
      TOKEN,
    );
    expect(cycle.code).toBe(1);
    expect(JSON.stringify(cycle.json)).toContain("cycle");
  } finally {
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
    "CLI: oriented follow evaluated from selected sources",
    () => cliRoute(ctx),
  );
}
