// Deterministic contact-sheet layout and composition on raw RGBA buffers (pure; the editor encodes
// the result as PNG). Views keep their registration: each cell shows the union of all views'
// crop rectangles on the common origin-relative lattice, so the same world point sits at the same
// place in every cell. Enlargement is an integer nearest-neighbor `sheetScale`, which is a
// presentation scale: the raw per-view pixels-per-unit is reported separately and is unchanged.

import { drawText, GLYPH_HEIGHT, textWidth } from "./font";

export interface Rgba {
  readonly width: number;
  readonly height: number;
  /** Row-major, top row first, straight (non-premultiplied) alpha. */
  readonly data: Uint8ClampedArray | Uint8Array;
}

export interface SheetView {
  readonly label: string;
  readonly image: Rgba;
  /** Integer top-left offset of the image relative to the projected origin (raw pixels). */
  readonly offset: readonly [number, number];
}

export interface SheetOptions {
  /** Integer nearest-neighbor enlargement of the raw view pixels (>= 1). */
  readonly sheetScale: number;
  /** Maximum cells per row (default 4). */
  readonly columns?: number;
}

export interface SheetCell {
  readonly index: number;
  readonly label: string;
  /** Cell rectangle on the sheet, label bar included, in sheet pixels. */
  readonly cell: Rect;
  /** Image area (below the label), in sheet pixels. */
  readonly area: Rect;
  /** Where the view's own pixels start inside the sheet (area origin plus offset difference, scaled). */
  readonly image: Rect;
  /** Position of the projected origin on the sheet. */
  readonly origin: readonly [number, number];
}
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface SheetLayout {
  readonly width: number;
  readonly height: number;
  readonly sheetScale: number;
  readonly columns: number;
  /** Union rectangle of the views on the raw lattice (x, y = offset from the origin). */
  readonly union: Rect;
  readonly cells: readonly SheetCell[];
}

export const SHEET = {
  margin: 4,
  gap: 4,
  labelScale: 2,
  labelPad: 3,
  background: [38, 38, 38, 255],
  cellBackground: [128, 128, 128, 255],
  labelBackground: [24, 24, 24, 255],
  labelText: [235, 235, 235, 255],
} as const;

const LABEL_H = GLYPH_HEIGHT * SHEET.labelScale + 2 * SHEET.labelPad;

export function layoutSheet(
  views: readonly SheetView[],
  options: SheetOptions,
): SheetLayout {
  const k = options.sheetScale;
  if (!Number.isInteger(k) || k < 1)
    throw new Error(`sheetScale must be a positive integer (got ${k})`);
  if (views.length === 0)
    throw new Error("a contact sheet needs at least one view");
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of views) {
    minX = Math.min(minX, v.offset[0]);
    minY = Math.min(minY, v.offset[1]);
    maxX = Math.max(maxX, v.offset[0] + v.image.width);
    maxY = Math.max(maxY, v.offset[1] + v.image.height);
  }
  const union: Rect = {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
  const labelW = Math.max(
    ...views.map(
      (v) => textWidth(v.label, SHEET.labelScale) + 2 * SHEET.labelPad,
    ),
  );
  const cellW = Math.max(union.width * k, labelW);
  const areaH = union.height * k;
  const cellH = LABEL_H + areaH;
  const columns = Math.max(1, Math.min(options.columns ?? 4, views.length));
  const rows = Math.ceil(views.length / columns);
  const cells = views.map((v, i): SheetCell => {
    const cx = SHEET.margin + (i % columns) * (cellW + SHEET.gap);
    const cy = SHEET.margin + Math.floor(i / columns) * (cellH + SHEET.gap);
    // The union area is centered horizontally when the label is wider than the image area.
    const ax = cx + Math.floor((cellW - union.width * k) / 2);
    const ay = cy + LABEL_H;
    const ix = ax + (v.offset[0] - union.x) * k;
    const iy = ay + (v.offset[1] - union.y) * k;
    return {
      index: i,
      label: v.label,
      cell: { x: cx, y: cy, width: cellW, height: cellH },
      area: { x: ax, y: ay, width: union.width * k, height: areaH },
      image: {
        x: ix,
        y: iy,
        width: v.image.width * k,
        height: v.image.height * k,
      },
      origin: [ax + -union.x * k, ay + -union.y * k],
    };
  });
  return {
    width: 2 * SHEET.margin + columns * cellW + (columns - 1) * SHEET.gap,
    height: 2 * SHEET.margin + rows * cellH + (rows - 1) * SHEET.gap,
    sheetScale: k,
    columns,
    union,
    cells,
  };
}

/** Compose the sheet. Opaque background, so it reads as an inspection image, not as sprite output. */
export function composeSheet(
  views: readonly SheetView[],
  options: SheetOptions,
): { image: Rgba; layout: SheetLayout } {
  const layout = layoutSheet(views, options);
  const { width, height } = layout;
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x: number, y: number, c: readonly number[]): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const o = (y * width + x) * 4;
    data[o] = c[0] as number;
    data[o + 1] = c[1] as number;
    data[o + 2] = c[2] as number;
    data[o + 3] = c[3] as number;
  };
  const fill = (r: Rect, c: readonly number[]): void => {
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x; x < r.x + r.width; x++) put(x, y, c);
  };
  fill({ x: 0, y: 0, width, height }, SHEET.background);
  const k = layout.sheetScale;
  views.forEach((v, i) => {
    const c = layout.cells[i] as SheetCell;
    fill(c.cell, SHEET.cellBackground);
    fill({ ...c.cell, height: LABEL_H }, SHEET.labelBackground);
    drawText(
      v.label,
      c.cell.x + SHEET.labelPad,
      c.cell.y + SHEET.labelPad,
      SHEET.labelScale,
      (x, y) => put(x, y, SHEET.labelText),
    );
    // Covered view pixels replace the cell background; transparent ones leave it (binary alpha).
    const src = v.image;
    for (let y = 0; y < src.height; y++)
      for (let x = 0; x < src.width; x++) {
        const o = (y * src.width + x) * 4;
        if ((src.data[o + 3] as number) === 0) continue;
        const px = [
          src.data[o] as number,
          src.data[o + 1] as number,
          src.data[o + 2] as number,
          255,
        ];
        for (let sy = 0; sy < k; sy++)
          for (let sx = 0; sx < k; sx++)
            put(c.image.x + x * k + sx, c.image.y + y * k + sy, px);
      }
  });
  return { image: { width, height, data }, layout };
}

/** Default presentation scale: raw pixels unless the caller asks for enlargement. */
export const DEFAULT_SHEET_SCALE = 1;
