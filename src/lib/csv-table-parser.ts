/**
 * CSV Table Parser
 * Pure functions untuk parsing CSV → HTML table (zero I/O, testable).
 */

/** Parse CSV text dengan quote handling (RFC 4180-ish). */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === "," || ch === ";") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) rows.push(row);
  return rows;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Convert 2D array ke HTML table (baris pertama = header). */
export function rowsToTableHtml(
  rows: Array<Array<string | number | boolean>>
): string {
  const filled = rows.filter((row) =>
    row.some((cell) => String(cell ?? "").trim() !== "")
  );
  if (filled.length === 0) return "";
  const width = Math.max(...filled.map((row) => row.length));
  const pad = (row: Array<string | number | boolean>) => {
    const next = row.map((cell) => escapeHtml(String(cell ?? "").trim()));
    while (next.length < width) next.push("");
    return next;
  };
  const [header, ...body] = filled.map(pad);
  const head = `<thead><tr>${header.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead>`;
  const bodyHtml = body
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("");
  return `<table class="academic-table" style="border-collapse:collapse;width:100%">${head}<tbody>${bodyHtml}</tbody></table><p><br></p>`;
}

/** Parse CSV text → HTML table (convenience wrapper). */
export function csvToTableHtml(csvText: string): string {
  return rowsToTableHtml(parseCsvRows(csvText));
}
