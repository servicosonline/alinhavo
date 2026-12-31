// Entrada da Edge Function (Deno, no Supabase). A lógica está em handler.ts,
// testada em supabase/tests-pglite/excluir-conta.test.ts.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o próprio Supabase põe no ambiente
// da função: a chave de serviço nunca sai daqui. WEBHOOK_DISPATCH_SECRET é o
// mesmo das outras funções chamadas pelo Cron (docs/07-deploy.md).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle, type PurgeFile, type RunResult } from "./handler.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    console.error(`[excluir-contas] ${name}:`, error.code);
    throw error;
  }
  return data as T;
}

Deno.serve((req) =>
  handle(req, {
    dispatchSecret: Deno.env.get("WEBHOOK_DISPATCH_SECRET") ?? "",
    run: async (limit) => (await rpc<RunResult[]>("run_account_deletions", { p_limit: limit }))[0]!,
    files: (limit) => rpc<PurgeFile[]>("storage_purge_files", { p_limit: limit }),
    async remove(bucket, names) {
      const { data, error } = await supabase.storage.from(bucket).remove(names);
      if (error) console.error("[excluir-contas] arquivos:", bucket, error.message);
      return error ? 0 : data.length;
    },
    finish: () => rpc<number>("finish_storage_purges"),
  }),
);
