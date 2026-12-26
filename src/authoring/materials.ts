// Material identity of physical authoring. A piece or cell carries a material key string; keys are
// never merged by color, so distinct slots and named materials stay distinct with equal RGB.

import { originOf } from "../author/origin";
import type { Materials } from "../author/physical";
import {
  isDef,
  isSlot,
  type MaterialDef,
  type MaterialInput,
  material,
} from "../author/values";
import { AuthoringError } from "./types";

const HEX = /^#[0-9A-Fa-f]{6}$/;
/** Key suffix of a recolorable typed material. */
const TINT = "!tint";

/** Injective identifier encoding: letters/digits stay, every other character becomes _<hex>_. */
export const mangle = (text: string): string =>
  [...text]
    .map((c) =>
      /[A-Za-z0-9]/.test(c) ? c : `_${c.charCodeAt(0).toString(16)}_`,
    )
    .join("");

/**
 * The key of a material input under the invocation's slot assignments: `#RRGGBB`, a library
 * reference, or `def:<key>=#RRGGBB` / `slot.<name>=#RRGGBB` for typed and slot-assigned colors.
 */
export function materialKey(
  input: MaterialInput,
  slots: Materials,
  at: string,
  /** Names a source file; needed to qualify a recolorable typed material by its module. */
  locate?: (file: string) => string,
): string {
  if (isDef(input)) {
    const d = input as MaterialDef;
    if (!d.recolorable) return `def:${d.key}=${d.color}`;
    if (d.color !== "#FFFFFF")
      throw new AuthoringError(
        "material.recolorable-not-white",
        `material '${d.key}' is recolorable, so its base color must be #FFFFFF (found ${d.color})`,
        at,
      );
    // its own declaration identity, as typed bundling names it: two modules' equal keys stay
    // two materials, and one material stays one whichever asset uses it
    const file = originOf(d);
    const id = file && locate ? `${locate(file)}#${d.key}` : d.key;
    return `def:${id}=${d.color}${TINT}`;
  }
  if (isSlot(input)) {
    const v = slots[input.$slot];
    if (v === undefined || isSlot(v))
      throw new AuthoringError(
        "material.unbound-slot",
        `material slot '${input.$slot}' has no assignment (assigned: ${Object.keys(slots).join(", ") || "none"})`,
        at,
      );
    return typeof v === "string" && HEX.test(v)
      ? `slot.${input.$slot}=${v.toUpperCase()}`
      : materialKey(v, {}, at, locate);
  }
  if (typeof input !== "string" || input.length === 0)
    throw new AuthoringError(
      "material.bad",
      "a material must be a typed material, #RRGGBB, a slot or a material reference id",
      at,
    );
  return HEX.test(input) ? input.toUpperCase() : input;
}

/** The color a `def:`/`slot.` key or literal carries itself; null for library references. */
export function ownColor(key: string): string | null {
  if (HEX.test(key)) return key.toUpperCase();
  const m = /=(#[0-9A-F]{6})(?:!tint)?$/.exec(key);
  return m ? (m[1] as string) : null;
}

/** How material keys that carry no color of their own are looked up. */
export interface MaterialLookup {
  colorOf(key: string): string;
  /** The declaration identity of a library material declared recolorable; null otherwise. */
  recolorableIdOf(key: string): string | null;
}

/** A recolorable material declaration, in the field order typed bundling writes it. */
export interface TintDeclaration {
  readonly kind: "material";
  readonly id: string;
  readonly color: "#FFFFFF";
  readonly recolorable: true;
}

/**
 * The declaration of a material key: inline literal, or a material named after the key. A
 * recolorable material keeps its own identity (`<source>#<key>` of a typed or library material)
 * whoever uses it: the declaration is added to `tints` and referenced by that id. A typed
 * material without a source module (built at run time) is declared by the asset under `tint_<key>`.
 */
export function declaredMaterial(
  key: string,
  materials: MaterialLookup,
  tints: Map<string, TintDeclaration>,
): MaterialDef | string {
  if (HEX.test(key)) return key.toUpperCase();
  const typed = key.endsWith(TINT) ? /^def:(.*)=#FFFFFF!tint$/.exec(key) : null;
  const id = typed ? (typed[1] as string) : materials.recolorableIdOf(key);
  if (id === null) return material(`m_${mangle(key)}`, materials.colorOf(key));
  const color = materials.colorOf(key).toUpperCase();
  if (color !== "#FFFFFF")
    throw new AuthoringError(
      "material.recolorable-not-white",
      `material '${key}' is recolorable, so its base color must be #FFFFFF (found ${color})`,
    );
  if (!id.includes("#"))
    return material(`tint_${id}`, color, { recolorable: true });
  tints.set(id, { kind: "material", id, color, recolorable: true });
  return id;
}
