// Flatten nested JSON objects into a dotted-column CSV table.
// Reads every /input/<id>.in, writes /output/<id>.out.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

function esc(s: string): string {
  if (
    s.indexOf(",") < 0 &&
    s.indexOf('"') < 0 &&
    s.indexOf("\n") < 0 &&
    s.indexOf("\r") < 0
  ) {
    return s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

function solve(text: string): string {
  const rows = JSON.parse(text) as Record<string, unknown>[];
  const colId = new Map<string, number>();
  const names: string[] = [];
  // Per row: flat [tentativeColumnId, escapedCell, tentativeColumnId, ...]
  const flat: (number | string)[][] = new Array(rows.length);

  const walk = (
    obj: Record<string, unknown>,
    prefix: string,
    out: (number | string)[],
  ): void => {
    for (const key in obj) {
      const value = obj[key];
      const name = prefix === "" ? key : prefix + "." + key;
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        walk(value as Record<string, unknown>, name, out);
      } else {
        let id = colId.get(name);
        if (id === undefined) {
          id = names.length;
          colId.set(name, id);
          names.push(name);
        }
        let cell: string;
        if (value === null) cell = "";
        else if (typeof value === "string") cell = esc(value);
        else if (Array.isArray(value)) cell = esc(JSON.stringify(value));
        else cell = String(value); // number or boolean, JSON form
        out.push(id, cell);
      }
    }
  };

  for (let r = 0; r < rows.length; r++) {
    const out: (number | string)[] = [];
    walk(rows[r], "", out);
    flat[r] = out;
  }

  // Header order is JavaScript's default string sort (UTF-16 code units).
  const sorted = names.slice().sort();
  const finalPos = new Int32Array(names.length);
  for (let i = 0; i < sorted.length; i++) {
    finalPos[colId.get(sorted[i]) as number] = i;
  }
  const ncols = sorted.length;

  const lines: string[] = new Array(rows.length + 1);
  lines[0] = sorted.map(esc).join(",");
  for (let r = 0; r < rows.length; r++) {
    const out = flat[r];
    if (ncols === 0) {
      lines[r + 1] = "";
      continue;
    }
    // Collect this row's cells by final column position, then emit sparsely.
    const pairs: [number, string][] = [];
    for (let i = 0; i < out.length; i += 2) {
      pairs.push([finalPos[out[i] as number], out[i + 1] as string]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    let line = "";
    let pos = 0; // next field index still to emit
    for (const [col, cell] of pairs) {
      // Commas for the empty fields before col, plus the separator
      // after the previous cell when there is one.
      const commas = col - pos + (pos > 0 ? 1 : 0);
      if (commas > 0) line += ",".repeat(commas);
      line += cell;
      pos = col + 1;
    }
    // Trailing empty fields: one comma before each, except that a row
    // with no cells at all is ncols empty fields joined by ncols-1 commas.
    if (pos < ncols) line += ",".repeat(ncols - pos - (pos === 0 ? 1 : 0));
    lines[r + 1] = line;
  }
  return lines.join("\n") + "\n";
}

mkdirSync("/output", { recursive: true });
for (const file of readdirSync("/input")) {
  if (!file.endsWith(".in")) continue;
  const text = readFileSync("/input/" + file, "utf8");
  writeFileSync("/output/" + file.slice(0, -3) + ".out", solve(text));
}
