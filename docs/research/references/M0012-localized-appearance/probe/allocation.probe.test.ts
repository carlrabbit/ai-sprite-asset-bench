// M0012 Step 1 research probe, host free: baseline whole-face allocation versus the localized
// representation, plus a full-lattice equivalence check against independent expected colors.
// Run: bun test ./docs/research/references/M0012-localized-appearance/probe/allocation.probe.test.ts

import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { repoRegistry } from "../../../../../tests/unit/authoring/helpers";
import {
  authorFixture,
  BASE,
  type Order,
  rgb,
  wallExpected,
  wallSpec,
} from "./fixtures";
import { layerCells, localize, sample } from "./localized";

const OUT = join(import.meta.dir, "../results");

test("baseline whole-face bake vs localized layers", async () => {
  const reg = await repoRegistry();
  const rows: unknown[] = [];
  for (const size of [
    [500, 300],
    [1000, 600],
  ] as [number, number][]) {
    for (const order of ["forward", "reverse"] as Order[]) {
      const a = authorFixture(reg, "wall_w", wallSpec(order, size));
      const layers = localize(reg, a);
      const raw = a.appearance.patches.reduce((n, p) => n + p.rgba.length, 0);
      const base64 = (a.wire?.patches ?? []).reduce(
        (n, p) => n + p.data.length,
        0,
      );
      const patch = a.appearance.patches[0];
      if (!patch) throw new Error("no patch");
      // Every baseline cell must equal the ordered fold of the localized layers and the oracle.
      let cells = 0;
      let vsBaseline = 0;
      let vsOracle = 0;
      for (let j = 0; j < patch.height; j++)
        for (let i = 0; i < patch.width; i++) {
          const U = (i + 0.5) * patch.stepCm;
          const V = (j + 0.5) * patch.stepCm;
          const o = (j * patch.width + i) * 4;
          const baked = patch.rgba[o + 3]
            ? [patch.rgba[o], patch.rgba[o + 1], patch.rgba[o + 2]]
            : rgb(BASE);
          const local = sample(layers, [U, V, 10], rgb(BASE)) ?? rgb(BASE);
          const want = wallExpected(order, U, V);
          cells++;
          if (baked.join() !== local.join()) vsBaseline++;
          if (local.join() !== want.join()) vsOracle++;
        }
      expect(vsBaseline).toBe(0);
      expect(vsOracle).toBe(0);
      rows.push({
        wallCm: size,
        order,
        baseline: {
          patches: a.appearance.patches.length,
          width: patch.width,
          height: patch.height,
          stepCm: patch.stepCm,
          cells: patch.width * patch.height,
          rawBytes: raw,
          base64Chars: base64,
          markedCells: a.appearance.report.reduce((n, r) => n + r.marked, 0),
        },
        effectGrids: {
          cells: layerCells(layers),
          perGrid: layers.map((l) => [l.grid.width, l.grid.height, l.step]),
          rawBytesAsRgba8: layerCells(layers) * 4,
        },
        comparedCells: cells,
        mismatchesVsBaseline: vsBaseline,
        mismatchesVsOracle: vsOracle,
      });
    }
  }
  await mkdir(OUT, { recursive: true });
  await writeFile(
    join(OUT, "allocation.json"),
    `${JSON.stringify(rows, null, 2)}\n`,
  );
  console.log(JSON.stringify(rows));
});
