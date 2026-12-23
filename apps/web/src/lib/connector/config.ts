import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database } from "../supabase/database.types";
import type { ConnectorDeps } from "./server";

/**
 * A chave que o banco exige do conector (`private.ai_connector_key_new`; passo em docs/07-deploy.md). Só no
 * servidor: nunca com o prefixo NEXT_PUBLIC_. Sem ela, o conector fica desligado e as telas não falam dele.
 */
const connectorKey = () => process.env.AI_CONNECTOR_KEY?.trim() || null;

export const connectorReady = () => connectorKey() !== null && getSupabaseConfig() !== null;

export function connectorDeps(origin: string): ConnectorDeps | null {
  const config = getSupabaseConfig();
  const key = connectorKey();
  if (!config || !key) return null;
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  return {
    origin,
    claims: async (token) => {
      const { data, error } = await createClient(config.url, config.key, { auth }).auth.getClaims(token);
      return error ? null : (data?.claims ?? null);
    },
    // A chave publicável com o login da pessoa: nunca a chave de serviço.
    db: (token) =>
      createClient<Database>(config.url, config.key, { auth, global: { headers: { Authorization: `Bearer ${token}`, "x-conector-chave": key } } }),
  };
}
