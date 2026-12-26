/**
 * compatibility (M0026 amendment): recolorable materials and authored interaction
 * synchronization, produced inside the real editor and consumed by test-only code.
 */
import { expect } from "bun:test";
import { cameraBasis, project, type Vec3 } from "../../src/preview/camera";
import {
  depthFromBytes,
  type Manifest,
  type ManifestSprite,
} from "../../src/preview/production";
import type { GroupContext } from "../context";
import { type Pkg, produced, sheet } from "./compatibility";
import { view } from "./continuity";
import { voxelScenario } from "./voxel";

const TINTED = "productions/appearance_reference/tinted.ts";
const CUPBOARD = "productions/interaction_reference/cupboard.ts";
const MODULAR = "productions/spatial_reference/modular.ts";
const PROFILES = "productions/spatial_reference/profiles.ts";

// ---- tint contract: linear multiply over the baked sRGB color ----------------------------------

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const encode = (v: number): number =>
  Math.round(
    255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
  );
export const tinted = (rgb: readonly number[], tint: string): number[] =>
  [0, 1, 2].map((i) =>
    encode(
      linear(rgb[i] as number) *
        linear(Number.parseInt(tint.slice(1 + i * 2, 3 + i * 2), 16)),
    ),
  );

interface Pixels {
  readonly color: Uint8Array | Uint8ClampedArray;
  readonly recolor: Uint8Array | Uint8ClampedArray | null;
}
async function pixels(pkg: Pkg, s: ManifestSprite): Promise<Pixels> {
  return {
    color: (await pkg.png(s.colorPath as string)).data,
    recolor: s.recolorPath ? (await pkg.png(s.recolorPath)).data : null,
  };
}
const idAt = (p: Pixels, at: number): number =>
  p.recolor
    ? ((p.recolor[at] as number) << 16) |
      ((p.recolor[at + 1] as number) << 8) |
      (p.recolor[at + 2] as number)
    : 0;
const rgbAt = (p: Pixels, at: number): number[] => [
  p.color[at] as number,
  p.color[at + 1] as number,
  p.color[at + 2] as number,
];

