/**
 * Se o site pode aparecer nos buscadores. Desligado por decisão do Paulo (30/12/2026): ainda não quer
 * o app achado no Google. Para liberar, troque para `true` e publique.
 *
 * O blog é a exceção (decisão do Paulo, 30/12/2026): em `/blog` e `/blog/<artigo>` quem decide é o proxy.ts, pela
 * chave de cada artigo.
 *
 * Desligado, toda outra resposta leva `X-Robots-Tag: noindex` (next.config.ts) e o robots.txt não anuncia o
 * sitemap. O robots.txt continua deixando visitar: proibido de entrar, o buscador não leria o noindex.
 */
export const SEARCH_ENGINES_ALLOWED: boolean = false;
