import {
  store, commit, notify, addTransaction, putTransaction, removeTransaction, setSettings, defaultDraft, replaceState,
  enqueue, resetLocal, buildDemo, clearFilters, setPrefs, putRecurring, applyRecurring,
} from "./store/store";
import { normalizeState, withValidIds } from "./store/storage";
import { currentMonth, monthOf, parseAmount, percent, shiftMonth, todayISO, uid } from "./domain/format";
import { budgetStatuses, monthTransactions, suggestCategory } from "./domain/calc";
import { resume } from "./domain/recurring";
import { toCsv } from "./domain/csv";
import { enqueueCloud, scheduleSync, syncNow } from "./cloud/sync";
import { cloud } from "./cloud/status";
import { createQuickToken, copyText, shortcutConfig } from "./cloud/token";
import { signOut } from "./auth/session";
import { setPin, removePin, hasPin } from "./auth/pin";
import {
  openSheet, closeSheets, fillAddForm, readAddForm, fillDetail, fillBudgets, readBudgets, fillRecurring, readRecurring,
} from "./ui/sheets";
import { askConfirm } from "./ui/confirm";
import { setTheme, type Theme } from "./ui/theme";
import { setMsg, $ } from "./ui/dom";
import { toast } from "./ui/toast";
import type { Filter, Recurring, TabId, Transaction, TxType } from "./domain/types";

const isStatic = new URLSearchParams(location.search).get("static") === "1";

export function showTab(tab: TabId): void {
  store.ui.tab = tab;
  document.getElementById("main")?.scrollTo({ top: 0 });
  notify();
}

function focusLater(sel: string): void {
  if (!isStatic) setTimeout(() => $<HTMLInputElement>(sel).focus(), 240);
}

export function openAdd(type: TxType, repeat = false): void {
  defaultDraft(type);
  fillAddForm(undefined, repeat);
  openSheet("add");
  focusLater("#f-amount");
}

const currentDetail = () => store.state.transactions.find((t) => t.id === store.ui.detailId);

export function editTransaction(): void {
  const tx = currentDetail();
  if (!tx) return;
  store.ui.draft = { type: tx.type, category: tx.category, editId: tx.id, picked: true };
  fillAddForm(tx);
  openSheet("add");
}

/** Abre un movimiento nuevo con los mismos datos y la fecha de hoy. */
export function duplicateTransaction(): void {
  const tx = currentDetail();
  if (!tx) return;
  store.ui.draft = { type: tx.type, category: tx.category, editId: null, picked: true };
  fillAddForm({ ...tx, date: todayISO() });
  openSheet("add");
}

export function setDraftType(type: TxType): void {
  const { draft } = store.ui;
  if (draft.type === type) return;
  const { editId } = draft;
  defaultDraft(type);
  store.ui.draft.editId = editId;
  notify();
}

export function setDraftCategory(name: string): void {
  store.ui.draft.category = name;
  store.ui.draft.picked = true;
  notify();
}

/** Propone la categoría usada la última vez con la misma descripción. */
export function suggestFromNote(note: string): void {
  const { draft } = store.ui;
  if (draft.picked) return;
  const category = suggestCategory(store.state.transactions, draft.type, note);
  if (!category || category === draft.category) return;
  draft.category = category;
  notify();
}

export function saveTransaction(): void {
  const { amount, note, date, repeat } = readAddForm();
  if (amount <= 0) {
    toast("Escribe un monto mayor a 0");
    $<HTMLInputElement>("#f-amount").focus();
    return;
  }
  const { type, category, editId } = store.ui.draft;
  const data = { type, amount, category, note: note || category, date };

  const original = editId ? store.state.transactions.find((t) => t.id === editId) : undefined;
  if (original) {
    const tx = { ...original, ...data };
    putTransaction(tx);
    enqueueCloud({ op: "upsert", tx });
    commit();
    closeSheets();
    toast("Cambios guardados");
    return;
  }

  const tx = addTransaction(data);
  enqueueCloud({ op: "upsert", tx });
  if (repeat) {
    const lastMonth = [monthOf(date), shiftMonth(currentMonth(), -1)].sort()[1] ?? monthOf(date);
    putRecurring({ id: uid(), type, amount, category, note: data.note, day: Number(date.slice(8)), lastMonth, active: true });
    registerDue();
  }
  commit();
  if (repeat) scheduleSync();
  const tab = store.ui.tab;
  closeSheets();
  if (tab !== "plan") showTab("home");
  toast(budgetWarning(tx) ?? (repeat ? "Guardado. Se repetirá cada mes" : "Movimiento guardado"));
}

