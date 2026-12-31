/**
 * Ajustes da prova no molde (Fase 21.2): o que a lista do editor mostra e o que acompanha a versão salva.
 * Regras puras. Quem lê o banco é `fitting-adjustments-read.ts`.
 */
import { fittingItemText } from "./fitting-requests";
import { isUuid } from "./ids";
import type { AdjustmentRequest } from "./prova/adjustment-request";
import type { FittingItemRow, FittingRequestRow } from "./supabase/database.types";

/** O limite de `pattern_versions.message`, o mesmo corte de `savePatternVersion`. */
const NOTE_MAX = 500;
/** Mais que isto numa versão não sai da tela: cada envio tem até 30. */
const RESOLVED_MAX = 200;

/** Um ajuste em aberto como a tela o mostra. */
export type OpenAdjustment = Pick<FittingItemRow, "id" | "region" | "side" | "label" | "action" | "mm" | "measure" | "note"> & {
  /** Foto da prova (endereço assinado, que vence) e o ponto marcado, de 0 a 1. */
  photo: { url: string; x: number | null; y: number | null } | null;
  requestedBy: string;
  requestedAt: string;
  origin: FittingRequestRow["origin"];
  /** Número da prova no corpo (vazio na Prova 3D). */
  round: number | null;
  size: string | null;
  patternId: string | null;
  patternVersion: number | null;
  pilotWashed: boolean | null;
  /** O recado do envio inteiro (Prova 3D). */
  requestNote: string | null;
  /** O envio, com o que é preciso para refazê-lo no molde; null na prova no corpo ou se não der para ler. */
  request: AdjustmentRequest | null;
};

/** Lista lida do banco; `failed` = a leitura falhou, o que nunca vira "nenhum ajuste". */
export type OpenAdjustments = { items: OpenAdjustment[]; failed: boolean };

/**
 * O aviso de que o pedido pode ter envelhecido. Cada bloco do molde numera as suas versões: o número do
 * outro bloco não se compara com o deste.
 */
export function adjustmentVersionText(
  item: Pick<OpenAdjustment, "patternId" | "patternVersion">,
  patternId: string,
  currentVersion: number,
): { text: string; stale: boolean } | null {
  if (item.patternVersion === null) return null;
  if (item.patternId !== patternId) {
    // Molde apagado (sem id) ou o outro bloco.
    return item.patternId ? { text: `Pedido no outro bloco do molde, na versão ${item.patternVersion}.`, stale: false } : null;
  }
  if (item.patternVersion >= currentVersion) return null;
  return { text: `Pedido na versão ${item.patternVersion}; o molde está na ${currentVersion}. Confira se ainda vale.`, stale: true };
}

/** A nota da versão a partir dos ajustes marcados; o que não cabe vira "e mais N", sem cortar um item no meio. */
export function adjustmentNote(items: readonly Parameters<typeof fittingItemText>[0][], max = NOTE_MAX): string {
  if (items.length === 0 || max <= 0) return "";
  const head = "Ajustes da prova: ";
  const texts = items.map(fittingItemText);
  for (let shown = texts.length; shown > 0; shown--) {
    const rest = texts.length - shown;
    const note = head + texts.slice(0, shown).join("; ") + (rest ? `; e mais ${rest}` : "");
    if (note.length <= max) return note;
  }
  const short = `${head}${texts.length}`;
  return short.length <= max ? short : "";
}

/** A nota automática da Prova 3D somada aos ajustes marcados, dentro do limite. */
export function noteWithAdjustments(message: string, items: Parameters<typeof adjustmentNote>[0]): string {
  const note = adjustmentNote(items, NOTE_MAX - (message ? message.length + 3 : 0));
  return [message, note].filter(Boolean).join(" · ").slice(0, NOTE_MAX);
}

/** Os ids marcados que vieram da tela: uuids sem repetir, ou null se algo não for. */
export function readResolvedIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > RESOLVED_MAX || !value.every((v) => typeof v === "string" && isUuid(v))) return null;
  return [...new Set((value as string[]).map((v) => v.toLowerCase()))];
}

/**
 * Quantos ajustes em aberto cada molde mostra: os do produto ligado a ele e, com o molde em dois blocos, os do
 * produto ligado ao outro (como `save_pattern_version` aceita).
 */
export function openCountByPattern(
  openItems: readonly { product_id: string }[],
  products: readonly { id: string; pattern_id: string | null }[],
  patterns: readonly { id: string; block_of: string | null }[],
): Map<string, number> {
  const byProduct = new Map<string, number>();
  for (const i of openItems) byProduct.set(i.product_id, (byProduct.get(i.product_id) ?? 0) + 1);
  const byPattern = new Map<string, number>();
  for (const p of products) {
    const n = byProduct.get(p.id);
    if (p.pattern_id && n) byPattern.set(p.pattern_id, (byPattern.get(p.pattern_id) ?? 0) + n);
  }
  const counts = new Map(byPattern);
  for (const { id, block_of } of patterns) {
    if (!block_of) continue;
    const total = (byPattern.get(id) ?? 0) + (byPattern.get(block_of) ?? 0);
    if (total) {
      counts.set(id, total);
      counts.set(block_of, total);
    }
  }
  return counts;
}

/** O que vai a mais para o `save_pattern_version`: sem nada marcado, a chamada é a de sempre. */
export const resolvedArgs = (resolved: string[]) => (resolved.length > 0 ? { p_resolved_items: resolved } : {});

/**
 * O banco recusou porque um ajuste marcado já tinha sido respondido (ou não é deste molde): nada foi salvo,
 * a mensagem dele vai para a tela e a lista é lida de novo. null = o erro é outro.
 */
export function itemsChangedError(resolved: readonly string[], error: { code?: string; message?: string } | null | undefined): string | null {
  return resolved.length > 0 && error?.code === "22023" && error.message ? error.message : null;
}
