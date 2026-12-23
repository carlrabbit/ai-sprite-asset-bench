// Host-free spatial production of the building reference against hand-written geometry: the
// expected cells come from the dimensions stated here and an independent clipping oracle.

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hostFreeProduction, produceHostFree } from "../../../src/cli/spatial";
import { evaluateSelection } from "../../../src/cli/worker";
import { compileBundle } from "../../../src/domain";
import type { Manifest } from "../../../src/preview/production";
import { planRealization } from "../../../src/realize/plan";
import { scheduleOf } from "../../../src/spatial/produce";
import { dictionaryOf, selectMaps } from "../../../src/spatial/scene";
import { decodePng, pixelAt } from "../../support/png";
import {
  boxPoints,
  coveredCells,
  type Pt,
  type Xyz,
  yaw,
} from "../../support/spatial-oracle";

const ROOT = resolve(import.meta.dir, "../../..");
const SOURCE = "productions/spatial_reference/building.ts";

// meters, as authored
const WALLS: [Xyz, Xyz][] = [
  [
    [-2, 0, -1.5],
    [2, 2.5, -1.25],
  ],
  [
    [-2, 0, 1.25],
    [-0.5, 2.5, 1.5],
  ],
  [
    [0.5, 0, 1.25],
    [2, 2.5, 1.5],
  ],
  [
    [-2, 0, -1.25],
    [-1.75, 2.5, 1.25],
  ],
  [
    [1.75, 0, -1.25],
    [2, 2.5, 1.25],
  ],
];
// planning the house (about 10 million 1 cm cells) takes a few seconds
setDefaultTimeout(60_000);

const PORCH: [Xyz, Xyz] = [
  [-1, 0, 1.5],
  [1, 2, 3],
];

let realize: { bundle: never; target: never };
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "m0024-"));
  const r = await evaluateSelection({
    args: ["--source", SOURCE, "--asset", "shell"],
    cwd: ROOT,
    repoRoot: ROOT,
  });
  if (!r.ok || "particles" in r) throw new Error(JSON.stringify(r));
  realize = r.realize as never;
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const planned = () => {
  const compiled = compileBundle(realize.bundle);
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
  const p = planRealization(compiled.model, realize.target, {});
  if (!p.ok) throw new Error(JSON.stringify(p.diagnostics));
  return { model: compiled.model, plan: p.plan };
};

async function mapCells(out: string, m: Manifest, name: string, turn: number) {
  const map = m.spatial.maps.find((x) => x.name === name);
  const e = map?.entries.find((x) => x.orientationIndex === turn);
  if (!e?.path) throw new Error(`no map ${name}`);
  const img = decodePng(new Uint8Array(await readFile(join(out, e.path))));
  expect([img.width, img.height]).toEqual([e.width, e.height]);
  const cells: string[] = [];
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const px = pixelAt(img, x, y) as number[];
      if (px[3]) cells.push(`${x + e.offset[0]},${y + e.offset[1]}`);
      else expect(px).toEqual([0, 0, 0, 0]);
    }
  expect(cells.length).toBe(e.cells);
  return cells.sort();
}

const expected = (boxes: [Xyz, Xyz][], degrees: number): string[] =>
  [
    ...coveredCells(
      boxes.map(([min, max]) =>
        boxPoints(min, max)
          .map((p) => yaw(p, degrees))
          .map((p): Pt => [p[0] / 0.25, p[2] / 0.25]),
      ),
    ),
  ].sort();