async function recolorScenario(ctx: GroupContext): Promise<object> {
  const of = (composition: string) =>
    produced(
      ctx,
      composition,
      ["--source", TINTED, "--composition", composition],
      "tint_review",
    );
  const detailed = await of("tinted_march");
  const plain = await of("plain_march");
  const painted = await of("painted_march");
  const ordinary = await of("ordinary_march");

  // the library material and the typed one, under their own declaration identities
  const materials = detailed.manifest.recolor?.materials ?? [];
  const FABRIC = `workspace/${TINTED}#fabric`;
  const TRIM = "library/material/tintable_white/material.ts#tintable_white";
  expect(materials).toEqual([
    { id: 1, materialId: TRIM },
    { id: 2, materialId: FABRIC },
  ]);
  const fabric = materials.find((m) => m.materialId === FABRIC)?.id as number;
  expect(plain.manifest.recolor).toEqual(detailed.manifest.recolor);
  // ordinary assets get neither dictionary nor files
  for (const pkg of [painted, ordinary]) {
    expect(pkg.manifest.recolor).toBeNull();
    expect(pkg.manifest.sprites.every((s) => s.recolorPath === null)).toBe(
      true,
    );
    expect(pkg.files.some((f) => f.includes("recolor"))).toBe(false);
  }

  const counts = {
    sprites: 0,
    fabric: 0,
    trim: 0,
    untinted: 0,
    occludedByStrap: 0,
    paintedWorst: 0,
    paintedOverTwo: 0,
  };
  // tints are chosen by material identity, resolved through the package dictionary
  const byMaterial = new Map([
    [FABRIC, "#3366CC"],
    [TRIM, "#CC8833"],
  ]);
  const TINTS = materials.map((m) => byMaterial.get(m.materialId) as string);
  const shades = new Set<string>();
  for (const [i, s] of plain.manifest.sprites.entries()) {
    const d = detailed.manifest.sprites[i] as ManifestSprite;
    const p = painted.manifest.sprites[i] as ManifestSprite;
    const o = ordinary.manifest.sprites[i] as ManifestSprite;
    const layer = s.layerId.split("/")[1];
    expect(s.recolorPath === null).toBe(
      s.colorPath === null || layer !== "clothing",
    );
    if (s.colorPath === null) continue;
    counts.sprites++;
    // declaring recolorability changes no color, depth or identity byte
    for (const k of ["colorPath", "depthPath", "identityPath"] as const)
      expect(
        (await ordinary.bytes(o[k] as string)).equals(
          await plain.bytes(s[k] as string),
        ),
      ).toBe(true);
    // detail moves neither coverage, depth, component nor the recolor winner
    for (const k of ["depthPath", "identityPath", "recolorPath"] as const)
      if (s[k])
        expect(
          (await detailed.bytes(d[k] as string)).equals(
            await plain.bytes(s[k] as string),
          ),
        ).toBe(true);

    const [a, b, c] = [
      await pixels(plain, s),
      await pixels(detailed, d),
      await pixels(painted, p),
    ];
    for (let at = 0; at < s.width * s.height * 4; at += 4) {
      const covered = a.color[at + 3] !== 0;
      if (a.recolor) expect(a.recolor[at + 3] !== 0).toBe(covered);
      if (!covered) continue;
      const id = idAt(a, at);
      expect(id).toBeLessThanOrEqual(2);
      const base = rgbAt(a, at);
      const expected = id === 0 ? base : tinted(base, TINTS[id - 1] as string);
      const wanted = rgbAt(c, at);
      const off = Math.max(
        ...expected.map((v, j) => Math.abs(v - (wanted[j] as number))),
      );
      if (id === 0) {
        counts.untinted++;
        expect(off).toBe(0);
        continue;
      }
      counts[id === fabric ? "fabric" : "trim"]++;
      // a tintable pixel is baked neutral
      expect(new Set(base).size).toBe(1);
      counts.paintedWorst = Math.max(counts.paintedWorst, off);
      if (off > 2) counts.paintedOverTwo++;
      const detail = rgbAt(b, at);
      expect(new Set(detail).size).toBe(1);
      if (id === fabric)
        shades.add(tinted(detail, TINTS[id - 1] as string).join(","));
    }
  }
  expect(counts.fabric).toBeGreaterThan(500);
  expect(counts.trim).toBeGreaterThan(500);
  expect(counts.untinted).toBeGreaterThan(500);
  expect(counts.paintedOverTwo / (counts.fabric + counts.trim)).toBeLessThan(
    0.001,
  );
  // neutral procedural detail survives the tint as shades of it
  expect(shades.size).toBeGreaterThan(5);

  // a nearer ordinary surface wins: the composed pixel is the strap's, which is not tintable
  const gear = plain.manifest.layers.find((l) => l.name === "gear")?.id;
  const cloth = plain.manifest.layers.find((l) => l.name === "clothing")?.id;
  const spriteOf = (m: Manifest, layer: string | undefined) =>
    m.sprites.find(
      (s) =>
        s.layerId === layer &&
        s.frameIndex === 0 &&
        s.orientationIndex === 0 &&
        s.directionIndex === 0,
    ) as ManifestSprite;
  const top = spriteOf(plain.manifest, gear);
  const under = spriteOf(plain.manifest, cloth);
  expect(top.recolorPath).toBeNull();
  const depthOfSprite = async (s: ManifestSprite) =>
    (await plain.png(s.depthPath as string)).data;
  const [dt, du] = [await depthOfSprite(top), await depthOfSprite(under)];
  const u = await pixels(plain, under);
  const t = await pixels(plain, top);
  for (let y = 0; y < top.height; y++)
    for (let x = 0; x < top.width; x++) {
      const at = (y * top.width + x) * 4;
      const ux = x + top.offset[0] - under.offset[0];
      const uy = y + top.offset[1] - under.offset[1];
      if (!t.color[at + 3] || ux < 0 || uy < 0) continue;
      if (ux >= under.width || uy >= under.height) continue;
      const below = (uy * under.width + ux) * 4;
      if (idAt(u, below) === 0) continue;
      const q = (d: typeof dt, i: number) =>
        depthFromBytes(d[i] as number, d[i + 1] as number);
      if (q(dt, at) > q(du, below)) counts.occludedByStrap++;
    }
  expect(counts.occludedByStrap).toBeGreaterThan(20);

  // an asset without any material declaration of this kind, from another reference
  const crate = await produced(
    ctx,
    "crate",
    ["--source", MODULAR, "--asset", "crate", "--profile-source", PROFILES],
    "layered_front",
  );
  expect(crate.manifest.recolor).toBeNull();

  await sheet("tinting.png", [
    await tintView("BAKED", detailed, []),
    await tintView("TINTED", detailed, TINTS),
    await tintView("OTHER TINTS", detailed, ["#2E8B57", "#B02828"]),
  ]);
  return { materials, ...counts, tintedFabricShades: shades.size };
}

