import { model } from "ai-sprite-asset-bench/author";
import { piece } from "./stock";

export const exterior = model({
  key: "street_and_service",
  pieces: [
    ...[120, 242].flatMap((x) => [
      piece(`bench_foot_${x}`, [x, 0, 877], [12, 41, 43], "#44504B"),
      piece(`bench_post_${x}`, [x, 41, 879], [10, 43, 9], "#44504B"),
    ]),
    ...[875, 890, 905].map((z) =>
      piece(`seat_${z}`, [108, 41, z], [158, 6, 13], "#AC7C50"),
    ),
    ...[60, 74].map((y) =>
      piece(`back_${y}`, [108, y, 888], [158, 10, 5], "#AC7C50"),
    ),
    ...[72, 315].flatMap((x) => [
      piece(`planter_${x}`, [x, 0, 875], [42, 32, 42], "#9C543F"),
      piece(`rim_${x}`, [x - 2, 32, 873], [46, 6, 46], "#BC7557"),
      piece(`shrub_${x}`, [x + 5, 38, 881], [32, 16, 30], "#436341"),
      piece(`growth_${x}`, [x + 10, 54, 886], [22, 13, 22], "#5E794B"),
    ]),
    ...[125, 184].flatMap((x) => [
      piece(`bin_${x}`, [x, 0, -94], [44, 70, 44], "#4C5754"),
      piece(`lid_${x}`, [x - 2, 70, -96], [48, 6, 48], "#64756B"),
      piece(`handle_${x}`, [x + 12, 76, -77], [20, 4, 10], "#333A37"),
    ]),
    ...[442, 479].flatMap((x) => [
      piece(`truck_wheel_${x}`, [x, 0, -55], [8, 18, 18], "#333A36"),
      piece(`truck_upright_${x}`, [x + 2, 18, -48], [5, 83, 5], "#976447"),
    ]),
    piece("truck_handle", [444, 101, -48], [42, 6, 5], "#333A36"),
    piece("truck_toe", [444, 6, -43], [42, 4, 30], "#976447"),
  ],
});
