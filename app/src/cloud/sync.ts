import type { Transaction, PendingOp } from "../domain/types";
import { byDateDesc } from "../domain/calc";
import { store, enqueue, notify, persist, applyRecurring } from "../store/store";
import { normalizePrefs } from "../store/storage";
import { OWNER_KEY } from "../store/owner";
import { toast } from "../ui/toast";
import { supabase, realtimeEnabled } from "./client";
import { cloud, setStatus } from "./status";
import { fromCloud, toCloud, type CloudRow } from "./mapping";

let syncTimer: ReturnType<typeof setTimeout> | undefined;

type DbError = { message: string } | null;

function db() {
  if (!supabase) throw new Error("Nube no configurada");
  return supabase;
}

export function enqueueCloud(op: PendingOp): void {
  if (!cloud.uid) return;
  enqueue(op);
  scheduleSync();
}

export function scheduleSync(delay = 600): void {
  if (!cloud.uid || !cloud.enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void syncNow(true), delay);
}

async function applyOp(op: PendingOp): Promise<DbError> {
  const client = db();
  const uid = cloud.uid;
  if (op.op === "upsert") {
    const { error } = await client.from("transactions").upsert(toCloud(op.tx, uid), { onConflict: "id" });
    return error;
  }
  if (op.op === "delete") {
    const { error } = await client.from("transactions").delete().eq("id", op.id);
    return error;
  }
  if (op.op === "settings") {
    const { error } = await client.from("profiles")
      .update({ name: op.settings.name, goal: op.settings.goal })
      .eq("id", uid ?? "");
    return error;
  }
  if (op.op === "replace") {
    const removed = await client.from("transactions").delete().eq("user_id", uid ?? "");
    if (removed.error) return removed.error;
    const rows = op.transactions.map((t) => toCloud(t, uid));
    for (let i = 0; i < rows.length; i += 200) {
      const inserted = await client.from("transactions").insert(rows.slice(i, i + 200));
      if (inserted.error) return inserted.error;
    }
    return null;
  }
  if (op.op !== "reset") {
    console.warn("Operación desconocida, se omite:", op);
    return null;
  }
  const removed = await client.from("transactions").delete().eq("user_id", uid ?? "");
  if (removed.error) return removed.error;
  const profile = await client.from("profiles")
    .update({ name: "David", goal: 2000000, quick_token_hash: null })
    .eq("id", uid ?? "");
  if (profile.error) return profile.error;
  cloud.hasQuickToken = false;
  cloud.quickToken = "";
  if (uid) localStorage.removeItem("cf.quickToken." + uid);
  return null;
}

export async function flushQueue(): Promise<void> {
  while (store.state.pending.length) {
    const op = store.state.pending[0];
    if (!op) break;
    const error = await applyOp(op);
    if (error) throw new Error(error.message);
    // Por identidad: la cola pudo cambiar (p. ej. al borrar todo) mientras se enviaba.
    store.state.pending = store.state.pending.filter((p) => p !== op);
    persist();
  }
}

const PAGE = 1000;

/** Supabase devuelve como máximo 1000 filas por consulta: se lee por páginas. */
async function fetchAll(): Promise<Transaction[]> {
  const rows: CloudRow[] = [];
  for (;;) {
    const { data, error } = await db()
      .from("transactions")
      .select("*")
      .order("date", { ascending: false })
      .order("id", { ascending: true })
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as CloudRow[];
    rows.push(...page);
    if (page.length < PAGE) return rows.map(fromCloud);
  }
}

/** Presupuestos y recurrentes viajan en profiles.prefs. Si falta la columna, quedan solo en el dispositivo. */
async function syncPrefs(firstTime = false): Promise<void> {
  if (cloud.prefsSupported === false) return;
  const client = db();
  const id = cloud.uid ?? "";
  const found = await client.from("profiles").select("prefs").eq("id", id).maybeSingle();
  if (found.error) {
    if (!["42703", "PGRST204"].includes(found.error.code)) throw new Error(found.error.message);
    cloud.prefsSupported = false;
    return;
  }
  cloud.prefsSupported = true;
  if (firstTime && found.data?.prefs) {
    const remote = normalizePrefs(found.data.prefs);
    const local = store.state.prefs;
    const ids = new Set(remote.recurring.map((r) => r.id));
    store.state.prefs = {
      budgets: { ...local.budgets, ...remote.budgets },
      recurring: [...remote.recurring, ...local.recurring.filter((r) => !ids.has(r.id))],
    };
    store.state.prefsDirty = true;
  }
  if (store.state.prefsDirty) {
    const sent = store.state.prefs;
    const { error } = await client.from("profiles").update({ prefs: sent }).eq("id", id);
    if (error) throw new Error(error.message);
    if (store.state.prefs === sent) store.state.prefsDirty = false;
  } else if (found.data?.prefs) {
    store.state.prefs = normalizePrefs(found.data.prefs);
  }
  persist();
}