/** One composed frame of a package, its tintable pixels multiplied by the given tints. */
export async function tintView(
  label: string,
  pkg: Pkg,
  tints: readonly string[],
): Promise<ReturnType<typeof view>> {
  const out = new Map<string, { q: number; rgb: string }>();
  for (const s of pkg.manifest.sprites) {
    if (s.frameIndex !== 0 || s.orientationIndex !== 0) continue;
    if (s.directionIndex !== 0 || !s.colorPath) continue;
    const p = await pixels(pkg, s);
    const depth = (await pkg.png(s.depthPath as string)).data;
    for (let i = 0; i < s.width * s.height; i++) {
      const at = i * 4;
      if (!p.color[at + 3]) continue;
      const key = `${(i % s.width) + s.offset[0]},${Math.floor(i / s.width) + s.offset[1]}`;
      const q = depthFromBytes(depth[at] as number, depth[at + 1] as number);
      if ((out.get(key)?.q ?? -1) >= q) continue;
      const id = idAt(p, at);
      const tint = tints[id - 1];
      const rgb = rgbAt(p, at);
      out.set(key, { q, rgb: (tint ? tinted(rgb, tint) : rgb).join(",") });
    }
  }
  return view(label, out as never);
}

// ---- interaction: a consumer of separately produced participants ---------------------------------

const sync = (pkg: Pkg) => {
  const found = pkg.manifest.instances[0]?.sync[0];
  if (!found) throw new Error(`${pkg.dir}: no synchronization`);
  return found;
};

/** The frame a participant shows at shared time T: hold before, then hold or repeat. */
function frameFor(pkg: Pkg, shared: number): number {
  const s = sync(pkg);
  let local = Math.max(0, shared - s.startSeconds);
  if (local >= s.durationSeconds)
    local = s.loop ? local % s.durationSeconds : s.durationSeconds;
  let found = 0;
  for (const f of pkg.manifest.frames)
    if (f.timeSeconds <= local + 1e-9) found = f.index;
  return found;
}

const turn = (p: Vec3, yawDegrees: number): Vec3 => {
  const a = (yawDegrees * Math.PI) / 180;
  return [
    p[0] * Math.cos(a) + p[2] * Math.sin(a),
    p[1],
    -p[0] * Math.sin(a) + p[2] * Math.cos(a),
  ];
};
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const distance = (a: Vec3, b: Vec3): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function anchorAt(
  pkg: Pkg,
  instance: string | null,
  frame: number,
  name: string,
): Vec3 {
  const found = instance
    ? pkg.manifest.instances.find((i) => i.id === instance)
    : pkg.manifest.instances[0];
  const anchor = found?.samples
    .find((s) => s.frameIndex === frame && s.orientationIndex === 0)
    ?.anchors.find((a) => a.name === name);
  if (!anchor) throw new Error(`no anchor ${name} at frame ${frame}`);
  return anchor.position;
}
/** A participant's anchor in the shared frame at shared time T. */
function shared(pkg: Pkg, T: number, name: string): Vec3 {
  const s = sync(pkg);
  return add(
    turn(anchorAt(pkg, null, frameFor(pkg, T), name), s.rotationDegrees[1]),
    s.position,
  );
}

interface Placed {
  readonly q: number;
  readonly rgb: string;
}
/**
 * The side view (azimuth 90, elevation 0) of one participant at shared time T, moved to its
 * authored place: whole pixels on this lattice, and a depth offset along the camera.
 */
