// Authoritative per-reusable manifests: strict validation against the active vocabulary.

import {
  AuthoringError,
  type Diagnostic,
  type Json,
  type ParamSpec,
  type ParamType,
  type Scalar,
} from "./types";
import type { Vocabulary } from "./vocab";

export const REUSABLE_KINDS = [
  "fixed_model",
  "parametric_model",
  "assembly",
  "construction",
  "placement",
  "detailing",
  "selection",
  "material",
  "palette",
] as const;
export type ReusableKind = (typeof REUSABLE_KINDS)[number];
export const MODEL_KINDS: readonly string[] = [
  "fixed_model",
  "parametric_model",
  "assembly",
];

export interface Manifest {
  readonly id: string;
  readonly kind: ReusableKind;
  readonly summary?: string;
  /** Primary category of the resulting object (models). */
  readonly category?: string;
  /** Target categories an operation is relevant to (operations only, optional). */
  readonly targets?: readonly string[];
  readonly intrinsic?: Readonly<Record<string, string | readonly string[]>>;
  readonly suitability?: Readonly<Record<string, string | readonly string[]>>;
  /** Typed, authored descriptive/technical property values (fixed configurations). */
  readonly properties?: Readonly<Record<string, Scalar>>;
  readonly parameters?: readonly ParamSpec[];
  /** Operations: documented per-invocation context that is not a configurable parameter (region, candidates, current color...). */
  readonly context?: readonly {
    readonly name: string;
    readonly description: string;
    /**
     * A requirement this operation places on that context entry. `support`: the supplied region must
     * carry an authored support face (box region local Z = 0); otherwise the invocation is refused.
     */
    readonly requires?: "support";
  }[];
  readonly provides?: readonly string[];
  /** Explicit same-revision dependencies (reusable ids). */
  readonly uses?: readonly string[];
  /** Component/assembly source JSON (relative to the manifest). */
  readonly source?: string;
  /** Trusted TS implementation `relative/path.ts#exportName` (relative to the manifest). */
  readonly implementation?: string;
  /** material kind: sRGB color and optional vocabulary material. */
  readonly color?: string;
  /** palette kind: named colors. */
  readonly entries?: Readonly<Record<string, string>>;
}

const ID = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const KEY = /^[a-z][a-z0-9_]*$/;
const KNOWN = new Set([
  "id",
  "kind",
  "summary",
  "category",
  "targets",
  "intrinsic",
  "suitability",
  "properties",
  "parameters",
  "context",
  "provides",
  "uses",
  "source",
  "implementation",
  "color",
  "entries",
]);
const PARAM_TYPES: readonly ParamType[] = [
  "integer",
  "number",
  "boolean",
  "string",
  "enum",
  "reference",
  "seed",
  "list",
  "object",
];

export function validateParam(
  p: unknown,
  at: string,
  diags: Diagnostic[],
): ParamSpec | null {
  const bad = (code: string, m: string): null => {
    diags.push({ severity: "error", code, message: m, path: at });
    return null;
  };
  if (typeof p !== "object" || p === null)
    return bad("manifest.bad-parameter", "parameter must be an object");
  const o = p as Record<string, unknown>;
  if (typeof o.name !== "string" || !KEY.test(o.name))
    return bad(
      "manifest.bad-parameter",
      "parameter name must be lower_snake_case with explicit units",
    );
  if (!PARAM_TYPES.includes(o.type as ParamType))
    return bad(
      "manifest.bad-parameter",
      `parameter '${o.name}' has unknown type '${String(o.type)}'`,
    );
  for (const k of Object.keys(o))
    if (
      ![
        "name",
        "type",
        "required",
        "default",
        "min",
        "max",
        "allowed",
        "refKinds",
        "description",
      ].includes(k)
    )
      return bad(
        "manifest.bad-parameter",
        `parameter '${o.name}' has unknown field '${k}'`,
      );
  if (o.type === "enum" && !(Array.isArray(o.allowed) && o.allowed.length > 0))
    return bad(
      "manifest.bad-parameter",
      `enum parameter '${o.name}' needs allowed values`,
    );
  return o as unknown as ParamSpec;
}

