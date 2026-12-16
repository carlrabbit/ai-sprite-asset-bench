// M0012 Step 1 research probe, page side (runs inside the owned disposable Blockbench). A small
// consumer of localized effect grids that reads the NATIVE cube geometry and evaluated world
// matrices (no scene evaluator of its own): offscreen render (candidate A), an owned overlay view
// following the native camera (candidate C) and a native-material override (candidate C2).
// Test-only; the product plugin is not modified.
// biome-ignore-all lint/suspicious/noExplicitAny: loosely typed Blockbench/THREE host globals

import type { Page } from "playwright-core";

export async function installM12(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = globalThis as any;
    if (g.__m12) return;
    const T = g.THREE;
    const S = 16;
    const b64 = (u: Uint8Array): string => {
      let s = "";
      for (let i = 0; i < u.length; i += 0x8000)
        s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const parse = (name: string) => {
      const m = /^([^/]+)\/(.+):([A-Za-z0-9_]+)#(\d+)$/.exec(name);
      return m
        ? { instance: m[1], partition: m[2], part: m[3], box: Number(m[4]) }
        : null;
    };
    const corners = (cube: any) => {
      const pos = cube.mesh.geometry.attributes.position;
      const min = [1e9, 1e9, 1e9];
      const max = [-1e9, -1e9, -1e9];
      for (let v = 0; v < pos.count; v++) {
        const p = [pos.getX(v), pos.getY(v), pos.getZ(v)];
        for (let a = 0; a < 3; a++) {
          min[a] = Math.min(min[a] as number, p[a] as number);
          max[a] = Math.max(max[a] as number, p[a] as number);
        }
      }
      return { pos, min, max };
    };
    const bitsOf = (c: ReturnType<typeof corners>, v: number): string =>
      [c.pos.getX(v), c.pos.getY(v), c.pos.getZ(v)]
        .map((p, a) =>
          Math.abs(p - (c.max[a] as number)) <
          Math.abs(p - (c.min[a] as number))
            ? 1
            : 0,
        )
        .join("");

    const VERT = `
attribute vec3 rest;
varying vec3 vWorld;
varying vec3 vRest;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vRest = rest;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
    const frag = (layers: number, lights: number) => `
precision highp float;
varying vec3 vWorld;
varying vec3 vRest;
uniform vec3 baseSrgb;
uniform float flatColor;
uniform float ambient;
${lights ? `uniform vec4 lights[${lights}];` : ""}
uniform vec3 toCamera;
${
  layers
    ? `uniform sampler2D atlas;
uniform vec2 atlasSize;
uniform vec3 lo[${layers}];
uniform vec3 lu[${layers}];
uniform vec3 lv[${layers}];
uniform vec4 ls[${layers}];
uniform vec2 la[${layers}];`
    : ""
}
vec3 toLinear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 toSrgb(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
void main() {
  vec3 c = floor(baseSrgb * 255.0 + 0.5);
${
  layers
    ? `  for (int i = 0; i < ${layers}; i++) {
    vec3 d = vRest - lo[i];
    float ru = dot(lu[i], d);
    float rv = dot(lv[i], d);
    if (ru < 0.0 || rv < 0.0 || ru >= ls[i].x || rv >= ls[i].y) continue;
    vec2 cell = floor(vec2(ru, rv) / ls[i].z);
    vec4 t = floor(texture2D(atlas, (la[i] + cell + 0.5) / atlasSize) * 255.0 + 0.5);
    if (t.a > 191.0) c = t.rgb;
    else if (t.a > 95.0) c = min(c + t.r, vec3(255.0));
    else if (t.a > 31.0) c = max(c - t.r, vec3(0.0));
  }`
    : ""
}
  vec3 base = c / 255.0;
  vec3 col = base;
  if (flatColor < 0.5) {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, toCamera) < 0.0) n = -n;
    float f = ambient;
${lights ? `    for (int i = 0; i < ${lights}; i++) f += lights[i].w * max(0.0, dot(n, lights[i].xyz));` : ""}
    col = toSrgb(clamp(toLinear(base) * f, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

    /** Shelf-pack all layer grids into one RGBA8 atlas. */
    const atlasOf = (layers: any[], maxWidth: number) => {
      let x = 0;
      let y = 0;
      let shelf = 0;
      let width = 1;
      const at = layers.map((l) => {
        if (x + l.width > maxWidth) {
          y += shelf;
          x = 0;
          shelf = 0;
        }
        const pos = [x, y];
        x += l.width;
        shelf = Math.max(shelf, l.height);
        width = Math.max(width, x);
        return pos;
      });
      const height = Math.max(1, y + shelf);
      const data = new Uint8Array(width * height * 4);
      layers.forEach((l, i) => {
        const bytes = Uint8Array.from(atob(l.data), (ch) => ch.charCodeAt(0));
        const [ax, ay] = at[i] as [number, number];
        for (let j = 0; j < l.height; j++)
          data.set(
            bytes.subarray(j * l.width * 4, (j + 1) * l.width * 4),
            ((ay + j) * width + ax) * 4,
          );
      });
      const tex = new T.DataTexture(
        data,
        width,
        height,
        T.RGBAFormat,
        T.UnsignedByteType,
      );
      tex.minFilter = T.NearestFilter;
      tex.magFilter = T.NearestFilter;
      tex.generateMipmaps = false;
      tex.flipY = false;
      tex.needsUpdate = true;
      return { tex, at, width, height };
    };

    /**
     * Private meshes over the native cubes of the selected project. Geometry positions/index/groups
     * are the native ones; `rest` carries asset-frame rest cm per face vertex.
     */
    const build = (job: any) => {
      const owned: { dispose(): void }[] = [];
      const atlas = atlasOf(job.layers, 4096);
      owned.push(atlas.tex);
      const toCamera = new T.Vector3(...job.toCamera);
      const lights = job.lights.map((l: any) => new T.Vector4(...l));
      const material = (color: number[], ids: number[]) => {
        const uniforms: Record<string, any> = {
          baseSrgb: {
            value: new T.Vector3(...color.map((c) => c / 255)),
          },
          flatColor: { value: job.unlit ? 1 : 0 },
          ambient: { value: job.ambient },
          toCamera: { value: toCamera },
        };
        if (lights.length) uniforms.lights = { value: lights };
        if (ids.length) {
          const ls = ids.map((i) => job.layers[i]);
          uniforms.atlas = { value: atlas.tex };
          uniforms.atlasSize = {
            value: new T.Vector2(atlas.width, atlas.height),
          };
          uniforms.lo = { value: ls.map((l) => new T.Vector3(...l.origin)) };
          uniforms.lu = { value: ls.map((l) => new T.Vector3(...l.u)) };
          uniforms.lv = { value: ls.map((l) => new T.Vector3(...l.v)) };
          uniforms.ls = {
            value: ls.map(
              (l) => new T.Vector4(l.sizeU, l.sizeV, l.step, l.width),
            ),
          };
          uniforms.la = {
            value: ids.map(
              (i) => new T.Vector2(...(atlas.at[i] as number[])),
            ),
          };
        }
        const m = new T.ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: frag(ids.length, lights.length),
          uniforms,
          side: T.DoubleSide,
          blending: T.NoBlending,
        });
        owned.push(m);
        return m;
      };
      const items: { cube: any; geometry: any; materials: any[] }[] = [];
      for (const cube of g.Cube.all) {
        const id = parse(cube.name);
        if (!id) continue;
        const key = `${id.instance}|${id.part}|${id.box}`;
        const color = job.base[key];
        if (!color) throw new Error(`no base color for ${cube.name}`);
        const native = cube.mesh.geometry;
        const geometry = new T.BufferGeometry();
        geometry.setAttribute("position", native.attributes.position);
        geometry.setIndex(native.index);
        // The host merges all faces into ONE draw group when they share a texture, so per-face
        // materials need groups of their own (six quads, two triangles each, verified here).
        const index = native.index;
        for (let f = 0; f < 6; f++)
          for (let k = f * 6; k < f * 6 + 6; k++)
            if (Math.floor(index.getX(k) / 4) !== f)
              throw new Error(`unexpected index layout on ${cube.name}`);
        for (let f = 0; f < 6; f++) geometry.addGroup(f * 6, 6, f);
        const rest = new Float32Array(72);
        const plain = material(color, []);
        const materials = [plain, plain, plain, plain, plain, plain];
        const c = corners(cube);
        const faceNames = ["east", "west", "up", "down", "south", "north"];
        for (const b of job.bindings.filter(
          (b: any) =>
            b.instance === id.instance &&
            b.part === id.part &&
            b.box === id.box,
        )) {
          const f = faceNames.indexOf(b.face);
          for (let k = 0; k < 4; k++) {
            const p = b.corners[bitsOf(c, f * 4 + k)];
            if (!p) throw new Error(`no corner for ${cube.name} ${b.face}`);
            rest.set(p, (f * 4 + k) * 3);
          }
          materials[f] = material(color, b.layers);
        }
        geometry.setAttribute("rest", new T.BufferAttribute(rest, 3));
        owned.push(geometry);
        items.push({ cube, geometry, materials });
      }
      return {
        items,
        atlas: { width: atlas.width, height: atlas.height },
        scene() {
          const scene = new T.Scene();
          for (const it of items) {
            it.cube.mesh.updateWorldMatrix(true, false);
            const mesh = new T.Mesh(it.geometry, it.materials);
            mesh.matrixAutoUpdate = false;
            mesh.matrix.copy(it.cube.mesh.matrixWorld);
            mesh.matrixWorldNeedsUpdate = true;
            mesh.frustumCulled = false;
            scene.add(mesh);
          }
          return scene;
        },
        dispose() {
          for (const o of owned) o.dispose();
        },
      };
    };

    const makeRenderer = (canvas: HTMLCanvasElement) => {
      const r = new T.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        premultipliedAlpha: false,
      });
      r.setPixelRatio(1);
      r.outputEncoding = T.LinearEncoding;
      return r;
    };

    let overlay: any = null;
    g.__m12 = {
      limits() {
        const r = makeRenderer(document.createElement("canvas"));
        const gl = r.getContext();
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        const out = {
          webgl2: r.capabilities.isWebGL2,
          maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
          maxTextureImageUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
          maxFragmentUniformVectors: gl.getParameter(
            gl.MAX_FRAGMENT_UNIFORM_VECTORS,
          ),
          gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown",
          three: T.REVISION,
          blockbench: g.Blockbench.version,
        };
        r.dispose();
        r.forceContextLoss();
        return out;
      },
      /** Native cubes of the selected project with world corners (physical units). */
      scene() {
        return g.Cube.all.map((cube: any) => {
          const c = corners(cube);
          cube.mesh.updateWorldMatrix(true, false);
          const pts: number[][] = [];
          for (const x of [c.min[0], c.max[0]])
            for (const y of [c.min[1], c.max[1]])
              for (const z of [c.min[2], c.max[2]]) {
                const v = new T.Vector3(x, y, z).applyMatrix4(
                  cube.mesh.matrixWorld,
                );
                pts.push([v.x / S, v.y / S, v.z / S]);
              }
          return {
            name: cube.name,
            corners: pts,
            matrix: [...cube.mesh.matrixWorld.elements],
            local: { min: c.min, max: c.max },
          };
        });
      },
      /** Orthographic offscreen render matching the product preview lattice. */
      render(job: any) {
        const built = build(job);
        const canvas = document.createElement("canvas");
        const r = makeRenderer(canvas);
        const { width, height, x, y } = job.crop;
        const toBb = S / job.ppu;
        const camera = new T.OrthographicCamera(
          x * toBb,
          (x + width) * toBb,
          -y * toBb,
          -(y + height) * toBb,
          job.near,
          job.far,
        );
        camera.position.set(...job.position);
        camera.quaternion.setFromRotationMatrix(
          new T.Matrix4().makeBasis(
            new T.Vector3(...job.basis.R),
            new T.Vector3(...job.basis.U),
            new T.Vector3(...job.basis.C),
          ),
        );
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        const target = new T.WebGLRenderTarget(width, height, {
          minFilter: T.NearestFilter,
          magFilter: T.NearestFilter,
        });
        r.setClearColor(0, 0);
        r.setRenderTarget(target);
        r.render(built.scene(), camera);
        const raw = new Uint8Array(width * height * 4);
        r.readRenderTargetPixels(target, 0, 0, width, height, raw);
        const out = new Uint8Array(raw.length);
        const stride = width * 4;
        for (let row = 0; row < height; row++)
          out.set(
            raw.subarray(
              (height - 1 - row) * stride,
              (height - row) * stride,
            ),
            row * stride,
          );
        for (let i = 0; i < out.length; i += 4)
          if (out[i + 3] === 0) out[i] = out[i + 1] = out[i + 2] = 0;
          else out[i + 3] = 255;
        const atlas = built.atlas;
        const glError = r.getContext().getError();
        const programs = r.info.programs?.length;
        target.dispose();
        built.dispose();
        r.dispose();
        r.forceContextLoss();
        return { rgba: b64(out), width, height, atlas, glError, programs };
      },
      /** Candidate C: owned canvas over the native viewport, using its camera and native matrices. */
      overlayOpen(job: any) {
        const preview = g.Preview.selected;
        const host: HTMLCanvasElement = preview.canvas;
        const canvas = document.createElement("canvas");
        canvas.id = "m12-overlay";
        canvas.style.cssText = `position:absolute;left:0;top:0;width:${host.clientWidth}px;height:${host.clientHeight}px;pointer-events:none;z-index:2;background:#282c34`;
        (host.parentElement as HTMLElement).appendChild(canvas);
        const r = makeRenderer(canvas);
        r.setSize(host.clientWidth, host.clientHeight, false);
        const built = build(job);
        overlay = { canvas, r, built, preview, frames: 0 };
        g.__m12.overlayDraw();
      },
      overlayDraw() {
        const o = overlay;
        o.preview.camera.updateMatrixWorld(true);
        o.r.setClearColor(0x282c34, 1);
        o.r.render(o.built.scene(), o.preview.camera);
        o.frames++;
      },
      /** Coverage/colors currently in the overlay, for comparison. */
      overlayRead() {
        g.__m12.overlayDraw();
        return overlay.canvas.toDataURL("image/png");
      },
      overlayClose() {
        if (!overlay) return 0;
        overlay.built.dispose();
        overlay.r.dispose();
        overlay.r.forceContextLoss();
        overlay.canvas.remove();
        const frames = overlay.frames;
        overlay = null;
        return frames;
      },
      /** Candidate C2: replace the materials of the native cube meshes themselves. */
      overrideNative(job: any) {
        const built = build({ ...job });
        const saved = new Map<any, any>();
        for (const it of built.items) {
          saved.set(it.cube, {
            material: it.cube.mesh.material,
            rest: it.geometry.attributes.rest,
          });
          it.cube.mesh.geometry.setAttribute(
            "rest",
            it.geometry.attributes.rest,
          );
          it.cube.mesh.material = it.materials;
        }
        g.__m12.override = {
          status: () =>
            built.items.map(
              (it) =>
                it.cube.mesh.material === it.materials &&
                Boolean(it.cube.mesh.geometry.attributes.rest),
            ),
          restore: () => {
            for (const [cube, s] of saved) {
              cube.mesh.material = s.material;
              cube.mesh.geometry.deleteAttribute("rest");
            }
            built.dispose();
          },
        };
      },
    };
  });
}