async function place(
  out: Map<string, Placed>,
  pkg: Pkg,
  T: number,
): Promise<void> {
  const m = pkg.manifest;
  const s = sync(pkg);
  const basis = cameraBasis(90, 0);
  const turned = m.orientations.find(
    (o) => o.rotationDegrees[1] === s.rotationDegrees[1],
  );
  if (!turned) throw new Error("no sampled orientation for this participant");
  const { x: dx, y: dy } = project(
    s.position,
    [0, 0, 0],
    basis,
    m.profile.pixelsPerUnit,
  );
  expect(Math.abs(dx - Math.round(dx))).toBeLessThan(1e-9);
  expect(Math.abs(dy - Math.round(dy))).toBeLessThan(1e-9);
  const toCamera =
    s.position[0] * basis.C[0] +
    s.position[1] * basis.C[1] +
    s.position[2] * basis.C[2];
  const dq = Math.round(
    (toCamera / (m.profile.depthMax - m.profile.depthMin)) * 65535,
  );
  const frame = frameFor(pkg, T);
  for (const sprite of m.sprites) {
    if (sprite.frameIndex !== frame || !sprite.colorPath) continue;
    if (sprite.orientationIndex !== turned.index) continue;
    const color = (await pkg.png(sprite.colorPath)).data;
    const depth = (await pkg.png(sprite.depthPath as string)).data;
    for (let i = 0; i < sprite.width * sprite.height; i++) {
      const at = i * 4;
      if (!color[at + 3]) continue;
      const key = `${(i % sprite.width) + sprite.offset[0] + Math.round(dx)},${Math.floor(i / sprite.width) + sprite.offset[1] + Math.round(dy)}`;
      const q =
        depthFromBytes(depth[at] as number, depth[at + 1] as number) + dq;
      if ((out.get(key)?.q ?? -1e9) >= q) continue;
      out.set(key, {
        q,
        rgb: `${color[at]},${color[at + 1]},${color[at + 2]}`,
      });
    }
  }
}

/** The coordinated composition's own sprites at its frame, composed by stored depth. */
async function reference(
  pkg: Pkg,
  frame: number,
): Promise<Map<string, Placed>> {
  const out = new Map<string, Placed>();
  for (const s of pkg.manifest.sprites) {
    if (s.frameIndex !== frame || !s.colorPath) continue;
    if (s.orientationIndex !== 0) continue;
    const color = (await pkg.png(s.colorPath)).data;
    const depth = (await pkg.png(s.depthPath as string)).data;
    for (let i = 0; i < s.width * s.height; i++) {
      const at = i * 4;
      if (!color[at + 3]) continue;
      const key = `${(i % s.width) + s.offset[0]},${Math.floor(i / s.width) + s.offset[1]}`;
      const q = depthFromBytes(depth[at] as number, depth[at + 1] as number);
      if ((out.get(key)?.q ?? -1e9) >= q) continue;
      out.set(key, {
        q,
        rgb: `${color[at]},${color[at + 1]},${color[at + 2]}`,
      });
    }
  }
  return out;
}