/** Avisa cuando un gasto hace cruzar el 80 % o el 100 % de un presupuesto. */
function budgetWarning(tx: Transaction): string | null {
  if (tx.type !== "expense" || monthOf(tx.date) !== currentMonth()) return null;
  const list = monthTransactions(store.state.transactions, currentMonth());
  const now = budgetStatuses(list, store.state.prefs.budgets).find((b) => b.name === tx.category);
  const before = budgetStatuses(list.filter((t) => t.id !== tx.id), store.state.prefs.budgets).find((b) => b.name === tx.category);
  if (!now || now.level === "ok" || now.level === before?.level) return null;
  return now.level === "over" ? `Superaste el presupuesto de ${now.name}` : `Llevas el ${percent(now.ratio)} del presupuesto de ${now.name}`;
}

/** Registra los recurrentes vencidos y los pone en cola para la nube. */
export function registerDue(): void {
  for (const tx of applyRecurring()) enqueueCloud({ op: "upsert", tx });
}

export function openDetail(id: string): void {
  const tx = store.state.transactions.find((t) => t.id === id);
  if (!tx) return;
  store.ui.detailId = id;
  fillDetail(tx);
  openSheet("detail");
}

export function deleteTransaction(): void {
  const tx = currentDetail();
  if (!tx) return;
  removeTransaction(tx.id);
  enqueueCloud({ op: "delete", id: tx.id });
  store.ui.detailId = null;
  commit();
  closeSheets();
  toast("Movimiento eliminado", {
    label: "Deshacer",
    run: () => {
      putTransaction(tx);
      enqueueCloud({ op: "upsert", tx });
      commit();
    },
  });
}

export function openBudgets(): void {
  fillBudgets();
  openSheet("budgets");
}

export function saveBudgets(): void {
  setPrefs({ budgets: readBudgets() });
  commit();
  scheduleSync();
  closeSheets();
  toast("Presupuestos guardados");
}

const currentRule = () => store.state.prefs.recurring.find((r) => r.id === store.ui.recurringId);

export function openRecurring(id: string): void {
  store.ui.recurringId = id;
  const rule = currentRule();
  if (!rule) return;
  fillRecurring(rule);
  openSheet("recurring");
}

function saveRule(rule: Recurring, message: string): void {
  putRecurring(rule);
  registerDue();
  commit();
  scheduleSync();
  closeSheets();
  toast(message);
}

export function saveRecurring(): void {
  const rule = currentRule();
  if (!rule) return;
  const { note, amount, day } = readRecurring();
  if (amount <= 0) return toast("Escribe un monto mayor a 0");
  saveRule({ ...rule, note: note || rule.category, amount, day }, "Recurrente actualizado");
}

export function toggleRecurring(): void {
  const rule = currentRule();
  if (!rule) return;
  if (rule.active) saveRule({ ...rule, active: false }, "Recurrente en pausa");
  else saveRule(resume(rule, todayISO()), "Recurrente reanudado");
}

export function deleteRecurring(): void {
  const rule = currentRule();
  if (!rule) return;
  setPrefs({ recurring: store.state.prefs.recurring.filter((r) => r.id !== rule.id) });
  commit();
  scheduleSync();
  closeSheets();
  toast("Ya no se repetirá", {
    label: "Deshacer",
    run: () => {
      putRecurring(rule);
      commit();
      scheduleSync();
    },
  });
}

export function saveSettings(): void {
  const name = $<HTMLInputElement>("#input-name").value.trim().slice(0, 24) || "David";
  const goal = parseAmount($<HTMLInputElement>("#input-goal").value);
  for (const sel of ["#input-name", "#input-goal"]) delete $(sel).dataset.dirty;
  setSettings(name, goal);
  enqueueCloud({ op: "settings", settings: { ...store.state.settings } });
  commit();
  toast("Ajustes guardados");
}

export function setMonth(month: string): void {
  store.ui.month = month;
  notify();
}

export function setCategory(name: string): void {
  store.ui.category = name;
  notify();
}

export function setQuery(query: string): void {
  store.ui.query = query;
  notify();
}

export function resetFilters(): void {
  clearFilters();
  $<HTMLInputElement>("#search").value = "";
  notify();
}

/** Del gráfico de categorías a sus movimientos. */
export function showCategory(name: string): void {
  resetFilters();
  store.ui.filter = "Gastos";
  store.ui.category = name;
  showTab("movimientos");
}

export function changeTheme(theme: Theme): void {
  setTheme(theme);
  notify();
}

export function setFilter(filter: Filter): void {
  store.ui.filter = filter;
  notify();
}

export function shiftMonthBy(delta: number): void {
  store.ui.month = shiftMonth(store.ui.month, delta);
  notify();
}

