/** RFC 4180 parser with separator detection (comma, semicolon or tab). */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, "");
  const separator = detectSeparator(source);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function detectSeparator(source: string): string {
  const header = source.slice(0, source.indexOf("\n") >>> 0);
  return [",", ";", "\t"].reduce((best, candidate) =>
    header.split(candidate).length > header.split(best).length ? candidate : best,
  );
}

/** Quotes when needed, and stops spreadsheets from running a name as a formula. */
export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          if (typeof cell === "number") return String(cell);
          const safe = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
          return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(","),
    )
    .join("\n");
}
