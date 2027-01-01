import "@fontsource-variable/figtree/index.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/charts.css";
import "./styles/screens.css";

import { registerSW } from "virtual:pwa-register";
import { store } from "./store/store";
import { STORAGE_KEY } from "./store/storage";
import { cloud } from "./cloud/status";
import { startRendering, renderAll } from "./render";
import { bindEvents } from "./events";
import { initAuth } from "./auth/init";
import { startLifecycle } from "./lifecycle";
import { openAdd, registerDue, seedDemo } from "./controller";
import { applyStaticMode } from "./ui/shell";
import { renderGate } from "./ui/gate";
import { startTheme } from "./ui/theme";
import { bindTooltips } from "./ui/tooltip";
import { removeOldCaches } from "./cleanup";

function boot(): void {
  startTheme();
  applyStaticMode();
  void removeOldCaches();

  const params = new URLSearchParams(location.search);
  const tab = params.get("tab");
  if (tab === "movimientos" || tab === "analisis" || tab === "plan" || tab === "perfil") store.ui.tab = tab;
  if (params.get("demo") === "1" && !localStorage.getItem(STORAGE_KEY)) seedDemo(false);

  bindEvents();
  bindTooltips();
  startRendering();

  if (!cloud.enabled && !store.state.onboarded) {
    store.ui.sheet = "welcome";
    renderAll();
  } else if (params.has("nuevo")) {
    // Accesos directos del icono de la app. Se limpia la URL para no reabrir al recargar.
    history.replaceState(null, "", location.pathname);
    openAdd(params.get("nuevo") === "ingreso" ? "income" : "expense");
  }
  // Con nube, los recurrentes se registran después de sincronizar.
  if (!cloud.enabled) registerDue();

  initAuth();
  startLifecycle();
  registerSW({ immediate: true });
}

if (import.meta.env.MODE !== "production" && import.meta.env.MODE !== "ios") {
  (window as unknown as { __cf: unknown }).__cf = { store, cloud, renderGate };
}

boot();
