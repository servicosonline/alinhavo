import { drawBrandLogo } from "./brand-pdf";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { brDay, brDayOf } from "./dates";
import { winAnsiSafe } from "./tech-pack-pdf";
import { sortSizes } from "./sizes";

/**
 * Romaneio de Remessa e Retorno de Facção em PDF (A4 retrato).
 * Traz a identificação da facção, data de envio, prazo de retorno, variante de cor,
 * grade de peças enviadas por tamanho, instruções operacionais de costura, conferência
 * de retorno (1ª escolha, 2ª escolha e perdas/extravios), apuração financeira líquida
 * (paga apenas peças de 1ª escolha) e campos de assinatura.
 */

export type SubcontractNoteStatus = "enviado" | "parcial" | "concluido" | "cancelado";

export const SUBCONTRACT_STATUS_PT: Record<SubcontractNoteStatus, string> = {
  enviado: "Enviado para a facção",
  parcial: "Retorno parcial",
  concluido: "Concluído / conferido",
  cancelado: "Cancelado",
};

/** 1ª escolha, 2ª escolha e extravio de um tamanho. */
export type SizeReturn = { first: number; second: number; lost: number };
/** Retorno por tamanho (Fase 13.8). Tamanho ausente = nada voltou dele. */
export type ReturnBySize = Record<string, SizeReturn>;

export type SubcontractLotSummary = {
  sentTotal: number;
  accountedTotal: number;
  /** Peças ainda com a facção: o que chegou a ela (sem recebimento confirmado, o enviado) menos o que voltou. */
  pendingQty: number;
  /** `pendingQty` por tamanho; null quando o retorno só tem os totais. */
  pendingBySize: Record<string, number> | null;
  /** Peças enviadas que a facção não recebeu. Não são extravio dela: ficam fora da perda e do pagamento. */
  notArrivedQty: number;
  /** `notArrivedQty` por tamanho; null quando os totais não deixam saber de qual. */
  notArrivedBySize: Record<string, number> | null;
  lossPct: number;
  secondQualityPct: number;
  /** Os três valores são null quando o valor por peça está a combinar. */
  grossPayableCents: number | null;
  /** A pagar pelo que voltou conferido: 1ª escolha × valor + a parte combinada da 2ª escolha. */
  netPayableCents: number | null;
  /** Quanto da conta acima vem da 2ª escolha (0 quando a % é 0). */
  secondPayableCents: number | null;
  highLossAlert: boolean;
  /** Custo por peça calculado pelo minuto costurado (tempo padrão × custo-minuto); null sem os dois dados. */
  calculatedMinuteCostCents: number | null;
  /** True quando o valor pago por peça (`rateCents`) está abaixo do custo-minuto calculado para a sequência operacional. */
  belowMinuteCostAlert: boolean;
  /** Diferença por peça (em centavos) abaixo do custo-minuto; 0 quando cobre. */
  minuteCostDeficitPerPieceCents: number;
};

export type SubcontractNoteInput = {
  generatedAt: string;
  product: {
    reference: string | null;
    name: string;
    collection: string | null;
  };
  sizes: string[];
  /** Tempo padrão total da sequência operacional (min) e custo-minuto (centavos/min), opcionais para auditoria de viabilidade. */
  totalSewingMinutes?: number | null;
  minuteCostCents?: number | null;
  /** Quem gera não vê valores: o romaneio sai sem nenhuma linha de valor. */
  hideValues?: boolean;
  lot: {
    number: number;
    contractorName: string;
    contractorContact: string | null;
    colorwayName: string | null;
    sentOn: string;
    dueOn: string | null;
    returnedOn: string | null;
    status: SubcontractNoteStatus;
    /** null = valor a combinar. */
    rateCents: number | null;
    sentQuantities: Record<string, number>;
    returnedFirstQty: number;
    returnedSecondQty: number;
    lostQty: number;
    seamNotes: string | null;
    returnNotes: string | null;
    secondQualityPct?: number | null;
    receivedQuantities?: Record<string, number> | null;
    returnedBySize?: ReturnBySize | null;
  };
};

const qty = (v: unknown) => Math.max(0, Math.trunc(Number(v) || 0));
const sumQty = (counts: Record<string, number>) => Object.values(counts).reduce((s, n) => s + n, 0);

/**
 * Onde está cada peça da remessa. Com o recebimento confirmado, "com a facção" conta pelo que ela recebeu, e a
 * diferença é peça que não chegou. Se voltou mais do que ela disse ter recebido, vale o que voltou: a peça chegou.
 */
