import { STORAGE_KEY, defaultState, loadState, saveState } from "./storage";
import { clearFilters, persist, replaceState, store } from "./store";

/** Cuenta a la que pertenecen los datos guardados en este dispositivo. */
export const OWNER_KEY = "cf.owner";

/**
 * Si entra otra cuenta en el mismo dispositivo, aparta los datos de la anterior
 * para que no se mezclen ni se suban a la cuenta nueva.
 */
export function claimLocalData(uid: string): void {
  const owner = localStorage.getItem(OWNER_KEY);
  if (!owner || owner === uid) return;
  if (!saveState(store.state, `${STORAGE_KEY}.${owner}`)) {
    throw new Error("Sin espacio para separar los datos de la cuenta anterior");
  }
  replaceState(loadState(`${STORAGE_KEY}.${uid}`) ?? defaultState());
  localStorage.removeItem(`${STORAGE_KEY}.${uid}`);
  localStorage.setItem(OWNER_KEY, uid);
  clearFilters();
  persist();
}
