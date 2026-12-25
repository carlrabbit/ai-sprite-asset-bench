import { material } from "ai-sprite-asset-bench/author";
import { wall } from "./wall";

export const cloth = material("cloth", "#FFFFFF", { recolorable: true });
/** A local key that spells the library material's identifier, mangled or not. */
export const lookalike = material("material_2e_tintable_5f_white", "#FFFFFF", {
  recolorable: true,
});
export const local = material("tintable_white", "#FFFFFF", {
  recolorable: true,
});

const LIBRARY = "material.tintable_white";

export const lookalikes_local = wall("lookalikes_local", local, LIBRARY);
export const lookalikes = wall("lookalikes", lookalike, LIBRARY);
export const repeated = wall("repeated", cloth, cloth);
export const shared_first = wall("shared_first", LIBRARY, "#804020");
