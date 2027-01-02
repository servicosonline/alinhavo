/**
 * A versão dos Termos de Uso e da Política de Privacidade no ar (o dia em que passam a valer, AAAA-MM-DD).
 * `null` = nada publicado: /termos e /privacidade dão 404, nenhum link aparece e o painel não pede o aceite.
 * Mude à mão junto com legal-text.ts, só com texto revisado: o repositório é público. Versão nova pede o
 * aceite de novo a todo mundo.
 */
export const LEGAL_VERSION: string | null = "2027-01-04";

/** O que mudou na versão no ar, dito a quem já tinha aceitado a anterior. */
export const LEGAL_CHANGE = 'O que mudou: a Política de Privacidade agora diz que a IA que você autorizar pelo conector também pode consultar preços e custos dos produtos, se você tem o acesso "Ver valores".';