/** Validate a parsed manifest; errors are diagnostics, never exceptions. */
export function validateManifest(
  raw: unknown,
  path: string,
  vocab: Vocabulary,
): { manifest: Manifest | null; diagnostics: Diagnostic[] } {
  const diags: Diagnostic[] = [];
  const err = (code: string, message: string): void => {
    diags.push({ severity: "error", code, message, path });
  };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    err("manifest.not-object", "manifest must be a JSON object");
    return { manifest: null, diagnostics: diags };
  }
  const m = raw as Record<string, unknown>;
  for (const k of Object.keys(m))
    if (!KNOWN.has(k))
      err("manifest.unknown-field", `unknown manifest field '${k}'`);
  if (typeof m.id !== "string" || !ID.test(m.id))
    err(
      "manifest.bad-id",
      `id must be dotted lower_snake_case (for example model.shelf.steel); got ${JSON.stringify(m.id)}`,
    );
  if (
    !REUSABLE_KINDS.includes(m.kind as ReusableKind) ||
    !vocab.kinds.has(m.kind as string)
  )
    err("manifest.bad-kind", `kind '${String(m.kind)}' is not a reusable kind`);
  const isModel = MODEL_KINDS.includes(m.kind as string);
  if (m.category !== undefined) {
    if (typeof m.category !== "string" || !vocab.categories.has(m.category))
      err(
        "manifest.unknown-category",
        `category '${String(m.category)}' is not in the active vocabulary`,
      );
    else if (!isModel)
      err(
        "manifest.category-on-operation",
        "only models are classified with a category; operations declare 'targets'",
      );
  }
  if (m.targets !== undefined) {
    if (
      !Array.isArray(m.targets) ||
      m.targets.some((t) => typeof t !== "string" || !vocab.categories.has(t))
    )
      err("manifest.unknown-category", "targets must be known category ids");
  }
  for (const axis of ["intrinsic", "suitability"] as const) {
    const block = m[axis];
    if (block === undefined) continue;
    if (typeof block !== "object" || block === null || Array.isArray(block)) {
      err(
        "manifest.bad-facets",
        `${axis} must be an object of facet -> value(s)`,
      );
      continue;
    }
    for (const [facetId, v] of Object.entries(
      block as Record<string, unknown>,
    )) {
      const facet = vocab.facets.get(facetId);
      if (!facet) {
        err("manifest.unknown-facet", `unknown facet '${facetId}'`);
        continue;
      }
      if (facet.axis !== axis)
        err(
          "manifest.facet-axis",
          `facet '${facetId}' belongs under ${facet.axis}, not ${axis}`,
        );
      const values =
        facet.cardinality === "single"
          ? typeof v === "string"
            ? [v]
            : null
          : Array.isArray(v)
            ? v
            : null;
      if (!values) {
        err(
          "manifest.facet-cardinality",
          `facet '${facetId}' is ${facet.cardinality}-valued: ${facet.cardinality === "single" ? "give one string" : "give a list"}`,
        );
        continue;
      }
      if (new Set(values).size !== values.length)
        err("manifest.facet-duplicate", `facet '${facetId}' repeats a value`);
      for (const val of values)
        if (typeof val !== "string" || !facet.values.has(val))
          err(
            "manifest.unknown-facet-value",
            `'${String(val)}' is not a canonical value of facet '${facetId}'`,
          );
    }
  }
  if (m.properties !== undefined) {
    if (
      typeof m.properties !== "object" ||
      m.properties === null ||
      Array.isArray(m.properties)
    )
      err(
        "manifest.bad-properties",
        "properties must be an object of scalar values",
      );
    else
      for (const [k, v] of Object.entries(m.properties)) {
        if (!KEY.test(k))
          err(
            "manifest.bad-property",
            `property key '${k}' must be lower_snake_case`,
          );
        if (
          !(
            typeof v === "string" ||
            typeof v === "boolean" ||
            (typeof v === "number" && Number.isFinite(v))
          )
        )
          err(
            "manifest.bad-property",
            `property '${k}' must be a string, boolean or finite number`,
          );
      }
  }
  if (m.parameters !== undefined) {
    if (!Array.isArray(m.parameters))
      err("manifest.bad-parameters", "parameters must be a list");
    else {
      const names = new Set<string>();
      m.parameters.forEach((p, i) => {
        const ok = validateParam(p, `${path}#parameters[${i}]`, diags);
        if (ok) {
          if (names.has(ok.name))
            err(
              "manifest.duplicate-parameter",
              `parameter '${ok.name}' is declared twice`,
            );
          names.add(ok.name);
        }
      });
    }
  }
  if (m.provides !== undefined) {
    if (!Array.isArray(m.provides))
      err(
        "manifest.bad-provides",
        "provides must be a list of role/effect labels",
      );
    else
      for (const r of m.provides)
        if (
          typeof r !== "string" ||
          !(vocab.roles.has(r) || vocab.effects.has(r))
        )
          err(
            "manifest.unknown-role",
            `'${String(r)}' is not a spatial role or effect label`,
          );
  }
  if (
    m.uses !== undefined &&
    (!Array.isArray(m.uses) ||
      m.uses.some((u) => typeof u !== "string" || !ID.test(u)))
  )
    err("manifest.bad-uses", "uses must be a list of reusable ids");
  if (m.kind === "material") {
    if (typeof m.color !== "string" || !/^#[0-9A-F]{6}$/.test(m.color))
      err(
        "manifest.bad-color",
        "material needs color '#RRGGBB' (upper case sRGB)",
      );
  } else if (m.kind === "palette") {
    if (
      typeof m.entries !== "object" ||
      m.entries === null ||
      Object.values(m.entries).some(
        (c) => typeof c !== "string" || !/^#[0-9A-F]{6}$/.test(c),
      )
    )
      err("manifest.bad-palette", "palette needs entries: name -> '#RRGGBB'");
  } else if (isModel) {
    const both = m.source !== undefined && m.implementation !== undefined;
    if (!m.source && !m.implementation)
      err(
        "manifest.no-source",
        "a model needs 'source' (component JSON) or 'implementation' (trusted TS)",
      );
    if (both)
      err(
        "manifest.two-sources",
        "give either 'source' or 'implementation', not both",
      );
    if (m.kind === "parametric_model" && !Array.isArray(m.parameters))
      err(
        "manifest.no-parameters",
        "a parametric model declares its parameters",
      );
    if (
      m.kind === "fixed_model" &&
      Array.isArray(m.parameters) &&
      m.parameters.length > 0
    )
      err("manifest.fixed-parameters", "a fixed model has no parameters");
  } else if (!m.implementation)
    err(
      "manifest.no-implementation",
      `a ${String(m.kind)} needs a trusted 'implementation'`,
    );
  if (
    typeof m.id === "string" &&
    ["construction", "placement", "selection", "detailing"].includes(
      m.kind as string,
    ) &&
    !m.id.startsWith(`${m.kind as string}.`)
  )
    err(
      "manifest.operation-id",
      `a ${String(m.kind)} operation id must start with '${String(m.kind)}.'; got '${m.id}'`,
    );
  if (m.context !== undefined) {
    const okCtx =
      Array.isArray(m.context) &&
      m.context.every(
        (c) =>
          typeof c === "object" &&
          c !== null &&
          typeof (c as { name?: unknown }).name === "string" &&
          typeof (c as { description?: unknown }).description === "string" &&
          ((c as { requires?: unknown }).requires === undefined ||
            (c as { requires?: unknown }).requires === "support"),
      );
    if (!okCtx)
      err(
        "manifest.bad-context",
        "context must be a list of {name, description, requires?: 'support'}",
      );
    else if (isModel || ["material", "palette"].includes(m.kind as string))
      err("manifest.context-on-resource", "only operations declare context");
  }
  const ok = diags.every((d) => d.severity !== "error");
  return {
    manifest: ok ? (m as unknown as Manifest) : null,
    diagnostics: diags,
  };
}

export class ManifestError extends AuthoringError {}
export type { Json };
