// Locally scoped render partitions: what stays distinct, what maps, and the resulting order. Geometry
// never depends on any of it.
import { describe, expect, test } from "bun:test";
import {
  type ChildInput,
  type ModelSpec,
  model,
} from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { layerName } from "../../../src/authoring/lower";
import { repoRegistry } from "./helpers";

const reg = await repoRegistry();
const run = (spec: ModelSpec) =>
  author(reg, { use: model({ key: "room", ...spec }), name: "room" });
const groups = (a: ReturnType<typeof run>): [string, number][] =>
  a.flat.partitions.map((p) => [p.name, p.priority]);
const piece = (key: string) => ({
  key,
  sizeCm: [10, 10, 10] as [number, number, number],
  material: "#808080",
});

/** A two-group appliance: its structure and its contents. */
const unit = (key: string, structure: number, contents: number) =>
  model({
    key,
    partitions: [
      { name: "structure", priority: structure },
      { name: "contents", priority: contents },
    ],
    partition: "structure",
    pieces: [piece("body")],
    children: [
      {
        key: "stock",
        use: "model.block",
        parameters: { size_cm: [10, 10, 10], material: "#20A040" },
        positionCm: [0, 20, 0],
        partition: "contents",
      },
    ],
  });
const at = (
  key: string,
  use: ReturnType<typeof unit>,
  x: number,
  extra: Partial<ChildInput> = {},
): ChildInput => ({ key, use, positionCm: [x, 0, 0], ...extra });
const shelf = (extra: Partial<ChildInput> = {}) =>
  at("shelf", unit("shelf", 0, 1), 0, extra);
const fridge = (extra: Partial<ChildInput> = {}) =>
  at("fridge", unit("fridge", 2, 3), 20, extra);
const declared = [
  { name: "fixtures", priority: 5 },
  { name: "stock", priority: 9 },
];

