/**
 * Blog (Fase 22.1): rascunho nunca é lido por quem não é da plataforma (texto, capa, imagem e arquivo), cada chave só
 * vale no que é dela, o endereço trava na primeira publicação, só o dono escreve e a auditoria grava.
 */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { ligarIA } from "./helpers";

const CLIENTE = "11111111-1111-4111-8111-111111111111";
type Bucket = "blog-imagens" | "blog-arquivos";

let db: PGlite;
let dono: User;
let suporte: User;
let ana: User;
let chave: string;

const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const comQuem = (): [string, User | null][] => [["visitante", null], ["login comum", ana]];

/** O login da pessoa pelo conector de IA, com a chave certa. */
async function comoIA<T>(user: User, fn: () => Promise<T>, path = "", method = ""): Promise<T> {
  return as(db, user, async () => {
    const set = (k: string, v: string) => db.query("select set_config($1, $2, false)", [k, v]);
    await set("request.jwt.claims", JSON.stringify({ sub: user.id, email: user.email, role: "authenticated", client_id: CLIENTE }));
    await set("request.headers", JSON.stringify({ "x-conector-chave": chave }));
    await set("request.path", path);
    await set("request.method", method);
    try {
      return await fn();
    } finally {
      for (const k of ["request.headers", "request.path", "request.method"]) await set(k, "");
    }
  });
}

/** Um pedido ao Storage, com o método e o caminho que ele informa ao banco. */
async function noStorage(user: User | null, method: string, path: string, where: string, params: unknown[]): Promise<number> {
  const run = async () => {
    await db.query("select set_config('request.method', $1, false), set_config('request.path', $2, false)", [method, path]);
    try {
      return (await rows(`select 1 from storage.objects where ${where}`, params)).length;
    } finally {
      await db.query("select set_config('request.method', '', false), set_config('request.path', '', false)");
    }
  };
  return as(db, user, run);
}
const baixar = (user: User | null, bucket: Bucket, name: string) =>
  noStorage(user, "GET", `/object/${bucket}/${name}`, "bucket_id = $1 and name = $2", [bucket, name]);

