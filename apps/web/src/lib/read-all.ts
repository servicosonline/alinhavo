/**
 * Lê todas as linhas de uma consulta, sem parar no limite do Supabase (`max_rows` do config.toml: 1000 por
 * pedido). Conta que soma dinheiro ou peças usa isto: linha faltando é número errado. Falha em qualquer
 * página é falha da leitura inteira, nunca uma lista pela metade.
 */
export const PAGE_ROWS = 1000;

type PageError = { code?: string; message?: string };
type Page<T> = PromiseLike<{ data: T[] | null; error: PageError | null; count: number | null }>;
/** O que se usa da consulta do Supabase (o `id` marca onde a página anterior parou). */
type IdQuery<T> = Page<T> & {
  gt(column: "id", value: string): IdQuery<T>;
  order(column: "id", options: { ascending: boolean }): IdQuery<T>;
  limit(n: number): IdQuery<T>;
};

export type ReadAll<T> = { data: T[]; error: null } | { data: null; error: PageError };

/** `query` monta a consulta de novo a cada página, com o `id` no select, `{ count: "exact" }` e sem ordem nem limite. */
export async function readAll<T extends { id: string }>(query: () => IdQuery<T>): Promise<ReadAll<T>> {
  const all: T[] = [];
  for (;;) {
    const last = all.at(-1)?.id;
    const q = last === undefined ? query() : query().gt("id", last);
    const { data, error, count } = await q.order("id", { ascending: true }).limit(PAGE_ROWS);
    if (error || !data) return { data: null, error: error ?? { message: "sem dados" } };
    all.push(...data);
    // `count` = quantas linhas havia desta página em diante; sem ele, só a página vazia diz que acabou.
    if (data.length === 0 || (count !== null && data.length >= count)) return { data: all, error: null };
  }
}
