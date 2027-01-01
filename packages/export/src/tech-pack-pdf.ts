import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import { brDay, brDayOf } from "./dates";
import { readFlatSketch, sketchPath, type SketchView } from "./flat-sketch";
import { cm, consumptionNote, consumptionSource, defaultMeasurementToleranceMm, grams, meters, money, patternShrinkageText, pilotComparison, pilotTitle, PRODUCT_STATUS_PT, SOURCING_MODE_PT, techPackBlocksText, sizeChartEstimateNote, squareMeters, stageMissingText, techPackStageLabel, toleranceCm, VALUES_HIDDEN_NOTE, type GarmentChart, type TechPackData, washedNote, wasteAlertText } from "./tech-pack";

/**
 * PDF da ficha técnica (A4 retrato). Fontes padrão do PDF (WinAnsi): o que
 * a fonte não tem (emoji, símbolos raros) vira "?" em vez de quebrar.
 */

const MM = 72 / 25.4;
const PAGE = { w: 210 * MM, h: 297 * MM };
const MARGIN = 15 * MM;
const INK = rgb(0.12, 0.12, 0.14);
const SOFT = rgb(0.42, 0.42, 0.45);
const LINE = rgb(0.8, 0.8, 0.82);

/** Troca o que a fonte WinAnsi não sabe desenhar. */
export function winAnsiSafe(text: string): string {
  const extras = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    out += (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || extras.has(ch) ? ch : "?";
  }
  return out;
}

type Ctx = { doc: PDFDocument; page: PDFPage; y: number; font: PDFFont; bold: PDFFont };

function ensure(ctx: Ctx, height: number) {
  if (ctx.y - height >= MARGIN) return;
  ctx.page = ctx.doc.addPage([PAGE.w, PAGE.h]);
  ctx.y = PAGE.h - MARGIN;
}

type TextOpts = { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number };

/** Uma frase, quebrada se não couber até a margem direita; o que cabe sai como veio, com os espaços dos separadores. */
function text(ctx: Ctx, value: string, opts: TextOpts = {}) {
  const size = opts.size ?? 10;
  const x = opts.x ?? MARGIN;
  const font = opts.bold ? ctx.bold : ctx.font;
  const max = PAGE.w - MARGIN - x;
  const draw = (line: string) => {
    ensure(ctx, size + 4);
    ctx.page.drawText(line, { x, y: ctx.y - size, size, font, color: opts.color ?? INK });
    ctx.y -= size + 4;
  };
  let line = "";
  // Os separadores ficam (posições ímpares): quebra só entre palavras, e o "   ·   " não encolhe.
  for (const [i, part] of winAnsiSafe(value).split(/( +)/).entries()) {
    if (i % 2 === 0 && line.trim() && font.widthOfTextAtSize(line + part, size) > max) {
      // O separador que ficaria no fim da linha sai.
      draw(line.replace(/[ ·]+$/, ""));
      line = part;
    } else line += part;
  }
  draw(line);
}

function heading(ctx: Ctx, value: string) {
  ctx.y -= 6;
  text(ctx, value, { size: 12, bold: true });
  ensure(ctx, 4);
  ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE.w - MARGIN, y: ctx.y }, thickness: 0.5, color: LINE });
  ctx.y -= 6;
}

/** Texto corrido (as quebras de linha do texto são mantidas). */
function paragraph(ctx: Ctx, value: string, size = 9.5) {
  for (const raw of value.split("\n")) {
    const line = raw.split(/\s+/).filter(Boolean).join(" ");
    if (line) text(ctx, line, { size });
    else ctx.y -= size / 2;
  }
}

/** Altura máxima de uma vista do desenho técnico, em pt. */
const SKETCH_HEIGHT = 250;

/**
 * Desenho técnico: as vistas lado a lado, na mesma escala (a do que mais
 * aperta), com o nome de cada uma embaixo. Espessuras em pt, convertidas para
 * a escala do caminho (o drawSvgPath escala também as linhas).
 */
