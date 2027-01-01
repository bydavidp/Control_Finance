import type { AppState, Filter, PendingOp, Prefs, Recurring, TabId, Transaction, TxType } from "../domain/types";
import { currentMonth, uid, monthOf, shiftMonth, todayISO } from "../domain/format";
import { categoriesFor } from "../domain/categories";
import { materialize } from "../domain/recurring";
import { toast } from "../ui/toast";
import { STORAGE_KEY, defaultState, loadState, saveState } from "./storage";

export type SheetId = "add" | "detail" | "welcome" | "budgets" | "recurring";

export interface UiState {
  tab: TabId;
  month: string;
  filter: Filter;
  category: string;
  query: string;
  /** `picked`: la categoría la eligió la persona, no se sugiere otra. */
  draft: { type: TxType; category: string; editId: string | null; picked: boolean };
  detailId: string | null;
  recurringId: string | null;
  sheet: SheetId | null;
}

export const store: { state: AppState; ui: UiState } = {
  state: loadState() ?? defaultState(),
  ui: {
    tab: "home",
    month: currentMonth(),
    filter: "Todas",
    category: "",
    query: "",
    draft: { type: "expense", category: "Comida", editId: null, picked: false },
    detailId: null,
    recurringId: null,
    sheet: null,
  },
};

type Listener = () => void;
const listeners = new Set<Listener>();

export function onChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notify(): void {
  listeners.forEach((fn) => fn());
}

export function persist(): boolean {
  const ok = saveState(store.state);
  if (!ok) toast("No hay espacio para guardar. Exporta una copia de seguridad.");
  return ok;
}

export function commit(): void {
  persist();
  notify();
}

export function replaceState(next: AppState): void {
  store.state = next;
}

export function enqueue(op: PendingOp): void {
  store.state.pending.push(op);
  persist();
}

export function clearPending(): void {
  store.state.pending = [];
}

export function addTransaction(input: {
  type: TxType;
  amount: number;
  category: string;
  note: string;
  date: string;
}): Transaction {
  const tx: Transaction = { id: uid(), ...input, createdAt: Date.now() };
  store.state.transactions.push(tx);
  store.state.onboarded = true;
  store.ui.month = monthOf(tx.date);
  clearFilters();
  return tx;
}

export function clearFilters(): void {
  store.ui.filter = "Todas";
  store.ui.category = "";
  store.ui.query = "";
}

export function putTransaction(tx: Transaction): void {
  store.state.transactions = [...store.state.transactions.filter((t) => t.id !== tx.id), tx];
}

export function setPrefs(change: Partial<Prefs>): void {
  store.state.prefs = { ...store.state.prefs, ...change };
  store.state.prefsDirty = true;
}

export function putRecurring(rule: Recurring): void {
  const rules = store.state.prefs.recurring;
  const exists = rules.some((r) => r.id === rule.id);
  setPrefs({ recurring: exists ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, rule] });
}

/** Registra los recurrentes vencidos. Devuelve los movimientos nuevos. */
export function applyRecurring(): Transaction[] {
  const { rules, created } = materialize(store.state.prefs.recurring, todayISO());
  if (!created.length) return [];
  const known = new Set(store.state.transactions.map((t) => t.id));
  const fresh = created.filter((t) => !known.has(t.id));
  store.state.transactions.push(...fresh);
  setPrefs({ recurring: rules });
  commit();
  if (fresh.length) {
    toast(fresh.length === 1 ? `Registrado: ${fresh[0]?.note}` : `${fresh.length} recurrentes registrados`);
  }
  return fresh;
}

export function removeTransaction(id: string): void {
  store.state.transactions = store.state.transactions.filter((t) => t.id !== id);
}

export function setSettings(name: string, goal: number): void {
  store.state.settings = { name, goal };
}

export function defaultDraft(type: TxType): void {
  store.ui.draft = { type, category: categoriesFor(type)[0]?.name ?? "Otros", editId: null, picked: false };
}

export function resetLocal(): void {
  store.state = defaultState();
  store.state.onboarded = false;
  store.ui.month = currentMonth();
  clearFilters();
  localStorage.removeItem(STORAGE_KEY);
}

export function buildDemo(now = new Date()): { transactions: Transaction[]; prefs: Prefs } {
  const month = currentMonthOf(now);
  const today = `${month}-${String(now.getDate()).padStart(2, "0")}`;
  const transactions: Transaction[] = [];

  const add = (offset: number, day: number, type: TxType, amount: number, category: string, note: string): void => {
    const date = `${shiftMonth(month, offset)}-${String(day).padStart(2, "0")}`;
    if (date <= today) transactions.push({ id: uid(), type, amount, category, note, date, createdAt: transactions.length });
  };

  for (let m = -5; m <= 0; m++) {
    const vary = 1 + [0.06, -0.09, 0.14, -0.04, 0.1, 0][m + 5]!;
    const spend = (day: number, amount: number, category: string, note: string): void =>
      add(m, day, "expense", Math.round((amount * vary) / 100) * 100, category, note);
    add(m, 1, "income", 4250000, "Salario", "Nómina del mes");
    add(m, 1, "expense", 1150000, "Hogar", "Arriendo");
    spend(1, 24500, "Comida", "Almuerzo");
    spend(3, 186400, "Comida", "Mercado");
    add(m, 5, "expense", 89900, "Servicios", "Internet");
    add(m, 6, "expense", 16900, "Ocio", "Spotify");
    spend(7, 42300, "Transporte", "Taxi");
    spend(9, 134000, "Servicios", "Energía y agua");
    spend(11, 65000, "Comida", "Restaurante");
    if (m % 2 === 0) add(m, 13, "income", 620000, "Freelance", "Diseño web");
    spend(14, 90000, "Transporte", "Gasolina");
    spend(16, 172500, "Comida", "Mercado");
    if (m % 3 !== 0) spend(17, 149900, "Compras", "Ropa");
    spend(19, 68000, "Salud", "Farmacia");
    spend(21, 120000, "Educación", "Curso en línea");
    spend(23, 98000, "Ocio", "Salida con amigos");
    spend(26, 54000, "Transporte", "Recarga de transporte");
    spend(28, 47500, "Comida", "Domicilio");
  }

  const rule = (day: number, type: TxType, amount: number, category: string, note: string): Recurring => {
    const passed = `${month}-${String(day).padStart(2, "0")}` <= today;
    return { id: uid(), type, amount, category, note, day, lastMonth: passed ? month : shiftMonth(month, -1), active: true };
  };
  return {
    transactions,
    prefs: {
      budgets: { Comida: 600000, Transporte: 220000, Ocio: 150000, Compras: 200000 },
      recurring: [
        rule(1, "income", 4250000, "Salario", "Nómina del mes"),
        rule(1, "expense", 1150000, "Hogar", "Arriendo"),
        rule(5, "expense", 89900, "Servicios", "Internet"),
        rule(6, "expense", 16900, "Ocio", "Spotify"),
      ],
    },
  };
}

const currentMonthOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
