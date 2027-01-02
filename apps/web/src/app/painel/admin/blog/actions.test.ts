/**
 * Blog (Fase 22.3): as ações da aba e a rota da imagem sobre o banco de verdade (PGlite com as migrações). O Storage
 * é imitado sobre `storage.objects`, então as regras de quem lê, envia e apaga valem.
 */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, createDb, createUser, type User } from "../../../../../../../supabase/tests-pglite/db";
import { restClient, type RestCall } from "../../../../../test/pglite-rest";
import type { ArticleForm } from "@/lib/blog/editor";

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

const { createArticle, deleteArticle, saveArticle, setArticleKey } = await import("./actions");
const { GET } = await import("./[id]/imagem/[nome]/route");

let db: PGlite;
let dono: User;
let suporte: User;
let ana: User;
let calls: RestCall[] = [];

function enter(user: User | null, fail: string[] = []) {
  calls = [];
  const client = restClient(db, user, calls, new Set(fail));
  const run = <T,>(sql: string, params: unknown[]) => as(db, user, async () => (await db.query<T>(sql, params)).rows);
  const storage = {
    from: (bucket: string) => ({
      remove: async (names: string[]) => {
        calls.push({ method: "STORAGE", target: `remove:${bucket}`, select: "", body: names });
        const data = await run<{ name: string }>("delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name", [bucket, names]);
        return { data, error: null };
      },
      list: async (folder: string) => {
        const data = await run<{ name: string }>("select split_part(name, '/', 2) as name from storage.objects where bucket_id = $1 and split_part(name, '/', 1) = $2", [bucket, folder]);
        return { data, error: null };
      },
      download: async (name: string) => {
        const found = await run("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, name]);
        return found.length ? { data: new Blob(["imagem"]), error: null } : { data: null, error: { message: "não achou" } };
      },
    }),
  };
  Object.defineProperty(client, "storage", { value: storage, configurable: true });
  session.client = client;
}

const send = (bucket: string, name: string) => as(db, dono, () => db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]));
const files = async (id: string) =>
  (await db.query<{ name: string }>("select name from storage.objects where split_part(name, '/', 1) = $1 order by name", [id])).rows.map((r) => r.name);
const stored = async (id: string) =>
  (await db.query<Record<string, unknown>>("select *, updated_at::text as base from public.blog_posts where id = $1", [id])).rows[0]!;
/** O `updated_at` como a tela o recebe da API. */
async function base(id: string): Promise<string> {
  const r = await as(db, dono, async () => (await db.query<{ v: string }>("select to_jsonb(p)->>'updated_at' as v from public.platform_blog_post($1) p", [id])).rows);
  return r[0]!.v;
}

const form = (slug: string, more: Partial<ArticleForm> = {}): ArticleForm => ({
  slug,
  title: "Artigo de exemplo",
  summary: "Resumo",
  body: "Texto",
  author: "Autora",
  reviewed_by: "",
  cover_path: "",
  cover_caption: "",
  file_path: "",
  file_name: "",
  ...more,
});

async function create(slug: string): Promise<string> {
  enter(dono);
  const r = await createArticle("Artigo de exemplo", slug);
  if ("error" in r) throw new Error(r.error);
  return r.id;
}

/** Um artigo com capa, revisor e planilha. */
async function full(slug: string) {
  const id = await create(slug);
  const cover = `${id}/${randomUUID()}.webp`;
  const sheet = `${id}/${randomUUID()}.xlsx`;
  await send("blog-imagens", cover);
  await send("blog-arquivos", sheet);
  const data = form(slug, { reviewed_by: "Revisora", cover_path: cover, cover_caption: "A mesa", file_path: sheet, file_name: "custo.xlsx" });
  enter(dono);
  const r = await saveArticle(id, data, await base(id));
  if ("error" in r) throw new Error(r.error);
  return { id, cover, sheet, data };
}

beforeAll(async () => {
  db = await createDb();
  [dono, suporte, ana] = [await createUser(db, "dono@blog.com"), await createUser(db, "suporte@blog.com"), await createUser(db, "ana@blog.com")];
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono'), ($2, 'suporte')", [dono.id, suporte.id]);
}, 60_000);

beforeEach(() => enter(dono));

