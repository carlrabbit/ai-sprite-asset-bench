// Logical-line scanner: indentation, comments, blank lines and token splitting.
// Keeps raw map rows untouched (the parser decides when a line is a raw row).

import {
  type DiagnosticExtras,
  type DiagnosticSink,
  type Span,
  spanOf,
} from "./diagnostics";

export interface LogicalLine {
  readonly line: number;
  /** 1-based column of the first content character. */
  readonly column: number;
  /** Nesting level (4 spaces per level). */
  readonly level: number;
  /** Content after indentation with the comment and trailing whitespace removed. Never empty. */
  readonly text: string;
}

export interface Token {
  readonly text: string;
  readonly column: number;
  readonly endColumn: number;
  readonly isString: boolean;
  /** Decoded value for string tokens. */
  readonly value: string;
}

/** Thrown inside the parser for a recoverable syntax problem on one line. */
export class SyntaxFail extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly span: Span,
    readonly extras: DiagnosticExtras = {},
    /** Already explained by an earlier diagnostic: abandon the construct without reporting again. */
    readonly silent = false,
  ) {
    super(message);
  }
}

function cutComment(s: string): string {
  let inString = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "/" && s[i + 1] === "/") return s.slice(0, i);
  }
  return s;
}

/**
 * Splits source into logical lines. Accepts LF and CRLF and a final line without a newline.
 * Blank and comment-only lines are dropped (they never change nesting).
 */
export function scanLines(
  document: string,
  source: string,
  sink: DiagnosticSink,
): LogicalLine[] {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const out: LogicalLine[] = [];
  const physical = text.split("\n");
  for (let n = 0; n < physical.length; n++) {
    let raw = physical[n] ?? "";
    const lineNo = n + 1;
    if (raw.endsWith("\r")) raw = raw.slice(0, -1);
    const stray = raw.indexOf("\r");
    if (stray >= 0) {
      sink.error(
        "parse",
        "syntax.bare-carriage-return",
        "carriage return must be followed by a line feed (accepted line endings are LF and CRLF)",
        spanOf(document, lineNo, stray + 1, stray + 2),
      );
      continue;
    }
    let i = 0;
    let spaces = 0;
    let sawTab = false;
    while (raw[i] === " " || raw[i] === "\t") {
      if (raw[i] === "\t") {
        sawTab = true;
        spaces += 4;
      } else spaces++;
      i++;
    }
    const content = cutComment(raw.slice(i)).replace(/[ \t]+$/, "");
    if (content === "") continue;
    if (sawTab) {
      sink.error(
        "parse",
        "syntax.tab-indentation",
        "tabs are not allowed in indentation; use four spaces per nesting level",
        spanOf(document, lineNo, 1, i + 1),
      );
    } else if (spaces % 4 !== 0) {
      sink.error(
        "parse",
        "syntax.indentation",
        `indentation must be a multiple of four spaces (found ${spaces})`,
        spanOf(document, lineNo, 1, i + 1),
        { expected: "multiple of 4 spaces", actual: `${spaces} spaces` },
      );
    }
    out.push({
      line: lineNo,
      column: i + 1,
      level: Math.floor(spaces / 4),
      text: content,
    });
  }
  return out;
}

/** Splits one logical line into whitespace-separated tokens; strings may contain spaces. */
export function tokenizeLine(document: string, line: LogicalLine): Token[] {
  const s = line.text;
  const tokens: Token[] = [];
  const col = (i: number) => line.column + i;
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
      if (j >= s.length) {
        throw new SyntaxFail(
          "syntax.unterminated-string",
          "unterminated string (strings are single-line and double-quoted)",
          spanOf(document, line.line, col(i), col(s.length)),
        );
      }
      const raw = s.slice(i, j + 1);
      let value: string;
      try {
        value = JSON.parse(raw) as string;
      } catch {
        throw new SyntaxFail(
          "syntax.invalid-string",
          `invalid string literal ${raw} (JSON-style escapes only)`,
          spanOf(document, line.line, col(i), col(j + 1)),
        );
      }
      const after = s[j + 1];
      if (after !== undefined && after !== " " && after !== "\t") {
        throw new SyntaxFail(
          "syntax.unexpected-text",
          "text directly after a closing quote; separate tokens with whitespace",
          spanOf(document, line.line, col(j + 1), col(j + 2)),
        );
      }
      tokens.push({
        text: raw,
        column: col(i),
        endColumn: col(j + 1),
        isString: true,
        value,
      });
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < s.length && s[j] !== " " && s[j] !== "\t") {
      if (s[j] === '"') {
        throw new SyntaxFail(
          "syntax.unexpected-quote",
          "a quote may only begin a string token, not appear inside another token",
          spanOf(document, line.line, col(j), col(j + 1)),
        );
      }
      j++;
    }
    tokens.push({
      text: s.slice(i, j),
      column: col(i),
      endColumn: col(j),
      isString: false,
      value: "",
    });
    i = j;
  }
  return tokens;
}
