import { $, setText } from "./dom";

export interface ConfirmOptions {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
}

/** Diálogo de confirmación propio. <dialog> se encarga del foco y de la tecla Escape. */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  const dialog = $<HTMLDialogElement>("#confirm");
  setText("#confirm-title", options.title);
  setText("#confirm-body", options.body);
  const ok = $<HTMLButtonElement>("#confirm-ok");
  ok.textContent = options.confirm;
  ok.className = `btn ${options.danger ? "danger-solid" : "primary"}`;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true });
  });
}
