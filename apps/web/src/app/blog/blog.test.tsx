/**
 * Blog (Fase 22.2): para cada combinação das três chaves, o que a página, o cabeçalho, o sitemap e o robots.txt
 * dizem. Pelo código do app e pelo banco de verdade (PGlite com as migrações), como visitante.
 */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { resolveRouteData } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { NextRequest } from "next/server";
import { Suspense } from "react";
import { prerender } from "react-dom/static";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, createDb, createUser, type User } from "../../../../../supabase/tests-pglite/db";
import { restClient, type RestCall } from "../../../test/pglite-rest";

vi.setConfig({ testTimeout: 30_000 });

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/blog/client", () => ({ blogClient: () => session.client }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  usePathname: () => "/blog",
}));

const { default: ListPage, generateMetadata: listMetadata } = await import("./page");
const { default: ArticlePage, generateMetadata } = await import("./[slug]/page");
const { GET: getFile } = await import("./[slug]/arquivo/route");
const { GET: getImage } = await import("./[slug]/imagem/[nome]/route");
const { default: sitemap } = await import("./sitemap");
const { default: robots } = await import("../robots");
const { blogProxy } = await import("@/lib/blog/proxy");

const SITE = "http://localhost:3000";
const SLUG = "custo";
/** Começa igual ao outro e não é liberado: não pode abrir de carona. */
const VIZINHO = "custo-2";

let db: PGlite;
let dono: User;
let id: string;
let capa: string;
let imagem: string;
let solta: string;
let planilha: string;
let downloads: string[] = [];
let storageFails = false;

const asOwner = (sql: string, params: unknown[] = []) => as(db, dono, () => db.query<Record<string, string>>(sql, params));
const setKey = (post: string, key: "publicado" | "buscadores" | "ias", on: boolean) => asOwner("select public.platform_set_blog_key($1, $2, $3)", [post, key, on]);

/** O cliente do visitante, com um Storage de mentira que anota o que foi pedido. */
function visitor(fail: ReadonlySet<string> = new Set(), calls: RestCall[] = []) {
  const client = restClient(db, null, calls, fail);
  const storage = {
    from: (bucket: string) => ({
      download: async (path: string) => {
        downloads.push(`${bucket}/${path}`);
        return storageFails ? { data: null, error: { message: "recusado" } } : { data: new Blob(["conteúdo"]), error: null };
      },
    }),
  };
  return Object.defineProperty(client, "storage", { value: storage });
}

const params = <T,>(value: T) => ({ params: Promise.resolve(value) });
const html = async (node: React.ReactNode) => new Response((await prerender(<Suspense>{node}</Suspense>)).prelude).text();
const articleHtml = (slug = SLUG) => html(<ArticlePage {...params({ slug })} />);
const proxy = (path: string) => blogProxy(new NextRequest(`${SITE}${path}`));
const robotsTxt = async () => resolveRouteData(await robots(), "robots");
const sitemapUrls = async () => (await sitemap()).map((e) => e.url);

/** Como um robô lê: o grupo do nome dele (senão o `*`), e vale a regra mais longa; no empate, liberar. */
function allowed(txt: string, agent: string, path: string): boolean {
  const groups = txt.split(/\n\n+/).map((block) => block.split("\n"));
  const named = (a: string) => groups.find((g) => g.some((l) => l === `User-Agent: ${a}`));
  const group = named(agent) ?? named("*")!;
  let best = { length: -1, allow: true };
  for (const line of group) {
    const rule = /^(Allow|Disallow): (.+)$/.exec(line);
    if (!rule) continue;
    const pattern = rule[2]!;
    const source = pattern.replace(/\$$/, "").replace(/[.*+?^{}()|[\]\\$]/g, "\\$&");
    if (!new RegExp(`^${source}${pattern.endsWith("$") ? "$" : ""}`).test(path)) continue;
    const allow = rule[1] === "Allow";
    if (pattern.length > best.length || (pattern.length === best.length && allow)) best = { length: pattern.length, allow };
  }
  return best.allow;
}

const AI = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-User", "PerplexityBot", "Google-Extended", "CCBot"];

