import { store, notify, type SheetId } from "../store/store";
import { CATEGORIES, categoriesFor, categoryDef } from "../domain/categories";
import { capitalize, esc, formatAmount, money, parseAmount, parseDate, shiftMonth, currentMonth, todayISO } from "../domain/format";
import { categoryTotals, monthTransactions } from "../domain/calc";
import type { Recurring, Transaction } from "../domain/types";
import { $, setHidden, setHtml, setText } from "./dom";
import { iconSvg } from "./icons";

const SHEETS: Record<SheetId, string> = {
  add: "sheet-add",
  detail: "sheet-detail",
  welcome: "sheet-welcome",
  budgets: "sheet-budgets",
  recurring: "sheet-recurring",
};

let returnFocus: HTMLElement | null = null;

export function openSheet(name: SheetId): void {
  if (!store.ui.sheet) returnFocus = document.activeElement as HTMLElement | null;
  store.ui.sheet = name;
  notify();
  const sheet = $(`#${SHEETS[name]}`);
  sheet.scrollTop = 0;
  sheet.focus({ preventScroll: true });
}

export function closeSheets(): void {
  store.ui.sheet = null;
  notify();
  returnFocus?.focus({ preventScroll: true });
  returnFocus = null;
}

export function renderSheets(): void {
  const current = store.ui.sheet;
  for (const [name, id] of Object.entries(SHEETS)) {
    const el = document.getElementById(id);
    if (el) el.hidden = name !== current;
  }
  setHidden("#backdrop", current === null);
  // Lo que queda detrás no debe recibir foco ni lectores de pantalla.
  document.getElementById("app")?.toggleAttribute("inert", current !== null);
}

export function renderDraft(): void {
  const { draft } = store.ui;
  const income = draft.type === "income";
  setText("#add-title", `${draft.editId ? "Editar" : "Nuevo"} ${income ? "ingreso" : "gasto"}`);
  setText("#save-tx", draft.editId ? "Guardar cambios" : "Guardar movimiento");
  setHidden("#repeat-field", draft.editId !== null);
  document.querySelectorAll<HTMLElement>("#type-seg button").forEach((b) => {
    const on = b.dataset.type === draft.type;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const defs = [...categoriesFor(draft.type)];
  // El Atajo puede haber creado categorías propias: se conservan al editar.
  if (!defs.some((c) => c.name === draft.category)) defs.push(categoryDef(draft.type, draft.category));
  setHtml("#cats", defs.map((c) => `
    <button type="button" class="cat${c.name === draft.category ? " active" : ""}" aria-pressed="${c.name === draft.category}" data-cat="${esc(c.name)}" style="--c:${c.color}">
      ${iconSvg(c.icon)}${esc(c.name)}
    </button>`).join(""));
}

export function renderRepeatHint(): void {
  const on = $<HTMLInputElement>("#f-repeat").checked;
  const date = $<HTMLInputElement>("#f-date").value || todayISO();
  setText("#repeat-hint", on
    ? `Se registrará solo el día ${Number(date.slice(8))} de cada mes.`
    : "Ideal para arriendo, salario o suscripciones.");
}

export function fillAddForm(tx?: Omit<Transaction, "id" | "createdAt">, repeat = false): void {
  $<HTMLInputElement>("#f-amount").value = tx ? formatAmount(tx.amount) : "";
  $<HTMLInputElement>("#f-note").value = tx?.note ?? "";
  $<HTMLInputElement>("#f-date").value = tx?.date ?? todayISO();
  $<HTMLInputElement>("#f-repeat").checked = repeat;
  const notes = new Set([...store.state.transactions].reverse().map((t) => t.note));
  setHtml("#note-list", [...notes].slice(0, 30).map((n) => `<option value="${esc(n)}"></option>`).join(""));
  renderRepeatHint();
}

export function readAddForm(): { amount: number; note: string; date: string; repeat: boolean } {
  return {
    amount: parseAmount($<HTMLInputElement>("#f-amount").value),
    note: $<HTMLInputElement>("#f-note").value.trim().slice(0, 40),
    date: $<HTMLInputElement>("#f-date").value || todayISO(),
    repeat: $<HTMLInputElement>("#f-repeat").checked,
  };
}

function fillIcon(sel: string, tx: Pick<Transaction, "type" | "category">): void {
  const def = categoryDef(tx.type, tx.category);
  setHtml(sel, iconSvg(def.icon));
  document.querySelector<HTMLElement>(sel)?.style.setProperty("--c", def.color);
}

export function fillDetail(tx: Transaction): void {
  fillIcon("#d-icon", tx);
  setText("#d-amount", `${tx.type === "income" ? "+" : "−"}${money(tx.amount)}`);
  setText("#d-meta", tx.note);
  setText("#d-cat", tx.category);
  const long = parseDate(tx.date).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  setText("#d-date", capitalize(long));
  setText("#d-type", tx.type === "income" ? "Ingreso" : "Gasto");
}

export function fillBudgets(): void {
  const { transactions, prefs } = store.state;
  const last = new Map(categoryTotals(monthTransactions(transactions, shiftMonth(currentMonth(), -1))).map((c) => [c.name, c.total] as const));
  const names = [...new Set([...CATEGORIES.expense.map((c) => c.name), ...Object.keys(prefs.budgets)])];
  $("#budget-form").innerHTML = names.map((name) => {
    const def = categoryDef("expense", name);
    const was = last.get(name);
    return `
      <label class="budget-input">
        <span class="tx-ico" style="--c:${def.color}">${iconSvg(def.icon)}</span>
        <span class="budget-input-name"><strong>${esc(name)}</strong><small>${was ? `Mes pasado: ${money(was)}` : "Sin gastos el mes pasado"}</small></span>
        <span class="money-input"><i>$</i><input data-money data-budget="${esc(name)}" inputmode="numeric" placeholder="Sin límite" autocomplete="off" value="${formatAmount(prefs.budgets[name] ?? 0)}" /></span>
      </label>`;
  }).join("");
}

export function readBudgets(): Record<string, number> {
  const budgets: Record<string, number> = {};
  document.querySelectorAll<HTMLInputElement>("[data-budget]").forEach((input) => {
    const limit = parseAmount(input.value);
    if (limit > 0) budgets[input.dataset.budget ?? ""] = limit;
  });
  return budgets;
}

export function fillRecurring(rule: Recurring): void {
  fillIcon("#r-icon", rule);
  setText("#recurring-title", rule.note);
  setText("#r-meta", `${rule.type === "income" ? "Ingreso" : "Gasto"} · ${rule.category}`);
  $<HTMLInputElement>("#r-note").value = rule.note;
  $<HTMLInputElement>("#r-amount").value = formatAmount(rule.amount);
  $<HTMLInputElement>("#r-day").value = String(rule.day);
  setText("#r-toggle", rule.active ? "Pausar" : "Reanudar");
}

export function readRecurring(): { note: string; amount: number; day: number } {
  return {
    note: $<HTMLInputElement>("#r-note").value.trim().slice(0, 40),
    amount: parseAmount($<HTMLInputElement>("#r-amount").value),
    day: Math.min(31, Math.max(1, Math.round(Number($<HTMLInputElement>("#r-day").value)) || 1)),
  };
}
