import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "market_checkout",
  pieces: [
    part("plinth", [2, 0, 4], [156, 12, 52], "#45524A"),
    part("left_pedestal", [0, 12, 4], [39, 69, 55], "#496E5C"),
    part("bagging_pedestal", [120, 12, 9], [40, 58, 50], "#496E5C"),
    part("customer_panel", [39, 12, 0], [81, 65, 6], "#507762"),
    part("inset_panel", [49, 22, 0], [61, 40, 1], "#76917A"),
    part("belt_frame", [0, 77, 0], [120, 8, 60], "#B8B8A7"),
    part("belt", [6, 85, 6], [66, 2, 47], "#3D4440"),
    part("scanner", [79, 85, 18], [31, 2, 24], "#526362"),
    part("scanner_glass", [84, 87, 23], [21, 1, 14], "#7E9185"),
    part("bagging_ledge", [120, 70, 0], [40, 7, 60], "#D0B99A"),
    part("bagging_rail", [121, 77, 0], [38, 6, 4], "#626F63"),
    part("till_base", [85, 85, 43], [26, 5, 14], "#454F4A"),
    part("till_post", [94, 90, 47], [8, 20, 7], "#454F4A"),
    part("till_housing", [83, 110, 45], [29, 20, 11], "#374743"),
    part("display", [87, 113, 56], [21, 13, 1], "#779B8B"),
    part("terminal_base", [97, 85, 6], [18, 4, 10], "#394843"),
    part("terminal_tilt", [100, 89, 6], [13, 3, 7], "#718783"),
  ],
});
