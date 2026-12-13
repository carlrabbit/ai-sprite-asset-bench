// Source locations and structured diagnostics. Pure data; no host dependencies.

/** A source range. Lines and columns are 1-based; columns count UTF-16 code units; end is exclusive. */
export interface Span {
  readonly document: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export type Phase = "parse" | "resolve" | "evaluate";
export type Severity = "error" | "warning";

export interface RelatedInfo {
  readonly message: string;
  readonly span: Span | null;
}

/**
 * One problem with enough context for an agent to repair the source.
 * `code` is a stable dotted identifier whose first segment names the failure family
 * (syntax, import, ref, decl, param, geometry, rig, appearance, motion, composition,
 * production, workspace).
 */
export interface Diagnostic {
  readonly severity: Severity;
  readonly phase: Phase;
  readonly code: string;
  readonly message: string;
  readonly span: Span | null;
  /** Qualified declaration id (`<document>#<name>`) the problem belongs to. */
  readonly declaration?: string;
  /** Named member inside the declaration (part, bone, track, instance ...). */
  readonly member?: string;
  readonly expected?: string;
  readonly actual?: string;
  readonly related?: readonly RelatedInfo[];
}

export interface DiagnosticExtras {
  declaration?: string;
  member?: string;
  expected?: string;
  actual?: string;
  related?: RelatedInfo[];
}

export function spanOf(
  document: string,
  line: number,
  column: number,
  endColumn: number,
  endLine = line,
): Span {
  return { document, line, column, endLine, endColumn };
}

export function joinSpans(a: Span, b: Span): Span {
  return {
    document: a.document,
    line: a.line,
    column: a.column,
    endLine: b.endLine,
    endColumn: b.endColumn,
  };
}

/** Collects diagnostics, dropping exact duplicates. */
export class DiagnosticSink {
  readonly list: Diagnostic[] = [];
  private readonly seen = new Set<string>();

  add(diagnostic: Diagnostic): void {
    const s = diagnostic.span;
    const key = `${diagnostic.severity}|${diagnostic.code}|${diagnostic.message}|${
      s ? `${s.document}:${s.line}:${s.column}:${s.endLine}:${s.endColumn}` : ""
    }`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.list.push(diagnostic);
  }

  error(
    phase: Phase,
    code: string,
    message: string,
    span: Span | null,
    extras: DiagnosticExtras = {},
  ): void {
    this.add({ severity: "error", phase, code, message, span, ...extras });
  }

  warning(
    phase: Phase,
    code: string,
    message: string,
    span: Span | null,
    extras: DiagnosticExtras = {},
  ): void {
    this.add({ severity: "warning", phase, code, message, span, ...extras });
  }

  get errorCount(): number {
    return this.list.filter((d) => d.severity === "error").length;
  }

  get hasErrors(): boolean {
    return this.list.some((d) => d.severity === "error");
  }
}

export function formatSpan(span: Span | null): string {
  return span ? `${span.document}:${span.line}:${span.column}` : "<workspace>";
}

/** Single human/agent readable rendering, e.g. `a.voxel:3:9 error[ref.unknown] ...`. */
export function formatDiagnostic(d: Diagnostic): string {
  const lines = [
    `${formatSpan(d.span)} ${d.severity}[${d.code}] (${d.phase}) ${d.message}`,
  ];
  if (d.declaration)
    lines.push(`  in ${d.declaration}${d.member ? ` / ${d.member}` : ""}`);
  if (d.expected !== undefined || d.actual !== undefined) {
    lines.push(`  expected: ${d.expected ?? "?"}; actual: ${d.actual ?? "?"}`);
  }
  for (const r of d.related ?? [])
    lines.push(`  note: ${r.message} (${formatSpan(r.span)})`);
  return lines.join("\n");
}
