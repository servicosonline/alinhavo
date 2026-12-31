import { brDay, brDayOf } from "./dates";
import { consumptionSource, crossGrainNote, defaultMeasurementToleranceMm, otherRolesNote, patternShrinkageText, pilotComparison, pilotTitle, sizeChartEstimateNote, SOURCING_MODE_PT, stageMissingText, techPackBlocksText, techPackStageLabel, type TechPackData, VALUES_HIDDEN_NOTE, washedNote, wasteAlertText } from "./tech-pack";

// ---------------------------------------------------------------------------
// Exportação da Ficha Técnica em planilha Excel (.xlsx — OOXML SpreadsheetML)
// Sem dependências externas: gera o pacote ZIP (método STORE, CRC-32 IEEE) puro
// em Uint8Array, compatível com Excel, LibreOffice Calc e Google Sheets.
// ---------------------------------------------------------------------------

export type CellValue = string | number | null | undefined;

export interface SheetSpec {
  name: string;
  rows: CellValue[][];
}

const UTF8 = new TextEncoder();

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Remove caracteres de controle inválidos em XML 1.0
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function colLetters(index0: number): string {
  let n = index0 + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildWorksheetXml(rows: CellValue[][]): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    "  <sheetData>",
  ];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const rowNum = r + 1;
    const cells: string[] = [];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (v === null || v === undefined || v === "") continue;
      const ref = `${colLetters(c)}${rowNum}`;
      const styleAttr = r === 0 ? ' s="1"' : "";
      if (typeof v === "number" && Number.isFinite(v)) {
        cells.push(`<c r="${ref}"${styleAttr}><v>${v}</v></c>`);
      } else {
        cells.push(`<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${xmlEscape(String(v))}</t></is></c>`);
      }
    }
    lines.push(`    <row r="${rowNum}">${cells.join("")}</row>`);
  }
  lines.push("  </sheetData>", "</worksheet>");
  return lines.join("\n");
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function sanitizeSheetName(name: string, index: number): string {
  const clean = name.replace(/[\\/?*\[\]:]/g, " ").trim().slice(0, 31);
  return clean || `Aba ${index + 1}`;
}