function download(name: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportData(): void {
  const payload = {
    app: "Control Finance",
    version: 1,
    exportedAt: new Date().toISOString(),
    state: { ...store.state, pending: [], prefsDirty: false },
  };
  download(`control-finance-${todayISO()}.json`, "application/json", JSON.stringify(payload, null, 2));
  toast("Copia de seguridad generada");
}

export function exportCsv(): void {
  if (!store.state.transactions.length) return toast("Aún no hay movimientos para exportar");
  download(`movimientos-${todayISO()}.csv`, "text/csv;charset=utf-8", toCsv(store.state.transactions));
  toast("Archivo CSV generado");
}

export function importFile(file: File): void {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = normalizeState(JSON.parse(String(reader.result)));
      if (!parsed) throw new Error("Formato no válido");
      const ok = await askConfirm({
        title: "¿Reemplazar tus datos?",
        body: `La copia tiene ${parsed.transactions.length} movimientos. Sustituirá todo lo que tienes ahora.`,
        confirm: "Reemplazar",
        danger: true,
      });
      if (!ok) return;
      replaceState({ ...parsed, transactions: withValidIds(parsed.transactions), onboarded: true, pending: [], prefsDirty: true });
      if (cloud.uid) {
        enqueue({ op: "replace", transactions: store.state.transactions.map((t) => ({ ...t })) });
        enqueue({ op: "settings", settings: { ...store.state.settings } });
        void syncNow(true);
      }
      commit();
      store.ui.month = currentMonth();
      showTab("home");
      toast("Datos importados");
    } catch (error) {
      console.error(error);
      toast("El archivo no tiene un formato válido");
    }
  };
  reader.readAsText(file);
}

export async function resetAll(): Promise<void> {
  const ok = await askConfirm({
    title: "¿Borrar todos los datos?",
    body: `Se eliminarán tus movimientos, presupuestos y ajustes${cloud.uid ? ", también en la nube" : ""}. No se puede deshacer.`,
    confirm: "Borrar todo",
    danger: true,
  });
  if (!ok) return;
  const logged = Boolean(cloud.uid);
  resetLocal();
  if (logged) {
    cloud.hasQuickToken = false;
    cloud.quickToken = "";
    if (cloud.uid) localStorage.removeItem("cf.quickToken." + cloud.uid);
    enqueue({ op: "reset" });
    store.state.prefsDirty = true;
    commit();
    await syncNow(true);
    store.state.onboarded = true;
  }
  commit();
  if (!logged) openSheet("welcome");
  toast("Datos borrados");
}

export function seedDemo(showToast = true): void {
  const demo = buildDemo();
  store.state.transactions = demo.transactions;
  setPrefs(demo.prefs);
  store.state.onboarded = true;
  commit();
  if (showToast) toast("Datos de ejemplo cargados");
}

export function welcomeStart(): void {
  closeSheets();
  setTimeout(() => openAdd("expense"), 180);
}

export function welcomeBlank(): void {
  store.state.onboarded = true;
  commit();
  closeSheets();
}

export async function generateToken(): Promise<void> {
  if (cloud.hasQuickToken && !(await askConfirm({
    title: "¿Generar otro token?",
    body: "El anterior dejará de servir. El Atajo no funcionará hasta que lo actualices.",
    confirm: "Generar token",
  }))) return;
  const result = await createQuickToken();
  setMsg("#quick-msg", result.message, result.ok ? "ok" : "error");
  notify();
}

export async function copyToken(): Promise<void> {
  if (!cloud.quickToken) return toast("Genera un token primero");
  toast((await copyText(cloud.quickToken)) ? "Token copiado" : "No se pudo copiar");
}

export async function copyShortcut(): Promise<void> {
  const token = cloud.quickToken || "GENERA_UN_TOKEN";
  toast((await copyText(shortcutConfig(token, todayISO()))) ? "Configuración copiada (contiene tu token)" : "No se pudo copiar");
}

export async function logout(): Promise<void> {
  if (!(await askConfirm({
    title: "¿Cerrar sesión?",
    body: "Tus datos seguirán en la nube y en este dispositivo.",
    confirm: "Cerrar sesión",
  }))) return;
  await signOut();
  toast("Sesión cerrada");
}

export async function savePinFromForm(): Promise<void> {
  const uid = cloud.uid;
  if (!uid) return;
  const pin = $<HTMLInputElement>("#pin-new").value.trim();
  const repeat = $<HTMLInputElement>("#pin-confirm").value.trim();
  if (!/^\d{4}$/.test(pin)) return setMsg("#pin-msg", "El PIN debe tener 4 números.", "error");
  if (pin !== repeat) return setMsg("#pin-msg", "Los PIN no coinciden.", "error");
  if (!crypto.subtle) return setMsg("#pin-msg", "Este navegador no permite usar PIN.", "error");
  await setPin(uid, pin);
  $<HTMLInputElement>("#pin-new").value = "";
  $<HTMLInputElement>("#pin-confirm").value = "";
  setMsg("#pin-msg", "PIN guardado. Te lo pediremos al abrir la app en este dispositivo.", "ok");
  notify();
}

export async function removePinFromDevice(): Promise<void> {
  const uid = cloud.uid;
  if (!uid || !hasPin(uid)) return;
  if (!(await askConfirm({
    title: "¿Quitar el PIN?",
    body: "La app dejará de pedirlo en este dispositivo. Seguirás con sesión iniciada.",
    confirm: "Quitar PIN",
  }))) return;
  removePin(uid);
  setMsg("#pin-msg", "");
  toast("PIN quitado");
  notify();
}

