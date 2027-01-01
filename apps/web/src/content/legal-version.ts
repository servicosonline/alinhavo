/**
 * A versão dos Termos de Uso e da Política de Privacidade no ar (o dia em que passam a valer, AAAA-MM-DD).
 * `null` = nada publicado: /termos e /privacidade dão 404, nenhum link aparece e o painel não pede o aceite.
 * Mude à mão junto com legal-text.ts, só com texto revisado: o repositório é público. Versão nova pede o
 * aceite de novo a todo mundo.
 */
export const LEGAL_VERSION: string | null = "2027-01-02";

/** O que mudou na versão no ar, dito a quem já tinha aceitado a anterior. */
export const LEGAL_CHANGE = "O que mudou: entraram as regras do plano anual pago no Pix, que vale 12 meses e não renova sozinho. Quem paga no cartão continua com as mesmas regras.";
