import { store } from "../store/store";
import {
  budgetStatuses, dailyAllowance, dailyExpenses, comparablePrevious, goalProgress, monthTransactions, totalsOf,
} from "../domain/calc";
import { committedIn, upcoming } from "../domain/recurring";
import { currentMonth, dateLabel, daysInMonth, esc, initials, money, monthName, percent, shiftMonth, signedMoney, todayISO } from "../domain/format";
import { setHidden, setHtml, setText } from "../ui/dom";
import { paceLines, widthOf } from "../ui/charts";
import type { Transaction } from "../domain/types";
import { budgetRow, catIcon, emptyState, signed, txRow } from "./parts";

export function renderHome(): void {
  const { state } = store;
  const month = currentMonth();
  const today = todayISO();
  const list = monthTransactions(state.transactions, month);
  const { income, expense, balance } = totalsOf(list);

  setText("#hero-label", `Balance de ${monthName(month)}`);
  setText("#balance", signedMoney(balance));
  setText("#hero-in", money(income));
  setText("#hero-out", money(expense));
  const used = income > 0 ? expense / income : expense > 0 ? 1 : 0;
  const meter = document.getElementById("hero-meter");
  if (meter) meter.style.width = `${Math.min(100, used * 100)}%`;
  setText("#hero-used", income > 0
    ? `Has gastado el ${percent(used)} de tus ingresos`
    : expense > 0 ? "Aún no registras ingresos este mes" : "Registra tu primer movimiento del mes");

  renderTrend(balance, month);
  renderGoal(balance, month, today);
  renderPace("#home-pace", list, month);

  const recent = list.slice(0, 5);
  setHtml("#home-list", recent.map((t) => txRow(t)).join(""));
  setHidden("#home-list", recent.length === 0);
  setHidden("#home-empty", recent.length > 0);

  const budgets = budgetStatuses(list, state.prefs.budgets).slice(0, 3);
  setHtml("#home-budgets", budgets.length
    ? budgets.map(budgetRow).join("")
    : emptyState("Ponle un límite mensual a las categorías que quieras cuidar.", '<button class="link" data-action="edit-budgets">Crear presupuestos</button>'));

  const next = upcoming(state.prefs.recurring).slice(0, 4);
  setHidden("#home-upcoming-card", next.length === 0);
  setHtml("#home-upcoming", next.map(({ rule, date }) => `
    <button class="tx" data-action="edit-recurring" data-rule="${esc(rule.id)}">
      ${catIcon(rule.type, rule.category)}
      <span class="tx-body"><span class="tx-title">${esc(rule.note)}</span><span class="tx-sub">${esc(dateLabel(date))}</span></span>
      <span class="tx-amount ${rule.type}">${signed(rule.type, rule.amount)}</span>
    </button>`).join(""));

  const hour = new Date().getHours();
  const name = state.settings.name || "David";
  setText("#greeting", hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches");
  setText("#user-name", name);
  setText("#avatar", initials(name).charAt(0));
}

function renderTrend(balance: number, month: string): void {
  const { list, label } = comparablePrevious(store.state.transactions, month, todayISO());
  const diff = balance - totalsOf(list).balance;
  setHidden("#trend", !list.length);
  setText("#trend", `${diff >= 0 ? "▲" : "▼"} ${money(diff)} vs. ${label}`);
}

export function renderGoal(balance: number, month: string, today: string): void {
  const { settings, prefs } = store.state;
  const { saved, pct } = goalProgress(balance, settings.goal);
  const hasGoal = settings.goal > 0;
  setText("#goal-values", hasGoal ? `${money(saved)} / ${money(settings.goal)}` : "Sin meta");
  document.querySelectorAll<HTMLElement>("[data-goal-bar]").forEach((bar) => {
    bar.style.width = `${pct}%`;
    bar.parentElement?.setAttribute("aria-valuenow", String(Math.round(pct)));
  });
  setText("#plan-goal-values", hasGoal ? `${money(saved)} / ${money(settings.goal)}` : "Sin meta");
  const caption = !hasGoal
    ? "Define cuánto quieres ahorrar cada mes en Perfil."
    : `${Math.round(pct)} % completado · ${pct >= 100 ? "¡meta cumplida!" : `faltan ${money(settings.goal - saved)}`}`;
  setText("#goal-caption", caption);
  setText("#plan-goal-caption", caption);

  const committed = committedIn(prefs.recurring, month);
  const { perDay, daysLeft, free } = dailyAllowance(balance, settings.goal, committed, today);
  const days = daysLeft === 1 ? "hoy, último día del mes" : `cada día hasta el ${daysInMonth(month)} de ${monthName(month)}`;
  if (free >= 0) {
    setText("#allowance", money(perDay));
    setText("#allowance-text", `puedes gastar ${days}${hasGoal ? " y cumplir tu meta" : ""}.`);
  } else {
    setText("#allowance", money(free));
    setText("#allowance-text", hasGoal ? "te faltan para llegar a tu meta de este mes." : "gastaste por encima de lo que entró este mes.");
  }
  document.getElementById("allowance")?.classList.toggle("is-short", free < 0);
}

/** Gráfico de gasto acumulado. Lo comparten Inicio y Análisis. */
export function renderPace(sel: string, list: Transaction[], month: string): void {
  const width = widthOf(sel);
  if (!width) return;
  const before = shiftMonth(month, -1);
  const current = dailyExpenses(list, month);
  const previous = dailyExpenses(store.state.transactions, before);
  if (![...current, ...previous].some((v) => v > 0)) {
    setHtml(sel, emptyState("Cuando registres gastos verás aquí a qué ritmo avanzan."));
    return;
  }
  // Los gastos con fecha futura también se dibujan.
  const lastSpend = current.reduce((last, v, i) => (v > 0 ? i + 1 : last), 0);
  const upTo = month === currentMonth() ? Math.max(Number(todayISO().slice(8)), lastSpend) : current.length;
  setHtml(sel, `
    <ul class="legend"><li><i class="key key-now"></i>${monthName(month)}</li><li><i class="key key-prev"></i>${monthName(before)}</li></ul>
    ${paceLines({ current, previous, upTo, month, previousMonth: before, width })}`);
}