describe("quem pode", () => {
  it("suporte, cliente e visitante não criam, salvam, ligam chave nem apagam", async () => {
    const { id, data } = await full("quem-pode");
    const at = await base(id);
    const before = await stored(id);
    for (const [who, user, text] of [
      ["suporte", suporte, "Só o dono"],
      ["cliente", ana, "Só o dono"],
      ["visitante", null, "sessão venceu"],
    ] as const) {
      enter(user);
      for (const answer of [
        await createArticle("Outro", `outro-${who}`),
        await saveArticle(id, { ...data, title: "Invadido" }, at),
        await setArticleKey(id, "publicado", true, at),
        await deleteArticle(id),
      ]) {
        expect(answer, who).toEqual({ error: expect.stringContaining(text) });
      }
      expect(calls.filter((c) => c.method === "STORAGE" || c.target.startsWith("platform_")), who).toEqual([]);
    }
    expect(await stored(id)).toEqual(before);
  });
});

describe("salvar", () => {
  it("mudar um campo mantém todos os outros", async () => {
    const { id, data, cover, sheet } = await full("mantem-campos");
    const r = await saveArticle(id, { ...data, title: "Novo título" }, await base(id));
    expect(r).toMatchObject({ form: { ...data, title: "Novo título" } });
    expect(await stored(id)).toMatchObject({
      slug: "mantem-campos",
      title: "Novo título",
      summary: "Resumo",
      body: "Texto",
      author: "Autora",
      reviewed_by: "Revisora",
      cover_path: cover,
      cover_caption: "A mesa",
      file_path: sheet,
      file_name: "custo.xlsx",
    });
    expect(await files(id)).toEqual([cover, sheet].sort());
  });

  it("pedido sem um campo é recusado e nada é apagado", async () => {
    const { id, data } = await full("pedido-incompleto");
    const before = await stored(id);
    const partial: Partial<typeof data> = { ...data };
    delete partial.file_path;
    expect(await saveArticle(id, partial as ArticleForm, await base(id))).toEqual({ error: expect.stringContaining("incompleto") });
    expect(await stored(id)).toEqual(before);
  });

  it("a mensagem do banco chega em português e o antigo continua", async () => {
    const { id, data } = await full("mensagens");
    await create("ja-existe");
    const at = await base(id);
    enter(dono);
    expect(await saveArticle(id, { ...data, slug: "ja-existe" }, at)).toEqual({ error: "Já existe um artigo com esse endereço." });
    expect(await saveArticle(id, { ...data, body: "<script>", cover_path: "" }, at)).toEqual({ error: expect.stringContaining("HTML") });
    expect(calls.filter((c) => c.method === "STORAGE")).toEqual([]);
  });

  it("falha do banco não apaga arquivo nenhum", async () => {
    const { id, data, cover, sheet } = await full("falha");
    const at = await base(id);
    enter(dono, ["platform_save_blog_post"]);
    expect(await saveArticle(id, { ...data, cover_path: "", file_path: "", file_name: "" }, at)).toEqual({ error: expect.any(String) });
    expect(await files(id)).toEqual([cover, sheet].sort());
  });

  it("não passa por cima do que foi salvo em outro lugar", async () => {
    const { id, data } = await full("duas-abas");
    const old = await base(id);
    await saveArticle(id, { ...data, body: "Da primeira aba" }, old);
    expect(await saveArticle(id, { ...data, body: "Da segunda aba" }, old)).toEqual({ error: expect.stringContaining("outro lugar") });
    expect((await stored(id)).body).toBe("Da primeira aba");
  });

  it("trocar a capa e o arquivo: salva primeiro, depois apaga os antigos", async () => {
    const { id, data } = await full("troca");
    const newCover = `${id}/${randomUUID()}.jpg`;
    const newSheet = `${id}/${randomUUID()}.pdf`;
    await send("blog-imagens", newCover);
    await send("blog-arquivos", newSheet);
    const at = await base(id);
    enter(dono);
    const r = await saveArticle(id, { ...data, cover_path: newCover, file_path: newSheet, file_name: "custo.pdf" }, at);
    expect(r).not.toHaveProperty("error");
    expect(await files(id)).toEqual([newCover, newSheet].sort());
    const order = calls.map((c) => c.target);
    expect(order.indexOf("platform_save_blog_post")).toBeLessThan(order.indexOf("remove:blog-imagens"));
    expect(order.indexOf("platform_save_blog_post")).toBeLessThan(order.indexOf("remove:blog-arquivos"));
  });

  it("a capa antiga que o texto ainda cita não é apagada", async () => {
    const { id, data, cover } = await full("capa-no-texto");
    await saveArticle(id, { ...data, cover_path: "", cover_caption: "", body: `![mesa](${cover})` }, await base(id));
    expect(await files(id)).toContain(cover);
  });

  it("o endereço trava na primeira publicação", async () => {
    const { id, data } = await full("trava-endereco");
    await setArticleKey(id, "publicado", true, await base(id));
    await setArticleKey(id, "publicado", false, await base(id));
    expect(await saveArticle(id, { ...data, slug: "outro-endereco" }, await base(id))).toEqual({
      error: "O endereço não muda depois da primeira publicação.",
    });
  });
});

