/** Generate a compact, material-backed bitmap wordmark for the shop fascia. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = import.meta.dir;
const glyphs: Record<string, readonly string[]> = {
  F: ["#####", "#....", "####.", "#....", "#....", "#....", "#...."],
  R: ["####.", "#...#", "####.", "#..#.", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "####.", "#....", "#....", "#....", "#####"],
  S: ["#####", "#....", "####.", "....#", "....#", "....#", "#####"],
  H: ["#...#", "#...#", "#####", "#...#", "#...#", "#...#", "#...#"],
};
const word = "FRESH";
const spacing = 2;
const map = Array.from({ length: 7 }, (_, y) =>
  [...word]
    .map((letter) => glyphs[letter]?.[y]?.replaceAll("#", "C"))
    .join(".".repeat(spacing)),
);
const width = map[0]?.length ?? 0;
if (map.some((row) => row.length !== width))
  throw new Error("wordmark bitmap rows do not share one width");
const source = `import "geometry.voxel" as g

geometry wordmark
    size ${width} 7 1
    density 16
    palette
        C g.cream
    slices z
        0
${map.map((row) => `            ${row}`).join("\n")}
`;
const shelves = [
  { name: "left", x: -3.25 },
  { name: "center", x: -0.25 },
  { name: "right", x: 2.75 },
];
const tiers = [0.75, 1.25, 1.75];
const positions = [-2.125, -1.375, -0.625];
const colors = ["green", "red", "yellow"] as const;
const stockedParts = shelves.flatMap((shelf, shelfIndex) =>
  tiers.flatMap((y, tierIndex) =>
    positions.map((z, itemIndex) => {
      const color = colors[(shelfIndex + tierIndex + itemIndex) % colors.length];
      const name = `${shelf.name}_${tierIndex + 1}_${itemIndex + 1}`;
      return `        part goods_${name}\n            geometry g.goods_${color}\n            attach root\n            position ${shelf.x + 0.125} ${y} ${z}`;
    }),
  ),
);
const stockSource = `import "geometry.voxel" as g
import "shop.voxel" as s

appearance market_stocked
    based_on s.market_roof_on
    layer groceries
        priority 15
${stockedParts.join("\n")}

appearance market_stocked_open
    based_on market_stocked
    remove layer roof

asset grocery_shop_stocked
    appearance market_stocked
    bounds from -5 0 -4 to 5 4.5 4

asset grocery_shop_stocked_open
    appearance market_stocked_open
    bounds from -5 0 -4 to 5 3.75 4

composition stocked_street_view
    instance shop
        asset grocery_shop_stocked
    instance paving
        asset s.street_paving
    instance shopper
        asset s.reference_shopper
        position -1.5 0.125 5.15

composition stocked_interior_view
    instance shop
        asset grocery_shop_stocked_open
`;
await mkdir(join(root, "models"), { recursive: true });
await writeFile(join(root, "models", "wordmark.voxel"), source, "utf8");
await writeFile(join(root, "models", "shop_stock.voxel"), stockSource, "utf8");
console.log(`generated FRESH wordmark: ${width} x 7 x 1 at 16 voxels/m`);
console.log(`generated ${stockedParts.length} grocery placements across three aisle shelving units`);
