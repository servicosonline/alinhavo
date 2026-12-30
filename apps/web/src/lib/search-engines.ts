/**
 * Se o site pode aparecer nos buscadores. Desligado por decisão do Paulo (30/12/2026): ainda não quer
 * o app achado no Google. Para liberar, troque para `true` e publique.
 *
 * Desligado, toda resposta leva `X-Robots-Tag: noindex` (next.config.ts) e o robots.txt não anuncia o
 * sitemap. O robots.txt continua deixando visitar: proibido de entrar, o buscador não leria o noindex.
 */
export const SEARCH_ENGINES_ALLOWED: boolean = false;
