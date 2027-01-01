export type TxType = "income" | "expense";

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
  date: string;
  createdAt: number;
}

export interface Settings {
  name: string;
  goal: number;
}

/** Movimiento que se registra solo cada mes. */
export interface Recurring {
  id: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
  /** Día del mes (1-31). En meses más cortos se usa el último día. */
  day: number;
  /** Último mes ya registrado (AAAA-MM). */
  lastMonth: string;
  active: boolean;
}

export interface Prefs {
  /** Límite mensual por categoría de gasto. */
  budgets: Record<string, number>;
  recurring: Recurring[];
}

export type PendingOp =
  | { op: "upsert"; tx: Transaction }
  | { op: "delete"; id: string }
  | { op: "settings"; settings: Settings }
  | { op: "replace"; transactions: Transaction[] }
  | { op: "reset" };

export interface AppState {
  version: 1;
  onboarded: boolean;
  settings: Settings;
  transactions: Transaction[];
  pending: PendingOp[];
  prefs: Prefs;
  /** Hay cambios en prefs que aún no llegaron a la nube. */
  prefsDirty: boolean;
}

export interface CategoryDef {
  name: string;
  color: string;
  icon: string;
}

export type Filter = "Todas" | "Ingresos" | "Gastos";
export type TabId = "home" | "movimientos" | "analisis" | "plan" | "perfil";
