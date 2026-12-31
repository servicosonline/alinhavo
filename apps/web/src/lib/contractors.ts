import { summarizeSubcontractLot, type ReturnBySize } from "@alinhavo/export/subcontract-pdf";
import { daysLate } from "./collection";
import { readReturnBySize, sizesText } from "./lot-return";
import { formatMoney } from "./money";
import { readReceivedCounts } from "./production";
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
  /** Valor por peça; null = a combinar (ou não lido, quando a tela só conta peças). */
  rateCents: number | null;
  /** % da 2ª escolha combinada na remessa (a foto do cadastro na hora do envio). */
  secondQualityPct: number;
  sentQuantities: Record<string, number>;
  returnedFirstQty: number;
  returnedSecondQty: number;
  lostQty: number;
  /** O que a facção confirmou ter recebido (Fase 13.8); null sem confirmação. */
  receivedQuantities?: Record<string, number> | null;
  /** Retorno conferido por tamanho; null nos romaneios só com os totais. */
  returnedBySize?: ReturnBySize | null;
  dueOn: string | null;
};

export type ContractorPayment = { contractorId: string; amountCents: number };

export type LotState = {
  /** Peças ainda com a facção (recebidas, ou enviadas sem confirmação, − 1ª − 2ª − extravio); 0 numa remessa cancelada. */
  pendingQty: number;
  /** As mesmas peças por tamanho; null quando o retorno só tem os totais. */
  pendingBySize: Record<string, number> | null;
  /** Peças que não chegaram à facção, e de quais tamanhos (null quando não dá para saber). */
  notArrivedQty: number;
  notArrivedBySize: Record<string, number> | null;
  /** Ainda tem peça com a facção e o prazo passou. */
  late: boolean;
  /** Dias de atraso (0 sem atraso). */
  daysLate: number;
  /** A pagar pelo que voltou conferido: 1ª × valor + 2ª × valor × % da remessa. Cancelada não paga; null = a combinar. */
  earnedCents: number | null;
};

export function lotState(lot: ContractorLot, today: string): LotState {
  if (lot.status === "cancelado") {
    return { pendingQty: 0, pendingBySize: {}, notArrivedQty: 0, notArrivedBySize: {}, late: false, daysLate: 0, earnedCents: 0 };
  }
  const s = summarizeSubcontractLot(lot);
  // Concluída fecha a remessa mesmo com diferença na conta (a diferença aparece no romaneio).
  const closed = lot.status === "concluido";
  const pendingQty = closed ? 0 : s.pendingQty;
  const late = pendingQty > 0 && lot.dueOn !== null && lot.dueOn < today;
  return {
    pendingQty,
    pendingBySize: closed ? {} : s.pendingBySize,
    notArrivedQty: s.notArrivedQty,
    notArrivedBySize: s.notArrivedBySize,
    late,
    daysLate: late && lot.dueOn ? daysLate(lot.dueOn, null, today) : 0,
    earnedCents: s.netPayableCents,
  };
}

/**
 * O que falta nas remessas de uma OP antes de marcá-la como pronta (Fase 13.8): peça ainda com a facção e peça
 * que não chegou a ela, por romaneio e tamanho. Vazio = nada a confirmar.
 */
export function missingPieces(lots: readonly (ContractorLot & { number: number; contractorName: string })[], today: string): string[] {
  const count = (n: number, bySize: Record<string, number> | null) => {
    const sizes = sizesText(bySize);
    return `${n} ${n === 1 ? "peça" : "peças"}${sizes ? ` (${sizes})` : ""}`;
  };
  return lots.flatMap((l) => {
    const st = lotState(l, today);
    const who = `Romaneio nº ${l.number}, ${l.contractorName}`;
    return [
      ...(st.pendingQty > 0 ? [`${who}: ${count(st.pendingQty, st.pendingBySize)} ainda com a facção.`] : []),
      ...(st.notArrivedQty > 0 ? [`${who}: ${count(st.notArrivedQty, st.notArrivedBySize)} que não ${st.notArrivedQty === 1 ? "chegou" : "chegaram"} à facção.`] : []),
    ];
  });
}

