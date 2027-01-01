import { store, onChange } from "./store/store";
import { hydrateIcons } from "./ui/icons";
import { renderGate } from "./ui/gate";
import { renderHome } from "./views/home";
import { renderMovements } from "./views/movements";
import { renderAnalysis } from "./views/analysis";
import { renderPlan } from "./views/plan";
import { renderProfile } from "./views/profile";
import { renderSheets, renderDraft } from "./ui/sheets";

function renderTabs(): void {
  const tab = store.ui.tab;
  document.querySelectorAll<HTMLElement>("[data-screen]").forEach((el) => {
    el.classList.toggle("active", el.dataset.screen === tab);
  });
  document.querySelectorAll<HTMLElement>(".tab[data-tab]").forEach((el) => {
    const on = el.dataset.tab === tab;
    el.classList.toggle("active", on);
    if (on) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
}

export function renderAll(): void {
  // Las pestañas primero: los gráficos miden el ancho de la pantalla visible.
  const steps = [renderTabs, renderGate, renderHome, renderMovements, renderAnalysis, renderPlan, renderProfile, renderDraft, renderSheets, hydrateIcons];
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      // Un fallo en una vista no debe dejar en blanco las demás.
      console.error(error);
    }
  }
}

export function startRendering(): void {
  onChange(renderAll);
  renderAll();
  const main = document.getElementById("main");
  let width = main?.clientWidth;
  if (main) {
    new ResizeObserver(() => {
      if (main.clientWidth === width) return;
      width = main.clientWidth;
      renderAll();
    }).observe(main);
  }
}
