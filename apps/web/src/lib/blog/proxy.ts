/**
 * O status e o `X-Robots-Tag` de `/blog` e de cada artigo. Ficam no proxy porque, com `cacheComponents`, a página já
 * começou a responder (200) quando descobre que o artigo não existe, e não define cabeçalho. Só a lista e a página do
 * artigo: arquivos e imagens definem os seus nas próprias rotas (e o next.config.ts os deixa fora dos buscadores).
 *
 * Começa sempre fechado: o cabeçalho só sai quando o banco diz que a chave de buscadores está ligada.
 */
import { NextResponse, type NextRequest } from "next/server";
import { blogClient } from "./client";
import { isSlug } from "./paths";

export const NOINDEX = "noindex, nofollow";

export const isBlogPath = (pathname: string) => pathname === "/blog" || pathname.startsWith("/blog/");

const closed = (response: NextResponse) => {
  response.headers.set("X-Robots-Tag", NOINDEX);
  return response;
};

/** Endereço que não existe: a página de "não encontrado" do site, com status 404 de verdade. */
const notFound = (request: NextRequest) => closed(NextResponse.rewrite(new URL("/blog-nao-encontrado", request.url), { status: 404 }));

/** Sem o banco não dá para saber se o artigo existe: 503 manda o buscador voltar depois, em vez de tirar a página. */
const unavailable = () =>
  new NextResponse(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Blog fora do ar</title></head>' +
      '<body style="font-family:system-ui,sans-serif;background:#f5efe3;color:#1d1b18;padding:2rem"><h1>O blog não abriu agora.</h1><p>Espere um minuto e atualize a página.</p></body></html>',
    { status: 503, headers: { "content-type": "text/html; charset=utf-8", "X-Robots-Tag": NOINDEX, "Cache-Control": "no-store", "Retry-After": "60" } },
  );

export async function blogProxy(request: NextRequest): Promise<NextResponse> {
  const segments = request.nextUrl.pathname.split("/").slice(2);
  // /blog/<artigo>/arquivo, /blog/<artigo>/imagem/… e o sitemap seguem direto.
  if (segments.length > 1 || segments[0] === "sitemap.xml") return NextResponse.next({ request });
  const slug = segments[0] ?? "";
  if (slug && !isSlug(slug)) return notFound(request);

  try {
    const client = blogClient();
    if (!client) return unavailable();
    const signal = AbortSignal.timeout(4000);
    const answer = slug
      ? await client.rpc("blog_post", { p_slug: slug }).select("search_allowed").abortSignal(signal)
      : await client.rpc("blog_posts_listed").select("slug").limit(1).abortSignal(signal);
    if (answer.error) {
      console.error(`[blog] proxy: ${answer.error.message}`);
      return unavailable();
    }
    const first = (answer.data as { search_allowed?: boolean }[] | null)?.[0];
    if (slug && !first) return notFound(request);
    // Na lista, só entra no buscador quando há ao menos um artigo liberado.
    const open = slug ? first?.search_allowed === true : Boolean(first);
    const response = NextResponse.next({ request });
    return open ? response : closed(response);
  } catch (e) {
    console.error(`[blog] proxy: ${e instanceof Error ? e.message : String(e)}`);
    return unavailable();
  }
}
