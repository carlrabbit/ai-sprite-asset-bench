import { describe, expect, test } from "bun:test";
import { textWidth } from "../../../src/preview/font";
import {
  composeSheet,
  layoutSheet,
  type Rgba,
  SHEET,
} from "../../../src/preview/sheet";
import { must } from "../../support/png";

function solid(w: number, h: number, rgb: [number, number, number]): Rgba {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
}
const px = (img: Rgba, x: number, y: number) =>
  Array.from(
    img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
  );

describe("contact sheet", () => {
  const a = solid(8, 8, [200, 0, 0]);
  const b = solid(4, 8, [0, 200, 0]);
  const views = [
    { label: "FRONT 0", image: a, offset: [0, -8] as const },
    { label: "LEFT 90", image: b, offset: [-4, -8] as const },
  ];

  test("layout is deterministic and registers views on the common origin", () => {
    const l = layoutSheet(views, { sheetScale: 1 });
    expect(JSON.stringify(l)).toBe(
      JSON.stringify(layoutSheet(views, { sheetScale: 1 })),
    );
    expect(l.union).toEqual({ x: -4, y: -8, width: 12, height: 8 });
    const [c0, c1] = l.cells;
    // Same world origin in the same place of each cell.
    expect(must(c0).origin[0] - must(c0).cell.x).toBe(
      must(c1).origin[0] - must(c1).cell.x,
    );
    expect(must(c0).origin[1] - must(c0).cell.y).toBe(
      must(c1).origin[1] - must(c1).cell.y,
    );
    expect(must(c0).image.x - must(c0).origin[0]).toBe(0);
    expect(must(c1).image.x - must(c1).origin[0]).toBe(-4);
  });

  test("raw pixels are copied exactly; transparent view pixels show the cell background", () => {
    const hole = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([9, 8, 7, 255, 0, 0, 0, 0]),
    };
    const { image, layout } = composeSheet(
      [{ label: "A", image: hole, offset: [0, 0] }],
      { sheetScale: 1 },
    );
    const c = must(layout.cells[0]);
    expect(px(image, c.image.x, c.image.y)).toEqual([9, 8, 7, 255]);
    expect(px(image, c.image.x + 1, c.image.y)).toEqual([
      ...SHEET.cellBackground,
    ]);
    expect(px(image, 0, 0)).toEqual([...SHEET.background]);
  });

  test("sheet scale is integer nearest-neighbor and reported separately", () => {
    const hole = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([9, 8, 7, 255, 1, 2, 3, 255]),
    };
    const { image, layout } = composeSheet(
      [{ label: "A", image: hole, offset: [0, 0] }],
      { sheetScale: 3 },
    );
    expect(layout.sheetScale).toBe(3);
    const c = must(layout.cells[0]);
    for (let dx = 0; dx < 3; dx++) {
      expect(px(image, c.image.x + dx, c.image.y + 2)).toEqual([9, 8, 7, 255]);
      expect(px(image, c.image.x + 3 + dx, c.image.y)).toEqual([1, 2, 3, 255]);
    }
    expect(() => layoutSheet(views, { sheetScale: 1.5 })).toThrow();
    expect(() => layoutSheet(views, { sheetScale: 0 })).toThrow();
  });

  test("labels are drawn with the built-in font (lit pixels exist, text fits the cell)", () => {
    const { image, layout } = composeSheet(views, { sheetScale: 1 });
    const c = must(layout.cells[0]);
    let lit = 0;
    for (let y = c.cell.y; y < c.area.y; y++)
      for (let x = c.cell.x; x < c.cell.x + c.cell.width; x++)
        if (px(image, x, y)[0] === SHEET.labelText[0]) lit++;
    expect(lit).toBeGreaterThan(20);
    expect(c.cell.width).toBeGreaterThanOrEqual(
      textWidth("FRONT 0", SHEET.labelScale),
    );
  });

  test("columns wrap deterministically", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      label: `V${i}`,
      image: a,
      offset: [0, 0] as const,
    }));
    const l = layoutSheet(six, { sheetScale: 1, columns: 4 });
    expect(l.columns).toBe(4);
    expect(must(l.cells[4]).cell.y).toBeGreaterThan(must(l.cells[0]).cell.y);
    expect(must(l.cells[4]).cell.x).toBe(must(l.cells[0]).cell.x);
  });
});