beforeAll(async () => {
  db = await createDb();
  dono = await createUser(db, "dono@blog.com");
  await db.query("insert into public.platform_admins (user_id, role) values ($1, 'dono')", [dono.id]);
  const save = (post: string | null, slug: string, extra: unknown[] = []) =>
    asOwner("select public.platform_save_blog_post($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as id", [
      post,
      slug,
      "Como precificar roupas",
      "O resumo do artigo",
      extra[0] ?? "Texto",
      "Paulo",
      null,
      ...(extra.length ? extra.slice(1) : [null, null, null, null]),
    ]).then((r) => r.rows[0]!.id!);
  id = await save(null, SLUG);
  await save(null, VIZINHO);
  const path = (ext: string) => `${id}/${randomUUID()}.${ext}`;
  [capa, imagem, solta, planilha] = [path("webp"), path("png"), path("jpg"), path("xlsx")];
  for (const [bucket, name] of [["blog-imagens", capa], ["blog-imagens", imagem], ["blog-imagens", solta], ["blog-arquivos", planilha]])
    await asOwner("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]);
  const body = [
    "## Custo",
    "Um **texto** com [link](https://exemplo.com.br) e [golpe](javascript:alert(1)).",
    `![A planilha](${imagem})`,
    "![de fora](https://exemplo.com.br/x.png)",
  ].join("\n\n");
  await save(id, SLUG, [body, capa, "Imagem ilustrativa criada com IA", planilha, "Quanto custa.xlsx"]);
}, 60_000);

beforeEach(async () => {
  session.client = visitor();
  downloads = [];
  storageFails = false;
  await setKey(id, "publicado", false);
});

describe("combinações impossíveis", () => {
  it.each(["buscadores", "ias"] as const)("rascunho não liga a chave de %s", async (key) => {
    await expect(setKey(id, key, true)).rejects.toThrow(/Publique o artigo/);
  });
  it("rascunho não liga as duas nem direto na tabela", async () => {
    await expect(db.query("update public.blog_posts set search_allowed = true, ai_allowed = true where id = $1", [id])).rejects.toThrow(/blog_posts_keys/);
  });
});

describe("rascunho", () => {
  it("dá 404 fora dos buscadores, e nada dele sai por lugar nenhum", async () => {
    const response = await proxy(`/blog/${SLUG}`);
    expect(response.status).toBe(404);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    // O `notFound()` sobe de dentro do Suspense: o React anota o erro no HTML e não desenha o artigo.
    const page = await articleHtml();
    expect(page).toContain("Error: 404");
    expect(page).not.toContain("Como precificar");
    expect(await generateMetadata(params({ slug: SLUG }))).toEqual({ title: "Artigo", robots: { index: false, follow: false } });
    expect(await sitemapUrls()).toEqual([]);
    expect(await robotsTxt()).not.toContain(SLUG);
    expect((await getFile(new Request(SITE), params({ slug: SLUG }))).status).toBe(404);
    expect((await getImage(new Request(SITE), params({ slug: SLUG, nome: capa.split("/")[1]! }))).status).toBe(404);
    expect(downloads).toEqual([]);
  });

  it("endereço que não existe ou torto responde igual", async () => {
    for (const path of ["/blog/nao-existe", "/blog/Custo", "/blog/a--b", "/blog/x.txt"]) expect((await proxy(path)).status, path).toBe(404);
  });
});

describe.each([
  { search: false, ai: false },
  { search: true, ai: false },
  { search: false, ai: true },
  { search: true, ai: true },
])("publicado, buscadores $search, IAs $ai", ({ search, ai }) => {
  beforeEach(async () => {
    await setKey(id, "publicado", true);
    if (search) await setKey(id, "buscadores", true);
    if (ai) await setKey(id, "ias", true);
  });

  it("a página abre pelo endereço, e a página e o cabeçalho dizem o mesmo aos buscadores", async () => {
    const response = await proxy(`/blog/${SLUG}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toBe(search ? null : "noindex, nofollow");
    expect((await generateMetadata(params({ slug: SLUG }))).robots).toEqual({ index: search, follow: search });
    expect(await articleHtml()).toContain("Como precificar roupas");
  });

  it("a lista e o sitemap só o mostram com buscadores", async () => {
    const listed = await html(<ListPage />);
    expect(listed.includes(`href="/blog/${SLUG}"`)).toBe(search);
    expect(listed.includes("Os primeiros artigos estão a caminho")).toBe(!search);
    expect((await listMetadata()).robots).toEqual({ index: search, follow: search });
    expect((await proxy("/blog")).headers.get("x-robots-tag")).toBe(search ? null : "noindex, nofollow");
    expect(await sitemapUrls()).toEqual(search ? [`${SITE}/blog`, `${SITE}/blog/${SLUG}`] : []);
  });

  it("o robots.txt só o abre às IAs com a chave delas", async () => {
    const txt = await robotsTxt();
    for (const bot of AI) {
      for (const path of [`/blog/${SLUG}`, `/blog/${SLUG}?utm_source=x`, `/blog/${SLUG}/arquivo`, `/blog/${SLUG}/imagem/a.png`])
        expect(allowed(txt, bot, path), `${bot} ${path}`).toBe(ai);
      for (const path of ["/blog", `/blog/${VIZINHO}`, `/blog/${SLUG}x`, "/blog/sitemap.xml", "/painel", "/api/v1/products"])
        expect(allowed(txt, bot, path), `${bot} ${path}`).toBe(false);
      expect(allowed(txt, bot, "/estilistas")).toBe(true);
    }
    // O buscador comum lê o blog sempre (para ver o noindex), e o painel nunca.
    expect(allowed(txt, "Googlebot", `/blog/${SLUG}`)).toBe(true);
    expect(allowed(txt, "Googlebot", "/painel")).toBe(false);
    expect(txt).toContain(`Sitemap: ${SITE}/blog/sitemap.xml`);
    expect(txt).not.toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });
});

describe("a página do artigo", () => {
  beforeEach(() => setKey(id, "publicado", true));

  it("mostra o texto sem HTML nem link que executa, a capa com legenda, o arquivo e o convite", async () => {
    const page = await articleHtml();
    expect(page).toContain('href="https://exemplo.com.br"');
    expect(page).not.toMatch(/href="javascript:/i);
    expect(page).toContain("golpe");
    expect(page).toContain(`src="/blog/${SLUG}/imagem/${imagem.split("/")[1]}"`);
    expect(page).not.toContain('src="https://exemplo.com.br/x.png"');
    expect(page).toContain("Imagem ilustrativa criada com IA</figcaption>");
    expect(page).toContain(`href="/blog/${SLUG}/arquivo"`);
    expect(page).toContain("Testar grátis");
    expect(page).not.toContain("Revisado por");
  });

  it("os dados estruturados repetem a página e não deixam fechar o script", async () => {
    const json = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(await articleHtml())![1]!;
    expect(JSON.parse(json)).toMatchObject({
      "@type": "Article",
      headline: "Como precificar roupas",
      author: { name: "Paulo" },
      image: `${SITE}/blog/${SLUG}/imagem/${capa.split("/")[1]}`,
    });
    const { articleJsonLd } = await import("@/lib/blog/article-data");
    const post = { slug: SLUG, title: "</script><b>", summary: "", author: "", cover_path: null, published_at: "2027-01-02T00:00:00Z", updated_at: "2027-01-02T00:00:00Z" };
    expect(articleJsonLd(SITE, post as never)).not.toContain("<");
  });

  it("o arquivo baixa com o nome dado, sem cache e fora dos buscadores", async () => {
    const response = await getFile(new Request(SITE), params({ slug: SLUG }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="Quanto custa.xlsx"');
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("conteúdo");
    expect(downloads).toEqual([`blog-arquivos/${planilha}`]);
  });

  it("a rota de imagem só entrega a capa e as do texto", async () => {
    for (const path of [capa, imagem]) expect((await getImage(new Request(SITE), params({ slug: SLUG, nome: path.split("/")[1]! }))).status).toBe(200);
    for (const nome of [solta.split("/")[1]!, planilha.split("/")[1]!, "..%2F..%2Fx.png"])
      expect((await getImage(new Request(SITE), params({ slug: SLUG, nome }))).status, nome).toBe(404);
    expect(downloads).toEqual([`blog-imagens/${capa}`, `blog-imagens/${imagem}`]);
  });

  it("se o Storage recusar, é falha passageira, não arquivo inexistente", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    storageFails = true;
    const response = await getFile(new Request(SITE), params({ slug: SLUG }));
    expect(response.status).toBe(503);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    log.mockRestore();
  });
});

describe.each([
  ["o banco fora do ar", () => visitor(new Set(["blog_post", "blog_posts_listed", "blog_ai_slugs"]))],
  ["o Supabase sem configurar", () => null],
])("com %s, tudo erra para o lado fechado", (_name, client) => {
  beforeEach(async () => {
    await setKey(id, "publicado", true);
    await setKey(id, "buscadores", true);
    await setKey(id, "ias", true);
    session.client = client();
  });

  it("503 sem indexar, página sem o texto, sitemap vazio e blog fechado às IAs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const path of ["/blog", `/blog/${SLUG}`]) {
      const response = await proxy(path);
      expect(response.status, path).toBe(503);
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
    expect(await articleHtml()).toContain("O artigo não abriu agora");
    expect((await generateMetadata(params({ slug: SLUG }))).robots).toEqual({ index: false, follow: false });
    expect(await html(<ListPage />)).toContain("O blog não abriu agora");
    expect((await listMetadata()).robots).toEqual({ index: false, follow: false });
    expect(await sitemapUrls()).toEqual([]);
    const txt = await robotsTxt();
    for (const bot of AI) expect(allowed(txt, bot, `/blog/${SLUG}`), bot).toBe(false);
    expect((await getFile(new Request(SITE), params({ slug: SLUG }))).status).toBe(503);
    log.mockRestore();
  });
});

describe("o resto do site", () => {
  it("continua fora dos buscadores; só a lista e a página do artigo saem da regra geral", async () => {
    const { default: config } = await import("../../../next.config");
    const rules = (await config.headers!()).filter((r) => r.headers.some((h) => h.key === "X-Robots-Tag"));
    const covered = (path: string) => rules.some((r) => getPathMatch(r.source)(path) !== false);
    for (const path of ["/", "/estilistas", "/painel/x", "/blogx", "/blog/custo/arquivo", "/blog/custo/imagem/a.png", "/blog/sitemap.xml", "/blog/x.txt", "/experimentar/blog"])
      expect(covered(path), path).toBe(true);
    for (const path of ["/blog", "/blog/custo", "/blog/custo-2"]) expect(covered(path), path).toBe(false);
  });
});