async function runRecurring(): Promise<void> {
  const created = applyRecurring();
  if (!created.length) return;
  for (const tx of created) enqueue({ op: "upsert", tx });
  await flushQueue();
  await syncPrefs();
}

export async function pullCloud(): Promise<void> {
  const remote = await fetchAll();
  const pending = store.state.pending;
  const pendingDeletes = new Set(pending.flatMap((op) => (op.op === "delete" ? [op.id] : [])));
  const pendingUpserts: Transaction[] = pending.flatMap((op) => (op.op === "upsert" ? [op.tx] : []));

  const map = new Map(remote.filter((t) => !pendingDeletes.has(t.id)).map((t) => [t.id, t] as const));
  for (const tx of pendingUpserts) map.set(tx.id, tx);

  store.state.transactions = [...map.values()].sort(byDateDesc);
  if (remote.length) store.state.onboarded = true;
  persist();
  notify();
}

async function ensureProfile(): Promise<void> {
  const client = db();
  const select = "id,name,goal,quick_token_hash";
  const found = await client.from("profiles").select(select).eq("id", cloud.uid ?? "").maybeSingle();
  if (found.error) throw new Error(found.error.message);
  let profile = found.data;

  if (!profile) {
    const inserted = await client.from("profiles")
      .insert({ id: cloud.uid, name: store.state.settings.name, goal: store.state.settings.goal })
      .select(select)
      .maybeSingle();
    if (inserted.error) throw new Error(inserted.error.message);
    profile = inserted.data;
  }

  if (profile) {
    cloud.hasQuickToken = Boolean(profile.quick_token_hash);
    // Si hay ajustes sin enviar, los de este dispositivo son más recientes.
    if (!store.state.pending.some((p) => p.op === "settings")) {
      if (profile.name) store.state.settings.name = String(profile.name);
      if (profile.goal != null) store.state.settings.goal = Number(profile.goal) || 0;
    }
  }
  cloud.quickToken = localStorage.getItem("cf.quickToken." + (cloud.uid ?? "")) ?? "";
  persist();
}

/**
 * Sube los movimientos creados sin cuenta. Solo la primera vez: después la nube manda,
 * porque un movimiento que falta allí fue borrado desde otro dispositivo.
 */
async function adoptLocalData(): Promise<void> {
  const remoteIds = new Set((await fetchAll()).map((t) => t.id));
  const localOnly = store.state.transactions.filter((t) => !remoteIds.has(t.id));
  for (let i = 0; i < localOnly.length; i += 200) {
    const { error } = await db().from("transactions")
      .upsert(localOnly.slice(i, i + 200).map((t) => toCloud(t, cloud.uid)), { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
}

export async function bootstrapCloud(): Promise<void> {
  await ensureProfile();
  const firstTime = localStorage.getItem(OWNER_KEY) !== cloud.uid;
  if (firstTime) await adoptLocalData();
  await flushQueue();
  await pullCloud();
  await syncPrefs(firstTime);
  if (firstTime) localStorage.setItem(OWNER_KEY, cloud.uid ?? "");
  await runRecurring();
  subscribeRealtime();
  cloud.lastSync = Date.now();
}

export async function syncNow(silent = false): Promise<void> {
  if (!cloud.uid || !supabase) return;
  if (cloud.connecting || cloud.syncing) {
    cloud.syncAgain = true;
    return;
  }
  if (!navigator.onLine) {
    setStatus("offline");
    if (!silent) toast("Sin conexión");
    return;
  }

  cloud.syncing = true;
  setStatus("syncing");
  try {
    await flushQueue();
    await pullCloud();
    await syncPrefs();
    await runRecurring();
    cloud.lastSync = Date.now();
    setStatus("synced");
  } catch (error) {
    console.error("Sync:", error);
    setStatus("error", error instanceof Error ? error.message : "");
    if (!silent) toast("No se pudo sincronizar");
  } finally {
    cloud.syncing = false;
    notify();
    if (cloud.syncAgain) {
      cloud.syncAgain = false;
      setTimeout(() => void syncNow(true), 100);
    }
  }
}

export function subscribeRealtime(): void {
  const client = supabase;
  if (!client || !cloud.uid || !realtimeEnabled) return;
  if (cloud.channel) void client.removeChannel(cloud.channel);
  cloud.channel = client.channel("cf-" + cloud.uid)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "transactions",
      filter: `user_id=eq.${cloud.uid}`,
    }, () => scheduleSync(300))
    .subscribe();
}

export function unsubscribeRealtime(): void {
  if (cloud.channel && supabase) void supabase.removeChannel(cloud.channel);
  cloud.channel = null;
}
