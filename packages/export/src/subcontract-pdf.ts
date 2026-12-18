import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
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

export type SubcontractLotSummary = {
  sentTotal: number;
  accountedTotal: number;
  pendingQty: number;
  lossPct: number;
  secondQualityPct: number;
  grossPayableCents: number;
  /** A pagar pelo que voltou conferido: 1ª escolha × valor + a parte combinada da 2ª escolha. */
  netPayableCents: number;
  /** Quanto da conta acima vem da 2ª escolha (0 quando a % é 0). */
  secondPayableCents: number;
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
  lot: {
    number: number;
    contractorName: string;
    contractorContact: string | null;
    colorwayName: string | null;
    sentOn: string;
    dueOn: string | null;
    returnedOn: string | null;
    status: SubcontractNoteStatus;
    rateCents: number;
    sentQuantities: Record<string, number>;
    returnedFirstQty: number;
    returnedSecondQty: number;
    lostQty: number;
    seamNotes: string | null;
    returnNotes: string | null;
    secondQualityPct?: number | null;
  };
};

/** Calcula totais de envio, saldo pendente, percentual de quebra/2ª escolha, valor líquido a pagar e viabilidade pelo minuto costurado. */
export function summarizeSubcontractLot(
  lot: {
    rateCents: number;
    sentQuantities: Record<string, number>;
    returnedFirstQty: number;
    returnedSecondQty: number;
    lostQty: number;
    /** % do valor por peça paga pela 2ª escolha (Fase 11.7, combinada com a facção); padrão 0. */
    secondQualityPct?: number | null;
  },
  opts?: { totalSewingMinutes?: number | null; minuteCostCents?: number | null },
): SubcontractLotSummary {
  const sentTotal = Object.values(lot.sentQuantities).reduce((s, q) => s + Math.max(0, Math.trunc(Number(q) || 0)), 0);
  const first = Math.max(0, Math.trunc(lot.returnedFirstQty || 0));
  const second = Math.max(0, Math.trunc(lot.returnedSecondQty || 0));
  const lost = Math.max(0, Math.trunc(lot.lostQty || 0));
  const accountedTotal = first + second + lost;
  const pendingQty = Math.max(0, sentTotal - accountedTotal);
  const lossPct = sentTotal > 0 ? Math.round(((second + lost) / sentTotal) * 1000) / 10 : 0;
  const secondQualityPct = sentTotal > 0 ? Math.round((second / sentTotal) * 1000) / 10 : 0;
  const rate = Math.max(0, Math.trunc(lot.rateCents || 0));
  const grossPayableCents = sentTotal * rate;
  const secondPct = Math.min(100, Math.max(0, Number(lot.secondQualityPct) || 0));
  const secondPayableCents = Math.round((second * rate * secondPct) / 100);
  const netPayableCents = first * rate + secondPayableCents;
  const mins = opts?.totalSewingMinutes != null && Number.isFinite(opts.totalSewingMinutes) && opts.totalSewingMinutes > 0 ? opts.totalSewingMinutes : null;
  const minCost = opts?.minuteCostCents != null && Number.isFinite(opts.minuteCostCents) && opts.minuteCostCents > 0 ? Math.trunc(opts.minuteCostCents) : null;
  const calculatedMinuteCostCents = mins !== null && minCost !== null ? Math.round(mins * minCost) : null;
  const minuteCostDeficitPerPieceCents =
    calculatedMinuteCostCents !== null && rate < calculatedMinuteCostCents ? calculatedMinuteCostCents - rate : 0;
  return {
    sentTotal,
    accountedTotal,
    pendingQty,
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

  drawLine(ctx, `ALINHAVO · ROMANEIO DE REMESSA E RETORNO DE FACCAO Nº ${lot.number}`, { size: 8.5, bold: true, color: SOFT });
  const title = `${product.reference ? `${product.reference} · ` : ""}${product.name}`;
  drawLine(ctx, title, { size: 16, bold: true });

  const meta = [
    product.collection && `Colecao: ${product.collection}`,
    lot.colorwayName && `Variante/Cor: ${lot.colorwayName}`,
    `Situação: ${SUBCONTRACT_STATUS_PT[lot.status]}`,
    `Emitido em ${input.generatedAt.slice(0, 10)}`,
  ].filter(Boolean);
  drawLine(ctx, meta.join("   ·   "), { size: 9, color: SOFT });

  ctx.y -= 4;
  ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE.w - MARGIN, y: ctx.y }, thickness: 0.7, color: RULE });
  ctx.y -= 10;

  drawLine(ctx, `Faccao destinataria: ${lot.contractorName}${lot.contractorContact ? ` (${lot.contractorContact})` : ""}`, { size: 10.5, bold: true });
  drawLine(
    ctx,
    `Data de remessa: ${lot.sentOn}   ·   Prazo acordado: ${lot.dueOn ?? "A combinar"}   ·   Data de retorno: ${lot.returnedOn ?? "Em aberto"}`,
    { size: 9.5 },
  );
  drawLine(
    ctx,
    `Valor acordado por peca (1a qualidade): ${formatBrl(lot.rateCents)}   ·   Valor bruto do lote (${summary.sentTotal} pcs): ${formatBrl(summary.grossPayableCents)}`,
    { size: 9.5 },
  );
  if (summary.calculatedMinuteCostCents !== null && input.totalSewingMinutes) {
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

  drawLine(ctx, "CONFERENCIA DE RETORNO E APURACAO FINANCEIRA", { size: 10.5, bold: true });
  drawLine(
    ctx,
    `1a Escolha (aprovadas): ${lot.returnedFirstQty} pcs   ·   2a Escolha (defeito): ${lot.returnedSecondQty} pcs   ·   Extraviadas/Perda: ${lot.lostQty} pcs   ·   Saldo pendente na faccao: ${summary.pendingQty} pcs`,
    { size: 9.5 },
  );
  drawLine(
    ctx,
    `Indice de nao-conformidade (2a escolha + perdas): ${String(summary.lossPct).replace(".", ",")}%   ·   VALOR LIQUIDO A PAGAR (${summary.secondPayableCents > 0 ? `1a escolha + ${String(lot.secondQualityPct).replace(".", ",")}% da 2a` : "1a escolha"}): ${formatBrl(summary.netPayableCents)}`,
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
