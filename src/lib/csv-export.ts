/** Fulls en CSV que obren bé tant l'Excel com el Google Sheets. */
export type CsvStyle = { separator: "," | ";"; decimal: "." | "," };
export type CsvCell = string | null | undefined | { number: string | null };

/** L'Excel en català espera punt i coma i coma decimal; en anglès i hebreu, coma i punt. */
export const csvStyle = (locale: string): CsvStyle => (locale === "ca" ? { separator: ";", decimal: "," } : { separator: ",", decimal: "." });

function cell(value: CsvCell, style: CsvStyle): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (value.number === null) return "";
    const trimmed = value.number.includes(".") ? value.number.replace(/(\.\d\d\d*?)0+$/, "$1") : value.number;
    return trimmed.replace(".", style.decimal);
  }
  // Un text que comença així, el full l'executaria com a fórmula (i els conceptes d'un grup els pot escriure algú altre).
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /["\n\r;,]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csvTable(header: string[], rows: CsvCell[][], style: CsvStyle): string {
  // El BOM fa que l'Excel llegeixi bé els accents i l'hebreu.
  return "\uFEFF" + [header, ...rows].map((r) => r.map((c) => cell(c, style)).join(style.separator)).join("\r\n") + "\r\n";
}
