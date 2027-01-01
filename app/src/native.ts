// Diferencias entre la web y la app de iOS (Capacitor).
// `isNative` se resuelve al compilar: la versión web no incluye código de Capacitor.
export const isNative = import.meta.env.MODE === "ios";

/** Color del texto de la barra de estado (hora, batería) según el tema elegido en la app. */
export async function syncStatusBar(theme: "light" | "dark"): Promise<void> {
  if (!isNative) return;
  try {
    const { SystemBars, SystemBarsStyle } = await import("@capacitor/core");
    await SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  } catch (error) {
    console.warn("Barra de estado:", error);
  }
}

/**
 * Entrega un archivo al usuario. En la web se descarga; en iOS se abre la hoja de
 * compartir, porque WKWebView no descarga enlaces blob. Devuelve false si se cancela.
 */
export async function saveFile(name: string, type: string, content: string): Promise<boolean> {
  if (isNative) return shareFile(name, content);
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

async function shareFile(name: string, content: string): Promise<boolean> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ files: [uri] });
    return true;
  } catch (error) {
    if (/cancel/i.test(error instanceof Error ? error.message : String(error))) return false;
    throw error;
  } finally {
    // El archivo lleva datos financieros: no se deja en la caché.
    await Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => undefined);
  }
}
