/**
 * O que abre sem aceitar os termos: a conta (de onde se chega ao plano), a assinatura e o suporte. Quem não aceita uma
 * versão nova precisa conseguir cancelar, pedir os arquivos e falar com a gente.
 */
export const openWithoutTerms = (pathname: string) => /^\/painel\/(conta|suporte|[^/]+\/assinar)(\/|$)/.test(pathname);
