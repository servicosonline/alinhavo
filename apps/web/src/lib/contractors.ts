import { summarizeSubcontractLot } from "@alinhavo/export/subcontract-pdf";
import { daysLate } from "./collection";
import type { SubcontractLotStatus } from "./supabase/database.types";

/**
 * Facções (Fase 11.7): o que está com cada uma, o que atrasou e quanto a confecção deve.
 *
 * As contagens daqui são as **conferidas** pela confecção (o retorno lançado no romaneio). Quando a
 * facção informar pelo link (11.9), o número dela entra ao lado ("declarado"), nunca dentro desta conta.
 */

export type ContractorLot = {
  id: string;
  contractorId: string | null;
  status: SubcontractLotStatus;
  rateCents: number;
  /** % da 2ª escolha combinada na remessa (a foto do cadastro na hora do envio). */
  secondQualityPct: number;
  sentQuantities: Record<string, number>;
  returnedFirstQty: number;
  returnedSecondQty: number;
  lostQty: number;
  dueOn: string | null;
};

export type ContractorPayment = { contractorId: string; amountCents: number };

export type LotState = {
  /** Peças ainda com a facção (enviadas − 1ª − 2ª − extravio); 0 numa remessa cancelada. */
  pendingQty: number;
  /** Ainda tem peça com a facção e o prazo passou. */
  late: boolean;
  /** Dias de atraso (0 sem atraso). */
  daysLate: number;
  /** A pagar pelo que voltou conferido: 1ª × valor + 2ª × valor × % da remessa. Cancelada não paga. */
  earnedCents: number;
};

export function lotState(lot: ContractorLot, today: string): LotState {
  if (lot.status === "cancelado") return { pendingQty: 0, late: false, daysLate: 0, earnedCents: 0 };
  const s = summarizeSubcontractLot(lot);
  // Concluída fecha a remessa mesmo com diferença na conta (a diferença aparece no romaneio).
  const pendingQty = lot.status === "concluido" ? 0 : s.pendingQty;
  const late = pendingQty > 0 && lot.dueOn !== null && lot.dueOn < today;
  return { pendingQty, late, daysLate: late && lot.dueOn ? daysLate(lot.dueOn, null, today) : 0, earnedCents: s.netPayableCents };
}

export type ContractorSummary = {
  /** Peças com a facção agora. */
  piecesHeld: number;
  /** Remessas em aberto (com peça na facção). */
  openLots: number;
  /** Remessas atrasadas. */
  lateLots: number;
  earnedCents: number;
  paidCents: number;
  /** earned − paid; negativo = a confecção pagou adiantado. */
  balanceCents: number;
};

/** Resumo por facção (as remessas e os pagamentos de todas as facções; cada um conta só na sua). */
export function contractorSummaries(
  contractorIds: readonly string[],
  lots: readonly ContractorLot[],
  payments: readonly ContractorPayment[],
  today: string,
): Map<string, ContractorSummary> {
  const out = new Map<string, ContractorSummary>(
    contractorIds.map((id) => [id, { piecesHeld: 0, openLots: 0, lateLots: 0, earnedCents: 0, paidCents: 0, balanceCents: 0 }]),
  );
  for (const lot of lots) {
    const s = lot.contractorId ? out.get(lot.contractorId) : undefined;
    if (!s) continue;
    const st = lotState(lot, today);
    s.piecesHeld += st.pendingQty;
    if (st.pendingQty > 0) s.openLots++;
    if (st.late) s.lateLots++;
    s.earnedCents += st.earnedCents;
  }
  for (const p of payments) {
    const s = out.get(p.contractorId);
    if (s) s.paidCents += Math.max(0, Math.trunc(p.amountCents));
  }
  for (const s of out.values()) s.balanceCents = s.earnedCents - s.paidCents;
  return out;
}

export type ContractorTotals = Omit<ContractorSummary, "balanceCents"> & {
  /** Soma do que se deve a cada facção (o adiantado a uma não desconta a dívida com outra). */
  owedCents: number;
  /** Soma do que foi pago adiantado (facções com saldo negativo). */
  advancedCents: number;
};

/** Total das facções (o topo do painel). */
export function contractorTotals(summaries: Iterable<ContractorSummary>): ContractorTotals {
  const t: ContractorTotals = { piecesHeld: 0, openLots: 0, lateLots: 0, earnedCents: 0, paidCents: 0, owedCents: 0, advancedCents: 0 };
  for (const s of summaries) {
    t.piecesHeld += s.piecesHeld;
    t.openLots += s.openLots;
    t.lateLots += s.lateLots;
    t.earnedCents += s.earnedCents;
    t.paidCents += s.paidCents;
    if (s.balanceCents > 0) t.owedCents += s.balanceCents;
    else t.advancedCents -= s.balanceCents;
  }
  return t;
}

/** As colunas do romaneio que a conta lê (o mesmo `select` nas telas de facção). */
export const CONTRACTOR_LOT_COLUMNS =
  "id, contractor_id, status, rate_cents, second_quality_pct, sent_quantities, returned_first_qty, returned_second_qty, lost_qty, due_on";

/** Lê `sent_quantities` do banco (objeto de tamanho → peças) com tolerância. */
export function readSentQuantities(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Math.trunc(Number(v));
    if (Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
}

/** Linha do banco → remessa da conta. */
export function lotFromRow(r: {
  id: string;
  contractor_id: string | null;
  status: SubcontractLotStatus;
  rate_cents: number;
  second_quality_pct: number | string | null;
  sent_quantities: unknown;
  returned_first_qty: number;
  returned_second_qty: number;
  lost_qty: number;
  due_on: string | null;
}): ContractorLot {
  return {
    id: r.id,
    contractorId: r.contractor_id,
    status: r.status,
    rateCents: r.rate_cents,
    secondQualityPct: Number(r.second_quality_pct) || 0,
    sentQuantities: readSentQuantities(r.sent_quantities),
    returnedFirstQty: r.returned_first_qty,
    returnedSecondQty: r.returned_second_qty,
    lostQty: r.lost_qty,
    dueOn: r.due_on,
  };
}

/** % da 2ª escolha digitada (aceita vírgula), entre 0 e 100; undefined se inválida. */
export function parsePercent(raw: unknown): number | undefined {
  const t = String(raw ?? "").trim().replace("%", "").replace(",", ".");
  if (t === "") return 0;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
  return Math.round(n * 100) / 100;
}

/** "50%" ou "12,5%". */
export function formatPercent(n: number): string {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n)}%`;
}