const enviar = (user: User | null, bucket: Bucket, name: string) =>
  as(db, user, () => rows("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]));
const apagarArquivo = (user: User | null, bucket: Bucket, name: string) =>
  as(db, user, () => rows("delete from storage.objects where bucket_id = $1 and name = $2 returning id", [bucket, name]));

type Campos = Partial<Record<"slug" | "title" | "summary" | "body" | "author" | "reviewed_by" | "cover_path" | "cover_caption" | "file_path" | "file_name", string | null>>;
async function salvar(user: User | null, id: string | null, c: Campos): Promise<string> {
  const v = { title: "Artigo", summary: "Resumo", body: "Texto", author: "Paulo", ...c };
  const r = await as(db, user, () =>
    rows<{ id: string }>("select public.platform_save_blog_post($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as id", [
      id, v.slug, v.title, v.summary, v.body, v.author, v.reviewed_by ?? null, v.cover_path ?? null, v.cover_caption ?? null, v.file_path ?? null, v.file_name ?? null,
    ]),
  );
  return r[0]!.id;
}
const ligar = (user: User | null, id: string, key: string | null, on: boolean | null) =>
  as(db, user, () => rows("select public.platform_set_blog_key($1, $2, $3)", [id, key, on]));
const ler = (user: User | null, slug: string) => as(db, user, () => rows<{ body: string; search_allowed: boolean; ai_allowed: boolean }>("select * from public.blog_post($1)", [slug]));
const lista = async (user: User | null) => (await as(db, user, () => rows<{ slug: string }>("select * from public.blog_posts_listed()"))).map((r) => r.slug);
const ias = async (user: User | null) => (await as(db, user, () => rows<{ slug: string }>("select * from public.blog_ai_slugs()"))).map((r) => r.slug);

/** Um artigo com capa, imagem no texto e planilha, mais uma imagem e uma planilha enviadas que ele não usa. */
async function completo(slug: string) {
  const id = await salvar(dono, null, { slug });
  const n = (ext: string) => `${id}/${randomUUID()}.${ext}`;
  const f = { capa: n("webp"), imagem: n("jpg"), planilha: n("xlsx"), soltaImg: n("png"), soltaArq: n("pdf") };
  for (const k of ["capa", "imagem", "soltaImg"] as const) await enviar(dono, "blog-imagens", f[k]);
  for (const k of ["planilha", "soltaArq"] as const) await enviar(dono, "blog-arquivos", f[k]);
  const campos = { slug, body: `Segredo\n\n![foto](${f.imagem})`, cover_path: f.capa, file_path: f.planilha, file_name: "Quanto custa.xlsx" };
  await salvar(dono, id, campos);
  const usados: [Bucket, string][] = [["blog-imagens", f.capa], ["blog-imagens", f.imagem], ["blog-arquivos", f.planilha]];
  const soltos: [Bucket, string][] = [["blog-imagens", f.soltaImg], ["blog-arquivos", f.soltaArq]];
  return { id, slug, campos, usados, soltos };
}

beforeAll(async () => {
  db = await createDb();
  [dono, suporte, ana] = [await createUser(db, "dono@blog.com"), await createUser(db, "suporte@blog.com"), await createUser(db, "ana@blog.com")];
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono'), ($2, 'suporte')", [dono.id, suporte.id]);
  chave = (await rows<{ k: string }>("select private.ai_connector_key_new('blog') as k"))[0]!.k;
  for (const u of [dono, ana]) await ligarIA(db, u, CLIENTE);
}, 60_000);

describe("rascunho", () => {
  it("nasce com as três chaves desligadas", async () => {
    const { id } = await completo("nasce-fechado");
    expect(await rows("select published, search_allowed, ai_allowed, published_at from public.blog_posts where id = $1", [id])).toEqual([
      { published: false, search_allowed: false, ai_allowed: false, published_at: null },
    ]);
  });

  it("visitante e login comum não leem o texto, pela tabela nem por função nenhuma", async () => {
    const { id, slug } = await completo("rascunho-fechado");
    for (const [quem, user] of comQuem()) {
      expect(await ler(user, slug), quem).toEqual([]);
      expect(await lista(user), quem).not.toContain(slug);
      expect(await ias(user), quem).not.toContain(slug);
      for (const sql of ["select * from public.blog_posts", "update public.blog_posts set published = true", "delete from public.blog_posts",
        "insert into public.blog_posts (slug, title) values ('x', 'x')", "truncate public.blog_posts"]) {
        await expect(as(db, user, () => rows(sql)), `${quem}: ${sql}`).rejects.toThrow(/permission denied/);
      }
      for (const sql of ["select * from public.platform_blog_posts()", `select * from public.platform_blog_post('${id}')`]) {
        await expect(as(db, user, () => rows(sql)), `${quem}: ${sql}`).rejects.toThrow(/permission denied|superadmin/);
      }
    }
  });

  it("nenhuma outra função aberta ao visitante fala da tabela", async () => {
    const r = await rows<{ f: string }>(`
      select p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosrc like '%blog_posts%' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    expect(r.map((x) => x.f)).toEqual(["blog_ai_slugs", "blog_post", "blog_posts_listed"]);
  });

  it("capa, imagem do texto e planilha não abrem, nem com o endereço certo do arquivo", async () => {
    const { usados, soltos } = await completo("arquivos-fechados");
    for (const [b, n] of [...usados, ...soltos]) {
      for (const [quem, user] of comQuem()) expect(await baixar(user, b, n), `${quem} ${n}`).toBe(0);
      expect(await baixar(suporte, b, n)).toBe(1);
      expect(await baixar(dono, b, n)).toBe(1);
    }
  });

  it("o dono e o suporte leem; um endereço que não existe responde igual a um rascunho", async () => {
    const { id, slug } = await completo("equipe-le");
    for (const u of [dono, suporte]) {
      expect((await as(db, u, () => rows<{ slug: string }>("select slug from public.platform_blog_posts()"))).map((r) => r.slug)).toContain(slug);
      expect(await as(db, u, () => rows("select slug, file_name from public.platform_blog_post($1)", [id]))).toEqual([{ slug, file_name: "Quanto custa.xlsx" }]);
    }
    expect(await ler(null, slug)).toEqual(await ler(null, "nao-existe"));
  });
});

describe("as chaves", () => {
  // publicado, buscadores, ias
  for (const [p, s, i] of [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [1, 0, 0], [1, 0, 1], [1, 1, 0], [1, 1, 1]] as const) {
    it(`publicado ${p}, buscadores ${s}, IAs ${i}`, async () => {
      const a = await completo(`chaves-${p}${s}${i}`);
      if (p) await ligar(dono, a.id, "publicado", true);
      for (const [k, on] of [["buscadores", s], ["ias", i]] as const) {
        if (!on) continue;
        if (p) await ligar(dono, a.id, k, true);
        else await expect(ligar(dono, a.id, k, true)).rejects.toThrow(/Publique o artigo antes/);
      }
      for (const [quem, user] of comQuem()) {
        const lido = await ler(user, a.slug);
        expect(lido.length, quem).toBe(p);
        if (p) expect(lido[0]).toMatchObject({ body: a.campos.body, search_allowed: !!s, ai_allowed: !!i });
        expect((await lista(user)).includes(a.slug), `${quem}: lista`).toBe(!!(p && s));
        expect((await ias(user)).includes(a.slug), `${quem}: IAs`).toBe(!!(p && i));
        for (const [b, n] of a.usados) expect(await baixar(user, b, n), `${quem}: ${n}`).toBe(p);
        for (const [b, n] of a.soltos) expect(await baixar(user, b, n), `${quem}: fora do artigo`).toBe(0);
      }
    });
  }

  it("nem por SQL um artigo fora do ar fica liberado", async () => {
    const { id } = await completo("sql-direto");
    for (const c of ["search_allowed", "ai_allowed"]) {
      await expect(rows(`update public.blog_posts set ${c} = true where id = $1`, [id])).rejects.toThrow(/blog_posts_keys/);
    }
  });

  it("tirar do ar fecha tudo, e publicar de novo não devolve aos buscadores nem às IAs", async () => {
    const a = await completo("vai-e-volta");
    for (const k of ["publicado", "buscadores", "ias"]) await ligar(dono, a.id, k, true);
    await ligar(dono, a.id, "publicado", false);
    expect([await ler(null, a.slug), (await lista(null)).includes(a.slug), (await ias(null)).includes(a.slug)]).toEqual([[], false, false]);
    for (const [b, n] of a.usados) expect(await baixar(null, b, n)).toBe(0);
    await ligar(dono, a.id, "publicado", true);
    expect(await ler(null, a.slug)).toMatchObject([{ search_allowed: false, ai_allowed: false }]);
  });

  it("artigo sem resumo, texto ou assinatura não vai ao ar, e no ar não perde nenhum dos três", async () => {
    for (const campo of ["summary", "body", "author"]) {
      const id = await salvar(dono, null, { slug: `falta-${campo}`, [campo]: " " });
      await expect(ligar(dono, id, "publicado", true)).rejects.toThrow(/Para publicar, preencha/);
      await salvar(dono, id, { slug: `falta-${campo}` });
      await ligar(dono, id, "publicado", true);
      await expect(salvar(dono, id, { slug: `falta-${campo}`, [campo]: "" })).rejects.toThrow(/no ar precisa/);
    }
  });

  it("chave desconhecida ou vazia é recusada", async () => {
    const { id } = await completo("chave-errada");
    for (const [k, on] of [["outra", true], [null, true], ["publicado", null]] as const) await expect(ligar(dono, id, k, on)).rejects.toThrow(/Chave desconhecida/);
    await expect(ligar(dono, randomUUID(), "publicado", true)).rejects.toThrow(/não encontrado/);
  });
});

describe("arquivos", () => {
  it("o visitante baixa o que já conhece, mas não lista o bucket nem assina endereço", async () => {
    const a = await completo("so-pelo-endereco");
    await ligar(dono, a.id, "publicado", true);
    for (const [b, n] of a.usados) {
      for (const [quem, user] of comQuem()) {
        expect(await noStorage(user, "GET", `/object/authenticated/${b}/${n}?download=`, "name = $1", [n]), quem).toBe(1);
        expect(await noStorage(user, "POST", `/object/list/${b}`, "bucket_id = $1", [b]), quem).toBe(0);
        expect(await noStorage(user, "GET", `/s3/${b}?list-type=2`, "bucket_id = $1", [b]), quem).toBe(0);
        expect(await noStorage(user, "POST", `/object/sign/${b}/${n}`, "name = $1", [n]), quem).toBe(0);
        // Sem o Storage dizer qual é o pedido, fica fechado.
        expect(await as(db, user, () => rows("select 1 from storage.objects where name = $1", [n])), quem).toEqual([]);
      }
    }
  });

  it("os buckets são privados, com tipos e tamanhos limitados", async () => {
    expect(await rows("select id, public, file_size_limit::int as max, allowed_mime_types as tipos from storage.buckets where id like 'blog-%' order by id")).toEqual([
      { id: "blog-arquivos", public: false, max: 5242880, tipos: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf"] },
      { id: "blog-imagens", public: false, max: 1048576, tipos: ["image/webp", "image/jpeg", "image/png"] },
    ]);
  });

  it("só o dono envia, na pasta de um artigo que existe e com a terminação certa", async () => {
    const { id } = await completo("envio");
    for (const u of [null, ana, suporte]) {
      for (const [b, ext] of [["blog-imagens", "webp"], ["blog-arquivos", "xlsx"]] as const) {
        await expect(enviar(u, b, `${id}/${randomUUID()}.${ext}`)).rejects.toThrow(/row-level security/);
      }
    }
    for (const [b, n] of [["blog-imagens", `${id}/capa.webp`], ["blog-imagens", `${id}/${randomUUID()}.svg`], ["blog-imagens", `${randomUUID()}/${randomUUID()}.webp`],
      ["blog-arquivos", `${id}/${randomUUID()}.html`], ["blog-arquivos", `${id}/${randomUUID()}.webp`]] as const) {
      await expect(enviar(dono, b, n), n).rejects.toThrow(/row-level security/);
    }
  });

  it("só o dono apaga, e nunca o que um artigo usa; ninguém troca o conteúdo", async () => {
    const a = await completo("apagar-arquivo");
    for (const [b, n] of a.usados) expect(await apagarArquivo(dono, b, n)).toEqual([]);
    for (const [b, n] of a.soltos) {
      for (const u of [null, ana, suporte]) expect(await apagarArquivo(u, b, n)).toEqual([]);
      expect(await as(db, dono, () => rows("update storage.objects set metadata = '{}' where name = $1 returning id", [n]))).toEqual([]);
      expect(await apagarArquivo(dono, b, n)).toHaveLength(1);
    }
  });

  it("o artigo só aponta para arquivo enviado e dele", async () => {
    const [a, b] = [await completo("dele"), await completo("do-outro")];
    await expect(salvar(dono, a.id, { ...a.campos, cover_path: `${a.id}/${randomUUID()}.webp` })).rejects.toThrow(/capa não foi enviada/);
    await expect(salvar(dono, a.id, { ...a.campos, file_path: `${a.id}/${randomUUID()}.xlsx` })).rejects.toThrow(/arquivo não foi enviado/);
    await expect(salvar(dono, a.id, { ...a.campos, cover_path: b.campos.cover_path })).rejects.toThrow(/capa não é deste artigo/);
    await expect(salvar(dono, a.id, { ...a.campos, file_path: b.campos.file_path })).rejects.toThrow(/arquivo não é deste artigo/);
    for (const file_name of [null, "planilha.pdf", 'a"b.xlsx']) await expect(salvar(dono, a.id, { ...a.campos, file_name })).rejects.toThrow(/nome/);
  });

  it("citar no texto a imagem do rascunho de outro artigo não a abre", async () => {
    const [aberto, fechado] = [await completo("cita-outro"), await completo("citado")];
    const [b, n] = fechado.usados[1]!;
    await salvar(dono, aberto.id, { ...aberto.campos, body: `![x](${n})` });
    await ligar(dono, aberto.id, "publicado", true);
    expect(await baixar(null, b, n)).toBe(0);
  });
});

describe("escrever", () => {
  it("só o dono salva, mexe nas chaves e apaga; o suporte só vê", async () => {
    const a = await completo("so-o-dono");
    for (const u of [null, ana, suporte]) {
      await expect(salvar(u, a.id, a.campos)).rejects.toThrow(/permission denied|superadmin/);
      await expect(salvar(u, null, { slug: "novo" })).rejects.toThrow(/permission denied|superadmin/);
      for (const k of ["publicado", "buscadores", "ias"]) await expect(ligar(u, a.id, k, true)).rejects.toThrow(/permission denied|superadmin/);
      await expect(as(db, u, () => rows("select public.platform_delete_blog_post($1)", [a.id]))).rejects.toThrow(/permission denied|superadmin/);
    }
  });

  it("recusa HTML em qualquer campo e deixa passar o sinal de menor", async () => {
    const a = await completo("sem-html");
    for (const campo of ["title", "summary", "body", "author", "reviewed_by", "cover_caption"]) {
      for (const x of ["oi <script>", "</b>", "<!-- x -->"]) await expect(salvar(dono, a.id, { ...a.campos, [campo]: x }), campo).rejects.toThrow(/não aceita código HTML/);
    }
    await salvar(dono, a.id, { ...a.campos, body: "folga < 5 cm, ou <5 cm, e > 2" });
  });

  it("endereço fora do formato ou repetido é recusado, em português", async () => {
    for (const slug of ["", "Com-Maiuscula", "com espaço", "ação", "-a", "a--b", "a/b", "a".repeat(81)]) {
      await expect(salvar(dono, null, { slug }), slug).rejects.toThrow(/O endereço usa só/);
    }
    await salvar(dono, null, { slug: "repetido" });
    await expect(salvar(dono, null, { slug: "repetido" })).rejects.toThrow(/Já existe um artigo/);
    await expect(salvar(dono, null, { slug: "titulo", title: " " })).rejects.toThrow(/título precisa/);
    await expect(salvar(dono, randomUUID(), { slug: "sumiu" })).rejects.toThrow(/não encontrado/);
  });

  it("o endereço muda no rascunho e trava na primeira publicação, também depois de sair do ar e por SQL", async () => {
    const a = await completo("antes");
    const campos = { ...a.campos, slug: "depois" };
    await salvar(dono, a.id, campos);
    await ligar(dono, a.id, "publicado", true);
    const trocar = () => salvar(dono, a.id, { ...campos, slug: "outro" });
    await expect(trocar()).rejects.toThrow(/endereço não muda/);
    await ligar(dono, a.id, "publicado", false);
    await expect(trocar()).rejects.toThrow(/endereço não muda/);
    await expect(rows("update public.blog_posts set slug = 'outro' where id = $1", [a.id])).rejects.toThrow(/endereço não muda/);
    await salvar(dono, a.id, { ...campos, title: "Título novo" });
  });

  it("a publicação guarda a primeira data, e só mudança de conteúdo muda a data da última mudança", async () => {
    const a = await completo("datas");
    await ligar(dono, a.id, "publicado", true);
    await db.exec("alter table public.blog_posts disable trigger blog_posts_prepare");
    await rows("update public.blog_posts set published_at = '2027-01-10', updated_at = '2027-01-11' where id = $1", [a.id]);
    await db.exec("alter table public.blog_posts enable trigger blog_posts_prepare");
    const datas = async () => (await rows<{ p: string; u: string }>("select published_at::date::text as p, updated_at::date::text as u from public.blog_posts where id = $1", [a.id]))[0]!;
    for (const [k, on] of [["buscadores", true], ["publicado", false], ["publicado", true]] as const) await ligar(dono, a.id, k, on);
    await salvar(dono, a.id, a.campos);
    expect(await datas()).toEqual({ p: "2027-01-10", u: "2027-01-11" });
    await salvar(dono, a.id, { ...a.campos, reviewed_by: "Ana" });
    expect(await datas()).toMatchObject({ p: "2027-01-10" });
    expect((await datas()).u).not.toBe("2027-01-11");
  });

  it("apaga só rascunho que nunca foi ao ar, e depois os arquivos dele", async () => {
    const [a, b] = [await completo("descartado"), await completo("ja-foi-ao-ar")];
    const apagar = (id: string) => as(db, dono, () => rows("select public.platform_delete_blog_post($1)", [id]));
    await ligar(dono, b.id, "publicado", true);
    await ligar(dono, b.id, "publicado", false);
    await expect(apagar(b.id)).rejects.toThrow(/nunca foi publicado/);
    await apagar(a.id);
    for (const [bucket, n] of a.usados) expect(await apagarArquivo(dono, bucket, n)).toHaveLength(1);
  });
});

describe("auditoria", () => {
  it("grava quem mudou, qual chave e para quê, e nada quando nada mudou", async () => {
    const a = await completo("auditado");
    const log = () =>
      rows("select admin_id, action, meta ->> 'chave' as chave, meta -> 'ligada' as ligada from public.platform_audit where meta ->> 'artigo' = $1 and action = 'artigo_chave' order by id", [a.id]);
    const linha = (chave: string, ligada: boolean) => ({ admin_id: dono.id, action: "artigo_chave", chave, ligada });
    await ligar(dono, a.id, "publicado", false);
    expect(await log()).toEqual([]);
    await ligar(dono, a.id, "publicado", true);
    await ligar(dono, a.id, "ias", true);
    await ligar(dono, a.id, "ias", true);
    expect(await log()).toEqual([linha("publicado", true), linha("ias", true)]);
    await ligar(dono, a.id, "publicado", false);
    expect((await log()).slice(2)).toEqual(expect.arrayContaining([linha("publicado", false), linha("ias", false)]));
    expect(await log()).toHaveLength(4);
    await expect(ligar(suporte, a.id, "publicado", true)).rejects.toThrow();
    expect(await log()).toHaveLength(4);
    expect(await rows("select 1 from public.platform_audit where action = 'artigo_salvo' and meta ->> 'artigo' = $1", [a.id])).toHaveLength(2);
  });
});

describe("login de IA", () => {
  it("não lê artigo nem arquivo, nem do dono, nem publicado", async () => {
    const [fechado, aberto] = [await completo("ia-rascunho"), await completo("ia-publicado")];
    for (const k of ["publicado", "buscadores", "ias"]) await ligar(dono, aberto.id, k, true);
    for (const u of [dono, ana]) {
      await comoIA(u, async () => {
        for (const a of [fechado, aberto]) expect(await rows("select * from public.blog_post($1)", [a.slug])).toEqual([]);
        expect(await rows("select * from public.blog_posts_listed()")).toEqual([]);
        expect(await rows("select * from public.blog_ai_slugs()")).toEqual([]);
        await expect(rows("select * from public.blog_posts")).rejects.toThrow(/permission denied/);
        await expect(rows("select * from public.platform_blog_posts()")).rejects.toThrow(/superadmin/);
        await expect(rows("select public.platform_set_blog_key($1, 'publicado', true)", [fechado.id])).rejects.toThrow(/superadmin/);
      });
      for (const [b, n] of [...fechado.usados, ...aberto.usados]) {
        expect(await comoIA(u, () => rows("select 1 from storage.objects where name = $1", [n]), `/object/${b}/${n}`, "GET")).toEqual([]);
      }
    }
  });

  it("a API recusa as funções do blog antes de rodar", async () => {
    for (const f of ["blog_post", "blog_posts_listed", "blog_ai_slugs", "platform_blog_posts", "platform_blog_post", "platform_save_blog_post", "platform_set_blog_key", "platform_delete_blog_post"]) {
      await expect(comoIA(dono, () => rows("select public.check_api_request()"), `/rpc/${f}`, "POST"), f).rejects.toThrow(/O conector não faz isso/);
    }
  });
});