describe("scoped partitions", () => {
  test("equal local names stay distinct and follow child declaration and local priority", () => {
    const a = run({ children: [shelf(), fridge()] });
    expect(groups(a)).toEqual([
      ["shelf/structure", 0],
      ["shelf/contents", 1],
      ["fridge/structure", 2],
      ["fridge/contents", 3],
    ]);
    const bounds = a.flat.bounds;
    expect(run({ children: [shelf(), fridge()] }).flat.bounds).toEqual(bounds);
  });

  test("mapping into declared groups, collapsing and partial maps", () => {
    const a = run({
      partitions: declared,
      children: [
        shelf({ partitionMap: { structure: "fixtures", contents: "stock" } }),
        fridge({ partition: "fixtures" }),
      ],
    });
    expect(groups(a)).toEqual([
      ["fixtures", 5],
      ["stock", 9],
    ]);
    const partial = run({
      partitions: declared,
      pieces: [{ ...piece("floor"), minCm: [0, -10, 0] }],
      children: [shelf({ partitionMap: { contents: "stock" } }), fridge()],
    });
    expect(groups(partial)).toEqual([
      ["stock", 9],
      ["main", 10],
      ["shelf/structure", 11],
      ["fridge/structure", 12],
      ["fridge/contents", 13],
    ]);
    expect(partial.flat.bounds).toEqual({
      min: [0, -10, 0],
      max: [30, 30, 10],
    });
  });

  test("unstructured children join the composer's default; an unused declared group is not output", () => {
    const a = run({
      partitions: declared,
      partition: "fixtures",
      children: [
        {
          key: "plain",
          use: "model.block",
          parameters: { size_cm: [10, 10, 10], material: "#808080" },
        },
      ],
    });
    expect(groups(a)).toEqual([["fixtures", 5]]);
  });

  test("nested mappings act on the inner result", () => {
    const bay = model({
      key: "bay",
      partitions: [{ name: "goods", priority: 0 }],
      children: [shelf({ partitionMap: { contents: "goods" } })],
    });
    expect(groups(run({ children: [{ key: "bay", use: bay }] }))).toEqual([
      ["bay/goods", 0],
      ["bay/shelf/structure", 1],
    ]);
    const mapped = run({
      partitions: declared,
      children: [
        {
          key: "bay",
          use: bay,
          partitionMap: { "shelf/structure": "fixtures", goods: "stock" },
        },
      ],
    });
    expect(groups(mapped)).toEqual([
      ["fixtures", 5],
      ["stock", 9],
    ]);
  });

  test("a kept child follows its own priority and name order, not declaration order", () => {
    const rack = model({
      key: "rack",
      partitions: [
        { name: "contents", priority: 10 },
        { name: "zed", priority: 1 },
        { name: "structure", priority: 1 },
      ],
      partition: "structure",
      pieces: [piece("body")],
      children: ["contents", "zed"].map((name, i) => ({
        key: name,
        use: "model.block",
        parameters: { size_cm: [10, 10, 10], material: "#20A040" },
        positionCm: [0, 20 * (i + 1), 0] as [number, number, number],
        partition: name,
      })),
    });
    expect(groups(run({ children: [{ key: "rack", use: rack }] }))).toEqual([
      ["rack/structure", 0],
      ["rack/zed", 1],
      ["rack/contents", 2],
    ]);
  });

  /** Declares `stock` but names no default: its own geometry is its implicit `main`. */
  const bin = (body: boolean) =>
    model({
      key: "bin",
      partitions: [{ name: "stock", priority: 0 }],
      pieces: body ? [piece("body")] : [],
      children: [
        {
          key: "goods",
          use: "model.block",
          parameters: { size_cm: [10, 10, 10], material: "#20A040" },
          positionCm: [0, 20, 0],
          partition: "stock",
        },
      ],
    });
  const binIn = (extra: Partial<ChildInput>, body = true) =>
    run({
      partitions: declared,
      children: [{ key: "bin", use: bin(body), ...extra }],
    });

  test("a structured child's implicit main is its own group, kept or mapped", () => {
    const kept = binIn({});
    expect(groups(kept)).toEqual([
      ["bin/stock", 10],
      ["bin/main", 11],
    ]);
    const mapped = binIn({
      partitionMap: { main: "fixtures", stock: "stock" },
    });
    expect(groups(mapped)).toEqual([
      ["fixtures", 5],
      ["stock", 9],
    ]);
    expect(mapped.flat.bounds).toEqual(kept.flat.bounds);
    // an empty one can be mapped and publishes nothing
    expect(
      groups(binIn({ partitionMap: { main: "fixtures" } }, false)),
    ).toEqual([["bin/stock", 10]]);
  });

  test("an unstructured child exposes no group of its own but can be collapsed", () => {
    const plain = (extra: Partial<ChildInput>) =>
      run({
        partitions: declared,
        children: [
          {
            key: "plain",
            use: "model.block",
            parameters: { size_cm: [10, 10, 10], material: "#808080" },
            ...extra,
          },
        ],
      });
    expect(groups(plain({ partition: "stock" }))).toEqual([["stock", 9]]);
    expect(() => plain({ partitionMap: { main: "stock" } })).toThrow(
      /exposes no partition 'main'/,
    );
  });

  const populated = (
    count: number,
    extra: Partial<ChildInput> = {},
  ): ModelSpec => ({
    partitions: declared,
    regions: [
      {
        id: "r",
        kind: "box",
        role: "storage_volume",
        sizeCm: [100, 40, 60],
        support: true,
        frame: { up: "+y", front: "+z" },
      },
    ],
    children: [
      {
        key: "rack",
        place: {
          use: "placement.linear",
          region: "r",
          candidates: [
            { use: unit("tall", 0, 1) },
            { use: unit("wide", 0, 1) },
          ],
          count,
        },
        ...extra,
      },
    ],
  });
  test("placed items share one group per candidate and local group, never one per item", () => {
    expect(groups(run(populated(3))).map(([n]) => n)).toEqual([
      "rack/candidate_0/structure",
      "rack/candidate_0/contents",
    ]);
    // The unused second candidate can still be mapped; nothing is emitted for it.
    const a = run(
      populated(3, {
        partitionMap: {
          "candidate_0/contents": "stock",
          "candidate_1/contents": "stock",
        },
      }),
    );
    expect(groups(a)).toEqual([
      ["stock", 9],
      ["rack/candidate_0/structure", 10],
    ]);
  });

  test.each([
    ["an unknown target", { partition: "nope" }, /not a partition/],
    [
      "an unknown child group",
      { partitionMap: { nope: "stock" } },
      /exposes no partition 'nope'/,
    ],
    [
      "both forms",
      { partition: "stock", partitionMap: { contents: "stock" } },
      /both/,
    ],
  ])("refuses %s", (_n, extra, re) => {
    expect(() =>
      run({ partitions: declared, children: [shelf(extra)] }),
    ).toThrow(re);
  });

  test("the removed place.partition form is refused", () => {
    const spec = populated(1);
    const child = spec.children?.[0] as ChildInput;
    expect(() =>
      run({
        ...spec,
        children: [
          {
            ...child,
            place: { ...child.place, partition: "stock" } as never,
          },
        ],
      }),
    ).toThrow(/unknown place field 'partition'/);
  });

  test("layer names are injective and inspection, parts and manifest use them", () => {
    const ids = [
      "shelf/contents",
      "shelf_contents",
      "p_5_shelf_8_contents",
      "a-b/c",
      "a/b_c",
      "a_b/c",
      "main",
    ];
    const names = ids.map(layerName);
    expect(new Set(names).size).toBe(ids.length);
    for (const n of names) expect(n).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
    expect(layerName("shelf/contents")).toBe("p_5_shelf_8_contents");
    expect(layerName("main")).toBe("main");
    const a = run({ children: [shelf(), fridge()] });
    expect(new Set(a.plan.instances[0]?.parts.map((p) => p.layer))).toEqual(
      new Set(a.flat.partitions.map((p) => layerName(p.name))),
    );
  });
});
