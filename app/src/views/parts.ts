import { categoryDef } from "../domain/categories";
import { dateLabel, esc, money, percent } from "../domain/format";
import type { BudgetStatus } from "../domain/calc";
import type { Transaction, TxType } from "../domain/types";
import { iconSvg } from "../ui/icons";

export function catIcon(type: TxType, category: string): string {
  const def = categoryDef(type, category);
  return `<span class="tx-ico" style="--c:${def.color}">${iconSvg(def.icon)}</span>`;
}

export const signed = (type: TxType, amount: number): string => `${type === "income" ? "+" : "−"}${money(amount)}`;

export function txRow(t: Transaction, withDate = true): string {
  const sub = t.note === t.category ? "" : t.category;
  const parts = [withDate ? dateLabel(t.date) : "", sub].filter(Boolean);
  return `
    <button class="tx" data-id="${esc(t.id)}">
      ${catIcon(t.type, t.category)}
      <span class="tx-body">
        <span class="tx-title">${esc(t.note)}</span>
        ${parts.length ? `<span class="tx-sub">${esc(parts.join(" · "))}</span>` : ""}
      </span>
      <span class="tx-amount ${t.type}">${signed(t.type, t.amount)}</span>
    </button>`;
}

export function budgetRow(b: BudgetStatus): string {
  const left = b.limit - b.spent;
  const note = b.level === "over" ? `Te pasaste por ${money(left)}` : `Quedan ${money(left)}`;
  const flag = { ok: "", near: "Cerca del límite", over: "Excedido" }[b.level];
  return `
    <div class="budget" data-level="${b.level}">
      <div class="row">
        <span class="budget-name">${catIcon("expense", b.name)}<span><strong>${esc(b.name)}</strong><small>${note}</small></span></span>
        <span class="budget-nums tabular"><strong>${money(b.spent)}</strong><small>de ${money(b.limit)}</small></span>
      </div>
      <div class="progress" role="progressbar" aria-label="${esc(b.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(b.ratio * 100))}">
        <span style="width:${Math.min(100, b.ratio * 100)}%"></span>
      </div>
      ${flag ? `<p class="budget-flag">${flag} · ${percent(b.ratio)}</p>` : ""}
    </div>`;
}

export const emptyState = (text: string, action = ""): string => `<div class="empty"><p>${esc(text)}</p>${action}</div>`;
