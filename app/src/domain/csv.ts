import type { Transaction } from "./types";
import { byDateDesc } from "./calc";

/** Escapa una celda. El apóstrofo evita que Excel ejecute textos como fórmulas. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV con punto y coma y BOM: Excel en español lo abre con las columnas y tildes correctas. */
export function toCsv(list: Transaction[]): string {
  const rows = [...list].sort(byDateDesc).map((t) => [
    t.date,
    t.type === "income" ? "Ingreso" : "Gasto",
    cell(t.category),
    cell(t.note),
    String(t.type === "income" ? t.amount : -t.amount),
  ].join(";"));
  return "\uFEFF" + ["Fecha;Tipo;Categoría;Descripción;Monto", ...rows].join("\r\n") + "\r\n";
}
