// A small, strict CSV reader and writer (RFC 4180) for the bulk screens.
// Strict on purpose: a header row is required and every row must have as
// many fields as the header, so a malformed file is refused instead of
// being half-imported.
//
// The delimiter is a comma. A field may be quoted with `"`, a doubled `""`
// inside quotes is a literal quote, and rows end with `\n` or `\r\n`. A
// leading byte order mark is skipped.

export class CsvParseError extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(`CSV line ${line}: ${message}`);
    this.name = "CsvParseError";
  }
}

/**
 * Parses CSV text into one object per row, keyed by the header's column
 * names. Blank lines are skipped. Throws `CsvParseError` for empty
 * input, a row with the wrong number of fields, or a quote that is never
 * closed.
 */
export function parseCsv(text: string): Record<string, string>[] {
  // Spreadsheet programs start a UTF-8 file with a byte order mark, which
  // would otherwise become part of the first column's name.
  const rows = parseRows(text.startsWith("\uFEFF") ? text.slice(1) : text);
  if (rows.length === 0) {
    throw new CsvParseError("input is empty (need at least a header row)", 1);
  }
  const header = rows[0]!;
  const out: Record<string, string>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length === 1 && row[0] === "") continue; // a blank line
    if (row.length !== header.length) {
      throw new CsvParseError(
        `expected ${header.length} columns, got ${row.length}`,
        i + 1,
      );
    }
    const obj: Record<string, string> = {};
    for (let c = 0; c < header.length; c++) {
      obj[header[c]!] = row[c] ?? "";
    }
    out.push(obj);
  }
  return out;
}

/**
 * Writes objects as CSV. The columns are the keys of the first object, in
 * its order. Null and undefined become empty fields; a value holding a
 * comma, a quote or a line break is quoted.
 */
export function serializeCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const lines: string[] = [headers.map(quoteField).join(",")];
  for (const row of rows) {
    const cells = headers.map((h) => quoteField(stringify(row[h])));
    lines.push(cells.join(","));
  }
  return lines.join("\r\n");
}

function stringify(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function quoteField(s: string): string {
  if (s === "") return "";
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function parseRows(text: string): string[][] {
  if (text.length === 0) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let i = 0;

  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          // A doubled quote stands for one quote.
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      if (ch === "\n") line++;
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      // \r\n is one line ending.
      if (ch === "\r" && text[i + 1] === "\n") i += 2;
      else i++;
      line++;
      continue;
    }
    field += ch;
    i++;
  }

  if (inQuotes) {
    throw new CsvParseError("unterminated quoted field", line);
  }

  // The last row, when the text does not end with a line break.
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}
