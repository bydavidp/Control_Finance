import { isNative } from "../native";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL ?? "";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

export const supabase: SupabaseClient | null = url && anonKey
  ? createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export const realtimeEnabled = import.meta.env.VITE_REALTIME !== "false";

// En iOS la app vive en capacitor://localhost, que un correo no puede abrir: el enlace
// de recuperación lleva a la versión web, donde se crea la contraseña nueva.
const WEB_URL = "https://bydavidp.github.io/Control_Finance/";
export const siteUrl = (): string => (isNative ? WEB_URL : location.origin + location.pathname);
