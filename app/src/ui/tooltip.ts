/**
 * Un único globo para todos los gráficos. El contenido va en data-tip, con las
 * líneas separadas por "|"; la primera es el título.
 */
export function bindTooltips(): void {
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  document.body.append(tip);
  let current: Element | null = null;

  const hide = (): void => {
    tip.hidden = true;
    current = null;
  };

  const show = (target: Element): void => {
    if (target !== current) {
      current = target;
      tip.replaceChildren(...(target.getAttribute("data-tip") ?? "").split("|").map((line, i) => {
        const el = document.createElement(i ? "span" : "strong");
        el.textContent = line;
        return el;
      }));
    }
    tip.hidden = false;
    const box = (target.querySelector("[data-anchor]") ?? target).getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const left = Math.min(Math.max(8, box.left + box.width / 2 - size.width / 2), innerWidth - size.width - 8);
    const above = box.top - size.height - 10;
    tip.style.left = `${left}px`;
    tip.style.top = `${above > 8 ? above : box.bottom + 10}px`;
  };

  const from = (event: Event): Element | null => (event.target as Element | null)?.closest?.("[data-tip]") ?? null;
  const update = (event: Event): void => {
    const target = from(event);
    if (target) show(target);
    else hide();
  };
  document.addEventListener("pointermove", update);
  document.addEventListener("pointerdown", update);
  document.addEventListener("focusin", (event) => {
    const target = from(event);
    if (target?.matches(":focus-visible")) show(target);
    else if (!target) hide();
  });
  document.addEventListener("scroll", hide, true);
  document.addEventListener("keydown", (event) => event.key === "Escape" && hide());
}