describe("chaves", () => {
  const keys = async (id: string) => {
    const r = await stored(id);
    return [r.published, r.search_allowed, r.ai_allowed];
  };

  it("buscadores e IAs só com o artigo no ar; tirar do ar desliga as três", async () => {
    const { id } = await full("chaves");
    const at = await base(id);
    expect(await keys(id)).toEqual([false, false, false]);
    expect(await setArticleKey(id, "buscadores", true, at)).toEqual({ error: expect.stringContaining("Publique") });
    for (const key of ["publicado", "buscadores", "ias"] as const) expect(await setArticleKey(id, key, true, at)).toEqual({ ok: true });
    expect(await keys(id)).toEqual([true, true, true]);
    await setArticleKey(id, "publicado", false, at);
    expect(await keys(id)).toEqual([false, false, false]);
  });

  it("publicar exige resumo, texto e quem assina", async () => {
    const id = await create("incompleto");
    expect(await setArticleKey(id, "publicado", true, await base(id))).toEqual({ error: expect.stringContaining("Para publicar") });
  });

  it("não publica um texto que a tela não viu, mas desliga mesmo assim", async () => {
    const { id, data } = await full("texto-velho");
    const old = await base(id);
    await saveArticle(id, { ...data, body: "Mudou em outra aba" }, old);
    expect(await setArticleKey(id, "publicado", true, old)).toEqual({ error: expect.stringContaining("outro lugar") });
    expect(await keys(id)).toEqual([false, false, false]);
    await setArticleKey(id, "publicado", true, await base(id));
    expect(await setArticleKey(id, "publicado", false, old)).toEqual({ ok: true });
  });
});

describe("apagar", () => {
  it("rascunho leva os arquivos dos dois buckets, inclusive o que não entrou no texto", async () => {
    const { id } = await full("apagar");
    await send("blog-imagens", `${id}/${randomUUID()}.png`);
    await send("blog-arquivos", `${id}/${randomUUID()}.pdf`);
    enter(dono);
    expect(await deleteArticle(id)).toEqual({ ok: true, filesLeft: false });
    expect(await stored(id)).toBeUndefined();
    expect(await files(id)).toEqual([]);
  });

  it("o que já foi publicado não se apaga, nem os arquivos", async () => {
    const { id, cover, sheet } = await full("ja-publicado");
    await setArticleKey(id, "publicado", true, await base(id));
    await setArticleKey(id, "publicado", false, await base(id));
    enter(dono);
    expect(await deleteArticle(id)).toEqual({ error: expect.stringContaining("nunca foi publicado") });
    expect(await files(id)).toEqual([cover, sheet].sort());
    expect(calls.filter((c) => c.method === "STORAGE")).toEqual([]);
  });
});

describe("imagem na prévia", () => {
  const get = (id: string, nome: string) => GET(new Request("http://site.test/x"), { params: Promise.resolve({ id, nome }) });

  it("dono e suporte veem a imagem do rascunho; cliente e visitante, não", async () => {
    const { id, cover } = await full("previa");
    const nome = cover.split("/")[1]!;
    for (const user of [dono, suporte]) {
      enter(user);
      const r = await get(id, nome);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("image/webp");
      expect(r.headers.get("cache-control")).toContain("private");
    }
    for (const user of [ana, null]) {
      enter(user);
      expect((await get(id, nome)).status).toBe(404);
    }
  });

  it("nome fora do formato não chega ao Storage", async () => {
    const id = await create("nome-torto");
    enter(dono);
    for (const nome of ["x.webp", "..%2Fsegredo.png", `${randomUUID()}.svg`]) expect((await get(id, nome)).status).toBe(404);
  });
});
