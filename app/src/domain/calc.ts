import type { Filter, Transaction, TxType } from "./types";
import { daysInMonth, fold, monthName, monthOf, shiftMonth } from "./format";

export interface Totals {
  income: number;
  expense: number;
  balance: number;
}

export const byDateDesc = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.createdAt - a.createdAt;

export function monthTransactions(all: Transaction[], month: string): Transaction[] {
  return all.filter((t) => monthOf(t.date) === month).sort(byDateDesc);
}

export function totalsOf(list: Transaction[]): Totals {
  let income = 0;
  let expense = 0;
  for (const t of list) {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, balance: income - expense };
}

export function goalProgress(balance: number, goal: number): { saved: number; pct: number } {
  const saved = Math.max(0, balance);
  const pct = goal > 0 ? Math.min(100, (saved / goal) * 100) : 0;
  return { saved, pct };
}

export function groupByDay(list: Transaction[]): Array<{ date: string; items: Transaction[] }> {
  const groups: Array<{ date: string; items: Transaction[] }> = [];
  for (const t of list) {
    const last = groups[groups.length - 1];
    if (last && last.date === t.date) last.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  }
  return groups;
}

/**
 * Movimientos del mes anterior con los que es justo comparar. Si `month` está en
 * curso, solo hasta el mismo día: un mes a medias no se compara con uno completo.
 */
export function comparablePrevious(all: Transaction[], month: string, today: string): { list: Transaction[]; label: string } {
  const before = shiftMonth(month, -1);
  const list = monthTransactions(all, before);
  const day = Number(today.slice(8, 10));
  if (month !== monthOf(today) || day >= daysInMonth(before)) return { list, label: monthName(before) };
  const short = monthName(before).slice(0, 3);
  return {
    list: list.filter((t) => Number(t.date.slice(8, 10)) <= day),
    label: day === 1 ? `1 ${short}` : `1–${day} ${short}`,
  };
}

export function distinctMonths(all: Transaction[]): number {
  return new Set(all.map((t) => monthOf(t.date))).size;
}


/** Total por categoría, de mayor a menor. */
export function categoryTotals(list: Transaction[], type: TxType = "expense"): Array<{ name: string; total: number }> {
  const totals = new Map<string, number>();
  for (const t of list) {
    if (t.type === type) totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount);
  }
  return [...totals].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
}

/** Ingresos y gastos de los `count` meses que terminan en `endMonth`. */
export function monthlySeries(all: Transaction[], endMonth: string, count: number): Array<{ month: string } & Totals> {
  return Array.from({ length: count }, (_, i) => {
    const month = shiftMonth(endMonth, i - count + 1);
    return { month, ...totalsOf(all.filter((t) => monthOf(t.date) === month)) };
  });
}

export function dailyExpenses(list: Transaction[], month: string): number[] {
  const days: number[] = Array.from({ length: daysInMonth(month) }, () => 0);
  for (const t of list) {
    if (t.type !== "expense" || monthOf(t.date) !== month) continue;
    const i = Number(t.date.slice(8, 10)) - 1;
    days[i] = (days[i] ?? 0) + t.amount;
  }
  return days;
}

export function cumulative(values: number[]): number[] {
  let sum = 0;
  return values.map((v) => (sum += v));
}

export type BudgetLevel = "ok" | "near" | "over";

export interface BudgetStatus {
  name: string;
  limit: number;
  spent: number;
  ratio: number;
  level: BudgetLevel;
}

/** Estado de cada presupuesto, del más comprometido al menos. */
export function budgetStatuses(list: Transaction[], budgets: Record<string, number>): BudgetStatus[] {
  const spent = new Map(categoryTotals(list).map((c) => [c.name, c.total] as const));
  return Object.entries(budgets)
    .filter(([, limit]) => limit > 0)
    .map(([name, limit]) => {
      const used = spent.get(name) ?? 0;
      const ratio = used / limit;
      const level: BudgetLevel = ratio > 1 ? "over" : ratio >= 0.8 ? "near" : "ok";
      return { name, limit, spent: used, ratio, level };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

/**
 * Cuánto se puede gastar por día en lo que queda del mes sin perder la meta de ahorro.
 * `committed` son los gastos recurrentes que faltan por registrarse, menos los ingresos.
 */
export function dailyAllowance(balance: number, goal: number, committed: number, today: string): { perDay: number; daysLeft: number; free: number } {
  const daysLeft = daysInMonth(monthOf(today)) - Number(today.slice(8, 10)) + 1;
  const free = balance - goal - committed;
  return { free, daysLeft, perDay: free / daysLeft };
}

export interface ListQuery {
  month: string;
  filter: Filter;
  category: string;
  query: string;
}

/** Movimientos que cumplen los filtros. Con texto de búsqueda se miran todos los meses. */
export function filterTransactions(all: Transaction[], q: ListQuery): Transaction[] {
  const words = fold(q.query).split(/\s+/).filter(Boolean);
  const type: TxType | null = q.filter === "Todas" ? null : q.filter === "Ingresos" ? "income" : "expense";
  return all
    .filter((t) => {
      if (!words.length && monthOf(t.date) !== q.month) return false;
      if (type && t.type !== type) return false;
      if (q.category && t.category !== q.category) return false;
      if (!words.length) return true;
      const haystack = `${fold(t.note)} ${fold(t.category)} ${t.amount}`;
      return words.every((w) => haystack.includes(w) || haystack.includes(w.replace(/[.$]/g, "") || w));
    })
    .sort(byDateDesc);
}

/** Categoría usada la última vez con la misma descripción. */
export function suggestCategory(all: Transaction[], type: TxType, note: string): string | null {
  const key = fold(note);
  if (key.length < 3) return null;
  return all.filter((t) => t.type === type && fold(t.note) === key).sort(byDateDesc)[0]?.category ?? null;
}