function sketch(ctx: Ctx, views: SketchView[]) {
  const total = PAGE.w - 2 * MARGIN;
  const gap = 24;
  const slot = (total - gap * (views.length - 1)) / views.length;
  const scale = Math.min(...views.map((v) => Math.min(slot / Math.max(1, v.bounds.maxX - v.bounds.minX), SKETCH_HEIGHT / Math.max(1, v.bounds.maxY - v.bounds.minY))));
  const height = Math.max(...views.map((v) => (v.bounds.maxY - v.bounds.minY) * scale));
  ensure(ctx, height + 24);
  const top = ctx.y - 4;
  views.forEach((v, i) => {
    const w = (v.bounds.maxX - v.bounds.minX) * scale;
    const left = MARGIN + i * (slot + gap) + (slot - w) / 2;
    const at = { x: left - v.bounds.minX * scale, y: top + v.bounds.minY * scale };
    const pt = (n: number) => n / scale; // espessura em pt na escala do caminho
    for (const p of v.pieces) ctx.page.drawSvgPath(sketchPath(p, true), { ...at, scale, borderColor: SOFT, borderWidth: pt(0.4) });
    for (const p of v.outline) ctx.page.drawSvgPath(sketchPath(p, true), { ...at, scale, borderColor: INK, borderWidth: pt(1.2) });
    for (const m of v.marks) {
      if (m.kind === "pesponto") {
        for (const l of m.lines) ctx.page.drawSvgPath(sketchPath(l, false), { ...at, scale, borderColor: INK, borderWidth: pt(0.4), borderDashArray: [pt(2), pt(1.5)] });
      } else if (m.kind === "ziper" && m.invisible) {
        // Invisível: só a costura, em traço longo (sem a faixa dos dentes).
        ctx.page.drawSvgPath(sketchPath(m.axis, false), { ...at, scale, borderColor: INK, borderWidth: pt(0.8), borderDashArray: [pt(3), pt(1.2)] });
      } else if (m.kind === "ziper") {
        ctx.page.drawSvgPath(sketchPath(m.band, true), { ...at, scale, borderColor: INK, borderWidth: pt(0.5) });
        ctx.page.drawSvgPath(sketchPath(m.axis, false), { ...at, scale, borderColor: INK, borderWidth: pt(1), borderDashArray: [pt(0.8), pt(0.8)] });
      } else if (m.kind === "pedraria") {
        for (const s of m.stones) {
          ctx.page.drawCircle({ x: at.x + s.x * scale, y: at.y - s.y * scale, size: Math.max(0.4, m.radius * scale), borderColor: INK, borderWidth: 0.3 });
        }
      } else {
        ctx.page.drawSvgPath(sketchPath(m.corners, true), { ...at, scale, borderColor: SOFT, borderWidth: pt(0.5), borderDashArray: [pt(2), pt(1.5)] });
        const cx = m.corners.reduce((s, p) => s + p.x, 0) / m.corners.length;
        const cy = m.corners.reduce((s, p) => s + p.y, 0) / m.corners.length;
        const label = winAnsiSafe(m.label);
        const size = 6;
        ctx.page.drawText(label, { x: at.x + cx * scale - ctx.font.widthOfTextAtSize(label, size) / 2, y: at.y - cy * scale - size / 2, size, font: ctx.font, color: SOFT });
      }
    }
    for (const c of v.callouts ?? []) {
      ctx.page.drawSvgPath(sketchPath([c.from, c.to], false), { ...at, scale, borderColor: SOFT, borderWidth: pt(0.4), borderDashArray: [pt(1.5), pt(1.5)] });
      const mx = (c.from.x + c.to.x) / 2;
      const my = (c.from.y + c.to.y) / 2;
      const lbl = winAnsiSafe(c.label);
      const sz = 6;
      ctx.page.drawText(lbl, {
        x: c.axis === "horizontal" ? at.x + mx * scale - ctx.font.widthOfTextAtSize(lbl, sz) / 2 : at.x + c.from.x * scale + 3,
        y: c.axis === "horizontal" ? at.y - my * scale - sz - 2 : at.y - my * scale - sz / 2,
        size: sz,
        font: ctx.font,
        color: SOFT,
      });
    }
    const name = v.side === "frente" ? "Frente" : v.side === "costas" ? "Costas" : "Lateral";
    ctx.page.drawText(name, { x: MARGIN + i * (slot + gap) + slot / 2 - ctx.font.widthOfTextAtSize(name, 8) / 2, y: top - height - 20, size: 8, font: ctx.font, color: SOFT });
  });
  ctx.y = top - height - 26;
}

