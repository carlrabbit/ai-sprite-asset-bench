// biome-ignore-all lint/suspicious/noExplicitAny: page-side code reads loosely typed Blockbench host globals
/**
 * Page-side native inspection helpers for the real-host groups. They read the actual Blockbench
 * scene (matrices, textures, collections, project state) and return plain JSON in physical units
 * (native / 16). They contain no product logic and never create or change geometry.
 */
import type { Page } from "playwright-core";

export interface Pt {
  x: number;
  y: number;
  z: number;
}
export interface FrameJson {
  t: [number, number, number];
  x: [number, number, number];
  y: [number, number, number];
  z: [number, number, number];
}

/** Install `window.__bb` (idempotent). */
export async function installProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const S = 16;
    const w = window as unknown as Record<string, unknown>;
    if (w.__bb) return;
    const T = (globalThis as unknown as { THREE: any }).THREE;
    const g = globalThis as unknown as Record<string, any>;
    const upd = () => g.Canvas.scene.updateMatrixWorld(true);
    const nodes = () =>
      Object.values(g.OutlinerNode.uuids as Record<string, any>);
    const byName = (name: string) => {
      const found = nodes().filter((n) => n.name === name);
      if (found.length !== 1)
        throw new Error(
          `expected exactly one node '${name}', found ${found.length}`,
        );
      return found[0];
    };
    const round = (v: number) => Math.round(v * 1e9) / 1e9;
    const pt = (v: {
      x: number;
      y: number;
      z: number;
    }): [number, number, number] => [
      round(v.x / S),
      round(v.y / S),
      round(v.z / S),
    ];
    const world = (node: any, local: [number, number, number]) => {
      upd();
      return new T.Vector3(...local).applyMatrix4(node.mesh.matrixWorld);
    };
    w.__bb = {
      names: () => nodes().map((n) => n.name as string),
      count: (name: string) => nodes().filter((n) => n.name === name).length,
      uuid: (name: string) => byName(name).uuid as string,
      /** World position (physical units) of a node's origin. */
      pos: (name: string) => pt(world(byName(name), [0, 0, 0])),
      /** World frame: origin and images of the local X, Y, Z axes (unit vectors). */
      frame(name: string): FrameJson {
        const n = byName(name);
        const o = world(n, [0, 0, 0]);
        const ax = (l: [number, number, number]) => {
          const p = world(n, l);
          return [round(p.x - o.x), round(p.y - o.y), round(p.z - o.z)] as [
            number,
            number,
            number,
          ];
        };
        return {
          t: pt(o),
          x: ax([1, 0, 0]),
          y: ax([0, 1, 0]),
          z: ax([0, 0, 1]),
        };
      },
      /** World position of the min/max corner of a cube's unrotated local bounds. */
      corner(name: string, which: "lo" | "hi") {
        const n = byName(name);
        const geo = n.mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const b = geo.boundingBox;
        const c = which === "lo" ? b.min : b.max;
        return pt(world(n, [c.x, c.y, c.z]));
      },
      /** Axis-aligned world bounds of a cube (physical), from all eight transformed corners. */
      bounds(name: string) {
        const n = byName(name);
        const geo = n.mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const b = geo.boundingBox;
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (const x of [b.min.x, b.max.x])
          for (const y of [b.min.y, b.max.y])
            for (const z of [b.min.z, b.max.z]) {
              const p = pt(world(n, [x, y, z]));
              for (let i = 0; i < 3; i++) {
                lo[i] = Math.min(lo[i] as number, p[i] as number);
                hi[i] = Math.max(hi[i] as number, p[i] as number);
              }
            }
        return { lo, hi };
      },
      parentName: (name: string) => {
        const p = byName(name).parent;
        return p === "root" ? "root" : (p.name as string);
      },
      cubes: () => g.Cube.all.map((c: any) => c.name as string),
      kinds: () => {
        const k: Record<string, number> = {};
        for (const n of nodes())
          k[n.type as string] = (k[n.type as string] ?? 0) + 1;
        return k;
      },
      /** Per-face texture name and the actual texture pixel at the face UV centre. */
      faces(name: string) {
        const c = byName(name);
        const out: Record<
          string,
          { texture: string | null; rgb: string | null; uv: number[] }
        > = {};
        for (const [face, f] of Object.entries(
          c.faces as Record<string, any>,
        )) {
          const tex = f.texture
            ? g.Texture.all.find((t: any) => t.uuid === f.texture)
            : null;
          let rgb: string | null = null;
          if (tex) {
            const u = Math.floor(
              ((f.uv[0] + f.uv[2]) / 2 / g.Project.texture_width) * tex.width,
            );
            const v = Math.floor(
              ((f.uv[1] + f.uv[3]) / 2 / g.Project.texture_height) * tex.height,
            );
            const d = tex.canvas.getContext("2d").getImageData(u, v, 1, 1).data;
            rgb =
              `#${[d[0], d[1], d[2]].map((x: number) => x.toString(16).padStart(2, "0")).join("")}${d[3] === 255 ? "" : `@${d[3]}`}`.toUpperCase();
          }
          out[face] = {
            texture: tex ? (tex.name as string) : null,
            rgb,
            uv: f.uv as number[],
          };
        }
        return out;
      },
      textures: () =>
        g.Texture.all.map((t: any) => {
          const d = t.canvas
            .getContext("2d")
            .getImageData(0, 0, t.width, t.height).data;
          let uniform = true;
          for (let i = 4; i < d.length; i += 4)
            if (
              d[i] !== d[0] ||
              d[i + 1] !== d[1] ||
              d[i + 2] !== d[2] ||
              d[i + 3] !== d[3]
            )
              uniform = false;
          return {
            name: t.name as string,
            width: t.width as number,
            height: t.height as number,
            uniform,
            rgb: `#${[d[0], d[1], d[2]].map((x: number) => x.toString(16).padStart(2, "0")).join("")}`.toUpperCase(),
            alpha: d[3] as number,
          };
        }),
      collections: () =>
        g.Collection.all.map((c: any) => ({
          name: c.name as string,
          children: (c.children as string[]).map(
            (u) => g.OutlinerNode.uuids[u]?.name ?? `?${u}`,
          ),
        })),
      /** Native IK links of a controller, resolved to node names, and what the host's own chain resolver makes of them. */
      ik(name: string) {
        const n = byName(name);
        const nm = (u: string) =>
          u ? (g.OutlinerNode.uuids[u]?.name ?? `?${u}`) : null;
        const chain = g.NullObjectAnimator.getIKChain(n);
        return {
          source: nm(n.ik_source),
          target: nm(n.ik_target),
          pole: nm(n.ik_pole),
          parent: n.parent === "root" ? "root" : (n.parent.name as string),
          chain: chain
            ? {
                target: chain.target.name as string,
                bones: chain.bones.map((b: any) => b.name as string),
              }
            : null,
          position: n.position as number[],
        };
      },
      groupRotation: (name: string) => byName(name).rotation as number[],
      project: () => ({
        name: g.Project?.name as string | undefined,
        format: g.Project?.format?.id as string | undefined,
        saved: g.Project?.saved as boolean | undefined,
        savePath: (g.Project?.save_path ?? "") as string,
        open: g.ModelProject.all.length as number,
        animations: g.Animation.all.length as number,
      }),
    };
  });
}

/** Typed call into `window.__bb`. */
export async function bb<T>(
  page: Page,
  fn: string,
  ...args: unknown[]
): Promise<T> {
  return (await page.evaluate(
    ([f, a]) => {
      const api = (
        window as unknown as {
          __bb: Record<string, (...x: unknown[]) => unknown>;
        }
      ).__bb;
      return api[f as string]?.(...(a as unknown[]));
    },
    [fn, args] as const,
  )) as T;
}
