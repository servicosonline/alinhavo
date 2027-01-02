"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { formFrom, formProblem, readForm, type ArticleForm, type BlogKey } from "@/lib/blog/editor";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { createClient } from "@/lib/supabase/server";

/**
 * Login, papel e mensagens. A permissão de verdade é das funções platform_* do banco e das regras do Storage.
 * Nenhuma ação redireciona: quem está escrevendo não pode perder o texto.
 */

const TEXTS = { noPermission: "Só o dono da plataforma faz isso.", fallback: "Não foi possível agora. Tente de novo em instantes." };
const SESSION = "Sua sessão venceu. Abra a Sartelia em outra aba, entre de novo e volte aqui: o que você escreveu continua na tela.";
const STALE =
  "Este artigo foi salvo em outro lugar depois que você abriu. Atualize a página: o que você escreveu fica guardado neste aparelho, e a tela pergunta se quer recuperar.";
const KEYS: BlogKey[] = ["publicado", "buscadores", "ias"];

type Failure = { error: string };
type Client = Awaited<ReturnType<typeof createClient>>;

async function owner(): Promise<{ supabase: Client } | Failure> {
  if (!(await getCurrentUser())) return { error: SESSION };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_platform_role");
  if (error) return { error: TEXTS.fallback };
  return data === "dono" ? { supabase } : { error: TEXTS.noPermission };
}

async function readPost(supabase: Client, id: string) {
  const { data, error } = await supabase.rpc("platform_blog_post", { p_id: id });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  const post = data?.[0];
  return post ? { post } : { error: "Artigo não encontrado. Ele pode ter sido apagado." };
}

const refresh = (id: string) => {
  revalidatePath("/painel/admin/blog");
  revalidatePath(`/painel/admin/blog/${id}`);
};

const saveArgs = (id: string | null, f: ArticleForm) => ({
  p_id: id,
  p_slug: f.slug,
  p_title: f.title,
  p_summary: f.summary,
  p_body: f.body,
  p_author: f.author,
  p_reviewed_by: f.reviewed_by || null,
  p_cover_path: f.cover_path || null,
  p_cover_caption: f.cover_caption || null,
  p_file_path: f.file_path || null,
  p_file_name: f.file_name || null,
});

export async function createArticle(title: string, slug: string): Promise<{ id: string } | Failure> {
  const who = await owner();
  if ("error" in who) return who;
  const form: ArticleForm = {
    slug: String(slug),
    title: String(title),
    summary: "",
    body: "",
    author: "",
    reviewed_by: "",
    cover_path: "",
    cover_caption: "",
    file_path: "",
    file_name: "",
  };
  const problem = formProblem(form);
  if (problem) return { error: problem };
  const { data, error } = await who.supabase.rpc("platform_save_blog_post", saveArgs(null, form));
  if (error || !data) return { error: dbErrorMessage(error, TEXTS) };
  refresh(data);
  return { id: data };
}

export type Saved = { form: ArticleForm; updatedAt: string };

/** `base`: o `updated_at` que a tela conhece. O texto salvo por outra aba não é passado por cima. */
export async function saveArticle(id: string, input: ArticleForm, base: string): Promise<Saved | Failure> {
  const who = await owner();
  if ("error" in who) return who;
  const form = readForm(input);
  if (!isUuid(id) || !form) return { error: "Pedido incompleto. Atualize a página e tente de novo." };
  const problem = formProblem(form);
  if (problem) return { error: problem };
  const before = await readPost(who.supabase, id);
  if (!before.post) return { error: before.error };
  if (before.post.updated_at !== base) return { error: STALE };

  const { error } = await who.supabase.rpc("platform_save_blog_post", saveArgs(id, form));
  if (error) return { error: dbErrorMessage(error, TEXTS) };

  // Só depois de salvar sem ele o arquivo antigo pode sair (o banco não apaga o que está em uso).
  for (const [bucket, old, now] of [
    ["blog-imagens", before.post.cover_path, form.cover_path],
    ["blog-arquivos", before.post.file_path, form.file_path],
  ] as const) {
    if (!old || old === now) continue;
    const removed = await who.supabase.storage.from(bucket).remove([old]);
    if (removed.error) console.error(`[blog] o arquivo antigo ficou em ${bucket}: ${removed.error.message}`);
  }

  const after = await readPost(who.supabase, id);
  refresh(id);
  if (!after.post) return { error: "Salvo, mas não deu para conferir. Atualize a página." };
  const p = after.post;
  return { updatedAt: p.updated_at, form: formFrom(p) };
}

/** Ligar vale para o texto que a pessoa está vendo (`base`); desligar vale sempre. */
export async function setArticleKey(id: string, key: BlogKey, on: boolean, base: string): Promise<{ ok: true } | Failure> {
  const who = await owner();
  if ("error" in who) return who;
  if (!isUuid(id) || !KEYS.includes(key) || typeof on !== "boolean") return { error: "Pedido inválido." };
  if (on) {
    const now = await readPost(who.supabase, id);
    if (!now.post) return { error: now.error };
    if (now.post.updated_at !== base) return { error: "Este artigo foi salvo em outro lugar. Atualize a página e confira o texto antes de ligar." };
  }
  const { error } = await who.supabase.rpc("platform_set_blog_key", { p_id: id, p_key: key, p_on: on });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  refresh(id);
  return { ok: true };
}

/** Os arquivos de um artigo apagado: a pasta dele nos dois buckets. `false` = sobrou alguma coisa. */
async function emptyFolder(supabase: Client, bucket: "blog-imagens" | "blog-arquivos", id: string): Promise<boolean> {
  const storage = supabase.storage.from(bucket);
  for (let round = 0; round < 20; round++) {
    const { data, error } = await storage.list(id, { limit: 100 });
    if (error) return false;
    if (!data?.length) return true;
    const removed = await storage.remove(data.map((o) => `${id}/${o.name}`));
    // Apagar barrado pela regra não dá erro: volta vazio.
    if (removed.error || !removed.data?.length) return false;
  }
  return false;
}

export async function deleteArticle(id: string): Promise<{ ok: true; filesLeft: boolean } | Failure> {
  const who = await owner();
  if ("error" in who) return who;
  if (!isUuid(id)) return { error: "Pedido inválido." };
  const { error } = await who.supabase.rpc("platform_delete_blog_post", { p_id: id });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  const images = await emptyFolder(who.supabase, "blog-imagens", id);
  const files = await emptyFolder(who.supabase, "blog-arquivos", id);
  // Só a lista: revalidar a página do artigo apagado a trocaria por um 404 antes de a tela sair dela.
  revalidatePath("/painel/admin/blog");
  return { ok: true, filesLeft: !(images && files) };
}