/** Tabela simples: larguras em fração da área útil. */
/** Tabela da peça pronta (Fase 12.11): antes e depois da lavanderia, e a piloto ao lado do molde. */
function garmentSection(ctx: Ctx, chart: GarmentChart) {
  const sizes = chart.sizes;
  const tolWidth = 0.14;
  const sizeWidth = Math.min(0.12, (0.62 - tolWidth) / sizes.length);
  const cols = [
    { title: "Medida", width: 1 - tolWidth - sizeWidth * sizes.length },
    { title: "Tolerância (±)", width: tolWidth, align: "right" as const },
    ...sizes.map((s) => ({ title: s, width: sizeWidth, align: "right" as const })),
  ];
  const value = (mm: number | null | undefined) => (mm == null ? "—" : cm(Math.round(mm)));
  heading(ctx, "Medidas da peça pronta, antes da lavanderia");
  table(ctx, cols, chart.rows.map((r) => [r.name, toleranceCm(r.toleranceMm), ...sizes.map((s) => value(r.bySizeMm[s]))]));
  if (chart.washedBy) {
    heading(ctx, "Medidas da peça pronta, depois da lavanderia");
    table(ctx, cols, chart.rows.map((r) => [r.name, toleranceCm(r.toleranceMm), ...sizes.map((s) => value(r.washedBySizeMm?.[s]))]));
  }
  paragraph(ctx, washedNote(chart), 8.5);
  const pilot = pilotComparison(chart);
  if (chart.pilot && pilot.length > 0) {
    heading(ctx, pilotTitle(chart.pilot));
    table(
      ctx,
      [
        { title: "Medida", width: 0.34 },
        { title: "Molde", width: 0.16, align: "right" as const },
        { title: "Piloto", width: 0.16, align: "right" as const },
        { title: "Diferença", width: 0.34, align: "right" as const },
      ],
      pilot.map((c) => [
        c.name,
        value(c.patternMm),
        value(c.pilotMm),
        c.diffMm === null ? "—" : `${c.diffMm > 0 ? "+" : ""}${value(c.diffMm)}${c.out ? " (fora da tolerância)" : ""}`,
      ]),
    );
  }
  for (const w of chart.warnings) paragraph(ctx, w, 8.5);
}

function table(ctx: Ctx, cols: { title: string; width: number; align?: "right" }[], rows: string[][]) {
  const total = PAGE.w - 2 * MARGIN;
  const draw = (cells: string[], bold: boolean) => {
    ensure(ctx, 14);
    let x = MARGIN;
    cells.forEach((c, i) => {
      const w = cols[i]!.width * total;
      const font = bold ? ctx.bold : ctx.font;
      let value = winAnsiSafe(c);
      while (value.length > 1 && font.widthOfTextAtSize(value, 9) > w - 4) value = value.slice(0, -2) + "…";
      const tw = font.widthOfTextAtSize(value, 9);
      ctx.page.drawText(value, { x: cols[i]!.align === "right" ? x + w - tw - 2 : x + 2, y: ctx.y - 10, size: 9, font, color: bold ? SOFT : INK });
      x += w;
    });
    ctx.y -= 14;
  };
  draw(cols.map((c) => c.title), true);
  for (const r of rows) draw(r, false);
}

