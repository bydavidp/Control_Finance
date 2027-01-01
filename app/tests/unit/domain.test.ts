import { describe, expect, it } from "vitest";
import {
  budgetStatuses, comparablePrevious, dailyAllowance, filterTransactions, monthlySeries, suggestCategory,
} from "../../src/domain/calc";
import { toCsv } from "../../src/domain/csv";
import { isUuid, parseAmount } from "../../src/domain/format";
import { committedIn, dueDate, materialize, occurrenceId, resume } from "../../src/domain/recurring";
import { normalizePrefs, normalizeState, withValidIds } from "../../src/store/storage";
import { niceTicks } from "../../src/ui/charts";
import type { Recurring, Transaction } from "../../src/domain/types";

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: crypto.randomUUID(), type: "expense", amount: 1000, category: "Comida", note: "Café", date: "2026-03-10", createdAt: 0, ...over,
});
const rule = (over: Partial<Recurring> = {}): Recurring => ({
  id: "r1", type: "expense", amount: 500, category: "Hogar", note: "Arriendo", day: 31, lastMonth: "2026-01", active: true, ...over,
});

describe("montos", () => {
  it.each([["25.000", 25000], ["25,000", 25000], ["25.000,50", 25000], ["$ 1.234.567", 1234567], ["1,234,567", 1234567], ["25.000,", 25000], ["abc", 0], ["-5", 5]])(
    "interpreta %s", (text, value) => expect(parseAmount(text)).toBe(value));
});

describe("recurrentes", () => {
  it("usa el último día en meses cortos", () => {
    expect(dueDate(rule(), "2026-02")).toBe("2026-02-28");
    expect(dueDate(rule(), "2028-02")).toBe("2028-02-29");
  });
  it("registra todos los meses vencidos y cruza el año", () => {
    const { created, rules } = materialize([rule({ lastMonth: "2025-11", day: 5 })], "2026-02-04");
    expect(created.map((t) => t.date)).toEqual(["2025-12-05", "2026-01-05"]);
    expect(rules[0]?.lastMonth).toBe("2026-01");
  });
  it("no repite lo ya registrado ni toca las pausadas", () => {
    const first = materialize([rule({ day: 1 })], "2026-02-10");
    expect(materialize(first.rules, "2026-02-10").created).toEqual([]);
    expect(materialize([rule({ day: 1, active: false })], "2026-06-10").created).toEqual([]);
  });
  it("genera el mismo UUID en cualquier dispositivo", () => {
    expect(occurrenceId("a", "2026-01")).toBe(occurrenceId("a", "2026-01"));
    expect(occurrenceId("a", "2026-01")).not.toBe(occurrenceId("a", "2026-02"));
    expect(isUuid(occurrenceId("a", "2026-01"))).toBe(true);
  });
  it("al reanudar no rellena la pausa", () => {
    const back = resume(rule({ day: 20, active: false, lastMonth: "2026-01" }), "2026-06-10");
    expect(materialize([back], "2026-06-10").created).toEqual([]);
    expect(materialize([back], "2026-06-20").created).toHaveLength(1);
  });
  it("calcula lo comprometido del mes", () => {
    expect(committedIn([rule({ day: 20 }), rule({ id: "r2", type: "income", amount: 200, day: 25 })], "2026-02")).toBe(300);
  });
});

describe("cálculos", () => {
  it("compara el mes en curso hasta el mismo día", () => {
    const list = [tx({ date: "2026-02-10" }), tx({ date: "2026-02-20" })];
    expect(comparablePrevious(list, "2026-03", "2026-03-10")).toMatchObject({ label: "1–10 feb", list: [{ date: "2026-02-10" }] });
    expect(comparablePrevious(list, "2026-03", "2026-04-02").list).toHaveLength(2);
    expect(comparablePrevious(list, "2026-03", "2026-03-31").label).toBe("febrero");
  });
  it("clasifica presupuestos", () => {
    const levels = (spent: number) => budgetStatuses([tx({ amount: spent })], { Comida: 1000 })[0]?.level;
    expect([levels(799), levels(800), levels(1000), levels(1001)]).toEqual(["ok", "near", "near", "over"]);
  });
  it("reparte lo disponible entre los días que quedan", () => {
    expect(dailyAllowance(1000, 200, 300, "2026-03-27")).toEqual({ free: 500, daysLeft: 5, perDay: 100 });
    expect(dailyAllowance(100, 200, 0, "2026-03-31")).toMatchObject({ daysLeft: 1, perDay: -100 });
  });
  it("la serie mensual cruza el año", () => {
    expect(monthlySeries([tx({ date: "2025-12-31" })], "2026-01", 2).map((m) => [m.month, m.expense])).toEqual([["2025-12", 1000], ["2026-01", 0]]);
  });
  it("busca sin tildes, por monto y en todos los meses", () => {
    const list = [tx(), tx({ note: "Taxi", amount: 42300, date: "2025-01-01" })];
    const find = (query: string) => filterTransactions(list, { month: "2026-03", filter: "Todas", category: "", query }).map((t) => t.note);
    expect(find("cafe")).toEqual(["Café"]);
    expect(find("42.300")).toEqual(["Taxi"]);
    expect(find("")).toEqual(["Café"]);
    expect(find("$")).toEqual([]);
  });
  it("sugiere la última categoría usada", () => {
    expect(suggestCategory([tx({ category: "Ocio", date: "2026-03-11" }), tx()], "expense", "CAFE")).toBe("Ocio");
  });
  it("las marcas del eje cubren el máximo", () => {
    for (const max of [1, 999, 4870000, 12345678]) expect(niceTicks(max).at(-1)).toBeGreaterThanOrEqual(max);
  });
});

describe("datos guardados", () => {
  it("lee el formato anterior, sin presupuestos ni recurrentes", () => {
    const state = normalizeState({ version: 1, onboarded: true, settings: { name: "Ana", goal: 5 }, transactions: [tx()], pending: [] });
    expect(state).toMatchObject({ prefs: { budgets: {}, recurring: [] }, prefsDirty: false });
    expect(state?.transactions).toHaveLength(1);
  });
  it("descarta preferencias inválidas", () => {
    expect(normalizePrefs({ budgets: { Comida: 100, Ocio: -1, Hogar: "x" }, recurring: [null, { amount: 0 }, { amount: 5, day: 99, lastMonth: "2026-13" }] }))
      .toMatchObject({ budgets: { Comida: 100 }, recurring: [{ amount: 5, day: 31 }] });
  });
  it("repara ids repetidos o inválidos al importar", () => {
    const a = tx();
    const ids = withValidIds([a, { ...a }, tx({ id: "tx-1" })]).map((t) => t.id);
    expect(ids[0]).toBe(a.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every(isUuid)).toBe(true);
  });
  it("el CSV neutraliza fórmulas y escapa separadores", () => {
    const csv = toCsv([tx({ note: '=SUMA(1);"x"' })]);
    expect(csv).toContain(`"'=SUMA(1);""x"""`);
    expect(csv).toContain(";-1000\r\n");
  });
});