async function interactionScenario(ctx: GroupContext): Promise<object> {
  const of = (name: string, select: readonly string[], profile: string) =>
    produced(ctx, name, ["--source", CUPBOARD, ...select], profile);
  const clip = (asset: string, animation: string) => [
    "--asset",
    asset,
    "--animation",
    animation,
  ];
  const actor = await of("actor", clip("worker", "pull"), "actor_side");
  const object = await of(
    "object",
    clip("cabinet", "cabinet_door"),
    "object_side",
  );
  const locker = await of(
    "locker",
    clip("locker", "locker_door"),
    "object_side",
  );
  const rattle = await of(
    "rattle",
    clip("locker", "locker_rattle"),
    "object_side",
  );
  const wave = await of("wave", clip("worker", "wave"), "object_side");
  const together = await of(
    "coordinated",
    ["--composition", "cupboard_interaction_oriented"],
    "actor_side",
  );

  expect(
    [actor, object, locker, rattle, wave].map((p) => [
      sync(p).setId,
      sync(p).role,
      sync(p).startSeconds,
      sync(p).loop,
    ]),
  ).toEqual([
    ["cupboard.pull.v1", "actor", 0, false],
    ["cupboard.pull.v1", "object", 0.75, false],
    ["cupboard.pull.v1", "object", 0.6, false],
    ["cupboard.pull.v1", "background", 0.3, true],
    ["greeting.wave.v1", "actor", 0, true],
  ]);
  const rigs = [actor, object, locker].map(
    (p) => p.manifest.instances[0]?.rigId,
  );
  expect(new Set(rigs).size).toBe(3);
  expect(actor.manifest.profile.fps).not.toBe(object.manifest.profile.fps);
  // a loop repeats, and its sampled frames stay inside one period
  expect(rattle.manifest.loop).toBe(true);
  expect(frameFor(rattle, 0.1)).toBe(0);
  expect(frameFor(rattle, 1.55)).toBe(frameFor(rattle, 0.55));
  // before its start a participant holds its first sample, after its end a clip holds its last
  expect(frameFor(object, 0.2)).toBe(0);
  expect(frameFor(object, 2.4)).toBe(object.manifest.frames.length - 1);

  // ---- anchors against the coordinated reference, on the reference's own frame times
  const worst = { actorGrip: 0, objectHandle: 0, handOnHandle: 0 };
  for (const f of together.manifest.frames) {
    const T = f.timeSeconds;
    worst.actorGrip = Math.max(
      worst.actorGrip,
      distance(
        shared(actor, T, "left_grip"),
        anchorAt(together, "actor", f.index, "left_grip"),
      ),
    );
    // only where the object's own schedule samples the same instant
    const local = Math.min(Math.max(T - 0.75, 0), sync(object).durationSeconds);
    if (Math.abs(local * 10 - Math.round(local * 10)) > 1e-9) continue;
    worst.objectHandle = Math.max(
      worst.objectHandle,
      distance(
        shared(object, T, "handle"),
        anchorAt(together, "cabinet", f.index, "handle"),
      ),
    );
    if (T >= 0.75 && T <= 1.55)
      worst.handOnHandle = Math.max(
        worst.handOnHandle,
        Math.abs(
          distance(shared(actor, T, "left_grip"), shared(object, T, "handle")) -
            0.04,
        ),
      );
  }
  expect(worst.objectHandle).toBeLessThan(1e-6);
  expect(worst.actorGrip).toBeLessThan(0.03);
  expect(worst.handOnHandle).toBeLessThan(0.02);

  // ---- pixels of the two separate packages against the coordinated render
  const compared: Record<string, { pixels: number; different: number }> = {};
  const shots = [];
  for (const index of [0, 12, 20, together.manifest.frames.length - 1]) {
    const T = together.manifest.frames[index]?.timeSeconds as number;
    const separate = new Map<string, Placed>();
    await place(separate, actor, T);
    await place(separate, object, T);
    const whole = await reference(together, index);
    let different = 0;
    for (const key of new Set([...whole.keys(), ...separate.keys()]))
      if (whole.get(key)?.rgb !== separate.get(key)?.rgb) different++;
    compared[`t=${T}`] = { pixels: whole.size, different };
    shots.push(await view(`TOGETHER ${T}`, whole as never));
    shots.push(await view(`SEPARATE ${T}`, separate as never));
  }
  // at rest, before the hand moves, the separate outputs are the coordinated picture
  const atRest = compared["t=0"];
  expect((atRest?.different ?? 1) / (atRest?.pixels ?? 1)).toBeLessThan(0.002);
  for (const c of Object.values(compared))
    expect(c.different / c.pixels).toBeLessThan(0.1);
  await sheet("interaction.png", shots);
  return {
    participants: [actor, object, locker, rattle, wave].map((p) => sync(p)),
    worstAnchorMeters: worst,
    composedAgainstCoordinated: compared,
  };
}

export async function amendment(
  ctx: GroupContext,
  evidence: Record<string, unknown>,
  record: () => Promise<void>,
): Promise<void> {
  await ctx.scenario(
    "compatibility",
    "recolorable materials: identity raster, tint oracle and unchanged ordinary output",
    async () => {
      evidence.recolor = await recolorScenario(ctx);
      await record();
    },
  );
  await ctx.scenario(
    "compatibility",
    "source-selected voxel assets: ordinary and recolorable production",
    async () => {
      evidence.voxels = await voxelScenario(ctx);
      await record();
    },
  );
  await ctx.scenario(
    "compatibility",
    "synchronized participants produced separately match the coordinated reference",
    async () => {
      evidence.interaction = await interactionScenario(ctx);
      await record();
    },
  );
}
