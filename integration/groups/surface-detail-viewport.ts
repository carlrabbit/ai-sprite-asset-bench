// biome-ignore-all lint/suspicious/noExplicitAny: page-side code reads loosely typed Blockbench host globals
/**
 * M0007 A1 DISPOSABLE SPIKE group `surface-detail-viewport`: maps candidate B's generated cell
 * texture (flattened opaque against the concrete base) onto the four native front wall faces of
 * the real combined fixture, captures the ACTUAL native Blockbench viewport (owned disposable
 * editor page only), saves a self-contained .bbmodel with the native codec, reopens it and
 * captures the detailed views from the reopened project. The offscreen seam stays OFF throughout.
 * Evidence goes to experiments/surface-detail-spike/native-viewport/.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodePng, fromBase64 } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { ROOT } from "../host";
import { WALL } from "./surface-detail-spike";

const TARGET_NAME = "m0007_native_detail";
const BASE = [0xb0, 0xa0, 0x90];

export async function surfaceDetailViewport(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  const evidence = join(
    ROOT,
    "experiments",
    "surface-detail-spike",
    "native-viewport",
  );
  await mkdir(evidence, { recursive: true });
  const R: Record<string, any> = { steps: [] };
  const step = (name: string, extra?: unknown) =>
    R.steps.push({ name, ms: Math.round(performance.now() - t0), extra });
  const t0 = performance.now();
  const shots: Record<string, string> = {};

  await ctx.scenario(
    "surface-detail-viewport",
    "A1 native viewport",
    async () => {
      // ---- page helpers ----------------------------------------------------------------------------
      await page.evaluate(() => {
        const g = globalThis as any;
        const T = g.THREE;
        const raf = () =>
          Promise.race([
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
            new Promise((r) => setTimeout(r, 600)),
          ]);
        const cubeSnap = () =>
          g.Cube.all.map((c: any) => ({
            name: c.name,
            from: [...c.from],
            to: [...c.to],
            origin: [...c.origin],
            rotation: [...c.rotation],
            faces: Object.fromEntries(
              Object.entries(c.faces).map(([k, f]: any) => [
                k,
                {
                  texture: f.texture
                    ? (g.Texture.all.find((t: any) => t.uuid === f.texture)
                        ?.name ?? f.texture)
                    : null,
                  uv: [...f.uv],
                  rotation: f.rotation ?? 0,
                },
              ]),
            ),
          }));
        (globalThis as any).__vp = {
          raf,
          cubeSnap,
          projectInfo: () => ({
            name: g.Project.name,
            format: g.Project.format?.id,
            uv: [g.Project.texture_width, g.Project.texture_height],
            textures: g.Texture.all.map((t: any) => ({
              name: t.name,
              size: [t.width, t.height],
            })),
            cubes: g.Cube.all.length,
            viewMode:
              g.Project.view_mode ?? g.settings?.view_mode?.value ?? null,
          }),
          /** Orthographic native Preview camera around the model center; fit by projected extents. */
          async frame(view: string, zoomIn?: number) {
            const pv = g.Preview.selected;
            g.unselectAll?.();
            try {
              g.BarItems.view_mode?.set?.("textured");
            } catch {}
            const target = [32, 24, 8];
            const a = Math.PI / 4;
            const e = Math.PI / 6;
            const dir: Record<string, number[]> = {
              front: [0, 0, 1],
              back: [0, 0, -1],
              oblique: [
                Math.sin(a) * Math.cos(e),
                Math.sin(e),
                Math.cos(a) * Math.cos(e),
              ],
            };
            const d = dir[view] as number[];
            pv.setProjectionMode?.(true);
            const cam = pv.camera;
            cam.up.set(0, 1, 0);
            cam.position.set(
              target[0]! + d[0]! * 300,
              target[1]! + d[1]! * 300,
              target[2]! + d[2]! * 300,
            );
            pv.controls.target.set(target[0], target[1], target[2]);
            cam.lookAt(target[0], target[1], target[2]);
            cam.zoom = zoomIn ?? 1;
            cam.updateProjectionMatrix();
            cam.updateMatrixWorld(true);
            const corners: any[] = [];
            for (const x of [0, 64])
              for (const y of [0, 48])
                for (const z of [0, 22.4]) corners.push(new T.Vector3(x, y, z));
            const ext = () => {
              cam.updateMatrixWorld(true);
              return Math.max(
                ...corners.map((c) => {
                  const p = c.clone().project(cam);
                  return Math.max(Math.abs(p.x), Math.abs(p.y));
                }),
              );
            };
            if (zoomIn === undefined) {
              for (let i = 0; i < 3; i++) {
                cam.zoom *= 0.78 / ext();
                cam.updateProjectionMatrix();
              }
            }
            pv.controls.update?.();
            pv.render?.();
            await raf();
            const rect = pv.canvas.getBoundingClientRect();
            return {
              view,
              ortho: !!cam.isOrthographicCamera,
              position: cam.position
                .toArray()
                .map((v: number) => Math.round(v * 1000) / 1000),
              target,
              zoom: cam.zoom,
              maxNdc: Math.round(ext() * 1000) / 1000,
              rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
              dpr: window.devicePixelRatio,
            };
          },
        };
      });

      const shot = async (name: string, rect: any) => {
        const buf = await page.screenshot({
          clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h },
        });
        const p = join(ctx.artifactDir, `${name}.png`);
        await writeFile(p, buf);
        shots[name] = p;
        const d = decodePng(new Uint8Array(buf));
        const seen = new Set<number>();
        let nonBg = 0;
        for (let i = 0; i < d.data.length; i += 4) {
          seen.add((d.data[i]! << 16) | (d.data[i + 1]! << 8) | d.data[i + 2]!);
          if (
            d.data[i]! > 120 &&
            d.data[i]! < 230 &&
            d.data[i + 1]! > 90 &&
            d.data[i + 1]! < 210
          )
            nonBg++;
        }
        return {
          size: [d.width, d.height],
          distinctColors: seen.size,
          warmPixels: nonBg,
        };
      };

      R.environment = await page.evaluate(() => {
        const g = globalThis as any;
        return {
          blockbench: g.Blockbench.version,
          three: g.THREE.REVISION,
          window: [innerWidth, innerHeight],
          previewApi: {
            selected: !!g.Preview?.selected,
            setProjectionMode: typeof g.Preview?.selected?.setProjectionMode,
            loadAnglePreset: typeof g.Preview?.selected?.loadAnglePreset,
            canvas: !!g.Preview?.selected?.canvas,
            viewMode: typeof g.BarItems?.view_mode?.set,
          },
        };
      });

      // ---- realize a fresh combined asset ---------------------------------------------------------
      const real = await realizeOk(page, {
        snapshot: { "wall.voxel": WALL },
        entries: ["wall.voxel"],
        target: { kind: "asset", id: "wall.voxel#combined" },
        key: "m0007-viewport",
      });
      const key = real.summary.key;
      const uuid = real.summary.projectUuid;
      const seamState = await page.evaluate(
        () => (globalThis as any).__surfaceDetailSpike?.mode,
      );
      R.seamModeDuringExperiment = seamState;
      const sel = await page.evaluate((u) => {
        const g = globalThis as any;
        const p = g.ModelProject.all.find((x: any) => x.uuid === u);
        p.select();
        return !!g.Project && g.Project.uuid === u;
      }, uuid);
      if (!sel) throw new Error("owned project not selected");
      R.before = await page.evaluate(() => ({
        project: (globalThis as any).__vp.projectInfo(),
        cubes: (globalThis as any).__vp.cubeSnap(),
      }));
      step("realized", { cubes: R.before.cubes.length });

      // ---- baseline viewport ----------------------------------------------------------------------
      const baseCam = await page.evaluate(() =>
        (globalThis as any).__vp.frame("front"),
      );
      R.baselineCamera = baseCam;
      R.baselineShot = await shot("baseline-front", baseCam.rect);
      step("baseline screenshot");

      // ---- generate and assign the opaque texture ------------------------------------------------
      const bytes: number[] = await page.evaluate(() =>
        Array.from(
          (globalThis as any).__surfaceDetailSpike.cellTextureBytes(
            "AB",
          ) as Uint8Array,
        ),
      );
      const assign = await page.evaluate(
        async ([flat, base]) => {
          const g = globalThis as any;
          const cv = document.createElement("canvas");
          cv.width = 400;
          cv.height = 300;
          const img = new ImageData(400, 300);
          for (let v = 0; v < 300; v++)
            for (let u = 0; u < 400; u++) {
              const s = (v * 400 + u) * 4;
              const o = ((299 - v) * 400 + u) * 4;
              const mod = (flat as number[])[s + 3] === 255;
              for (let c = 0; c < 3; c++)
                img.data[o + c] = mod
                  ? (flat as number[])[s + c]!
                  : (base as number[])[c]!;
              img.data[o + 3] = 255;
            }
          cv.getContext("2d")!.putImageData(img, 0, 0);
          const before = g.Texture.all.length;
          const tex: any = new g.Texture({
            name: "m0007_native_detail",
          }).fromDataURL(cv.toDataURL("image/png"));
          const t0 = performance.now();
          while (
            !(tex.width > 0 && tex.img?.complete) &&
            performance.now() - t0 < 4000
          )
            await new Promise((r) => setTimeout(r, 5));
          tex.add(false);
          const pw = g.Project.texture_width;
          const ph = g.Project.texture_height;
          const walls = g.Cube.all.filter((c: any) =>
            /left_wall|right_wall/.test(c.name),
          );
          const out: any[] = [];
          const faceGeom = (c: any, _key: string) => {
            // Real mesh data: find the quad (4 consecutive vertices) lying in the plane z = to.z.
            const pos = c.mesh.geometry.attributes.position;
            const uv = c.mesh.geometry.attributes.uv;
            for (let q = 0; q < pos.count / 4; q++) {
              const vs: any[] = [];
              for (let k = 0; k < 4; k++)
                vs.push({
                  p: [
                    pos.getX(q * 4 + k),
                    pos.getY(q * 4 + k),
                    pos.getZ(q * 4 + k),
                  ],
                  uv: [uv.getX(q * 4 + k), uv.getY(q * 4 + k)],
                });
              if (
                vs.every((v) => Math.abs(v.p[2] - c.to[2]) < 1e-6) &&
                c.to[2] !== c.from[2]
              )
                return { quad: q, vs };
            }
            return { quad: -1, vs: [] as any[] };
          };
          const orient = (vs: any[]) => {
            // sign of dU/dX and dV/dY from the quad's vertices (mesh uv: v up in texture space)
            const xs = vs.map((v) => v.p[0]);
            const ys = vs.map((v) => v.p[1]);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const at = (x: number, y: number) =>
              vs.find(
                (v) =>
                  Math.abs(v.p[0] - x) < 1e-6 && Math.abs(v.p[1] - y) < 1e-6,
              );
            return {
              uIncreasesWithX: at(maxX, minY).uv[0] > at(minX, minY).uv[0],
              // three uv v points up the image: +Y must map to larger mesh v for V-down texture rows
              meshVIncreasesWithY: at(minX, maxY).uv[1] > at(minX, minY).uv[1],
            };
          };
          for (const c of walls) {
            const [x0, y0, z0] = c.from;
            const [x1, y1, z1] = c.to;
            const m = (v: number) => v / 16;
            const rect = [
              (m(x0) / 4) * pw,
              ((3 - m(y1)) / 3) * ph,
              (m(x1) / 4) * pw,
              ((3 - m(y0)) / 3) * ph,
            ];
            const face = c.faces.south;
            const info: any = {
              name: c.name,
              from: [x0, y0, z0],
              to: [x1, y1, z1],
              frontIsZ16: z1 === 16,
              rect,
              previous: { texture: face.texture, uv: [...face.uv] },
            };
            face.texture = tex.uuid;
            face.uv = [...rect];
            out.push({ c, info });
          }
          g.Canvas.updateAll();
          g.Canvas.scene.updateMatrixWorld(true);
          for (const { c, info } of out) {
            const { quad, vs } = faceGeom(c, "south");
            info.meshQuadIndex = quad;
            info.southVertices = vs.map((v: any) => ({
              p: v.p.map((n: number) => Math.round(n * 1000) / 1000),
              uv: v.uv.map((n: number) => Math.round(n * 10000) / 10000),
            }));
            info.southPlaneZ = [
              ...new Set(vs.map((v: any) => Math.round(v.p[2] * 1000) / 1000)),
            ];
            info.orientation = orient(vs);
          }
          const flipX = out.some(
            ({ info }) => info.orientation.uIncreasesWithX !== true,
          );
          const flipY = out.some(
            ({ info }) => info.orientation.meshVIncreasesWithY !== true,
          );
          return {
            texture: {
              uuid: tex.uuid,
              size: [tex.width, tex.height],
              added: g.Texture.all.length - before,
            },
            projectUv: [pw, ph],
            faces: out.map((o: any) => o.info),
            needsFlipX: flipX,
            needsFlipY: flipY,
          };
        },
        [bytes, BASE] as const,
      );
      R.assign = assign;
      step("assigned", { flipX: assign.needsFlipX, flipY: assign.needsFlipY });

      // Orientation correction only if the real mesh mapping differs from the assumed convention.
      if (assign.needsFlipX || assign.needsFlipY) {
        R.orientationCorrection = await page.evaluate(
          ([fx, fy]) => {
            const g = globalThis as any;
            const out: any[] = [];
            for (const c of g.Cube.all.filter((c: any) =>
              /left_wall|right_wall/.test(c.name),
            )) {
              const f = c.faces.south;
              let [a, b, cc, d] = f.uv as number[];
              if (fx) [a, cc] = [cc!, a!];
              if (fy) [b, d] = [d!, b!];
              f.uv = [a, b, cc, d];
              out.push({ name: c.name, uv: [...f.uv] });
            }
            g.Canvas.updateAll();
            return out;
          },
          [assign.needsFlipX, assign.needsFlipY] as const,
        );
      }
      R.after = await page.evaluate(() => ({
        project: (globalThis as any).__vp.projectInfo(),
        cubes: (globalThis as any).__vp.cubeSnap(),
      }));
      R.sampleColors = await page.evaluate(() => {
        const g = globalThis as any;
        const tex = g.Texture.all.find(
          (t: any) => t.name === "m0007_native_detail",
        );
        const ctx2 = tex.canvas.getContext("2d");
        const px = (u: number, v: number) => {
          const d = ctx2.getImageData(u, 299 - v, 1, 1).data;
          return [...d]
            .map((n: number) => n.toString(16).padStart(2, "0"))
            .join("");
        };
        return Object.fromEntries(
          (
            [
              [10, 10],
              [60, 100],
              [60, 150],
              [150, 150],
              [199, 257],
              [200, 258],
              [200, 257],
            ] as number[][]
          ).map(([u, v]) => [`${u},${v}`, px(u!, v!)]),
        );
      });
      step("sampled texture");

      // ---- native save / reopen -----------------------------------------------------------------
      const path = join(ctx.artifactDir, "detailed-wall.bbmodel");
      const saved = await op<any>(page, "save", { key, path });
      R.save = saved;
      if (saved.ok) {
        const json = JSON.parse(await readFile(path, "utf8"));
        const tex = json.textures.map((t: any) => {
          const png = decodePng(
            fromBase64(
              String(t.source).replace(/^data:image\/png;base64,/, ""),
            ),
          );
          return {
            name: t.name,
            dataUrl: String(t.source).startsWith("data:image/png;base64,"),
            path: t.path,
            size: [png.width, png.height],
            firstPixel: [...png.data.slice(0, 4)],
          };
        });
        const detailIdx = json.textures.findIndex(
          (t: any) => t.name === TARGET_NAME,
        );
        R.file = {
          bytes: saved.bytes,
          modelFormat: json.meta.model_format,
          elements: json.elements.map((e: any) => ({
            name: e.name,
            type: e.type,
            from: e.from,
            to: e.to,
            southFace: e.faces?.south && {
              uv: e.faces.south.uv,
              texture: e.faces.south.texture,
            },
          })),
          textures: tex,
          detailTextureIndex: detailIdx,
          externalPaths: json.textures.filter(
            (t: any) => t.path && t.path !== "",
          ).length,
        };
        await copyFile(path, join(evidence, "detailed-wall.bbmodel"));
        step("saved", { bytes: saved.bytes });
      } else step("save failed", saved.failure);

      // Pre-save labelled screenshot only if the save failed (AC-07 would then stay outstanding).
      if (!saved.ok) {
        const c = await page.evaluate(() =>
          (globalThis as any).__vp.frame("front", undefined),
        );
        R.preSaveShot = await shot("pre-save-front", c.rect);
      } else {
        const rel = await op<any>(page, "release", key);
        R.release = rel.ok;
        const reopened = await op<any>(page, "open", path);
        R.reopen = reopened;
        if (reopened.ok) {
          R.reopened = await page.evaluate(() => {
            const g = globalThis as any;
            const tex = g.Texture.all.find(
              (t: any) => t.name === "m0007_native_detail",
            );
            let samples: any = null;
            if (tex) {
              const ctx2 = tex.canvas.getContext("2d");
              const px = (u: number, v: number) =>
                [...ctx2.getImageData(u, 299 - v, 1, 1).data]
                  .map((n: number) => n.toString(16).padStart(2, "0"))
                  .join("");
              samples = Object.fromEntries(
                (
                  [
                    [10, 10],
                    [60, 100],
                    [60, 150],
                    [150, 150],
                    [199, 257],
                    [200, 258],
                    [200, 257],
                  ] as number[][]
                ).map(([u, v]) => [`${u},${v}`, px(u!, v!)]),
              );
            }
            return {
              project: (globalThis as any).__vp.projectInfo(),
              cubes: (globalThis as any).__vp.cubeSnap(),
              textureSize: tex ? [tex.width, tex.height] : null,
              samples,
            };
          });
          step("reopened");
          // Detailed screenshots from the reopened native project (front reuses the baseline zoom).
          const front = await page.evaluate(
            (z) => (globalThis as any).__vp.frame("front", z),
            baseCam.zoom,
          );
          R.detailedCameras = { front };
          R.detailedShots = { front: await shot("detailed-front", front.rect) };
          const back = await page.evaluate(() =>
            (globalThis as any).__vp.frame("back"),
          );
          const obl = await page.evaluate(() =>
            (globalThis as any).__vp.frame("oblique"),
          );
          R.detailedCameras.back = back;
          R.detailedCameras.oblique = obl;
          // frame() above for oblique left the camera there; re-capture back first for correct order
          const back2 = await page.evaluate(() =>
            (globalThis as any).__vp.frame("back"),
          );
          R.detailedShots.back = await shot("detailed-back", back2.rect);
          const obl2 = await page.evaluate(() =>
            (globalThis as any).__vp.frame("oblique"),
          );
          R.detailedShots.oblique = await shot("detailed-oblique", obl2.rect);
          step("detailed screenshots");
        }
      }
    },
  );

  R.totalMs = Math.round(performance.now() - t0);
  await writeFile(
    join(evidence, "viewport-results.json"),
    `${JSON.stringify(R, null, 1)}\n`,
  );
  for (const [name, p] of Object.entries(shots))
    await copyFile(p, join(evidence, `${name}.png`));
}
