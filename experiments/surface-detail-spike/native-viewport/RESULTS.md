# M0007 A1 — native Blockbench viewport and embedded model inspection

Disposable research evidence for candidate B's appearance data on the **actual native editor**.
Not a production feature; **no architecture is selected**. The accepted offscreen results
(`../RESULTS.md`, `../results.json`) are untouched and K1–K6 were not rerun. The experimental
offscreen seam stayed **off** (`__surfaceDetailSpike.mode === "off"`) during the whole run, so every
pixel below is the editor's own Three.js viewport.

## Reproduce

```powershell
bun run test:integration:blockbench surface-detail-viewport
```

Group: `integration/groups/surface-detail-viewport.ts` (reuses the original `WALL` fixture exported from
`integration/groups/surface-detail-spike.ts` and `buildCellTexture("AB")` via `__surfaceDetailSpike.cellTextureBytes`).
Host: Blockbench Desktop 5.2.4 (Electron 43.4.0), THREE r129, Windows 11, editor window 1920×1032.
One owned launch per run; group time ≈ 4.5 s, shutdown graceful, 0 cleanup failures. Launch history: run 1
worked but its mesh-orientation *diagnostic* inspected the wrong quad (Blockbench orders faces
north,east,south,west,up,down, not the order I assumed); run 2 fixed the quad lookup but my edit of the flip
condition did not apply (formatter had re-wrapped the line), so a spurious Y correction was applied; run 3 is final.
The screenshots/model in this directory are from run 3 (identical in content to run 1, which needed no correction).

## Texture and mapping (AC-06)

- One native texture `m0007_native_detail`, 400×300, created via canvas → ImageData → data URL → `Texture.fromDataURL` → `add`
  (no bitmap source file). Cells flattened against concrete `#B0A090`, every pixel alpha 255, image row = 299 − v.
- Texture samples (u,v) read back from the native canvas, both before saving and after reopening:
  (10,10) `b0a090`, (60,100) `d0a040`, (60,150) `603020`, (199,257) `603020`, (200,258) `603020`, (200,257) `b0a090`, all alpha 255.
  (150,150) is `603020` (the stripe cell); the opening is produced by missing geometry, not by an alpha cutout.
- Realized project: exactly 5 cuboids; the left wall decomposed into 3 (different from the seed's table, so rectangles were derived from the actual
  bounds): project UV space 16×16, `south` (+Z, native z=16) face only:

| Cuboid (native units) | Wall region (m) | `south` face UV |
|---|---|---|
| `left_wall#0` [0,0,0]–[32,16,16] | x 0–2, y 0–1 | [0, 10.667, 8, 16] |
| `left_wall#1` [0,16,0]–[16,48,16] | x 0–1, y 1–3 | [0, 0, 4, 10.667] |
| `left_wall#2` [16,32,0]–[32,48,16] | x 1–2, y 2–3 | [4, 0, 8, 5.333] |
| `right_wall#0` [32,0,0]–[64,48,16] | x 2–4, y 0–3 | [8, 0, 16, 16] |

- Orientation derived from real mesh data (the quad in plane z=16, quad index 4): mesh U increases with +X and mesh V
  increases with +Y (image rows run down) for all four faces, i.e. the assumed convention holds. **No native UV
  reversal/rotation was needed** (`orientationCorrection: null`). Global UV size, geometry and all other faces untouched.
- Before/after/reopened comparison (programmatic, `viewport-results.json`): 5 cuboids; `from/to/origin/rotation` unchanged;
  every non-target face (all faces except the four `south` wall faces, incl. the sign) keeps its texture reference and UV;
  exactly one added texture (2 → 3).

## Native save / reopen (AC-07)

- `AiSpriteAssetBench.save({key,path})` accepted the modified owned project (11,944 bytes; Blockbench project codec, no hand-built JSON).
- Saved JSON ([`detailed-wall.bbmodel`](detailed-wall.bbmodel)): `model_format: "free"`, 5 `cube` elements, 3 textures
  (`concrete` 16×16, `sign_blue` 16×16, `m0007_native_detail` 400×300) all embedded `data:image/png;base64,…` with empty `path`
  (0 external paths); the four wall `south` faces reference texture index 2 with the UVs above, the sign `south` face index 1.
