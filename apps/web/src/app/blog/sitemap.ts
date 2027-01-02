import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { articlePath } from "@/lib/blog/paths";
import { readListed } from "@/lib/blog/read";
import { siteUrl } from "@/lib/site-url";

/** /blog/sitemap.xml: só os artigos com a chave de buscadores. Sem nenhum (ou sem o banco), fica vazio. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const posts = await readListed();
  if (!posts?.length) return [];
  return [{ url: `${siteUrl}/blog` }, ...posts.map((p) => ({ url: `${siteUrl}${articlePath(p.slug)}`, lastModified: p.updated_at }))];
}
