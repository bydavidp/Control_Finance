import { store } from "../store/store";
import { budgetStatuses, monthTransactions } from "../domain/calc";
import { currentMonth, dateLabel, esc, money, percent } from "../domain/format";
import { nextDue } from "../domain/recurring";
import { cloud } from "../cloud/status";
import { setHidden, setHtml, setText } from "../ui/dom";
import { budgetRow, catIcon, emptyState, signed } from "./parts";

export function renderPlan(): void {
  const { transactions, prefs } = store.state;
  const list = monthTransactions(transactions, currentMonth());
  const budgets = budgetStatuses(list, prefs.budgets);
  const limit = budgets.reduce((s, b) => s + b.limit, 0);
  const spent = budgets.reduce((s, b) => s + b.spent, 0);
  setText("#budget-total", limit ? `${money(spent)} de ${money(limit)} · ${percent(spent / limit)}` : "Límites mensuales por categoría");
  setHtml("#budget-list", budgets.length
    ? budgets.map(budgetRow).join("")
    : emptyState("Aún no tienes presupuestos. Define un límite y te avisamos cuando te acerques."));
  setText("#budget-edit", budgets.length ? "Editar" : "Crear");

  const rules = [...prefs.recurring].sort((a, b) => Number(b.active) - Number(a.active) || a.day - b.day);
  const active = rules.filter((r) => r.active);
  const sum = (type: string): number => active.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0);
  setText("#recurring-total", active.length ? `${money(sum("expense"))} en gastos y ${money(sum("income"))} en ingresos al mes` : "Se registran solos cada mes");
  setHtml("#recurring-list", rules.length ? rules.map((r) => `
    <button class="tx${r.active ? "" : " is-paused"}" data-action="edit-recurring" data-rule="${esc(r.id)}">
      ${catIcon(r.type, r.category)}
      <span class="tx-body">
        <span class="tx-title">${esc(r.note)}</span>
        <span class="tx-sub">${r.active ? `Día ${r.day} · próximo: ${esc(dateLabel(nextDue(r)))}` : "En pausa"}</span>
      </span>
      <span class="tx-amount ${r.type}">${signed(r.type, r.amount)}</span>
    </button>`).join("") : emptyState("Añade tu arriendo, tu salario o tus suscripciones y olvídate de registrarlos."));

  setHidden("#prefs-notice", !(cloud.uid && cloud.prefsSupported === false));
}