- Owned project released, file reopened with `open` (ordinary project `detailed-wall`, format `free`): texture present at
  400×300, the samples above identical, 5 cuboids with unchanged bounds/transforms, non-target mappings unchanged. Reopened
  front-face UVs equal the saved values (they differ from the pre-save floats only in the 5th decimal, JSON rounding).
  The detailed screenshots were taken from this reopened model.

## Native viewport captures (actual editor canvas, `page.screenshot` clipped to the Preview canvas, 1236×900, unmodified)

Camera (native `Preview.selected`, orthographic via `setProjectionMode(true)`, up +Y, target [32,24,8], zoom fitted so the
projected model extent = 0.78 of the half-viewport; mode `textured`; nothing selected):

| Image | Position | Zoom | Notes |
|---|---|---|---|
| [`baseline-front.png`](baseline-front.png) (owned model, before mapping) | [32,24,308] | 0.3656 | plain concrete wall |
| [`detailed-front.png`](detailed-front.png) (reopened) | [32,24,308] | 0.3656 | same framing as baseline |
| [`detailed-back.png`](detailed-back.png) (reopened) | [32,24,−292] | 0.3656 | |
| [`detailed-oblique.png`](detailed-oblique.png) (reopened) | [215.7,174,191.7] | 0.2360 | azimuth 45°, elevation 30° |

Observations (one inspection, no refinement loop):
- **Front:** the stepped crack **ascends to the right** from u≈20 to u≈380 and continues across the x=2 m seam with no visible
  restart or step; ochre band, dark horizontal stripe left of the opening and between opening and sign; opening on the left
  shows the editor background through the missing geometry; blue sign on the right hides the stripe/band behind it. Orientation matches the
  offscreen calibration reference (`../previews/*-calibration-front.png`) in placement and order of features.
- **Back:** uniform undecorated concrete with the opening; no detail.
- **Oblique:** side/top thickness, real opening with interior faces, sign (foreground cuboid) occluding the stripe, detail only on the front face.
- **Native lighting (observed, not matched):** viewport shades flat faces by a fixed factor: front faces ≈0.80 of the authored sRGB
  (concrete `8d8073`, ochre `a68033`, stripe `4d261a`, sign `1a339a` vs `b0a090`/`d0a040`/`603020`/`2040c0`), right side ≈0.60 (`6a6056`),
  so relative appearance is preserved but absolute colors differ from the offscreen renderer.
- **Not hidden:** the native UI remains in the captures: viewport buttons (top right), axis gizmo (bottom right), a partial floor grid
  visible in the oblique view, and a thin line at the bottom edge. They are native overlays, left as captured.
- All captures are non-blank (171–277 distinct colors) and contain the whole model.

## Timings (this workstation, exploratory)

realize ≈0.34 s; baseline capture ≈0.5 s; texture create+assign+UV ≈1.6 s (includes 400×300 canvas build in page); save ≈65 ms;
reopen ≈170 ms; three detailed captures ≈1.5 s; total ≈4.8 s.

## Limitations

- Native editor only on one GPU/driver; native lighting differs from our offscreen formula and was not matched.
- 1 cm cells at 100 px/m are texture-exact, but the viewport shows them at whatever zoom the Preview has; at the fitted zoom
  (≈0.37 screen px per native unit) the crack is a 1–2 px line, which is what the screenshot shows. Texture filtering of the native material was not probed.
- One shared texture across four faces needs a UV rectangle per cuboid face (4 here); a different left/right decomposition changes the rectangles. That is
  observation of this fixture; no general mapping scheme was designed.
- The texture is per project, 400×300 (480 kB raw / 11.9 kB saved here); larger regions were not tested.
- Offscreen production color is unaffected by this native texture (see the accepted offscreen report); the offscreen renderer ignores native textures.
- Screenshots are of the visible editor canvas only (no desktop capture). No visual approval gate is implied.