function locatePieces(
  sent: Record<string, number>,
  received: Record<string, number> | null | undefined,
  bySize: ReturnBySize | null | undefined,
  accountedTotal: number,
): Pick<SubcontractLotSummary, "pendingQty" | "pendingBySize" | "notArrivedQty" | "notArrivedBySize"> {
  const pending: Record<string, number> = {};
  const missing: Record<string, number> = {};
  let arrivedTotal = 0;
  for (const size of sortSizes(Object.keys(sent))) {
    const want = qty(sent[size]);
    const got = received ? qty(received[size] ?? want) : want;
    const back = bySize?.[size] ? qty(bySize[size].first) + qty(bySize[size].second) + qty(bySize[size].lost) : 0;
    const arrived = Math.max(got, back);
    arrivedTotal += arrived;
    if (arrived > back) pending[size] = arrived - back;
    if (want > arrived) missing[size] = want - arrived;
  }
  if (bySize) return { pendingQty: sumQty(pending), pendingBySize: pending, notArrivedQty: sumQty(missing), notArrivedBySize: missing };
  // Só os totais: sem retorno ainda, tudo o que chegou está com ela; com retorno, não se sabe de qual tamanho.
  const pendingQty = Math.max(0, arrivedTotal - accountedTotal);
  const missingTotal = sumQty(missing);
  const foundAfter = Math.max(0, accountedTotal - arrivedTotal);
  return {
    pendingQty,
    pendingBySize: accountedTotal === 0 ? pending : null,
    notArrivedQty: Math.max(0, missingTotal - foundAfter),
    notArrivedBySize: foundAfter === 0 || missingTotal === 0 ? missing : null,
  };
}

/** Custo da costura por peça pelo minuto e quanto o valor pago fica abaixo dele (0 quando cobre ou falta dado). */
export function minuteCostCheck(
  rateCents: number | null,
  opts?: { totalSewingMinutes?: number | null; minuteCostCents?: number | null },
): { calculatedCents: number | null; deficitCents: number } {
  const mins = opts?.totalSewingMinutes != null && Number.isFinite(opts.totalSewingMinutes) && opts.totalSewingMinutes > 0 ? opts.totalSewingMinutes : null;
  const minCost = opts?.minuteCostCents != null && Number.isFinite(opts.minuteCostCents) && opts.minuteCostCents > 0 ? Math.trunc(opts.minuteCostCents) : null;
  const calculatedCents = mins !== null && minCost !== null ? Math.round(mins * minCost) : null;
  return { calculatedCents, deficitCents: calculatedCents !== null && rateCents !== null ? Math.max(0, calculatedCents - rateCents) : 0 };
}

/** Calcula totais de envio, saldo pendente, percentual de quebra/2ª escolha, valor líquido a pagar e viabilidade pelo minuto costurado. */
export function summarizeSubcontractLot(
  lot: {
    rateCents: number | null;
    sentQuantities: Record<string, number>;
    returnedFirstQty: number;
    returnedSecondQty: number;
    lostQty: number;
    /** % do valor por peça paga pela 2ª escolha (Fase 11.7, combinada com a facção); padrão 0. */
    secondQualityPct?: number | null;
    /** O que a facção confirmou ter recebido, por tamanho (com os zeros); null sem confirmação. */
    receivedQuantities?: Record<string, number> | null;
    returnedBySize?: ReturnBySize | null;
  },
  opts?: { totalSewingMinutes?: number | null; minuteCostCents?: number | null },
): SubcontractLotSummary {
  const sentTotal = Object.values(lot.sentQuantities).reduce((s, q) => s + Math.max(0, Math.trunc(Number(q) || 0)), 0);
  const first = Math.max(0, Math.trunc(lot.returnedFirstQty || 0));
  const second = Math.max(0, Math.trunc(lot.returnedSecondQty || 0));
  const lost = Math.max(0, Math.trunc(lot.lostQty || 0));
  const accountedTotal = first + second + lost;
  const where = locatePieces(lot.sentQuantities, lot.receivedQuantities, lot.returnedBySize, accountedTotal);
  const lossPct = sentTotal > 0 ? Math.round(((second + lost) / sentTotal) * 1000) / 10 : 0;
  const secondQualityPct = sentTotal > 0 ? Math.round((second / sentTotal) * 1000) / 10 : 0;
  // Sem valor combinado não há conta: nunca vira R$ 0,00.
  const rate = lot.rateCents === null ? null : Math.max(0, Math.trunc(lot.rateCents || 0));
  const grossPayableCents = rate === null ? null : sentTotal * rate;
  const secondPct = Math.min(100, Math.max(0, Number(lot.secondQualityPct) || 0));
  const secondPayableCents = rate === null ? null : Math.round((second * rate * secondPct) / 100);
  const netPayableCents = rate === null ? null : first * rate + secondPayableCents!;
  const { calculatedCents: calculatedMinuteCostCents, deficitCents: minuteCostDeficitPerPieceCents } = minuteCostCheck(rate, opts);
  return {
    sentTotal,
    accountedTotal,
    ...where,
    lossPct,
    secondQualityPct,
    grossPayableCents,
    netPayableCents,
    secondPayableCents,
    highLossAlert: lossPct > 3,
    calculatedMinuteCostCents,
    belowMinuteCostAlert: minuteCostDeficitPerPieceCents > 0,
    minuteCostDeficitPerPieceCents,
  };
}

