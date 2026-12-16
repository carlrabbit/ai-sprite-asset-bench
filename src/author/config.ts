// The single authority for a configurable definition: one descriptor record gives the native
// TypeScript configuration type, the runtime validation and the planner-readable metadata.

import { bindParams } from "../authoring/params";
import type { Json, ParamSpec, ParamType, Scalar } from "../authoring/types";

export type ParamFields = Omit<ParamSpec, "name" | "type">;

export interface Descriptor<T = unknown, Optional extends boolean = boolean> {
  readonly type: ParamType;
  readonly fields: ParamFields;
  /** Type carrier only; never present at run time. */
  readonly __value?: T;
  readonly __optional?: Optional;
}

export type Schema = Readonly<Record<string, Descriptor>>;

type IsOptional<O> = O extends { default: unknown } | { required: true }
  ? false
  : true;

type ValueOf<D> = D extends Descriptor<infer T, boolean> ? T : never;

type Flat<T> = { [K in keyof T]: T[K] } & {};

/** The bound, checked configuration a factory receives. */
export type ConfigOf<S extends Schema> = Flat<
  {
    readonly [K in keyof S as S[K] extends Descriptor<unknown, false>
      ? K
      : never]: ValueOf<S[K]>;
  } & {
    readonly [K in keyof S as S[K] extends Descriptor<unknown, false>
      ? never
      : K]?: ValueOf<S[K]> | undefined;
  }
>;

/** What a caller may pass: required parameters without a default are mandatory. */
export type ConfigInput<S extends Schema> = Flat<
  {
    readonly [K in keyof S as S[K]["fields"] extends { required: true }
      ? K
      : never]: ValueOf<S[K]>;
  } & {
    readonly [K in keyof S as S[K]["fields"] extends { required: true }
      ? never
      : K]?: ValueOf<S[K]> | undefined;
  }
>;

interface Common<T> {
  readonly default?: T;
  readonly required?: boolean;
  readonly description?: string;
}
interface Ranged extends Common<number> {
  readonly min?: number;
  readonly max?: number;
}

type Made<T, O> = Descriptor<T, IsOptional<O>> & {
  readonly fields: O & ParamFields;
};

const make = <T, const O extends object>(
  type: ParamType,
  fields: O,
): Made<T, O> =>
  Object.freeze({ type, fields: Object.freeze({ ...fields }) }) as Made<T, O>;

const none = {} as Record<never, never>;

export const integer = <const O extends Ranged = typeof none>(o?: O) =>
  make<number, O>("integer", (o ?? none) as O);
export const number = <const O extends Ranged = typeof none>(o?: O) =>
  make<number, O>("number", (o ?? none) as O);
export const bool = <const O extends Common<boolean> = typeof none>(o?: O) =>
  make<boolean, O>("boolean", (o ?? none) as O);
export const string = <const O extends Common<string> = typeof none>(o?: O) =>
  make<string, O>("string", (o ?? none) as O);
export const seed = <const O extends Common<number> = typeof none>(o?: O) =>
  make<number, O>("seed", (o ?? none) as O);
export const list = <
  T = Json,
  const O extends Common<readonly T[]> = Common<readonly T[]>,
>(
  o?: O,
) => make<readonly T[], O>("list", (o ?? none) as O);
export const object = <
  T = Readonly<Record<string, Json>>,
  const O extends Common<T> = Common<T>,
>(
  o?: O,
) => make<T, O>("object", (o ?? none) as O);
export const reference = <
  const O extends Common<string> & {
    readonly refKinds?: readonly string[];
  } = typeof none,
>(
  o?: O,
) => make<string, O>("reference", (o ?? none) as O);
export const choice = <
  const V extends readonly Scalar[],
  const O extends Common<V[number]> = typeof none,
>(
  allowed: V,
  o?: O,
) =>
  make<V[number], O>("enum", {
    ...(o ?? none),
    allowed,
  } as unknown as O);

/** The parameter metadata of a schema, in declaration order. */
export function paramSpecs(schema: Schema): ParamSpec[] {
  return Object.entries(schema).map(([name, d]) => ({
    name,
    type: d.type,
    ...d.fields,
  }));
}

export type ReferenceCheck = (
  id: string,
  kinds: readonly string[] | undefined,
) => string | null;

/** Runtime binding of untrusted values: defaults, required, types, ranges, unknown names. */
export function bindSchema(
  schema: Schema,
  given: Readonly<Record<string, unknown>> | undefined,
  at: string,
  refExists?: ReferenceCheck,
): Record<string, unknown> {
  const provided = Object.fromEntries(
    Object.entries(given ?? {}).filter(([, v]) => v !== undefined),
  ) as Record<string, Json>;
  return bindParams(paramSpecs(schema), provided, at, refExists);
}
