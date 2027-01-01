import type { AppState, PendingOp, Prefs, Recurring, Transaction } from "../domain/types";
import { currentMonth, isUuid, shiftMonth, todayISO, uid } from "../domain/format";

export const STORAGE_KEY = "controlfinance.v1";

export function defaultState(): AppState {
  return {
    version: 1,
    onboarded: false,
    settings: { name: "David", goal: 2000000 },
    transactions: [],
    pending: [],
    prefs: { budgets: {}, recurring: [] },
    prefsDirty: false,
  };
}

function normalizeRecurring(r: unknown): Recurring | null {
  const tx = normalizeTransaction(r);
  if (!tx) return null;
  const raw = r as Record<string, unknown>;
  const { id, type, amount, category, note } = tx;
  return {
    id, type, amount, category, note,
    day: Math.min(31, Math.max(1, Math.round(Number(raw.day)) || 1)),
    lastMonth: typeof raw.lastMonth === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.lastMonth)
      ? raw.lastMonth
      : shiftMonth(currentMonth(), -1),
    active: raw.active !== false,
  };
}

export function normalizePrefs(raw: unknown): Prefs {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const budgets: Record<string, number> = {};
  for (const [name, value] of Object.entries(data.budgets && typeof data.budgets === "object" ? data.budgets : {})) {
    const limit = Math.round(Number(value));
    if (limit > 0 && Number.isFinite(limit)) budgets[name.slice(0, 24)] = limit;
  }
  const recurring = (Array.isArray(data.recurring) ? data.recurring : [])
    .map(normalizeRecurring)
    .filter((r): r is Recurring => r !== null);
  return { budgets, recurring };
}

/** La nube solo acepta UUID; una copia editada a mano puede traer otros ids o repetidos. */
export function withValidIds(list: Transaction[]): Transaction[] {
  const seen = new Set<string>();
  return list.map((t) => {
    const id = isUuid(t.id) && !seen.has(t.id) ? t.id : uid();
    seen.add(id);
    return id === t.id ? t : { ...t, id };
  });
}

function normalizeTransaction(t: unknown): Transaction | null {
  if (!t || typeof t !== "object") return null;
  const raw = t as Record<string, unknown>;
  const amount = typeof raw.amount === "number" ? Math.round(raw.amount) : NaN;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const date = typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayISO();
  const category = String(raw.category || "Otros").slice(0, 24);
  return {
    id: String(raw.id || uid()),
    type: raw.type === "income" ? "income" : "expense",
    amount,
    category,
    note: String(raw.note || category || "Movimiento").slice(0, 80),
    date,
    createdAt: Number(raw.createdAt) || 0,
  };
}

export function normalizeState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const wrapper = raw as Record<string, unknown>;
  const inner = wrapper.state && typeof wrapper.state === "object" ? (wrapper.state as Record<string, unknown>) : null;
  const data = inner && Array.isArray(inner.transactions) ? inner : wrapper;
  if (!Array.isArray(data.transactions)) return null;

  const transactions = data.transactions
    .map(normalizeTransaction)
    .filter((t): t is Transaction => t !== null);

  const pending = (Array.isArray(data.pending) ? data.pending : [])
    .filter((op): op is PendingOp => Boolean(op) && typeof (op as { op?: unknown }).op === "string")
    .slice(-200);

  const settings = (data.settings && typeof data.settings === "object" ? data.settings : {}) as Record<string, unknown>;
  return {
    version: 1,
    onboarded: Boolean(data.onboarded),
    settings: {
      name: String(settings.name || "David").slice(0, 24),
      goal: Math.max(0, Number(settings.goal) || 0),
    },
    transactions,
    pending,
    prefs: normalizePrefs(data.prefs),
    prefsDirty: data.prefsDirty === true,
  };
}

export function loadState(key = STORAGE_KEY): AppState | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (!raw) return null;
    const state = normalizeState(JSON.parse(raw));
    if (state) return state;
  } catch (error) {
    console.warn("No se pudo leer el almacenamiento:", error);
  }
  // Datos ilegibles: se guarda una copia antes de empezar de cero.
  try {
    if (raw) localStorage.setItem(key + ".danado", raw);
  } catch { /* sin espacio */ }
  return null;
}

export function saveState(state: AppState, key = STORAGE_KEY): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}
