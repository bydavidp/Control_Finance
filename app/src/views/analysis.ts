import { store } from "../store/store";
import { categoryTotals, comparablePrevious, dailyExpenses, monthTransactions, monthlySeries, totalsOf } from "../domain/calc";
import { categoryColor } from "../domain/categories";
import { capitalize, compactMoney, currentMonth, daysInMonth, esc, money, monthName, percent, shiftMonth, signedMoney, todayISO } from "../domain/format";
import { calendarHeat, donut, monthlyBars, widthOf } from "../ui/charts";
import { setHidden, setHtml, setText } from "../ui/dom";
import type { Transaction } from "../domain/types";
import { renderPace } from "./home";
import { emptyState, txRow } from "./parts";

const MONTHS_SHOWN = 6;

type Comparable = ReturnType<typeof comparablePrevious>;

export function renderAnalysis(): void {
  const { state, ui } = store;
  if (!widthOf("#screen-analisis")) return;
  const { month } = ui;
  const list = monthTransactions(state.transactions, month);
  const before = comparablePrevious(state.transactions, month, todayISO());

  renderKpis(list, before, month);
  renderMonthly(month);
  renderPace("#pace-chart", list, month);
  renderCategories(list, before, month);

  const days = dailyExpenses(list, month);
  setHtml("#heat", calendarHeat(days, month, todayISO()));

  const top = list.filter((t) => t.type === "expense").sort((a, b) => b.amount - a.amount).slice(0, 5);
  setHtml("#top-list", top.length ? top.map((t) => txRow(t)).join("") : emptyState(`Sin gastos en ${monthName(month)}.`));
}

function tile(label: string, value: string, note: string, tone = ""): string {
  return `<div class="card kpi"><span>${label}</span><strong class="tabular">${esc(value)}</strong><small class="${tone}">${esc(note)}</small></div>`;
}

function renderKpis(list: Transaction[], before: Comparable, month: string): void {
  const now = totalsOf(list);
  const prev = totalsOf(before.list);
  const elapsed = month === currentMonth() ? Number(todayISO().slice(8)) : daysInMonth(month);
  const spendDays = dailyExpenses(list, month).filter((v) => v > 0).length;
  const change = prev.expense > 0 ? (now.expense - prev.expense) / prev.expense : null;

  setHtml("#kpis", [
    tile("Balance", signedMoney(now.balance), `${list.length} movimiento${list.length === 1 ? "" : "s"}`),
    tile("Tasa de ahorro", now.income > 0 ? percent(now.balance / now.income).replace("-", "−") : "—", now.income > 0 ? "de tus ingresos" : "sin ingresos registrados"),
    tile("Gasto total", money(now.expense),
      change === null ? `sin datos de ${before.label}` : `${change >= 0 ? "▲" : "▼"} ${percent(Math.abs(change))} vs. ${before.label}`),
    tile("Promedio diario", money(now.expense / elapsed), `${spendDays} día${spendDays === 1 ? "" : "s"} con gastos`),
  ].join(""));
}

function renderMonthly(month: string): void {
  const end = shiftMonth(month, 2) <= currentMonth() ? shiftMonth(month, 2) : currentMonth();
  const data = monthlySeries(store.state.transactions, end, MONTHS_SHOWN);
  const empty = data.every((d) => d.income === 0 && d.expense === 0);
  setHtml("#monthly-chart", empty
    ? emptyState("Aquí compararás tus ingresos y gastos mes a mes.")
    : `<ul class="legend"><li><i class="key key-in"></i>Ingresos</li><li><i class="key key-out"></i>Gastos</li></ul>
      ${monthlyBars(data, month, widthOf("#monthly-chart"))}`);
  setHidden("#monthly-table", empty);
  setHtml("#monthly-rows", data.map((d) => `
    <tr><th scope="row">${esc(capitalize(monthName(d.month)))}</th><td>${money(d.income)}</td><td>${money(d.expense)}</td><td>${signedMoney(d.balance)}</td></tr>`).join(""));
}

function renderCategories(list: Transaction[], before: Comparable, month: string): void {
  const items = categoryTotals(list);
  const total = items.reduce((s, i) => s + i.total, 0);
  setText("#cat-sub", total ? `${items.length} categoría${items.length === 1 ? "" : "s"} en ${monthName(month)}` : "");
  if (!total) {
    setHtml("#cat-chart", emptyState(`Sin gastos en ${monthName(month)}.`));
    return;
  }
  const previous = new Map(categoryTotals(before.list).map((c) => [c.name, c.total] as const));
  const rows = items.map((c) => {
    const was = previous.get(c.name) ?? 0;
    const diff = c.total - was;
    const note = was === 0 ? `sin gastos en ${before.label}` : diff === 0 ? `igual que ${before.label}` : `${diff > 0 ? "▲" : "▼"} ${compactMoney(Math.abs(diff))} vs. ${before.label}`;
    return `
      <button class="cat-row" data-action="filter-category" data-category="${esc(c.name)}" aria-label="${esc(`Ver movimientos de ${c.name}: ${money(c.total)}`)}">
        <i class="cat-key" style="background:${categoryColor("expense", c.name)}"></i>
        <span class="cat-name"><strong>${esc(c.name)}</strong><small>${esc(note)}</small></span>
        <span class="cat-num tabular"><strong>${money(c.total)}</strong><small>${percent(c.total / total)}</small></span>
      </button>`;
  }).join("");
  setHtml("#cat-chart", `${donut(items, "gastado")}<div class="cat-rows">${rows}</div>`);
}
