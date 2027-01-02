/**
 * O que o robots.txt diz. Cada robô de IA tem o seu grupo, fechando o blog e abrindo só os artigos com a chave de
 * IAs. É um pedido, não uma tranca. Quem tem grupo próprio deixa de seguir o `*`: por isso os bloqueios se repetem.
 *
 * Lista conferida em 02/01/2027 nas páginas de cada empresa; conferir de novo a cada seis meses. Ficam de fora, de
 * propósito, os de busca comum (Googlebot, Applebot), o da prévia de link (facebookexternalhit) e os de anúncio.
 */
import type { MetadataRoute } from "next";
import { articlePath, isSlug } from "./paths";

export const AI_ROBOTS = [
  // OpenAI · developers.openai.com/api/docs/bots
  "OAI-SearchBot",
  "GPTBot",
  "ChatGPT-User",
  // Anthropic · support.claude.com/en/articles/8896518
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  // Perplexity · docs.perplexity.ai/docs/resources/perplexity-crawlers
  "PerplexityBot",
  "Perplexity-User",
  // Google (Gemini, fora da busca) · developers.google.com/crawling
  "Google-Extended",
  // Apple (só o treino) · support.apple.com/en-us/119829
  "Applebot-Extended",
  // Common Crawl, base de treino de várias IAs · commoncrawl.org/ccbot
  "CCBot",
  // Meta · developers.facebook.com/documentation/sharing/webmasters/web-crawlers
  "meta-webindexer",
  "meta-externalagent",
  "meta-externalfetcher",
  // Mistral · docs.mistral.ai/robots
  "MistralAI-User",
  "MistralAI-Index",
  "MistralAI-Training",
] as const;

const CLOSED = ["/painel", "/api/"];

type Rule = Extract<MetadataRoute.Robots["rules"], unknown[]>[number];

export function robotsRules(aiSlugs: readonly string[]): Rule[] {
  // `$` fecha o endereço: sem ele, liberar "custo" liberaria também "custo-2". As outras duas linhas são o mesmo
  // artigo com parâmetros no endereço e as imagens e o arquivo dele.
  const allow = aiSlugs.filter(isSlug).flatMap((slug) => [`${articlePath(slug)}$`, `${articlePath(slug)}?`, `${articlePath(slug)}/`]);
  return [
    // Os links com token (/aprovar, /acompanhar, /faccao, /convite) ficam fora daqui de propósito:
    // bloqueados, o Google não leria o noindex deles.
    { userAgent: "*", allow: "/", disallow: CLOSED },
    // Sem "Allow: /" nestes grupos: um leitor que fica com a primeira regra que casa abriria o blog inteiro.
    ...AI_ROBOTS.map((userAgent) => ({ userAgent, ...(allow.length ? { allow } : {}), disallow: ["/blog", ...CLOSED] })),
  ];
}
