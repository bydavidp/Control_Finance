import type { Recurring, Transaction } from "./types";
import { daysInMonth, monthOf, shiftMonth, toUuid } from "./format";

export function dueDate(rule: Recurring, month: string): string {
  const day = Math.min(Math.max(1, rule.day), daysInMonth(month));
  return `${month}-${String(day).padStart(2, "0")}`;
}

function hash32(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0).toString(16).padStart(8, "0");
}

/**
 * Id estable para cada regla y mes: si dos dispositivos registran la misma
 * ocurrencia, en la nube queda una sola.
 */
export function occurrenceId(ruleId: string, month: string): string {
  return toUuid([0, 1, 2, 3].map((i) => hash32(`${i}|${ruleId}|${month}`)).join(""));
}

/** Próxima fecha pendiente de una regla. */
export const nextDue = (rule: Recurring): string => dueDate(rule, shiftMonth(rule.lastMonth, 1));

/** Registra las ocurrencias vencidas hasta hoy y devuelve las reglas al día. */
export function materialize(
  rules: Recurring[],
  today: string,
  now = Date.now(),
): { rules: Recurring[]; created: Transaction[] } {
  const created: Transaction[] = [];
  const next = rules.map((rule) => {
    if (!rule.active) return rule;
    let current = rule;
    while (nextDue(current) <= today) {
      const month = shiftMonth(current.lastMonth, 1);
      const { type, amount, category, note } = rule;
      created.push({ id: occurrenceId(rule.id, month), type, amount, category, note, date: dueDate(rule, month), createdAt: now });
      current = { ...current, lastMonth: month };
    }
    return current;
  });
  return { rules: next, created };
}

/** Al reanudar una regla no se registran los meses en que estuvo en pausa. */
export function resume(rule: Recurring, today: string): Recurring {
  const month = monthOf(today);
  const floor = dueDate(rule, month) < today ? month : shiftMonth(month, -1);
  return { ...rule, active: true, lastMonth: rule.lastMonth > floor ? rule.lastMonth : floor };
}

export function upcoming(rules: Recurring[]): Array<{ rule: Recurring; date: string }> {
  return rules
    .filter((r) => r.active)
    .map((rule) => ({ rule, date: nextDue(rule) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Gastos menos ingresos recurrentes que faltan por registrarse en el mes. */
export function committedIn(rules: Recurring[], month: string): number {
  return upcoming(rules)
    .filter((u) => monthOf(u.date) === month)
    .reduce((sum, { rule }) => sum + (rule.type === "expense" ? rule.amount : -rule.amount), 0);
}