/** Empacota arquivos em um ZIP (método STORE = 0) válido para OOXML (.xlsx). */
export function packZipStore(files: { path: string; data: Uint8Array }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = UTF8.encode(f.path);
    const crc = crc32(f.data);
    const size = f.data.length;

    const local = new Uint8Array(30 + nameBytes.length + size);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(f.data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

const centsToReais = (c: number | null | undefined): number | null => (c == null ? null : Math.round(c) / 100);

/**
 * Monta as abas estruturadas da Ficha Técnica para exportação em planilha. `valuesHidden`: a ficha de quem não vê valores
 * em reais; as linhas e colunas de dinheiro saem, e uma linha diz por quê.
 */
export function techPackSheets(data: TechPackData, opts: { number?: number; valuesHidden?: boolean } = {}): SheetSpec[] {
  const hidden = opts.valuesHidden === true;
  const ifShown = <T,>(cells: T[]): T[] => (hidden ? [] : cells);
  const p = data.product;
  const f = data.fabric;
  const op = data.operations;
  const tierLabel =
    p.mixTier === "basico" ? "Básico" : p.mixTier === "elaborado" ? "Elaborado" : p.mixTier === "fashion" ? "Fashion" : null;

  const resumoRows: CellValue[][] = [
    ["Campo", "Valor"],
    ["Ficha técnica nº", opts.number ?? null],
    ["Gerada em", brDayOf(data.generatedAt)],
    ...(hidden ? [["Valores", VALUES_HIDDEN_NOTE]] : []),
    ["Estágio da ficha", data.stage ? techPackStageLabel(data.stage, data.stageUnfitted) : "—"],
    ["Falta para a definitiva", (data.stage === "piloto" && stageMissingText(data.stageMissing ?? [])) || "—"],
    ["Referência", p.reference ?? "—"],
    ["Produto", p.name],
    ["Estágio", p.status],
    ["Origem de produção", SOURCING_MODE_PT[p.sourcingMode ?? "propria"]],
    ["Briefing de estampa / superfície", p.surfaceBriefing?.trim() || "—"],
    ["Briefing de lavanderia", p.laundryBriefing?.trim() || "—"],
    ["Reedição de", p.reissuedFrom ? `${p.reissuedFrom.reference ? `${p.reissuedFrom.reference} · ` : ""}${p.reissuedFrom.name}` : "—"],
    ["Troca de tecido na reedição", p.reissuedFrom ? (p.reissuedFrom.fabricChanged ? "Sim" : "Não") : "—"],
    [hidden ? "Consumo que vale" : "Consumo que vale no custo", consumptionSource(data.consumption)],
    ["Peças no contrafio", data.consumption.method === "nesting" ? (crossGrainNote(data.consumption.marker) ?? "Não") : "—"],
    ["Consumo estimado base (m)", data.consumptionStages?.estimatedBaseMeters ?? null],
    ["Consumo medido na piloto (m)", data.consumptionStages?.pilotMeters ?? p.pilotConsumptionM ?? null],
    ["Consumo no encaixe base (m)", data.consumptionStages?.nestingBaseMeters ?? null],
    ["Desperdício no encaixe (%)", data.consumptionStages?.nestingWastePct ?? null],
    ["Alerta de desperdício", data.consumptionStages ? (wasteAlertText(data.consumptionStages) ?? "Não") : "—"],
    ["Coleção", p.collection ?? "—"],
    ["Categoria no mix", tierLabel ?? "—"],
    ...ifShown<CellValue[]>([
      ["Preço-alvo de venda (R$)", centsToReais(p.targetPriceCents)],
      ["Teto de custo industrial (R$)", centsToReais(p.costCeilingCents)],
    ]),
    ["Molde", data.pattern.name],
    ["Versão do molde", data.pattern.version],
    ["Tamanho-base", data.pattern.baseSize],
    ["Grade", data.pattern.sizes.join(", ")],
    ...(data.pattern.blocks ? [["Blocos", techPackBlocksText(data.pattern.blocks) ?? "—"]] : []),
    ["Tecido", f?.name ?? "Não informado"],
    ["Composição", f?.composition ?? "—"],
    ["Largura útil (cm)", f?.widthMm != null ? Math.round((f.widthMm / 10) * 10) / 10 : null],
    ["Gramatura (g/m²)", f?.weightGsm ?? null],
    ...ifShown<CellValue[]>([
      ["Preço do tecido por metro (R$)", centsToReais(f?.priceCents)],
      ["Preço do tecido por kg (R$)", centsToReais(f?.pricePerKgCents)],
    ]),
    ["Encolhimento urdume (%)", f?.shrinkageWarpPct ?? null],
    ["Encolhimento trama (%)", f?.shrinkageWeftPct ?? null],
    ["Encolhimento do molde", patternShrinkageText(data) ?? "—"],
    ...ifShown<CellValue[]>([
      [op?.sewingFromMinutes ? "Costura / facção, pelo minuto costurado (R$/peça)" : "Costura / facção (R$/peça)", centsToReais(op?.sewingCents)],
    ]),
    ["Tempo padrão de costura (min)", data.minuteCostSummary?.totalMinutes ?? null],
    ...ifShown<CellValue[]>([
      ["Custo-minuto da fábrica (R$/min)", centsToReais(data.minuteCostSummary?.minuteCostCents)],
      ["Custo calculado pelo minuto costurado (R$/peça)", centsToReais(data.minuteCostSummary?.calculatedSewingCents)],
      ["Alerta abaixo do custo-minuto", data.minuteCostSummary ? (data.minuteCostSummary.belowMinuteCostAlert ? "Sim" : "Não") : "—"],
      ["Lavanderia / beneficiamento (R$/peça)", centsToReais(op?.laundryCents)],
    ]),
    ["Perda operacional de corte (%)", op?.wastePct ?? null],
    ...ifShown<CellValue[]>([["Total de aviamentos (R$/peça)", centsToReais(data.trimsCents)]]),
    ["Descrição técnica", data.technicalDescription ?? "—"],
  ];

  const pecasRows: CellValue[][] = [
    ["Peça", "Matéria-prima", "Quantidade", "Dobra", ...data.pattern.sizes.map((s) => `Área ${s} (cm²)`)],
    ...data.pieces.map((pc) => [
      pc.name,
      pc.fabricRole ?? "principal",
      pc.quantity,
      pc.onFold ? "Na dobra" : "Simples",
      ...data.pattern.sizes.map((s) => (pc.bySize[s] ? Math.round(pc.bySize[s]!.cutAreaMm2 / 100) : null)),
    ]),
  ];

  const consumoRows: CellValue[][] = [
    [
      "Tamanho",
      "Consumo tecido (m)",
      "Peso tecido (g)",
      ...ifShown(["Custo tecido (R$)", "Aviamentos (R$)", "Material total (R$)", "Costura (R$)", "Lavanderia (R$)", "Custo industrial total (R$)"]),
    ],
    ...data.pattern.sizes.map((s) => {
      const c = data.consumption.bySize[s];
      return [
        s,
        c?.meters != null ? Math.round(c.meters * 1000) / 1000 : null,
        c?.weightG != null ? Math.round(c.weightG) : null,
        ...ifShown([
          centsToReais(c?.fabricCents),
          centsToReais(data.trimsCents),
          centsToReais(data.materialCentsBySize[s]),
          centsToReais(op?.sewingCents),
          centsToReais(op?.laundryCents),
          centsToReais(op?.totalCentsBySize[s] ?? data.materialCentsBySize[s]),
        ]),
      ];
    }),
    ...(otherRolesNote(data.consumption) ? [[otherRolesNote(data.consumption)]] : []),
  ];

  const aviamentosRows: CellValue[][] = [
    ["Item", "Quantidade", "Unidade", ...ifShown(["Preço unitário (R$)", "Total (R$)"])],
    ...data.trims.map((t) => [t.name, t.quantity, t.unit, ...ifShown([centsToReais(t.unitPriceCents), centsToReais(t.totalCents)])]),
    ...ifShown<CellValue[]>([["Total de aviamentos", null, null, null, centsToReais(data.trimsCents)]]),
  ];

  const sheets: SheetSpec[] = [
    { name: "Resumo e Tecido", rows: resumoRows },
    { name: hidden ? "Consumo" : "Consumo e Custos", rows: consumoRows },
    { name: "Aviamentos", rows: aviamentosRows },
    { name: "Peças do Molde", rows: pecasRows },
  ];

  if (data.colorways && data.colorways.length > 0) {
    sheets.push({
      name: "Variantes de Cor",
      rows: [
        [
          "Cor",
          "Hex",
          "Tecido principal",
          "Forro",
          "Zíper",
          "Viés",
          "Linha",
          "Lab-dip (cor)",
          "Strike-off (estampa)",
          "Notas de homologação",
          "Avisos de corte/facção",
          ...data.pattern.sizes.map((s) => `Qtd ${s}`),
          "Total peças",
        ],
        ...data.colorways.map((cw) => [
          cw.name,
          cw.colorHex ?? "—",
          cw.mainFabric ?? data.fabric?.name ?? "—",
          cw.lining ?? "—",
          cw.zipper ?? "—",
          cw.biasTape ?? "—",
          cw.thread ?? "—",
          cw.labDipStatus ?? "pendente",
          cw.strikeOffStatus ?? "dispensado",
          cw.homologationNotes ?? "—",
          cw.careWarnings ?? "—",
          ...data.pattern.sizes.map((s) => cw.quantities[s] ?? 0),
          data.pattern.sizes.reduce((sum, s) => sum + (cw.quantities[s] ?? 0), 0),
        ]),
      ],
    });
  }

  if (data.sizeChart && data.sizeChart.rows.length > 0) {
    const sc = data.sizeChart;
    const guessed = sizeChartEstimateNote(sc);
    sheets.push({
      name: "Tabela de Medidas",
      rows: [
        ["Medida (cm)", "Tolerância ± (cm)", ...sc.sizes],
        ...sc.rows.map((r) => [
          r.name,
          Math.round((defaultMeasurementToleranceMm(r.name, r.toleranceMm) / 10) * 10) / 10,
          ...sc.sizes.map((s) => (r.bySizeMm[s] != null ? Math.round((r.bySizeMm[s]! / 10) * 10) / 10 : null)),
        ]),
        ...(guessed ? [[], [guessed]] : []),
      ],
    });
  }

  if (data.garmentChart) {
    const gc = data.garmentChart;
    const inCm = (mm: number | null | undefined) => (mm == null ? null : Math.round(mm) / 10);
    const head = ["Medida da peça pronta (cm)", "Tolerância ± (cm)", ...gc.sizes];
    const pilot = pilotComparison(gc);
    sheets.push({
      name: "Peça Pronta",
      rows: [
        ["Antes da lavanderia"],
        head,
        ...gc.rows.map((r) => [r.name, r.toleranceMm / 10, ...gc.sizes.map((s) => inCm(r.bySizeMm[s]))]),
        [],
        [washedNote(gc)],
        ...(gc.washedBy ? [head, ...gc.rows.map((r) => [r.name, r.toleranceMm / 10, ...gc.sizes.map((s) => inCm(r.washedBySizeMm?.[s]))])] : []),
        ...(gc.pilot && pilot.length > 0
          ? [
              [],
              [pilotTitle(gc.pilot)],
              ["Medida (cm)", "Molde", "Piloto", "Diferença", "Situação"],
              ...pilot.map((c) => [c.name, inCm(c.patternMm), inCm(c.pilotMm), inCm(c.diffMm), c.diffMm === null ? "—" : c.out ? "Fora da tolerância" : "Dentro"]),
            ]
          : []),
        ...(gc.warnings.length > 0 ? [[], ...gc.warnings.map((w) => [w])] : []),
      ],
    });
  }

  if (data.operationalSequence && data.operationalSequence.length > 0) {
    sheets.push({
      name: "Sequencia Operacional",
      rows: [
        ["Ordem", "Operação de costura", "Máquina", "Margem de costura (cm)", "Tempo padrão (min)", "Observações"],
        ...data.operationalSequence.map((st) => [
          st.order,
          st.operation,
          st.machine,
          st.seamAllowanceCm ?? null,
          st.timeMinutes,
          st.notes ?? "—",
        ]),
        [
          null,
          "TOTAL",
          null,
          null,
          data.minuteCostSummary?.totalMinutes ?? data.operationalSequence.reduce((s, st) => s + st.timeMinutes, 0),
          !hidden && data.minuteCostSummary?.calculatedSewingCents != null
            ? `Custo pelo minuto costurado: R$ ${(data.minuteCostSummary.calculatedSewingCents / 100).toFixed(2).replace(".", ",")}`
            : null,
        ],
      ],
    });
  }

  if ((data.fittings && data.fittings.length > 0) || (data.seals && data.seals.length > 0)) {
    const histRows: CellValue[][] = [["Tipo", "Rodada / Revisão", "Data", "Tamanho", "Resultado / Ação", "Observações"]];
    for (const ft of data.fittings ?? []) {
      const notes = [...ft.notes.map((n) => `${n.label}: ${n.text}`), ft.note].filter(Boolean).join(" | ");
      histRows.push(["Prova de caimento", ft.number, brDay(ft.fittedOn), ft.size ?? "—", ft.result, notes]);
    }
    for (const sl of data.seals ?? []) {
      histRows.push(["Lacre da piloto", sl.revision, brDayOf(sl.createdAt), "—", sl.action, sl.reason ?? "—"]);
    }
    sheets.push({ name: "Provas e Lacre", rows: histRows });
  }

  return sheets;
}

/** Gera o arquivo `.xlsx` (OOXML) completo em memória. */
export function exportTechPackXlsx(data: TechPackData, opts: { number?: number; valuesHidden?: boolean } = {}): Uint8Array {
  const sheets = techPackSheets(data, opts);

  const contentTypes = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '  <Default Extension="xml" ContentType="application/xml"/>',
    '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ...sheets.map(
      (_, i) =>
        `  <Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    ),
    "</Types>",
  ].join("\n");

  const rootRels = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    "</Relationships>",
  ].join("\n");

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    "  <sheets>",
    ...sheets.map(
      (s, i) => `    <sheet name="${xmlEscape(sanitizeSheetName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    ),
    "  </sheets>",
    "</workbook>",
  ].join("\n");

  const wbRels = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    ...sheets.map(
      (_, i) =>
        `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    ),
    `  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    "</Relationships>",
  ].join("\n");

  const stylesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '  <fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts>',
    '  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
    '  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
    '  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '  <cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>',
    "</styleSheet>",
  ].join("\n");

  const files: { path: string; data: Uint8Array }[] = [
    { path: "[Content_Types].xml", data: UTF8.encode(contentTypes) },
    { path: "_rels/.rels", data: UTF8.encode(rootRels) },
    { path: "xl/workbook.xml", data: UTF8.encode(workbookXml) },
    { path: "xl/_rels/workbook.xml.rels", data: UTF8.encode(wbRels) },
    { path: "xl/styles.xml", data: UTF8.encode(stylesXml) },
    ...sheets.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      data: UTF8.encode(buildWorksheetXml(s.rows)),
    })),
  ];

  return packZipStore(files);
}
