/**
 * Shared helpers for the real-host scenario groups. Every group gets the same owned editor page
 * and an owned artifact directory; each scenario establishes the product registration and the
 * native project state it needs and disposes them again, so groups can run alone, in any subset
 * or in any order.
 */

import { expect } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright-core";
import type {
  Description,
  Failure,
  RealizeRequest,
  RealizeResult,
} from "../src/plugin/operations";
import { ROOT, SCENARIO_TIMEOUT_MS, supervise, waitFor } from "./host";
import { installProbe } from "./probe";

export const PRODUCT_ID = "ai_sprite_asset_bench";
export const PRODUCT_BUNDLE = join(ROOT, "dist", `${PRODUCT_ID}.js`);

export interface ScenarioRecord {
  readonly group: string;
  readonly scenario: string;
  readonly ms: number;
}

export interface GroupContext {
  readonly page: Page;
  /** Owned, disposable directory for generated .bbmodel files (inside the run's ignored profile). */
  readonly artifactDir: string;
  readonly records: ScenarioRecord[];
  /** Establish the product plugin if it is not loaded (idempotent), probe helpers included. */
  ensureProduct(): Promise<void>;
  /** Close every open project without prompts. */
  resetProjects(): Promise<void>;
  /** Run one independent scenario: clean before and after, timing recorded. */
  scenario(
    group: string,
    name: string,
    body: () => Promise<void>,
  ): Promise<void>;
}

export async function makeContext(
  page: Page,
  profile: string,
): Promise<GroupContext> {
  const artifactDir = join(profile, "m0003-artifacts");
  await mkdir(artifactDir, { recursive: true });
  const records: ScenarioRecord[] = [];
  const ctx: GroupContext = {
    page,
    artifactDir,
    records,
    async ensureProduct() {
      const loaded = await page.evaluate(() =>
        Boolean(
          (globalThis as { AiSpriteAssetBench?: unknown }).AiSpriteAssetBench,
        ),
      );
      if (!loaded) {
        await page.evaluate(async (path) => {
          const plugin = new BBPlugin();
          await plugin.loadFromFile({ path, name: path, content: "" }, false);
        }, PRODUCT_BUNDLE);
        await waitFor(
          "product plugin API",
          () =>
            page.evaluate(() =>
              Boolean(
                (globalThis as { AiSpriteAssetBench?: unknown })
                  .AiSpriteAssetBench,
              ),
            ),
          10_000,
        );
      }
      await installProbe(page);
    },
    async resetProjects() {
      await resetProjects(page);
    },
    async scenario(group, name, body) {
      await supervise(`${group}/${name}`, SCENARIO_TIMEOUT_MS, async () => {
        await ctx.ensureProduct();
        await ctx.resetProjects();
        const t0 = performance.now();
        try {
          await body();
        } finally {
          await ctx.resetProjects();
          records.push({
            group,
            scenario: name,
            ms: Math.round(performance.now() - t0),
          });
        }
      });
    },
  };
  return ctx;
}

export async function resetProjects(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (const p of [...ModelProject.all]) {
      p.locked = false;
      p.saved = true;
      await p.close(true);
    }
  });
  expect(await page.evaluate(() => ModelProject.all.length)).toBe(0);
}

/** Invoke the registered product operation inside the editor. */
export async function realize(
  page: Page,
  req: RealizeRequest,
): Promise<RealizeResult> {
  return (await page.evaluate(
    (r) =>
      (
        globalThis as unknown as {
          AiSpriteAssetBench: { realize(x: unknown): Promise<unknown> };
        }
      ).AiSpriteAssetBench.realize(r),
    req,
  )) as RealizeResult;
}

export async function realizeOk(page: Page, req: RealizeRequest) {
  const r = await realize(page, req);
  if (!r.ok)
    throw new Error(
      `realize failed: ${r.failure.phase} ${r.failure.code}: ${r.failure.message}`,
    );
  return r;
}

export async function op<T>(
  page: Page,
  name: string,
  ...args: unknown[]
): Promise<T> {
  return (await page.evaluate(
    ([n, a]) =>
      (
        globalThis as unknown as {
          AiSpriteAssetBench: Record<string, (...x: unknown[]) => unknown>;
        }
      ).AiSpriteAssetBench[n as string]?.(...(a as unknown[])),
    [name, args] as const,
  )) as T;
}

export type { Description, Failure };

/** Compare vectors with an absolute tolerance (quarter-turn fixtures: ordinary float error only). */
export function expectNear(
  actual: readonly number[],
  expected: readonly number[],
  eps = 1e-6,
  label = "",
): void {
  expect(actual.length, label).toBe(expected.length);
  expected.forEach((e, i) => {
    const d = Math.abs((actual[i] as number) - e);
    if (!(d <= eps))
      throw new Error(
        `${label} component ${i}: ${actual[i]} vs expected ${e} (diff ${d}, eps ${eps}); actual ${JSON.stringify(actual)} expected ${JSON.stringify(expected)}`,
      );
  });
}