/** `valuesHidden`: a ficha de quem não vê valores em reais. As colunas e linhas de dinheiro saem, e uma linha diz por quê. */
export async function exportTechPackPdf(data: TechPackData, opts: { number?: number; valuesHidden?: boolean } = {}): Promise<Uint8Array> {
  const hidden = opts.valuesHidden === true;
  const doc = await PDFDocument.create();
  doc.setTitle(winAnsiSafe(`Ficha técnica - ${data.product.name}`));
  doc.setCreator("Sartelia");
  const ctx: Ctx = {
    doc,
    page: doc.addPage([PAGE.w, PAGE.h]),
    y: PAGE.h - MARGIN,
    font: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };

  const p = data.product;
  const stageLabel = data.stage ? techPackStageLabel(data.stage, data.stageUnfitted) : null;
  text(ctx, "FICHA TÉCNICA" + (opts.number ? ` Nº ${opts.number}` : "") + (stageLabel ? `   ·   ${stageLabel.toUpperCase()}` : ""), { size: 9, color: SOFT });
  text(ctx, `${p.reference ? `${p.reference} · ` : ""}${p.name}`, { size: 18, bold: true });
  text(
    ctx,
    [
      p.collection && `Coleção ${p.collection}`,
      `Status: ${PRODUCT_STATUS_PT[p.status] ?? p.status}`,
      p.sourcingMode && SOURCING_MODE_PT[p.sourcingMode],
      `Molde ${data.pattern.name}, versão ${data.pattern.version}`,
      p.reissuedFrom && `Reedição de: ${p.reissuedFrom.reference ? `${p.reissuedFrom.reference} · ` : ""}${p.reissuedFrom.name}${p.reissuedFrom.fabricChanged ? " (troca de tecido)" : ""}`,
    ]
      .filter(Boolean)
      .join("   ·   "),
    { color: SOFT },
  );
  text(ctx, `Grade: ${data.pattern.sizes.join(", ")} (base ${data.pattern.baseSize})   ·   Gerada em ${brDayOf(data.generatedAt)}`, {
    color: SOFT,
  });
  if (hidden) text(ctx, VALUES_HIDDEN_NOTE, { size: 9, color: SOFT });
  const blocksText = techPackBlocksText(data.pattern.blocks);
  if (blocksText) text(ctx, blocksText, { size: 9, color: SOFT });
  const stageMissing = data.stage === "piloto" ? stageMissingText(data.stageMissing ?? []) : null;
  if (stageMissing) text(ctx, stageMissing, { size: 9, bold: true });

  const drawing = readFlatSketch(data.sketch);
  if (drawing && drawing.views.length > 0) {
    heading(ctx, "Desenho técnico");
    sketch(ctx, drawing.views);
    if (drawing.skipped.length > 0) text(ctx, `Fora do desenho (partes laterais ou sem posição): ${drawing.skipped.join(", ")}.`, { size: 8, color: SOFT });
  }

  if (data.technicalDescription) {
    heading(ctx, "Descrição técnica");
    paragraph(ctx, data.technicalDescription);
  }

  heading(ctx, "Peças");
  const base = data.pattern.baseSize;
  table(
    ctx,
    [
      { title: "Peça", width: 0.34 },
      { title: "Corte", width: 0.18 },
      { title: `Largura (${base})`, width: 0.16, align: "right" },
      { title: `Comprimento (${base})`, width: 0.17, align: "right" },
      { title: `Área (${base})`, width: 0.15, align: "right" },
    ],
    data.pieces.map((pc) => {
      const m = pc.bySize[base];
      return [
        pc.fabricRole && pc.fabricRole !== "principal" ? `${pc.name} (${pc.fabricRole})` : pc.name,
        `${pc.quantity}×${pc.quantity === 2 ? " (par)" : ""}${pc.onFold ? " na dobra" : ""}`,
        m ? cm(m.widthMm) : "—",
        m ? cm(m.lengthMm) : "—",
        m ? squareMeters(m.cutAreaMm2) : "—",
      ];
    }),
  );

  heading(ctx, "Tecido");
  const f = data.fabric;
  if (!f) text(ctx, "Nenhum tecido ligado ao produto.", { color: SOFT });
  else {
    text(ctx, `${f.name}${f.composition ? ` · ${f.composition}` : ""}`, { bold: true });
    const yieldMPerKg = f.widthMm && f.weightGsm ? Math.round((1_000_000 / (f.widthMm * f.weightGsm)) * 100) / 100 : null;
    text(
      ctx,
      [
        f.widthMm && `Largura útil ${cm(f.widthMm)}`,
        f.weightGsm && `${f.weightGsm} g/m²`,
        yieldMPerKg && `Rendimento ${String(yieldMPerKg).replace(".", ",")} m/kg`,
        !hidden && f.priceCents != null && `${money(f.priceCents)} por metro`,
        !hidden && f.pricePerKgCents != null && `${money(f.pricePerKgCents)} por kg`,
        (f.shrinkageWarpPct != null || f.shrinkageWeftPct != null) &&
          `Encolhimento: urdume ${String(f.shrinkageWarpPct ?? 0).replace(".", ",")}% · trama ${String(f.shrinkageWeftPct ?? 0).replace(".", ",")}%`,
      ]
        .filter(Boolean)
        .join("   ·   ") || (hidden ? "Sem largura ou gramatura cadastradas." : "Sem largura, gramatura ou preço cadastrados."),
      { color: SOFT },
    );
  }

  heading(ctx, `Consumo por tamanho (${consumptionSource(data.consumption)})`);
  table(
    ctx,
    [
      { title: "Tamanho", width: 0.16 },
      { title: "Área das peças", width: 0.2, align: "right" },
      { title: "Tecido", width: 0.18, align: "right" },
      { title: "Peso", width: 0.14, align: "right" },
      ...(hidden
        ? []
        : [
            { title: "Custo tecido", width: 0.16, align: "right" as const },
            { title: "Material total", width: 0.16, align: "right" as const },
          ]),
    ],
    data.pattern.sizes.map((s) => {
      const c = data.consumption.bySize[s]!;
      return [s, squareMeters(c.areaMm2), meters(c.meters), grams(c.weightG), ...(hidden ? [] : [money(c.fabricCents), money(data.materialCentsBySize[s] ?? null)])];
    }),
  );
  text(
    ctx,
    consumptionNote(data.consumption),
    { size: 8, color: SOFT },
  );
  if (data.consumptionStages && (data.consumptionStages.estimatedBaseMeters != null || data.consumptionStages.pilotMeters != null || data.consumptionStages.nestingBaseMeters != null)) {
    const cs = data.consumptionStages;
    text(
      ctx,
      `Comparativo em 3 estágios (base ${data.pattern.baseSize}): Estimado ${meters(cs.estimatedBaseMeters)} · Piloto ${meters(cs.pilotMeters)} · Encaixe ${meters(cs.nestingBaseMeters)}${cs.nestingWastePct != null ? ` (desperdício ${String(cs.nestingWastePct).replace(".", ",")}%${cs.highWasteAlert ? ` - ALERTA: ${wasteAlertText(cs)}` : ""})` : ""}`,
      { size: 8, bold: cs.highWasteAlert, color: cs.highWasteAlert ? INK : SOFT },
    );
  }

  heading(ctx, "Aviamentos");
  if (data.trims.length === 0) text(ctx, "Nenhum aviamento cadastrado.", { color: SOFT });
  else {
    table(
      ctx,
      [
        { title: "Item", width: 0.46 },
        { title: "Quantidade", width: 0.18, align: "right" },
        ...(hidden
          ? []
          : [
              { title: "Preço unitário", width: 0.18, align: "right" as const },
              { title: "Total", width: 0.18, align: "right" as const },
            ]),
      ],
      data.trims.map((t) => [t.name, `${String(t.quantity).replace(".", ",")} ${t.unit}`, ...(hidden ? [] : [money(t.unitPriceCents), money(t.totalCents)])]),
    );
    if (!hidden) text(ctx, `Total de aviamentos: ${money(data.trimsCents)}`, { bold: true, x: PAGE.w - MARGIN - 160 });
  }

  if (data.product.mixTier || (!hidden && (data.product.targetPriceCents != null || data.product.costCeilingCents != null))) {
    heading(ctx, hidden ? "Categoria no mix" : "Mix, preço-alvo e teto de custo");
    const tierLabel = data.product.mixTier === "basico" ? "Básico" : data.product.mixTier === "elaborado" ? "Elaborado" : data.product.mixTier === "fashion" ? "Fashion" : null;
    text(
      ctx,
      [
        tierLabel && `Categoria: ${tierLabel}`,
        !hidden && data.product.targetPriceCents != null && `Preço-alvo de venda: ${money(data.product.targetPriceCents)}`,
        !hidden && data.product.costCeilingCents != null && `Teto de custo industrial: ${money(data.product.costCeilingCents)}`,
      ]
        .filter(Boolean)
        .join("   ·   "),
      { color: SOFT },
    );
  }

  if (hidden && data.operations?.wastePct != null) {
    heading(ctx, "Perda de corte");
    text(ctx, `${String(data.operations.wastePct).replace(".", ",")}%`, { color: SOFT });
  }

  if (!hidden && data.operations) {
    heading(ctx, "Custos operacionais e custo industrial");
    const op = data.operations;
    text(
      ctx,
      [
        op.sewingCents != null && `Costura / facção: ${money(op.sewingCents)}${op.sewingFromMinutes ? " (pelo minuto costurado)" : ""}`,
        op.laundryCents != null && `Lavanderia / beneficiamento: ${money(op.laundryCents)}`,
        op.wastePct != null && `Perda de corte: ${String(op.wastePct).replace(".", ",")}%`,
      ]
        .filter(Boolean)
        .join("   ·   "),
      { color: SOFT },
    );
    table(
      ctx,
      [
        { title: "Tamanho", width: 0.25 },
        { title: "Material (tecido + aviamentos)", width: 0.37, align: "right" },
        { title: "Custo industrial total", width: 0.38, align: "right" },
      ],
      data.pattern.sizes.map((s) => [s, money(data.materialCentsBySize[s] ?? null), money(op.totalCentsBySize[s] ?? null)]),
    );
    const ceiling = data.product.costCeilingCents;
    if (ceiling != null) {
      const baseCost = op.totalCentsBySize[data.pattern.baseSize] ?? null;
      if (baseCost != null && baseCost > ceiling) {
        text(
          ctx,
          `Atenção: o custo industrial no tamanho-base (${data.pattern.baseSize}: ${money(baseCost)}) passou em ${money(baseCost - ceiling)} o teto de custo (${money(ceiling)}).`,
          { size: 9, bold: true },
        );
      }
    }
  }

  if (data.operationalSequence && data.operationalSequence.length > 0) {
    heading(ctx, "Sequência operacional de costura e minuto costurado");
    const ms = data.minuteCostSummary;
    if (ms) {
      text(
        ctx,
        [
          `Tempo padrão total: ${String(ms.totalMinutes).replace(".", ",")} min`,
          !hidden && ms.minuteCostCents != null && `Custo-minuto da fábrica: ${money(ms.minuteCostCents)}/min`,
          !hidden && ms.calculatedSewingCents != null && `Custo pelo minuto costurado: ${money(ms.calculatedSewingCents)}/peça`,
        ]
          .filter(Boolean)
          .join("   ·   "),
        { color: SOFT },
      );
      if (!hidden && ms.belowMinuteCostAlert) {
        text(
          ctx,
          `Atenção: o valor de costura informado (${money(data.operations?.sewingCents ?? 0)}/peça) está ${money(ms.deficitPerPieceCents)} abaixo do custo-minuto para ${String(ms.totalMinutes).replace(".", ",")} min de costura (${money(ms.calculatedSewingCents)}/peça).`,
          { size: 9, bold: true },
        );
      }
    }
    table(
      ctx,
      [
        { title: "#", width: 0.08 },
        { title: "Operação de costura", width: 0.42 },
        { title: "Máquina", width: 0.24 },
        { title: "Margem", width: 0.13, align: "right" },
        { title: "Tempo (min)", width: 0.13, align: "right" },
      ],
      data.operationalSequence.map((st) => [
        String(st.order),
        st.notes ? `${st.operation} (${st.notes})` : st.operation,
        st.machine,
        st.seamAllowanceCm != null ? `${String(st.seamAllowanceCm).replace(".", ",")} cm` : "—",
        String(st.timeMinutes).replace(".", ","),
      ]),
    );
  }

  if (data.sizeChart && data.sizeChart.rows.length > 0 && data.sizeChart.sizes.length > 0) {
    heading(ctx, `Tabela de medidas e tolerâncias de auditoria (${data.sizeChart.name})`);
    const sizes = data.sizeChart.sizes;
    const tolWidth = 0.14;
    const sizeWidth = Math.min(0.12, (0.62 - tolWidth) / sizes.length);
    const firstWidth = 1 - tolWidth - sizeWidth * sizes.length;
    table(
      ctx,
      [
        { title: "Medida", width: firstWidth },
        { title: "Tolerância (±)", width: tolWidth, align: "right" as const },
        ...sizes.map((s) => ({ title: s, width: sizeWidth, align: "right" as const })),
      ],
      data.sizeChart.rows.map((r) => [
        r.name,
        toleranceCm(defaultMeasurementToleranceMm(r.name, r.toleranceMm)),
        ...sizes.map((s) => (r.bySizeMm[s] != null ? `${cm(r.bySizeMm[s]!)}${r.estimatedSizes?.includes(s) ? " *" : ""}` : "—")),
      ]),
    );
    const guessed = sizeChartEstimateNote(data.sizeChart);
    if (guessed) text(ctx, `* ${guessed}`, { size: 9, color: INK });
  }

  if (data.garmentChart) garmentSection(ctx, data.garmentChart);

  const shrinkText = patternShrinkageText(data);
  if (shrinkText) {
    heading(ctx, "Encolhimento do molde");
    text(ctx, shrinkText, { size: 9, color: data.patternShrinkage?.matchesFabric === false ? INK : SOFT });
  }

  if (f && (f.shrinkageWarpPct == null || f.shrinkageWeftPct == null)) {
    heading(ctx, "Aviso de encolhimento");
    text(
      ctx,
      `O tecido ${f.name} está sem encolhimento completo (urdume e trama). Confira o teste de lavanderia antes do corte.`,
      { size: 9, color: SOFT },
    );
  }

  if (data.colorways && data.colorways.length > 0) {
    heading(ctx, "Variantes de cor");
    for (const cw of data.colorways) {
      const grade = data.pattern.sizes
        .map((s) => `${s}: ${cw.quantities[s] ?? 0}`)
        .join(" · ");
      const totalPecas = data.pattern.sizes.reduce((sum, s) => sum + (cw.quantities[s] ?? 0), 0);
      text(ctx, `${cw.name}${cw.colorHex ? ` (${cw.colorHex})` : ""} — ${totalPecas} pçs (${grade})`, { bold: true });
      const details = [
        cw.mainFabric && `Tecido: ${cw.mainFabric}`,
        cw.lining && `Forro: ${cw.lining}`,
        cw.zipper && `Zíper: ${cw.zipper}`,
        cw.biasTape && `Viés: ${cw.biasTape}`,
        cw.thread && `Linha: ${cw.thread}`,
        cw.labDipStatus && `Lab-dip: ${cw.labDipStatus}`,
        cw.strikeOffStatus && cw.strikeOffStatus !== "dispensado" && `Strike-off: ${cw.strikeOffStatus}`,
        cw.homologationNotes && `Homologação: ${cw.homologationNotes}`,
        cw.careWarnings && `Aviso: ${cw.careWarnings}`,
      ]
        .filter(Boolean)
        .join("   ·   ");
      if (details) paragraph(ctx, details);
    }
  }

  if (p.surfaceBriefing?.trim() || p.laundryBriefing?.trim()) {
    heading(ctx, "Briefing de estampa / superfície e lavanderia");
    if (p.surfaceBriefing?.trim()) {
      text(ctx, "Superfície / Estamparia / Bordado:", { bold: true });
      paragraph(ctx, p.surfaceBriefing.trim());
    }
    if (p.laundryBriefing?.trim()) {
      text(ctx, "Lavanderia / Beneficiamento:", { bold: true });
      paragraph(ctx, p.laundryBriefing.trim());
    }
  }

  if (data.fittings && data.fittings.length > 0) {
    heading(ctx, "Diário de provas de caimento");
    for (const ft of data.fittings) {
      const res = ft.result === "aprovada" ? "Aprovada" : ft.result === "ajustar" ? "Ajustar" : "Descartar";
      text(ctx, `${ft.number}a prova${ft.size ? ` (${ft.size})` : ""} · ${res} · ${brDay(ft.fittedOn)}`, { bold: true });
      const resumo = [...ft.notes.map((n) => `${n.label}: ${n.text}`), ft.note].filter(Boolean).join(" · ");
      if (resumo) paragraph(ctx, resumo);
    }
  }

  if (data.seals && data.seals.length > 0) {
    heading(ctx, "Revisões do lacre da piloto");
    for (const s of data.seals) {
      const acao = s.action === "lacre" ? "Piloto lacrada" : "Piloto destravada";
      text(ctx, `Revisão ${s.revision} · ${acao}${s.reason ? ` — ${s.reason}` : ""}`, { size: 9, color: SOFT });
    }
  }

  return doc.save();
}
