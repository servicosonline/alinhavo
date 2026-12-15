import type { PatternDocument } from "@alinhavo/geometry";

/**
 * Ajuste em prova antes de salvar (Prova do painel, Fase 10.2): o molde salvo
 * de antes do primeiro ajuste e a descrição de cada ajuste visto na tela.
 * Salvar grava uma versão só com as descrições juntas; desfazer volta ao de antes.
 */
export type PendingAdjustment = { before: PatternDocument; messages: string[] };

/** Mais um ajuste visto na tela: o "antes" continua o do primeiro. */
export function addPreview(pending: PendingAdjustment | null, current: PatternDocument, message: string): PendingAdjustment {
  return { before: pending?.before ?? current, messages: [...(pending?.messages ?? []), message] };
}

/** "Prova: +2 cm em …; −1 cm em …" (a descrição da versão salva). */
export function pendingMessage(pending: PendingAdjustment): string {
  return `Prova: ${pending.messages.map((m) => m.replace(/^Prova: /, "")).join("; ")}`;
}
