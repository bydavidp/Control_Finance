import { store } from "./store/store";
import type { Filter, TabId, TxType } from "./domain/types";
import { closeSheets, renderRepeatHint } from "./ui/sheets";
import { formatAmount, parseAmount } from "./domain/format";
import type { Theme } from "./ui/theme";
import {
  togglePassword,
  toggleSignupMode,
  submitLogin,
  submitSignup,
  forgotPassword,
  submitNewPassword,
  pressPinKey,
  usePasswordInstead,
} from "./ui/gate";
import { syncNow } from "./cloud/sync";
import { cloud } from "./cloud/status";
import { lockNow } from "./auth/session";
import * as c from "./controller";

function isSignupMode(): boolean {
  return cloud.signupMode && !cloud.uid;
}

function submitAccess(): void {
  if (isSignupMode()) void submitSignup();
  else void submitLogin();
}

/** Separa los miles mientras se escribe y conserva la posición del cursor. */
function formatMoneyInput(input: HTMLInputElement): void {
  const after = input.value.slice(input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
  input.value = formatAmount(parseAmount(input.value));
  let pos = input.value.length;
  for (let digits = after; digits > 0 && pos > 0; pos--) if (/\d/.test(input.value[pos - 1] ?? "")) digits--;
  input.setSelectionRange(pos, pos);
}

function handleAction(el: HTMLElement | SVGElement): void {
  const action = el.dataset.action;
  const type = (el.dataset.type ?? "expense") as TxType;
  switch (action) {
    case "tab": return c.showTab((el.dataset.tab ?? "home") as TabId);
    case "add": return c.openAdd(type);
    case "add-recurring": return c.openAdd("expense", true);
    case "edit-tx": return c.editTransaction();
    case "duplicate-tx": return c.duplicateTransaction();
    case "edit-budgets": return c.openBudgets();
    case "save-budgets": return c.saveBudgets();
    case "edit-recurring": return c.openRecurring(el.dataset.rule ?? "");
    case "save-recurring": return c.saveRecurring();
    case "toggle-recurring": return c.toggleRecurring();
    case "delete-recurring": return c.deleteRecurring();
    case "pick-month": return c.setMonth(el.dataset.month ?? store.ui.month);
    case "filter-category": return c.showCategory(el.dataset.category ?? "");
    case "clear-filters": return c.resetFilters();
    case "export-csv": return c.exportCsv();
    case "theme": return c.changeTheme((el.dataset.themeSet ?? "auto") as Theme);
    case "close-sheet":
      if (store.ui.sheet === "welcome") return;
      return closeSheets();
    case "delete-tx": return c.deleteTransaction();
    case "prev-month": return c.shiftMonthBy(-1);
    case "next-month": return c.shiftMonthBy(1);
    case "export": return c.exportData();
    case "import": return document.getElementById("import-file")?.click();
    case "reset": return void c.resetAll();
    case "welcome-start": return c.welcomeStart();
    case "welcome-demo":
      closeSheets();
      c.seedDemo(true);
      return c.showTab("home");
    case "welcome-blank": return c.welcomeBlank();
    case "gate-submit": return submitAccess();
    case "gate-toggle-mode": return toggleSignupMode();
    case "gate-forgot": return void forgotPassword();
    case "gate-set-password": return void submitNewPassword();
    case "gate-password": return usePasswordInstead();
    case "toggle-pw": return togglePassword(el as HTMLElement);
    case "pin-key": return void pressPinKey(el.dataset.key ?? "");
    case "sync-now": return void syncNow(false);
    case "logout": return void c.logout();
    case "gen-token": return void c.generateToken();
    case "copy-token": return void c.copyToken();
    case "copy-shortcut": return void c.copyShortcut();
    case "save-pin": return void c.savePinFromForm();
    case "remove-pin": return void c.removePinFromDevice();
    case "lock-now": return lockNow();
    default: return;
  }
}

/** Atajos de teclado en computador: N agrega un gasto y / busca. */
function handleShortcut(event: KeyboardEvent, dialogOpen: boolean): void {
  const target = event.target as HTMLElement;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (dialogOpen || store.ui.sheet || !document.getElementById("gate")?.hidden) return;
  if (target.matches?.("input, select, textarea")) return;
  if (event.key === "n" || event.key === "N") {
    event.preventDefault();
    c.openAdd("expense");
  } else if (event.key === "/") {
    event.preventDefault();
    c.showTab("movimientos");
    document.getElementById("search")?.focus();
  }
}

export function bindEvents(): void {
  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;

    const actionEl = target.closest<HTMLElement | SVGElement>("[data-action]");
    if (actionEl) {
      handleAction(actionEl);
      return;
    }

    const seg = target.closest<HTMLElement>("#type-seg button");
    if (seg) {
      c.setDraftType((seg.dataset.type ?? "expense") as TxType);
      return;
    }

    const filter = target.closest<HTMLElement>(".seg-btn[data-filter]");
    if (filter) {
      c.setFilter((filter.dataset.filter ?? "Todas") as Filter);
      return;
    }

    const cat = target.closest<HTMLElement>("[data-cat]");
    if (cat) {
      c.setDraftCategory(cat.dataset.cat ?? "Otros");
      return;
    }

    const row = target.closest<HTMLElement>(".tx[data-id]");
    if (row?.dataset.id) c.openDetail(row.dataset.id);
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const dialogOpen = document.querySelector("dialog[open]") !== null;
    if (event.key === "Escape" && !dialogOpen && store.ui.sheet && store.ui.sheet !== "welcome") closeSheets();
    handleShortcut(event, dialogOpen);
    if (
      (event.key === "Enter" || event.key === " ") &&
      (target instanceof HTMLElement || target instanceof SVGElement) &&
      target.matches("[role=button][data-action]")
    ) {
      event.preventDefault();
      handleAction(target);
    }
  });

  document.addEventListener("input", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.matches("[data-money], #f-amount")) formatMoneyInput(input);
    if (input.closest("#settings-form")) input.dataset.dirty = "1";
    if (input.id === "f-note") c.suggestFromNote(input.value);
    if (input.id === "f-date" || input.id === "f-repeat") renderRepeatHint();
    if (input.id === "search") c.setQuery(input.value);
  });

  document.getElementById("category-filter")?.addEventListener("change", (event) => {
    c.setCategory((event.target as HTMLSelectElement).value);
  });

  for (const [form, run] of [
    ["add-form", c.saveTransaction],
    ["settings-form", c.saveSettings],
    ["budget-form", c.saveBudgets],
    ["recurring-form", c.saveRecurring],
  ] as const) {
    document.getElementById(form)?.addEventListener("submit", (event) => {
      event.preventDefault();
      run();
    });
  }

  document.getElementById("import-file")?.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) c.importFile(file);
    input.value = "";
  });

  document.getElementById("gate-password")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    submitAccess();
  });

  document.getElementById("gate-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    submitAccess();
  });

  document.getElementById("gate-new-password")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void submitNewPassword();
  });

  document.getElementById("pin-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void c.savePinFromForm();
  });

  document.getElementById("recovery-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitNewPassword();
  });
}
