// Typed parameter binding and whole-slot `$name` substitution. No expression language.

import { AuthoringError, type Json, type ParamSpec } from "./types";

export type Bindings = Record<string, Json>;

const isObj = (v: unknown): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Bind provided values to declared parameters: defaults, required, types, ranges; unknown names are errors. */
export function bindParams(
  specs: readonly ParamSpec[],
  provided: Record<string, Json> | undefined,
  at: string,
  refExists?: (
    id: string,
    kinds: readonly string[] | undefined,
  ) => string | null,
): Bindings {
  const given = provided ?? {};
  const known = new Set(specs.map((s) => s.name));
  for (const k of Object.keys(given))
    if (!known.has(k))
      throw new AuthoringError(
        "param.unknown",
        `unknown parameter '${k}' (declared: ${[...known].join(", ") || "none"})`,
        at,
      );
  const out: Bindings = {};
  for (const s of specs) {
    let v: Json | undefined = given[s.name];
    if (v === undefined) v = s.default;
    if (v === undefined) {
      if (s.required)
        throw new AuthoringError(
          "param.missing",
          `required parameter '${s.name}' is missing`,
          at,
        );
      continue;
    }
    const bad = (why: string): never => {
      throw new AuthoringError(
        "param.invalid",
        `parameter '${s.name}' ${why}; got ${JSON.stringify(v)}`,
        at,
      );
    };
    switch (s.type) {
      case "integer":
      case "seed":
        if (typeof v !== "number" || !Number.isSafeInteger(v))
          bad("must be a safe integer");
        break;
      case "number":
        if (typeof v !== "number" || !Number.isFinite(v))
          bad("must be a finite number");
        break;
      case "boolean":
        if (typeof v !== "boolean") bad("must be a boolean");
        break;
      case "string":
        if (typeof v !== "string") bad("must be a string");
        break;
      case "enum":
        if (!(s.allowed ?? []).includes(v as string | number | boolean))
          bad(`must be one of ${JSON.stringify(s.allowed)}`);
        break;
      case "reference": {
        if (typeof v !== "string") bad("must be a reusable id");
        const problem = refExists?.(v as string, s.refKinds);
        if (problem) bad(problem);
        break;
      }
      case "list":
        if (!Array.isArray(v)) bad("must be a list");
        break;
      case "object":
        if (!isObj(v)) bad("must be an object");
        break;
    }
    if (typeof v === "number") {
      if (s.min !== undefined && v < s.min) bad(`must be at least ${s.min}`);
      if (s.max !== undefined && v > s.max) bad(`must be at most ${s.max}`);
    }
    out[s.name] = v as Json;
  }
  return out;
}

const SLOT = /^\$([A-Za-z_][A-Za-z0-9_]*)$/;

/** Replace complete-string `$name` slots anywhere in a JSON value; an unbound name is an error. */
export function substitute(value: Json, bindings: Bindings, at: string): Json {
  if (typeof value === "string") {
    const m = SLOT.exec(value);
    if (!m) return value;
    const name = m[1] as string;
    if (!(name in bindings))
      throw new AuthoringError(
        "param.unbound",
        `'$${name}' is not a bound parameter`,
        at,
      );
    return bindings[name] as Json;
  }
  if (Array.isArray(value))
    return value.map((v, i) => substitute(v as Json, bindings, `${at}[${i}]`));
  if (isObj(value)) {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(value))
      out[k] = substitute(v, bindings, `${at}.${k}`);
    return out;
  }
  return value;
}