const PAGE = { w: 595.28, h: 841.89 };
const MARGIN = 36;
const INK = rgb(0.11, 0.11, 0.09);
/** Altura do logo no alto da folha, em pontos. */
const LOGO_H = 22;
const SOFT = rgb(0.36, 0.34, 0.31);
const RULE = rgb(0.84, 0.81, 0.76);
const CARD_BG = rgb(0.985, 0.98, 0.968);
const WARN_TEXT = rgb(0.58, 0.15, 0.09);

type Ctx = {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
};

function formatBrl(cents: number): string {
  const v = (Math.max(0, cents) / 100).toFixed(2).replace(".", ",");
  return `R$ ${v}`;
}

function drawLine(ctx: Ctx, text: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number } = {}) {
  const size = opts.size ?? 9.5;
  const font = opts.bold ? ctx.bold : ctx.font;
  if (ctx.y - (size + 6) < MARGIN) {
    ctx.page = ctx.doc.addPage([PAGE.w, PAGE.h]);
    ctx.y = PAGE.h - MARGIN;
  }
  ctx.y -= size;
  ctx.page.drawText(winAnsiSafe(text), {
    x: opts.x ?? MARGIN,
    y: ctx.y,
    size,
    font,
    color: opts.color ?? INK,
  });
  ctx.y -= 5;
}

