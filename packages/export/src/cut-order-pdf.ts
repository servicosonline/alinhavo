import { drawBrandLogo } from "./brand-pdf";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { brDayOf } from "./dates";
import { winAnsiSafe } from "./tech-pack-pdf";
import { sortSizes } from "./sizes";
import { crossGrainNote, HOMOLOGATION_STATUS_PT, type TechPackColorway, type TechPackMarker } from "./tech-pack";
import { pliesByColor, sheetLengthMm as sheetLength, spreadKg, spreadMeters } from "./spread";

// A conta das folhas mora em `spread.ts` (a mesma do encaixe); reexportada para quem já importava daqui.
export { pliesForTargets, SPREAD_END_ALLOWANCE_MM } from "./spread";

/**
 * Ordem de Corte visual em PDF (A4 retrato), feita para a sala de corte e para
 * a facção seguirem cada cor mesmo sem ter a peça-piloto daquela variante.
 * Traz um card colorido por variante (amostra na cor `colorHex`, tecido
 * principal, forro, zíper, viés, linha, avisos em destaque como "NÃO PASSAR A
 * FERRO" e a grade de quantidades por tamanho), além do consolidado geral.
 */

export type CutOrderInput = {
  generatedAt: string;
  product: {
    reference: string | null;
    name: string;
    collection: string | null;
    sealedAt?: string | null;
    /** Comprado pronto (private label): não tem piloto própria, então não leva o aviso (Fase 13.4). */
    boughtReady?: boolean;
  };
  pattern: {
    name: string;
    version: number;
    sizes: string[];
  } | null;
  fabric: {
    name: string;
    composition: string | null;
    widthMm: number | null;
    weightGsm: number | null;
    /** Ourela de cada lado, mm: fora da largura útil, mas pesa no enfesto. */
    selvageMm?: number | null;
    shrinkageWarpPct?: number | null;
    shrinkageWeftPct?: number | null;
  } | null;
  /**
   * Larguras úteis dos rolos reservados na OP (Fase 15.5): com elas, a mesa é a do mais estreito, e o peso e os
   * avisos de largura saem dele; sem elas, vale a largura do cadastro (`fabric.widthMm`).
   */
  reservedRollWidthsMm?: readonly number[];
  /** `usedWidthMm`: a largura que as peças do risco ocupam (Fase 13.5); sem ela, vale a nominal. */
  marker?: (TechPackMarker & { usedWidthMm?: number | null }) | null;
  /**
   * Peças por tamanho numa folha do risco (`markers.demand`). Com ela, as folhas saem da grade
   * (o maior ceil(pedido ÷ peças por folha) entre os tamanhos); sem ela, a conta antiga (uma peça por tamanho).
   */
  markerDemand?: Record<string, number> | null;
  /** Número da Ordem de Produção (Fase 11.8), no cabeçalho. */
  orderNumber?: number | null;
  colorways: TechPackColorway[];
};

const PAGE = { w: 595.28, h: 841.89 };
const MARGIN = 36;
/** O selo da Ordem de Corte sem a piloto lacrada (Fase 13.4); null com o lacre ou no comprado pronto. */
export function noPilotWarning(product: Pick<CutOrderInput["product"], "sealedAt" | "boughtReady">): string | null {
  return product.sealedAt || product.boughtReady ? null : "SEM PILOTO LACRADA: confira antes de cortar";
}

const INK = rgb(0.11, 0.11, 0.09);
/** Altura do logo no alto da folha, em pontos. */
const LOGO_H = 22;
const SOFT = rgb(0.36, 0.34, 0.31);
const RULE = rgb(0.84, 0.81, 0.76);
const CARD_BG = rgb(0.985, 0.98, 0.968);
const WARN_BG = rgb(0.99, 0.93, 0.87);
const WARN_BORDER = rgb(0.76, 0.24, 0.16);
const WARN_TEXT = rgb(0.58, 0.15, 0.09);

type Ctx = {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
};

function parseHexColor(hex: string | null | undefined) {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return rgb(0.55, 0.52, 0.48);
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

function ensureSpace(ctx: Ctx, needed: number) {
  if (ctx.y - needed < MARGIN) {
    ctx.page = ctx.doc.addPage([PAGE.w, PAGE.h]);
    ctx.y = PAGE.h - MARGIN;
  }
}

function drawLine(ctx: Ctx, text: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number } = {}) {
  const size = opts.size ?? 9.5;
  const font = opts.bold ? ctx.bold : ctx.font;
  const x = opts.x ?? MARGIN;
  for (const line of wrapLine(winAnsiSafe(text), font, size, PAGE.w - MARGIN - x)) {
    ensureSpace(ctx, size + 5);
    ctx.y -= size;
    ctx.page.drawText(line, { x, y: ctx.y, size, font, color: opts.color ?? INK });
    ctx.y -= 4;
  }
}

