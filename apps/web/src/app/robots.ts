import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { readAiSlugs } from "@/lib/blog/read";
import { robotsRules } from "@/lib/blog/robots";
import { SEARCH_ENGINES_ALLOWED } from "@/lib/search-engines";
import { siteUrl } from "@/lib/site-url";

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Feito a cada pedido: ligar ou desligar a chave de um artigo vale na hora, e o build não congela a resposta.
  await connection();
  return {
    // Sem o banco, o blog fica fechado para as IAs. A resposta continua 200: um erro aqui é lido como "tudo liberado".
    rules: robotsRules((await readAiSlugs()) ?? []),
    // O do blog só lista os artigos liberados, e é anunciado mesmo com o resto do site fora dos buscadores.
    sitemap: [...(SEARCH_ENGINES_ALLOWED ? [`${siteUrl}/sitemap.xml`] : []), `${siteUrl}/blog/sitemap.xml`],
  };
}
