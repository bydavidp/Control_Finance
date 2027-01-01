export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Elemento no encontrado: ${sel}`);
  return el;
};

export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T[] =>
  [...root.querySelectorAll<T>(sel)];

export function setText(sel: string, text: string): void {
  const el = document.querySelector<HTMLElement>(sel);
  if (el && el.textContent !== text) el.textContent = text;
}

const htmlCache = new WeakMap<Element, string>();

/** Actualiza el HTML solo si cambió: conserva el foco y no repite animaciones. */
export function setHtml(sel: string, html: string): void {
  const el = document.querySelector(sel);
  if (!el || htmlCache.get(el) === html) return;
  htmlCache.set(el, html);
  el.innerHTML = html;
}

export function setHidden(sel: string, hidden: boolean): void {
  const el = document.querySelector<HTMLElement>(sel);
  if (el) el.hidden = hidden;
}

export function setInputValue(sel: string, value: string): void {
  const el = document.querySelector<HTMLInputElement>(sel);
  // Lo que se está escribiendo no se pisa con una sincronización.
  if (el && !el.dataset.dirty && document.activeElement !== el && el.value !== value) el.value = value;
}

export function setMsg(sel: string, text: string, tone: "" | "ok" | "error" = ""): void {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) return;
  el.textContent = text;
  el.className = el.className.replace(/\b(ok|error)\b/g, "").trim();
  if (tone) el.classList.add(tone);
}
