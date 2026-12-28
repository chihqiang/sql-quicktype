/**
 * Normalize SQL without touching string literals or comments:
 * collapse repeated semicolons outside literals/comments and trim outer whitespace
 */
export function normalizeSQL(sql: string): string {
  const source = sql.trim();
  let result = '';
  let quote: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      result += ch;
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
      }
      continue;
    }

    if (inBlockComment) {
      result += ch;
      if (ch === '*' && next === '/') {
        result += next;
        i++;
        inBlockComment = false;
      }
      continue;
    }

    if (quote) {
      if (quote === '[') {
        result += ch;
        if (ch === ']') {
          if (next === ']') {
            result += next;
            i++;
          } else {
            quote = null;
          }
        }
        continue;
      }
      result += ch;
      if (ch === '\\' && next !== undefined) {
        result += next;
        i++;
      } else if (ch === quote) {
        if (next === quote) {
          result += next;
          i++;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      quote = ch;
      result += ch;
      continue;
    }

    if (
      ch === '-' &&
      next === '-' &&
      (source[i + 2] === undefined || /\s/.test(source[i + 2]))
    ) {
      inLineComment = true;
      result += ch;
      continue;
    }

    if (ch === '#') {
      inLineComment = true;
      result += ch;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      result += ch + next;
      i++;
      continue;
    }

    if (ch === ';') {
      let j = i + 1;
      let duplicate = false;
      while (j < source.length) {
        const char = source[j];
        if (/\s/.test(char)) {
          j++;
        } else if (char === ';') {
          duplicate = true;
          j++;
        } else {
          break;
        }
      }
      result += ';';
      if (duplicate) {
        i = j - 1;
      }
      continue;
    }

    result += ch;
  }

  return result;
}

/**
 * Decode SQL string escaping ('' -> ', \' -> ', \\ -> \)
 */
export function unescapeSQLString(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const next = value[i + 1];

    if (ch === "'" && next === "'") {
      result += "'";
      i++;
      continue;
    }

    if (ch === '\\' && next !== undefined) {
      if (next === "'" || next === '"' || next === '\\') {
        result += next;
        i++;
        continue;
      }
    }

    result += ch;
  }
  return result;
}

/**
 * Normalize a table/column comment value from a raw parser value
 */
export function normalizeComment(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }

  let value = raw.trim();
  if (value.length >= 2) {
    const quote = value[0];
    if ((quote === "'" || quote === '"') && value[value.length - 1] === quote) {
      value = value.slice(1, -1);
    }
  }

  return unescapeSQLString(value);
}
