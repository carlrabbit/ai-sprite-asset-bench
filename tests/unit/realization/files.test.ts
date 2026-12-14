import { expect, test } from "bun:test";
import { snapshotFromFiles } from "../../../src/realize/files";

test("workspace files become paths relative to their shared folder", () => {
  const s = snapshotFromFiles([
    { name: "a.voxel", path: "C:\\game\\assets\\a.voxel", content: "A" },
    { name: "b.voxel", path: "C:\\game\\assets\\lib\\b.voxel", content: "B" },
  ]);
  expect(s).toEqual({ "a.voxel": "A", "lib/b.voxel": "B" });
});

test("a single file keeps its name; siblings in different folders share the parent", () => {
  expect(
    snapshotFromFiles([{ name: "x.voxel", path: "/w/x.voxel", content: "X" }]),
  ).toEqual({
    "x.voxel": "X",
  });
  expect(
    snapshotFromFiles([
      { name: "p.voxel", path: "/w/one/p.voxel", content: "P" },
      { name: "q.voxel", path: "/w/two/q.voxel", content: "Q" },
    ]),
  ).toEqual({ "one/p.voxel": "P", "two/q.voxel": "Q" });
});
