/** Datas e dados estruturados do artigo: só o que a página mostra. Puro. */
import { BRAND } from "../brand";
import { articlePath, imageRoute } from "./paths";
import type { Article } from "./read";

const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
export const articleDay = (instant: string) => DAY.format(new Date(instant));

/** Só quando o texto mudou em outro dia que não o da publicação. */
export const updatedDay = (post: Pick<Article, "published_at" | "updated_at">) =>
  articleDay(post.updated_at) === articleDay(post.published_at!) ? null : articleDay(post.updated_at);

export const coverUrl = (siteUrl: string, post: Pick<Article, "slug" | "cover_path">) =>
  post.cover_path ? `${siteUrl}${imageRoute(post.slug, post.cover_path)}` : undefined;

/** JSON-LD `Article`, já como o texto que vai dentro do `<script>`: sem `<`, que fecharia a marca. */
export function articleJsonLd(siteUrl: string, post: Article): string {
  const url = `${siteUrl}${articlePath(post.slug)}`;
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.summary,
    inLanguage: "pt-BR",
    mainEntityOfPage: url,
    url,
    datePublished: post.published_at,
    dateModified: post.updated_at,
    author: { "@type": "Person", name: post.author },
    publisher: { "@type": "Organization", name: BRAND, url: siteUrl },
    ...(post.cover_path ? { image: coverUrl(siteUrl, post) } : {}),
  }).replace(/</g, "\\u003c");
}
