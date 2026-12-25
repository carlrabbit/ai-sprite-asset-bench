/**
 * compatibility (M0026 AC-10): source-selected physical assets built from voxel geometry, through
 * realize and produce, with ordinary and recolorable voxel materials.
 */
import { expect } from "bun:test";
import type { ManifestSprite } from "../../src/preview/production";
import type { GroupContext } from "../context";
import { tinted, tintView } from "./amendment";
import { type Pkg, produced, sheet } from "./compatibility";

const VOXELS = "tests/fixtures/voxel/assets.ts";
const PROFILES = "productions/appearance_reference/tinted.ts";

const CLOTH = `workspace/${VOXELS}#cloth`;
const LOCAL = `workspace/${VOXELS}#tintable_white`;
const LIBRARY = "library/material/tintable_white/material.ts#tintable_white";
/** The fixture's painted twins use these. */
const TINT_OF = new Map([
  [CLOTH, "#3366CC"],
  [LOCAL, "#CC8833"],
  [LIBRARY, "#2E8B57"],
]);

const id24 = (data: ArrayLike<number>, at: number): number =>
  ((data[at] as number) << 16) |
  ((data[at + 1] as number) << 8) |
  (data[at + 2] as number);

interface Tally {
  sprites: number;
  untinted: number;
  worst: number;
  /** Tintable pixels per component and material. */
  readonly seen: Record<string, number>;
}

/** Tints every sprite of `whites` through its dictionary and compares with the painted twin. */
async function against(whites: Pkg, painted: Pkg): Promise<Tally> {
  expect(painted.manifest.recolor).toBeNull();
  const materials = whites.manifest.recolor?.materials ?? [];
  expect(painted.manifest.sprites).toHaveLength(whites.manifest.sprites.length);
  const tally: Tally = { sprites: 0, untinted: 0, worst: 0, seen: {} };
  for (const [i, s] of whites.manifest.sprites.entries()) {
    const p = painted.manifest.sprites[i] as ManifestSprite;
    expect(p.colorPath === null).toBe(s.colorPath === null);
    if (s.colorPath === null) continue;
    tally.sprites++;
    expect([p.width, p.height, p.offset]).toEqual([
      s.width,
      s.height,
      s.offset,
    ]);
    // tinting moves no coverage, depth or component
    for (const k of ["depthPath", "identityPath"] as const)
      expect(
        (await painted.bytes(p[k] as string)).equals(
          await whites.bytes(s[k] as string),
        ),
      ).toBe(true);
    const color = (await whites.png(s.colorPath)).data;
    const wanted = (await painted.png(p.colorPath as string)).data;
    const identity = (await whites.png(s.identityPath as string)).data;
    const recolor = s.recolorPath
      ? (await whites.png(s.recolorPath)).data
      : null;
    for (let at = 0; at < s.width * s.height * 4; at += 4) {
      const covered = color[at + 3] !== 0;
      expect(wanted[at + 3] !== 0).toBe(covered);
      if (recolor) expect(recolor[at + 3] !== 0).toBe(covered);
      if (!covered) continue;
      const id = recolor ? id24(recolor, at) : 0;
      const base = [color[at], color[at + 1], color[at + 2]] as number[];
      const material = materials.find((m) => m.id === id)?.materialId;
      expect(material === undefined).toBe(id === 0);
      const shown = material
        ? tinted(base, TINT_OF.get(material) as string)
        : base;
      const off = Math.max(
        ...shown.map((v, j) => Math.abs(v - (wanted[at + j] as number))),
      );
      if (!material) {
        tally.untinted++;
        expect(off).toBe(0);
        continue;
      }
      expect(new Set(base).size).toBe(1);
      tally.worst = Math.max(tally.worst, off);
      // the component under the pixel declares the material that its recolor id names
      const component = whites.manifest.components.find(
        (c) => c.id === id24(identity, at),
      );
      expect(component?.materials.map((m) => m.id)).toContain(material);
      const key = `${component?.instanceId}/${component?.path} ${material.slice(material.lastIndexOf("/") + 1)}`;
      tally.seen[key] = (tally.seen[key] ?? 0) + 1;
    }
  }
  expect(tally.worst).toBeLessThanOrEqual(2);
  return tally;
}