export type ContractorSummary = {
  /** Peças com a facção agora. */
  piecesHeld: number;
  /** Remessas em aberto (com peça na facção). */
  openLots: number;
  /** Remessas atrasadas. */
  lateLots: number;
  /** Remessas com o valor a combinar: ficam fora de `earnedCents`. */
  unpricedLots: number;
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
    contractorIds.map((id) => [id, { piecesHeld: 0, openLots: 0, lateLots: 0, unpricedLots: 0, earnedCents: 0, paidCents: 0, balanceCents: 0 }]),
  );
  for (const lot of lots) {
    const s = lot.contractorId ? out.get(lot.contractorId) : undefined;
    if (!s) continue;
    const st = lotState(lot, today);
    s.piecesHeld += st.pendingQty;
    if (st.pendingQty > 0) s.openLots++;
    if (st.late) s.lateLots++;
    if (st.earnedCents === null) s.unpricedLots++;
    else s.earnedCents += st.earnedCents;
  }
  for (const p of payments) {
    const s = out.get(p.contractorId);
    if (s) s.paidCents += Math.max(0, Math.trunc(p.amountCents));
  }
  for (const s of out.values()) s.balanceCents = s.earnedCents - s.paidCents;
  return out;
}

export type ContractorMoney = {
  /** Saldo de cada facção, o mesmo de `contractorSummaries`. */
  balances: Map<string, { cents: number; unpricedLots: number }>;
  /** Quanto já foi pago por remessa; o pagamento sem remessa só entra no saldo da facção. */
  paidByLot: Map<string, number>;
};

/** O dinheiro que as remessas de uma OP mostram (Fase 20.6): o saldo das facções dela e o pago por remessa. */
export function contractorMoney(
  contractorIds: readonly string[],
  lots: readonly ContractorLot[],
  payments: readonly (ContractorPayment & { lotId: string | null })[],
  today: string,
): ContractorMoney {
  const summaries = contractorSummaries(contractorIds, lots, payments, today);
  const paidByLot = new Map<string, number>();
  for (const p of payments) {
    if (p.lotId) paidByLot.set(p.lotId, (paidByLot.get(p.lotId) ?? 0) + Math.max(0, Math.trunc(p.amountCents)));
  }
  return { balances: new Map([...summaries].map(([id, s]) => [id, { cents: s.balanceCents, unpricedLots: s.unpricedLots }])), paidByLot };
}

/** O saldo em texto: negativo é pagamento adiantado. Com remessa a combinar, o zero nunca aparece sozinho. */
export function balanceText(cents: number, unpricedLots = 0): string {
  if (unpricedLots > 0 && cents === 0) return "a combinar";
  const text = cents < 0 ? `${formatMoney(-cents)} adiantado` : formatMoney(cents);
  return unpricedLots > 0 ? `${text} + a combinar` : text;
}

/** Um valor em reais de remessa; null = a combinar. */
export function rateText(cents: number | null): string {
  return cents === null ? "a combinar" : formatMoney(cents);
}

export type ContractorTotals = Omit<ContractorSummary, "balanceCents"> & {
  /** Soma do que se deve a cada facção (o adiantado a uma não desconta a dívida com outra). */
  owedCents: number;
  /** Soma do que foi pago adiantado (facções com saldo negativo). */
  advancedCents: number;
};

/** Total das facções (o topo do painel). */
export function contractorTotals(summaries: Iterable<ContractorSummary>): ContractorTotals {
  const t: ContractorTotals = { piecesHeld: 0, openLots: 0, lateLots: 0, unpricedLots: 0, earnedCents: 0, paidCents: 0, owedCents: 0, advancedCents: 0 };
  for (const s of summaries) {
    t.piecesHeld += s.piecesHeld;
    t.openLots += s.openLots;
    t.lateLots += s.lateLots;
    t.unpricedLots += s.unpricedLots;
    t.earnedCents += s.earnedCents;
    t.paidCents += s.paidCents;
    if (s.balanceCents > 0) t.owedCents += s.balanceCents;
    else t.advancedCents -= s.balanceCents;
  }
  return t;
}

/**
 * As colunas do romaneio que a conta lê (o mesmo `select` nas telas de facção). O valor por peça vem à parte,
 * por `lot-values.ts`, só para quem tem "Ver valores".
 */
export const CONTRACTOR_LOT_COLUMNS =
  "id, contractor_id, status, second_quality_pct, sent_quantities, returned_first_qty, returned_second_qty, lost_qty, received_quantities, returned_by_size, due_on";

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
  /** Obrigatório de propósito: quem só conta peças passa null, quem mostra dinheiro lê por `lot-values.ts`. */
  rate_cents: number | null;
  second_quality_pct: number | string | null;
  sent_quantities: unknown;
  returned_first_qty: number;
  returned_second_qty: number;
  lost_qty: number;
  received_quantities?: unknown;
  returned_by_size?: unknown;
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
    receivedQuantities: readReceivedCounts(r.received_quantities),
    returnedBySize: readReturnBySize(r.returned_by_size),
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