describe("host-free spatial production", () => {
  test("publishes registered metric maps, identities and regions", async () => {
    const local = hostFreeProduction(realize, "shell_survey", {});
    if (!local) throw new Error("shell_survey should need no editor");
    const out = join(dir, "shell");
    const result = await produceHostFree(
      local,
      out,
      new AbortController().signal,
    );
    const m = JSON.parse(
      await readFile(join(out, "manifest.json"), "utf8"),
    ) as Manifest;
    expect(m.schemaVersion).toBe(3);
    expect([m.sprites, m.frames, m.identity]).toEqual([[], [], null]);
    expect(m.spatial.times).toEqual([{ index: 0, timeSeconds: 0 }]);
    for (const [turn, degrees] of [
      [0, 0],
      [1, 37],
    ] as const) {
      expect(await mapCells(out, m, "walls", turn)).toEqual(
        expected(WALLS, degrees),
      );
      expect(await mapCells(out, m, "porch", turn)).toEqual(
        expected([PORCH], degrees),
      );
    }
    // the doorway stays open in the wall selection
    const walls = await mapCells(out, m, "walls", 0);
    for (const column of [-2, -1, 0, 1])
      expect(walls).not.toContain(`${column},5`);

    expect(m.components.map((c) => [c.id, c.name, c.parentId])).toEqual([
      [1, "shell", null],
      ...[
        "floor",
        "north",
        "south",
        "west",
        "east",
        "lintel",
        "roof",
        "door",
        "table",
      ].map((n, i) => [i + 2, `shell/${n}`, 1]),
    ]);
    const region = (ref: string) =>
      m.spatial.samples[0]?.regions.find((r) => r.regionId === `shell:${ref}`);
    expect(region("porch")?.bounds).toEqual({
      min: [-1, 0, 1.5],
      max: [1, 2, 3],
    });
    expect(region("floor")?.bounds).toEqual({
      min: [-1.75, 0, -1.25],
      max: [1.75, 0, 1.25],
    });
    expect(region("table:top")?.bounds).toEqual({
      min: [-1.5, 0.75, -1],
      max: [-0.5, 0.75, -0.2],
    });
    const root = m.spatial.samples[0]?.components[0];
    expect(root?.bounds).toEqual({
      min: [-2.25, -0.05, -1.75],
      max: [2.25, 2.65, 1.75],
    });
    expect((result.production as { nativeHost: boolean }).nativeHost).toBe(
      false,
    );

    // never replaces an existing package
    await expect(
      produceHostFree(local, out, new AbortController().signal),
    ).rejects.toMatchObject({ code: "production.output-exists" });
    expect(
      (await readFile(join(out, "manifest.json"), "utf8")).length,
    ).toBeGreaterThan(0);
  });

  test("cancellation publishes nothing", async () => {
    const local = hostFreeProduction(realize, "shell_survey", {});
    const out = join(dir, "cancelled");
    const stop = new AbortController();
    stop.abort();
    await expect(
      produceHostFree(local as never, out, stop.signal),
    ).rejects.toMatchObject({ code: "cancelled" });
    await expect(stat(out)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("selections: subtree ownership, unknown references, valid empty maps", () => {
    const { plan } = planned();
    const dictionary = dictionaryOf(plan);
    const map = (select: object[]) => ({
      name: "m",
      space: "ground" as const,
      cellSize: 1,
      select: select as never,
    });
    const pick = (s: object) =>
      selectMaps(
        [map([{ instance: null, component: null, region: null, ...s }])],
        dictionary,
      )[0];
    expect(pick({ component: "" })?.components.size).toBe(10);
    expect(pick({ component: "door" })?.components.size).toBe(1);
    for (const bad of [
      { component: "cellar" },
      { region: "attic" },
      { instance: "barn", component: "" },
    ])
      expect(() => pick(bad)).toThrow(
        expect.objectContaining({ code: "production.map-selection" }),
      );
    // a frame region is a valid selection without area
    expect(pick({ region: "origin" })?.regions.size).toBe(1);
  });

  test("a static target has only the time 0", () => {
    const { model, plan } = planned();
    const profile = model.find(
      "production",
      `authoring/workspace/${SOURCE}#shell_survey`,
    );
    const survey =
      profile ?? hostFreeProduction(realize, "shell_survey", {})?.profile;
    if (!survey) throw new Error("no profile");
    const at = (times: number[]) =>
      scheduleOf(
        { ...survey, spatial: { ...survey.spatial, times } },
        plan.motion,
      );
    expect(at([0]).steps).toEqual([{ time: 0, frame: null, spatial: 0 }]);
    expect(() => at([0, 1])).toThrow(
      expect.objectContaining({ code: "production.time-invalid" }),
    );
  });
});
