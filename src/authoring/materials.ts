// Material identity of physical authoring. A piece or cell carries a material key string; keys are
// never merged by color, so distinct slots and named materials stay distinct with equal RGB.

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
): string {
  if (isDef(input)) {
    const d = input as MaterialDef;
    return `def:${d.key}=${d.color}`;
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
      : materialKey(v, {}, at);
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
  const m = /=(#[0-9A-F]{6})$/.exec(key);
  return m ? (m[1] as string) : null;
}

/** The declaration of a material key: inline literal, or a material named after the key. */
export function declaredMaterial(
  key: string,
  colorOf: (key: string) => string,
): MaterialDef | string {
  return HEX.test(key)
    ? key.toUpperCase()
    : material(`m_${mangle(key)}`, colorOf(key));
}
