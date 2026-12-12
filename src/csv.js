function quoteCell(value) {
  const raw = String(value ?? "").replace(/[\r\n\t]+/g, " ");
  const safe = /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function encodeCsv(header, values) {
  return "\uFEFF" + [header, ...values].map(cells => cells.map(quoteCell).join(",")).join("\r\n") + "\r\n";
}
