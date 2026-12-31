/**
 * Edge Function `excluir-contas`: executa as exclusões de conta vencidas e apaga os arquivos delas. Chamada pelo
 * Supabase Cron com `Authorization: Bearer <WEBHOOK_DISPATCH_SECRET>` (qualquer outra chamada recebe 401).
 *
 * O banco sai primeiro, numa transação (`run_account_deletions`), e deixa a lista de pastas em `storage_purges`; os
 * arquivos saem depois, pela API do Storage. Se parar no meio, a próxima chamada continua da lista.
 *
 * Lógica pura (sem Deno nem Supabase): `index.ts` liga às dependências reais; os testes passam falsas.
 */

export const ACCOUNTS_PER_RUN = 10;
export const FILES_PER_ROUND = 500;
/** A API do Storage apaga uma lista por pedido. */
export const FILES_PER_REMOVE = 100;
export const MAX_ROUNDS = 20;

export type PurgeFile = { bucket: string; name: string };
export type RunResult = { done: number; held: number; failed: number };

export type Deps = {
  /** WEBHOOK_DISPATCH_SECRET; vazio = função desligada. */
  dispatchSecret: string;
  run(limit: number): Promise<RunResult>;
  files(limit: number): Promise<PurgeFile[]>;
  /** Apaga e devolve quantos saíram. */
  remove(bucket: string, names: string[]): Promise<number>;
  /** Tira da fila as pastas vazias e devolve quantas faltam. */
  finish(): Promise<number>;
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const auth = req.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!deps.dispatchSecret || !given || !sameSecret(given, deps.dispatchSecret)) return json(401, { error: "Não autorizado." });

  try {
    // Uma por vez: cada conta fica gravada sozinha, e uma demorada não desfaz as outras.
    const accounts = { done: 0, held: 0, failed: 0 };
    for (let i = 0; i < ACCOUNTS_PER_RUN; i++) {
      const r = await deps.run(1);
      if (r.done + r.held + r.failed === 0) break;
      accounts.done += r.done;
      accounts.held += r.held;
      accounts.failed += r.failed;
    }
    let removed = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const files = await deps.files(FILES_PER_ROUND);
      if (files.length === 0) break;
      const byBucket = new Map<string, string[]>();
      for (const f of files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.name]);
      let now = 0;
      for (const [bucket, names] of byBucket) {
        for (let i = 0; i < names.length; i += FILES_PER_REMOVE) now += await deps.remove(bucket, names.slice(i, i + FILES_PER_REMOVE));
      }
      removed += now;
      // Nada saiu nesta volta: a próxima chamada do Cron tenta de novo.
      if (now === 0) break;
    }
    return json(200, { ...accounts, arquivos: removed, pastasFaltando: await deps.finish() });
  } catch {
    return json(500, { error: "A exclusão não terminou; a próxima chamada continua." });
  }
}