export async function exportSubcontractNotePdf(input: SubcontractNoteInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([PAGE.w, PAGE.h]);
  const ctx: Ctx = { doc, page, font, bold, y: PAGE.h - MARGIN };

  const { lot, product } = input;
  const sizes = input.sizes.length > 0 ? input.sizes : sortSizes(Object.keys(lot.sentQuantities));
  const summary = summarizeSubcontractLot(lot, {
    totalSewingMinutes: input.totalSewingMinutes,
    minuteCostCents: input.minuteCostCents,
  });

  drawBrandLogo(page, MARGIN, ctx.y, LOGO_H);
  ctx.y -= LOGO_H + 8;
  drawLine(ctx, `ROMANEIO DE REMESSA E RETORNO DE FACCAO Nº ${lot.number}`, { size: 8.5, bold: true, color: SOFT });
  const title = `${product.reference ? `${product.reference} · ` : ""}${product.name}`;
  drawLine(ctx, title, { size: 16, bold: true });

  const meta = [
    product.collection && `Colecao: ${product.collection}`,
    lot.colorwayName && `Variante/Cor: ${lot.colorwayName}`,
    `Situação: ${SUBCONTRACT_STATUS_PT[lot.status]}`,
    `Emitido em ${brDayOf(input.generatedAt)}`,
  ].filter(Boolean);
  drawLine(ctx, meta.join("   ·   "), { size: 9, color: SOFT });

  ctx.y -= 4;
  ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE.w - MARGIN, y: ctx.y }, thickness: 0.7, color: RULE });
  ctx.y -= 10;

  drawLine(ctx, `Faccao destinataria: ${lot.contractorName}${lot.contractorContact ? ` (${lot.contractorContact})` : ""}`, { size: 10.5, bold: true });
  drawLine(
    ctx,
    `Data de remessa: ${brDay(lot.sentOn)}   ·   Prazo acordado: ${lot.dueOn ? brDay(lot.dueOn) : "A combinar"}   ·   Data de retorno: ${lot.returnedOn ? brDay(lot.returnedOn) : "Em aberto"}`,
    { size: 9.5 },
  );
  if (!input.hideValues) {
    drawLine(
      ctx,
      lot.rateCents === null
        ? "Valor acordado por peca (1a qualidade): a combinar"
        : `Valor acordado por peca (1a qualidade): ${formatBrl(lot.rateCents)}   ·   Valor bruto do lote (${summary.sentTotal} pcs): ${formatBrl(summary.grossPayableCents!)}`,
      { size: 9.5 },
    );
  }
  if (!input.hideValues && summary.calculatedMinuteCostCents !== null && input.totalSewingMinutes) {
    drawLine(
      ctx,
      `Tempo padrao da sequencia operacional: ${String(input.totalSewingMinutes).replace(".", ",")} min   ·   Custo-minuto de referencia: ${formatBrl(summary.calculatedMinuteCostCents)}/peca${summary.belowMinuteCostAlert ? ` (ATENCAO: abaixo em ${formatBrl(summary.minuteCostDeficitPerPieceCents)}/peca)` : ""}`,
      { size: 9, bold: summary.belowMinuteCostAlert, color: summary.belowMinuteCostAlert ? WARN_TEXT : SOFT },
    );
  }

  ctx.y -= 6;
  const gradeLine = sizes.map((s) => `${s}: ${lot.sentQuantities[s] ?? 0}`).join("     |     ");
  drawLine(ctx, `GRADE REMETIDA (${summary.sentTotal} pecas cortadas):   ${gradeLine}`, { size: 10, bold: true });

  if (lot.seamNotes && lot.seamNotes.trim()) {
    ctx.y -= 4;
    ctx.page.drawRectangle({
      x: MARGIN,
      y: ctx.y - 34,
      width: PAGE.w - 2 * MARGIN,
      height: 36,
      color: CARD_BG,
      borderColor: RULE,
      borderWidth: 0.8,
    });
    drawLine(ctx, "INSTRUCOES OPERACIONAIS / SEQUENCIA DE COSTURA E MARGENS:", { size: 8.5, bold: true, color: SOFT, x: MARGIN + 8 });
    drawLine(ctx, lot.seamNotes.trim().slice(0, 110), { size: 9, x: MARGIN + 8 });
    ctx.y -= 8;
  }

  ctx.y -= 6;
  ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE.w - MARGIN, y: ctx.y }, thickness: 0.7, color: RULE });
  ctx.y -= 10;

  drawLine(ctx, input.hideValues ? "CONFERENCIA DE RETORNO" : "CONFERENCIA DE RETORNO E APURACAO FINANCEIRA", { size: 10.5, bold: true });
  drawLine(
    ctx,
    `1a Escolha (aprovadas): ${lot.returnedFirstQty} pcs   ·   2a Escolha (defeito): ${lot.returnedSecondQty} pcs   ·   Extraviadas/Perda: ${lot.lostQty} pcs   ·   Saldo pendente na faccao: ${lot.status === "concluido" || lot.status === "cancelado" ? 0 : summary.pendingQty} pcs`,
    { size: 9.5 },
  );
  if (lot.returnedBySize && summary.accountedTotal > 0) {
    const bySize = sortSizes(Object.keys(lot.returnedBySize)).map((s) => {
      const r = lot.returnedBySize![s]!;
      return `${s}: ${r.first} / ${r.second} / ${r.lost}`;
    });
    // Poucos por linha: a grade longa não passa da folha.
    for (let i = 0; i < bySize.length; i += 5) {
      drawLine(ctx, `${i === 0 ? "Por tamanho (1a / 2a / extravio):   " : ""}${bySize.slice(i, i + 5).join("   |   ")}`, { size: 9.5 });
    }
  }
  if (summary.notArrivedQty > 0) {
    const of = summary.notArrivedBySize ? ` (${sortSizes(Object.keys(summary.notArrivedBySize)).map((s) => `${s}: ${summary.notArrivedBySize![s]}`).join(", ")})` : "";
    drawLine(ctx, `Nao chegaram a faccao, pela contagem dela: ${summary.notArrivedQty} pcs${of}`, { size: 9.5, bold: true, color: WARN_TEXT });
  }
  const payable =
    summary.netPayableCents === null
      ? "VALOR LIQUIDO A PAGAR: a combinar"
      : `VALOR LIQUIDO A PAGAR (${summary.secondPayableCents! > 0 ? `1a escolha + ${String(lot.secondQualityPct).replace(".", ",")}% da 2a` : "1a escolha"}): ${formatBrl(summary.netPayableCents)}`;
  drawLine(
    ctx,
    `Indice de nao-conformidade (2a escolha + perdas): ${String(summary.lossPct).replace(".", ",")}%${input.hideValues ? "" : `   ·   ${payable}`}`,
    { size: 10, bold: true, color: summary.highLossAlert ? WARN_TEXT : INK },
  );

  if (lot.returnNotes && lot.returnNotes.trim()) {
    drawLine(ctx, `Observacoes da revisao de qualidade: ${lot.returnNotes.trim().slice(0, 110)}`, { size: 9, color: SOFT });
  }

  ctx.y -= 32;
  drawLine(ctx, "Assinatura Expedicao / Corte: _________________________________     Assinatura Faccao: _________________________________", {
    size: 9,
    color: SOFT,
  });

  return doc.save();
}
