/**
 * As leituras do blog, pelas três funções do banco. `ok: false` é falha de leitura, nunca "não existe" nem "nenhum":
 * cada chamador decide o lado fechado. Nada é guardado em cache: desligar uma chave vale no pedido seguinte.
 */
import { cache } from "react";
import type { Database } from "../supabase/database.types";
import { blogClient } from "./client";
import { isSlug } from "./paths";

export type Article = Database["public"]["Functions"]["blog_post"]["Returns"][number];
export type ListedArticle = Database["public"]["Functions"]["blog_posts_listed"]["Returns"][number];

const TIMEOUT_MS = 5000;

async function rows<T>(what: string, query: () => PromiseLike<{ data: unknown; error: { message: string } | null }> | undefined): Promise<T[] | null> {
  try {
    const answer = await query();
    if (!answer) return null;
    if (!answer.error) return (answer.data ?? []) as T[];
    console.error(`[blog] ${what}: ${answer.error.message}`);
  } catch (e) {
    console.error(`[blog] ${what}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return null;
}

/** `post: null` = rascunho ou endereço que não existe (o banco responde igual). */
export const readArticle = cache(async (slug: string): Promise<{ ok: true; post: Article | null } | { ok: false }> => {
  if (!isSlug(slug)) return { ok: true, post: null };
  const list = await rows<Article>("artigo", () => blogClient()?.rpc("blog_post", { p_slug: slug }).abortSignal(AbortSignal.timeout(TIMEOUT_MS)));
  return list ? { ok: true, post: list[0] ?? null } : { ok: false };
});

/** Os liberados para buscadores, do mais novo ao mais antigo. */
export const readListed = cache(() =>
  rows<ListedArticle>("lista", () => blogClient()?.rpc("blog_posts_listed").abortSignal(AbortSignal.timeout(TIMEOUT_MS))),
);

/** Os endereços liberados para as IAs. */
export async function readAiSlugs(): Promise<string[] | null> {
  const list = await rows<{ slug: string }>("robôs", () => blogClient()?.rpc("blog_ai_slugs").abortSignal(AbortSignal.timeout(TIMEOUT_MS)));
  return list && list.map((r) => r.slug);
}