/** Quebra por palavra o que passa da largura útil da folha; o que cabe sai como veio. */
function wrapLine(text: string, font: PDFFont, size: number, max: number): string[] {
  if (font.widthOfTextAtSize(text, size) <= max) return [text];
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

export type SpreadPlan = {
  /** Comprimento de 1 folha na mesa (comprimento do risco + 3 cm de pontas de enfesto), em mm. */
  sheetLengthMm: number;
  /** Consumo linear médio por peça no risco (já com ponta de enfesto), em m. */
  metersPerGarment: number;
  /** Total de metros estimados para toda a Ordem de Corte. */
  totalMeters: number;
  /** Folhas do enfesto, somadas por cor (cada folha é de uma cor); null sem as peças por folha do risco. */
  plies: number | null;
  /** Peças a mais por tamanho que as folhas cortam além do pedido. */
  overcut: Record<string, number>;
  /** Tamanhos pedidos que o risco não tem (não saem deste enfesto). */
  missingSizes: string[];
  /** Peso total estimado em kg (quando há largura e gramatura do tecido); null sem eles. */
  totalKg: number | null;
  /** Alerta Poka-Yoke: as peças do risco não cabem na largura útil do rolo reservado (ou do cadastro, sem rolo). */
  widthMismatchWarning: string | null;
  /** Tecido mais largo que o risco (> 5 mm): cabe e sobra. Nota comum, não alerta (Fase 15.5). */
  widthSurplusNote: string | null;
  /** Prescrição de descanso de malha/elastano (24h–48h) antes do corte. */
  relaxationNotice: string | null;
  /** Risco com peça a 90° (no contrafio, Fase 14.8): o aviso para a sala de corte; null sem nenhuma. */
  crossGrainNotice?: string | null;
};

const cm1 = (mm: number) => (mm / 10).toFixed(1).replace(".", ",");

/** A largura útil da mesa: a do rolo reservado mais estreito ou, sem rolo, a do cadastro. */
function tableWidth(input: CutOrderInput): { mm: number | null; source: string } {
  const rolls = input.reservedRollWidthsMm ?? [];
  if (rolls.length === 0) return { mm: input.fabric?.widthMm ?? null, source: "o tecido cadastrado" };
  return { mm: Math.min(...rolls), source: rolls.length > 1 ? "o rolo reservado mais estreito" : "o rolo reservado" };
}

/** Falta (as peças não cabem: alerta) e sobra (cabe, com folga acima de 5 mm sobre o risco: nota), nunca as duas. */
function widthNotices(input: CutOrderInput, m: NonNullable<CutOrderInput["marker"]>): Pick<SpreadPlan, "widthMismatchWarning" | "widthSurplusNote"> {
  const { mm, source } = tableWidth(input);
  // Risco antigo não tem a largura ocupada: vale a nominal, e o texto não diz "ocupa".
  const needed = m.usedWidthMm ?? m.widthMm;
  const has = `${source} tem ${mm == null ? "" : cm1(mm)} cm úteis`;
  if (mm != null && mm < m.widthMm && mm < needed) {
    const marker = m.usedWidthMm != null ? `as peças do risco nº ${m.number} ocupam ${cm1(needed)} cm` : `o risco nº ${m.number} foi encaixado em ${cm1(needed)} cm`;
    return {
      widthMismatchWarning: `ATENÇÃO À LARGURA DO ROLO: ${has}, mas ${marker}. Confira o rolo ourela a ourela antes de enfestar!`,
      widthSurplusNote: null,
    };
  }
  if (mm != null && mm - m.widthMm > 5) {
    const marker = m.usedWidthMm != null ? `o risco nº ${m.number} ocupa ${cm1(needed)} cm` : `o risco nº ${m.number} foi encaixado em ${cm1(needed)} cm`;
    return {
      widthMismatchWarning: null,
      widthSurplusNote: `${has[0]!.toUpperCase()}${has.slice(1)} e ${marker}: cabe, com ${cm1(mm - needed)} cm de sobra.`,
    };
  }
  return { widthMismatchWarning: null, widthSurplusNote: null };
}

/**
 * Calcula o plano de enfesto e os alertas Poka-Yoke de sala de corte a partir
 * do tecido, do risco e do total de peças da Ordem de Corte.
 */
export function computeSpreadPlan(input: CutOrderInput, totalGarments: number): SpreadPlan | null {
  const comp = (input.fabric?.composition ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const name = (input.fabric?.name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const needsRelaxation = /\b(elastano|lycra|spandex|malha|ribana|moletom|suplex|poliamida)\b/.test(`${comp} ${name}`);
  const relaxationNotice = needsRelaxation
    ? "DESCANSO DE MALHA / ELASTANO: Desenrolar ou enfestar sem tensão e aguardar 24h a 48h de relaxamento antes de passar a faca."
    : null;

  const m = input.marker;
  if (!m || m.lengthMm <= 0) {
    return relaxationNotice
      ? {
          sheetLengthMm: 0,
          metersPerGarment: 0,
          totalMeters: 0,
          plies: null,
          overcut: {},
          missingSizes: [],
          totalKg: null,
          widthMismatchWarning: null,
          widthSurplusNote: null,
          relaxationNotice,
        }
      : null;
  }

  const sheetLengthMm = sheetLength(m.lengthMm);
  const demand = Object.fromEntries(
    Object.entries(input.markerDemand ?? {}).filter(([, n]) => Number.isFinite(n) && n > 0),
  ) as Record<string, number>;
  const perSheet = Object.values(demand).reduce((s, n) => s + n, 0);
  let plies: number | null = null;
  const overcut: Record<string, number> = {};
  let missingSizes: string[] = [];
  let metersPerGarment: number;
  let totalMeters: number;
  if (perSheet > 0) {
    // Cada folha é de uma cor só: as folhas saem por variante (o tamanho que mais pede manda) e somam.
    const r = pliesByColor(demand, input.colorways.map((cw) => cw.quantities ?? {}));
    plies = r.plies;
    Object.assign(overcut, r.overcut);
    missingSizes = r.missingSizes;
    metersPerGarment = Math.round(((sheetLengthMm / 1000) / perSheet) * 1000) / 1000;
    totalMeters = spreadMeters(r.plies, m.lengthMm);
  } else {
    const garmentsInMarker = Math.max(1, input.pattern?.sizes.length ?? 1);
    metersPerGarment = Math.round(((sheetLengthMm / 1000) / garmentsInMarker) * 1000) / 1000;
    totalMeters = Math.round(metersPerGarment * Math.max(0, totalGarments) * 100) / 100;
  }
  const fWidth = (tableWidth(input).mm ?? m.widthMm) + 2 * (input.fabric?.selvageMm ?? 0);
  const gsm = input.fabric?.weightGsm ?? null;
  const totalKg = spreadKg(totalMeters, fWidth, gsm);

  return {
    sheetLengthMm,
    metersPerGarment,
    totalMeters,
    plies,
    overcut,
    missingSizes,
    totalKg,
    ...widthNotices(input, m),
    relaxationNotice,
    crossGrainNotice: crossGrainNote(m),
  };
}

function inferSizes(input: CutOrderInput): string[] {
  if (input.pattern && input.pattern.sizes.length > 0) return input.pattern.sizes;
  const seen = new Set<string>();
  for (const cw of input.colorways) {
    for (const k of Object.keys(cw.quantities ?? {})) {
      if (k.trim()) seen.add(k);
    }
  }
  return seen.size > 0 ? sortSizes(seen) : ["P", "M", "G"];
}

export async function exportCutOrderPdf(input: CutOrderInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([PAGE.w, PAGE.h]);
  const ctx: Ctx = { doc, page, font, bold, y: PAGE.h - MARGIN };

  const sizes = inferSizes(input);
  const usableW = PAGE.w - 2 * MARGIN;

  // Cabeçalho
  drawBrandLogo(page, MARGIN, ctx.y, LOGO_H);
  ctx.y -= LOGO_H + 8;
  drawLine(ctx, "ORDEM DE CORTE E MAPA DE VARIANTES", { size: 8, bold: true, color: SOFT });
  const title = `${input.product.reference ? `${input.product.reference} · ` : ""}${input.product.name}`;
  drawLine(ctx, title, { size: 16, bold: true });

  const metaParts = [
    input.orderNumber != null && `OP nº ${input.orderNumber}`,
    input.product.collection && `Coleção: ${input.product.collection}`,
    input.pattern && `Molde: ${input.pattern.name} (v${input.pattern.version})`,
    `Emitida em ${brDayOf(input.generatedAt)}`,
    input.product.sealedAt && `Piloto lacrada em ${brDayOf(input.product.sealedAt)}`,
  ].filter(Boolean);
  drawLine(ctx, metaParts.join("   ·   "), { size: 9, color: SOFT });
  const noPilot = noPilotWarning(input.product);
  if (noPilot) drawLine(ctx, noPilot, { size: 11, bold: true, color: WARN_TEXT });

  if (input.fabric) {
    const f = input.fabric;
    const fParts = [
      `Tecido-base: ${f.name}`,
      f.composition,
      f.widthMm != null ? `largura ${Math.round(f.widthMm / 10)} cm` : null,
      input.reservedRollWidthsMm?.length ? `${tableWidth(input).source.replace(/^o /, "")} ${cm1(tableWidth(input).mm!)} cm` : null,
      f.weightGsm != null ? `${f.weightGsm} g/m²` : null,
      f.shrinkageWarpPct != null || f.shrinkageWeftPct != null
        ? `encolhimento ${f.shrinkageWarpPct ?? 0}% urdume / ${f.shrinkageWeftPct ?? 0}% trama`
        : "sem teste de encolhimento completo",
    ].filter(Boolean);
    drawLine(ctx, fParts.join(" · "), { size: 9, color: SOFT });
  }

  if (input.marker) {
    const m = input.marker;
    const lenM = (m.lengthMm / 1000).toFixed(2).replace(".", ",");
    const eff = `${Math.round(m.efficiency * 100)}%`;
    drawLine(ctx, `Risco de referência: nº ${m.number} · comprimento ${lenM} m · largura ${Math.round(m.widthMm / 10)} cm · aproveitamento ${eff}`, {
      size: 9,
      color: SOFT,
    });
  }

  ctx.y -= 6;
  ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE.w - MARGIN, y: ctx.y }, thickness: 0.7, color: RULE });
  ctx.y -= 10;

  // Resumo consolidado por tamanho
  const totalsBySize: Record<string, number> = {};
  for (const s of sizes) totalsBySize[s] = 0;
  for (const cw of input.colorways) {
    for (const s of sizes) totalsBySize[s] = (totalsBySize[s] ?? 0) + (cw.quantities[s] ?? 0);
  }
  const grandTotal = sizes.reduce((sum, s) => sum + (totalsBySize[s] ?? 0), 0);
  const summaryGrade = sizes.map((s) => `${s}: ${totalsBySize[s] ?? 0}`).join("   |   ");
  drawLine(ctx, `Total geral da Ordem de Corte: ${grandTotal} peças (${input.colorways.length} variante(s))   —   ${summaryGrade}`, {
    size: 10,
    bold: true,
  });

  const spreadPlan = computeSpreadPlan(input, grandTotal);
  if (spreadPlan) {
    if (spreadPlan.sheetLengthMm > 0) {
      const sheetM = (spreadPlan.sheetLengthMm / 1000).toFixed(2).replace(".", ",");
      const perGarmentM = spreadPlan.metersPerGarment.toFixed(2).replace(".", ",");
      const totalM = spreadPlan.totalMeters.toFixed(1).replace(".", ",");
      const kgPart = spreadPlan.totalKg != null ? ` (~${String(spreadPlan.totalKg).replace(".", ",")} kg)` : "";
      const pliesPart = spreadPlan.plies != null ? `${spreadPlan.plies} folha(s) de ` : "folha na mesa ";
      drawLine(
        ctx,
        `Plano de enfesto: ${pliesPart}${sheetM} m (risco + 3 cm de pontas) · ~${perGarmentM} m/pç · consumo total estimado ${totalM} m${kgPart}`,
        { size: 9, color: SOFT },
      );
      const over = Object.entries(spreadPlan.overcut).map(([s, n]) => `${s} +${n}`);
      if (over.length > 0) drawLine(ctx, `Sobra do enfesto (peças a mais): ${over.join(", ")}`, { size: 8.5, color: SOFT });
    }
    if (spreadPlan.missingSizes.length > 0) {
      drawLine(ctx, `O risco não tem o(s) tamanho(s) ${spreadPlan.missingSizes.join(", ")}: eles não saem deste enfesto.`, {
        size: 8.5,
        bold: true,
        color: WARN_TEXT,
      });
    }
    if (spreadPlan.relaxationNotice) {
      drawLine(ctx, spreadPlan.relaxationNotice, { size: 8.5, bold: true, color: WARN_TEXT });
    }
    if (spreadPlan.widthMismatchWarning) {
      drawLine(ctx, spreadPlan.widthMismatchWarning, { size: 8.5, bold: true, color: WARN_TEXT });
    }
    if (spreadPlan.widthSurplusNote) {
      drawLine(ctx, spreadPlan.widthSurplusNote, { size: 8.5, color: SOFT });
    }
    if (spreadPlan.crossGrainNotice) {
      drawLine(ctx, spreadPlan.crossGrainNotice, { size: 8.5, bold: true, color: WARN_TEXT });
    }
  }
  ctx.y -= 6;

  // Um card colorido por variante
  for (let idx = 0; idx < input.colorways.length; idx++) {
    const cw = input.colorways[idx]!;
    const hasWarning = Boolean(cw.careWarnings && cw.careWarnings.trim().length > 0);
    const labStatus = cw.labDipStatus ?? "pendente";
    const strikeStatus = cw.strikeOffStatus ?? "dispensado";
    const hasPendingHomologation = labStatus === "pendente" || labStatus === "reprovado" || strikeStatus === "pendente" || strikeStatus === "reprovado";
    const cardHeight = (hasWarning ? 132 : 104) + 15;
    ensureSpace(ctx, cardHeight + 12);

    const cardTop = ctx.y;
    const cardBottom = cardTop - cardHeight;
    const swatchColor = parseHexColor(cw.colorHex);

    ctx.page.drawRectangle({
      x: MARGIN,
      y: cardBottom,
      width: usableW,
      height: cardHeight,
      color: CARD_BG,
      borderColor: RULE,
      borderWidth: 0.8,
    });
    ctx.page.drawRectangle({
      x: MARGIN,
      y: cardBottom,
      width: 14,
      height: cardHeight,
      color: swatchColor,
    });

    const innerX = MARGIN + 22;
    let cy = cardTop - 16;
    const variantTotal = sizes.reduce((sum, s) => sum + (cw.quantities[s] ?? 0), 0);

    ctx.page.drawText(winAnsiSafe(`VARIANTE ${idx + 1}: ${cw.name.toUpperCase()}${cw.colorHex ? ` (${cw.colorHex})` : ""}`), {
      x: innerX,
      y: cy,
      size: 11,
      font: bold,
      color: INK,
    });
    const totalTxt = winAnsiSafe(`Total da cor: ${variantTotal} pçs`);
    ctx.page.drawText(totalTxt, {
      x: PAGE.w - MARGIN - 10 - bold.widthOfTextAtSize(totalTxt, 10),
      y: cy,
      size: 10,
      font: bold,
      color: INK,
    });

    cy -= 15;
    const l1 = `Tecido principal: ${cw.mainFabric || input.fabric?.name || "Conforme ficha"}   ·   Forro: ${cw.lining || "Não se aplica"}`;
    ctx.page.drawText(winAnsiSafe(l1.slice(0, 108)), { x: innerX, y: cy, size: 9, font, color: INK });

    cy -= 13;
    const l2 = `Zíper: ${cw.zipper || "—"}   ·   Viés: ${cw.biasTape || "—"}   ·   Linha: ${cw.thread || "No tom do tecido"}`;
    ctx.page.drawText(winAnsiSafe(l2.slice(0, 108)), { x: innerX, y: cy, size: 9, font, color: SOFT });

    cy -= 14;
    const homLine = `Homologação · Lab-dip (cor): ${HOMOLOGATION_STATUS_PT[labStatus]}   ·   Strike-off (estampa): ${HOMOLOGATION_STATUS_PT[strikeStatus]}${cw.homologationNotes ? ` · ${cw.homologationNotes}` : ""}`;
    ctx.page.drawText(winAnsiSafe(homLine.slice(0, 108)), {
      x: innerX,
      y: cy,
      size: 8.5,
      font: hasPendingHomologation ? bold : font,
      color: hasPendingHomologation ? WARN_TEXT : SOFT,
    });

    cy -= 18;
    const gradeLine = `Grade desta cor:   ${sizes.map((s) => `${s}: ${cw.quantities[s] ?? 0}`).join("     |     ")}`;
    ctx.page.drawText(winAnsiSafe(gradeLine), { x: innerX, y: cy, size: 9.5, font: bold, color: INK });

    if (hasWarning) {
      cy -= 26;
      ctx.page.drawRectangle({
        x: innerX,
        y: cy - 4,
        width: usableW - 32,
        height: 20,
        color: WARN_BG,
        borderColor: WARN_BORDER,
        borderWidth: 0.9,
      });
      const warnLabel = `ATENÇÃO CORTE / FACÇÃO: ${cw.careWarnings!.trim()}`;
      ctx.page.drawText(winAnsiSafe(warnLabel.slice(0, 98)), {
        x: innerX + 8,
        y: cy + 2,
        size: 9,
        font: bold,
        color: WARN_TEXT,
      });
    }

    ctx.y = cardBottom - 10;
  }

  return doc.save();
}
