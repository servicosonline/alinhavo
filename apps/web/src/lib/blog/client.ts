import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database } from "../supabase/database.types";

/**
 * O blog é lido como visitante: a chave publicável, sem sessão nem cookie, mesmo para quem está logado. Rascunho não
 * aparece por aqui para ninguém. Nunca a chave de serviço. Null se o Supabase não está configurado.
 */
export function blogClient(): SupabaseClient<Database> | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  return createClient<Database>(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
