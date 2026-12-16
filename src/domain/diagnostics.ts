// Structured diagnostics. Pure data; no host dependencies. Locations are logical: the qualified
// declaration (`<source>#<name>`) and member. Typed declarations have no line numbers, so none are
// invented.

export type Phase = "validate" | "resolve" | "evaluate";
export type Severity = "error" | "warning";

/**
 * One problem with enough context for an agent to repair the source.
 * `code` is a stable dotted identifier whose first segment names the failure family
 * (bundle, ref, decl, geometry, rig, appearance, asset, motion, composition, production).
 */
export interface Diagnostic {
  readonly severity: Severity;
  readonly phase: Phase;
  readonly code: string;
  readonly message: string;
  /** Qualified declaration id (`<source>#<name>`) the problem belongs to. */
  readonly declaration?: string;
  /** Named member inside the declaration (part, bone, track, instance ...). */
  readonly member?: string;
  readonly expected?: string;
  readonly actual?: string;
  readonly related?: readonly string[];
}

export interface DiagnosticExtras {
  declaration?: string;
  member?: string;
  expected?: string;
  actual?: string;
  related?: string[];
}

/** Collects diagnostics, dropping exact duplicates. */
export class DiagnosticSink {
  readonly list: Diagnostic[] = [];
  private readonly seen = new Set<string>();

  add(diagnostic: Diagnostic): void {
    const key = `${diagnostic.code}|${diagnostic.declaration ?? ""}|${diagnostic.member ?? ""}|${diagnostic.message}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.list.push(diagnostic);
  }

  error(
    phase: Phase,
    code: string,
    message: string,
    extras: DiagnosticExtras = {},
  ): void {
    this.add({ severity: "error", phase, code, message, ...extras });
  }

  get hasErrors(): boolean {
    return this.list.some((d) => d.severity === "error");
  }
}

/** Single human/agent readable rendering, e.g. `a.ts#can error[ref.unknown] ...`. */
export function formatDiagnostic(d: Diagnostic): string {
  const at = d.declaration
    ? `${d.declaration}${d.member ? ` / ${d.member}` : ""}`
    : "<bundle>";
  const lines = [`${at} ${d.severity}[${d.code}] (${d.phase}) ${d.message}`];
  if (d.expected !== undefined || d.actual !== undefined)
    lines.push(`  expected: ${d.expected ?? "?"}; actual: ${d.actual ?? "?"}`);
  for (const r of d.related ?? []) lines.push(`  note: ${r}`);
  return lines.join("\n");
}
