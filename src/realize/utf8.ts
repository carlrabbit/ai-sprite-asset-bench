// Pure UTF-8 size accounting shared by the response budgets and the event estimate.

/** Exact UTF-8 byte length of a JavaScript string (lone surrogates count as U+FFFD, 3 bytes). */
export function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i++;
      } else n += 3;
    } else n += 3;
  }
  return n;
}

/** UTF-8 bytes of a value's JSON form, so escaping (quotes, backslashes, control characters) is counted. */
export const jsonBytes = (value: unknown): number =>
  utf8Bytes(JSON.stringify(value));
