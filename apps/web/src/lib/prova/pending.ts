import type { PatternDocument } from "@alinhavo/geometry";
import type { FittingAdjustment } from "../supabase/database.types";

/**
 * Ajuste em prova antes de salvar (Prova do painel, Fase 10.2): o molde salvo
 * de antes do primeiro ajuste e, de cada ajuste visto na tela, a descrição e
 * como refazê-lo (Fase 21.5), na ordem. Salvar grava uma versão só com as
 * descrições juntas; pedir à modelista manda os ajustes; desfazer volta ao de antes.
 */
export type PendingAdjustment = { before: PatternDocument; messages: string[]; adjustments: FittingAdjustment[] };

/** Mais um ajuste visto na tela: o "antes" continua o do primeiro. */
export function addPreview(pending: PendingAdjustment | null, current: PatternDocument, message: string, adjustment: FittingAdjustment): PendingAdjustment {
  return {
    before: pending?.before ?? current,
    messages: [...(pending?.messages ?? []), message],
    adjustments: [...(pending?.adjustments ?? []), adjustment],
  };
}

/** "Prova: +2 cm em …; −1 cm em …" (a descrição da versão salva). */
export function pendingMessage(pending: PendingAdjustment): string {
  return `Prova: ${pending.messages.map((m) => m.replace(/^Prova: /, "")).join("; ")}`;
}