export async function voxelScenario(ctx: GroupContext): Promise<object> {
  const of = (name: string, target: "asset" | "composition" = "asset") =>
    produced(
      ctx,
      `voxel_${name}`,
      ["--source", VOXELS, `--${target}`, name, "--profile-source", PROFILES],
      "tint_review",
    );

  // ordinary voxels alone: no dictionary and no recolor file
  const plain = await of("plain");
  expect(plain.manifest.recolor).toBeNull();
  expect(plain.manifest.sprites.every((s) => s.recolorPath === null)).toBe(
    true,
  );
  expect(plain.files.some((f) => f.includes("recolor"))).toBe(false);
  expect(plain.manifest.sprites.some((s) => s.colorPath !== null)).toBe(true);

  const mixed = await of("mixed");
  const ordinary = await of("ordinary");
  expect(mixed.manifest.recolor?.materials).toEqual([
    { id: 1, materialId: LIBRARY },
    { id: 2, materialId: CLOTH },
    { id: 3, materialId: LOCAL },
  ]);
  expect(ordinary.manifest.recolor).toBeNull();
  for (const [i, s] of mixed.manifest.sprites.entries()) {
    const o = ordinary.manifest.sprites[i] as ManifestSprite;
    for (const k of ["colorPath", "depthPath", "identityPath"] as const)
      if (s[k])
        expect(
          (await ordinary.bytes(o[k] as string)).equals(
            await mixed.bytes(s[k] as string),
          ),
        ).toBe(true);
  }
  const still = await against(mixed, await of("painted"));
  // each material shows on the component that uses it, and nowhere else
  const instance = mixed.manifest.instances[0]?.id;
  expect(Object.keys(still.seen).sort()).toEqual(
    [
      "side assets.ts#cloth",
      "top assets.ts#cloth",
      "top assets.ts#tintable_white",
      "top material.ts#tintable_white",
    ].map((k) => `${instance}/${k}`),
  );

  // several assets in one composition, one of them articulated and moving
  const room = await of("room", "composition");
  expect(room.manifest.recolor).toEqual(mixed.manifest.recolor);
  const moved = await against(room, await of("room_painted", "composition"));
  expect(Object.keys(moved.seen).sort()).toEqual([
    "second/side assets.ts#cloth",
    "second/top assets.ts#cloth",
    "second/top assets.ts#tintable_white",
    "second/top material.ts#tintable_white",
    "third/again assets.ts#cloth",
  ]);
  const roots = room.manifest.instances.map((i) => [
    i.id,
    i.samples[0]?.root.position,
  ]);
  expect(roots).toEqual([
    ["first", [0, 0, 0]],
    ["second", [0, 0.6, 0]],
    ["third", [0, 1.2, 0]],
  ]);
  const gear = room.manifest.layers.find((l) => l.name.endsWith("gear"))?.id;
  const lid = room.manifest.sprites.filter(
    (s) =>
      s.layerId === gear &&
      s.orientationIndex === 0 &&
      s.directionIndex === 0 &&
      s.colorPath !== null,
  );
  expect(lid.length).toBe(room.manifest.frames.length);
  expect(
    new Set(lid.map((s) => `${s.width}x${s.height}`)).size,
  ).toBeGreaterThan(1);

  const TINTS = (mixed.manifest.recolor?.materials ?? []).map(
    (m) => TINT_OF.get(m.materialId) as string,
  );
  await sheet("voxels.png", [
    await tintView("VOXELS BAKED", room, []),
    await tintView("VOXELS TINTED", room, TINTS),
    await tintView("GRAY ONLY", plain, []),
  ]);
  return {
    materials: mixed.manifest.recolor?.materials,
    static: still,
    composed: moved,
  };
}
