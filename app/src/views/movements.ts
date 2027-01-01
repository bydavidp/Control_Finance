import { store } from "../store/store";
import { filterTransactions, groupByDay, monthTransactions, totalsOf } from "../domain/calc";
import { CATEGORIES } from "../domain/categories";
import { capitalize, currentMonth, dateLabel, esc, money, monthName, signedMoney } from "../domain/format";
import { setHidden, setHtml, setInputValue, setText } from "../ui/dom";
import { txRow } from "./parts";

const MAX_ROWS = 300;

export function renderMonthNav(): void {
  const { month } = store.ui;
  document.querySelectorAll("[data-month-label]").forEach((el) => {
    el.textContent = capitalize(monthName(month, true));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-action='next-month']").forEach((b) => {
    b.disabled = month >= currentMonth();
  });
}

export function renderMovements(): void {
  const { state, ui } = store;
  renderMonthNav();
  const { income, expense, balance } = totalsOf(monthTransactions(state.transactions, ui.month));
  setText("#sum-in", money(income));
  setText("#sum-out", money(expense));
  setText("#sum-net", signedMoney(balance));

  document.querySelectorAll<HTMLElement>(".seg-btn[data-filter]").forEach((b) => {
    const on = b.dataset.filter === ui.filter;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  setInputValue("#search", ui.query);
  renderCategorySelect();

  const rows = filterTransactions(state.transactions, ui);
  const searching = ui.query.trim() !== "";
  setHtml("#activity-list", groupByDay(rows.slice(0, MAX_ROWS)).map((group) => `
    <section class="day-group">
      <h3 class="day-label"><span>${esc(dateLabel(group.date))}</span>${group.items.length > 1 ? `<span class="tabular">${signedMoney(totalsOf(group.items).balance)}</span>` : ""}</h3>
      ${group.items.map((t) => txRow(t, false)).join("")}
    </section>`).join(""));

  const filtered = searching || ui.category !== "" || ui.filter !== "Todas";
  setHidden("#activity-list", rows.length === 0);
  setHidden("#activity-empty", rows.length > 0);
  setText("#empty-text", filtered ? "Ningún movimiento coincide con los filtros." : "No hay movimientos en este mes.");
  setHidden("#empty-add", filtered);
  setHidden("#empty-clear", !filtered);
  setText("#count", `${rows.length} registro${rows.length === 1 ? "" : "s"}`);
  const scope = searching ? "en todos los meses" : "";
  const limit = rows.length > MAX_ROWS ? `se muestran los ${MAX_ROWS} más recientes` : "";
  const total = filtered && rows.length ? `total ${signedMoney(totalsOf(rows).balance)}` : "";
  setText("#count-note", [scope, total, limit].filter(Boolean).join(" · "));
}

function renderCategorySelect(): void {
  const { state, ui } = store;
  const known = [...CATEGORIES.expense, ...CATEGORIES.income].map((c) => c.name);
  const names = [...new Set([...known, ...state.transactions.map((t) => t.category)])].sort((a, b) => a.localeCompare(b, "es"));
  setHtml("#category-filter", `<option value="">Todas las categorías</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}`);
  const select = document.querySelector<HTMLSelectElement>("#category-filter");
  if (select) select.value = ui.category;
}
