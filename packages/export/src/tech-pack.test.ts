import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildTechPack, consumptionNote, crossGrainNote, consumptionSource, ESTIMATED_EFFICIENCY, hasCutGrade, meters, money, otherRolesNote, patternShrinkageText, sizeChartEstimateNote, stageMissingText, techPackBlocksText, techPackStageInfo, techPackStageLabel, type TechPackColorway, type TechPackInput, wasteAlertText } from "./tech-pack";
import { exportTechPackPdf, winAnsiSafe } from "./tech-pack-pdf";

function input(overrides: Partial<TechPackInput> = {}): TechPackInput {
  return {
    generatedAt: "2026-11-14T15:00:00.000Z",
    product: { reference: "SAI-001", name: "Saia base", status: "aprovado", collection: "Verão 2027" },
    pattern: { name: "Saia base", version: 3, document: saia() },
    fabric: { name: "Sarja", composition: "98% algodão", widthMm: 1500, weightGsm: 280, priceCents: 3990 },
    trims: [
      { name: "Zíper 18 cm", quantity: 1, unit: "un", unitPriceCents: 250 },
      { name: "Botão", quantity: 2, unit: "un", unitPriceCents: 35 },
      { name: "Etiqueta", quantity: 1, unit: "un", unitPriceCents: null },
    ],
    ...overrides,
  };
}

describe("ficha técnica", () => {
  it("consumo = área ÷ aproveitamento ÷ largura; peso pela gramatura; custo pelo preço", () => {
    const data = buildTechPack(input());
    const m = data.consumption.bySize.M!;
    const expected = m.areaMm2 / ESTIMATED_EFFICIENCY / 1500 / 1000;
    expect(m.meters).toBeCloseTo(expected, 3);
    expect(m.weightG).toBeCloseTo(expected * 1.5 * 280, 0);
    expect(m.fabricCents).toBe(Math.round(expected * 3990));
    // Aviamentos: 250 + 2 × 35; a etiqueta sem preço não soma.
    expect(data.trimsCents).toBe(320);
    expect(data.trims[2]!.totalCents).toBeNull();
    expect(data.materialCentsBySize.M).toBe(m.fabricCents! + 320);
  });

  it("todos os tamanhos da grade, maiores gastam mais; peças com quantidade e dobra", () => {
    const data = buildTechPack(input());
    expect(Object.keys(data.consumption.bySize)).toEqual(data.pattern.sizes);
    const [p, , g] = data.pattern.sizes.map((s) => data.consumption.bySize[s]!.areaMm2);
    expect(g!).toBeGreaterThan(p!);
    expect(data.pieces.length).toBe(saia().pieces.length);
    expect(data.pieces[0]!.bySize.M!.cutAreaMm2).toBeGreaterThan(0);
  });

  it("sem tecido (ou sem largura/preço): consumo em área, o resto fica em branco", () => {
    const sem = buildTechPack(input({ fabric: null }));
    expect(sem.consumption.bySize.M!.areaMm2).toBeGreaterThan(0);
    expect(sem.consumption.bySize.M!.meters).toBeNull();
    expect(sem.materialCentsBySize.M).toBeNull();
    const semPreco = buildTechPack(input({ fabric: { name: "Malha", composition: null, widthMm: 1600, weightGsm: null, priceCents: null } }));
    expect(semPreco.consumption.bySize.M!.meters).not.toBeNull();
    expect(semPreco.consumption.bySize.M!.weightG).toBeNull();
    expect(semPreco.consumption.bySize.M!.fabricCents).toBeNull();
  });

  it("forro e entretela não entram nos metros nem no custo do tecido principal, e a ficha avisa", () => {
    const com = saia();
    com.pieces.push({ ...com.pieces[0]!, id: "forro", name: "Forro", fabricRole: "forro" }, { ...com.pieces[0]!, id: "cos", name: "Cós", fabricRole: "entretela" });
    const marker = { number: 3, widthMm: 1500, lengthMm: 2400, efficiency: 0.86 };
    for (const extra of [{}, { marker }]) {
      const so = buildTechPack(input(extra));
      const data = buildTechPack(input({ ...extra, pattern: { name: "Saia base", version: 3, document: com } }));
      expect(data.consumption.bySize).toEqual(so.consumption.bySize);
      expect(data.materialCentsBySize).toEqual(so.materialCentsBySize);
      expect(data.consumptionStages).toEqual(so.consumptionStages);
      expect(data.pieces).toHaveLength(so.pieces.length + 2);
      expect(data.consumption.otherRoles).toEqual(["forro", "entretela"]);
      expect(consumptionNote(data.consumption)).toMatch(/não inclui forro e entretela/);
      expect("otherRoles" in so.consumption).toBe(false);
      expect(otherRolesNote(so.consumption)).toBeNull();
    }
    const soForro = saia();
    soForro.pieces = soForro.pieces.map((p) => ({ ...p, fabricRole: "forro" as const }));
    expect(buildTechPack(input({ pattern: { name: "F", version: 1, document: soForro } })).consumption.bySize.M).toMatchObject({ areaMm2: 0, meters: null, fabricCents: null });
  });

  it("com risco do Encaixe na largura do tecido: aproveitamento medido, marcado como do encaixe", () => {
    const marker = { number: 3, widthMm: 1500, lengthMm: 2400, efficiency: 0.86 };
    const data = buildTechPack(input({ marker }));
    expect(data.consumption).toMatchObject({ method: "nesting", efficiency: 0.86, marker });
    const m = data.consumption.bySize.M!;
    expect(m.meters).toBeCloseTo(m.areaMm2 / 0.86 / 1500 / 1000, 3);
    // Aproveitamento maior que a estimativa de 80%: menos tecido.
    expect(m.meters!).toBeLessThan(buildTechPack(input()).consumption.bySize.M!.meters!);
    expect(consumptionSource(data.consumption)).toBe("pelo encaixe nº 3");
    expect(consumptionNote(data.consumption)).toMatch(/risco nº 3.*86,0%.*150 cm/);
  });

  it("risco com peças no contrafio: a ficha guarda e avisa no consumo (Fase 14.8)", () => {
    const data = buildTechPack(input({ marker: { number: 4, widthMm: 1500, lengthMm: 2400, efficiency: 0.86, crossGrainPieces: 2 } }));
    expect(data.consumption.marker?.crossGrainPieces).toBe(2);
    expect(consumptionNote(data.consumption)).toMatch(/2 peças no contrafio/);
    // Sem peça a 90°, nada muda.
    const zero = buildTechPack(input({ marker: { number: 4, widthMm: 1500, lengthMm: 2400, efficiency: 0.86, crossGrainPieces: 0 } }));
    expect(zero.consumption.marker).toEqual({ number: 4, widthMm: 1500, lengthMm: 2400, efficiency: 0.86 });
    expect(consumptionNote(zero.consumption)).not.toMatch(/contrafio/);
    expect([crossGrainNote(null), crossGrainNote({ crossGrainPieces: 1 })]).toEqual([null, "Risco com 1 peça no contrafio: em tecido plano, cai e encolhe diferente."]);
  });

  it("PDF da ficha pelo encaixe também abre", async () => {
    const bytes = await exportTechPackPdf(buildTechPack(input({ marker: { number: 3, widthMm: 1500, lengthMm: 2400, efficiency: 0.86 } })), { number: 2 });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(0);
  });

  it("o risco de uma OP vale na largura do rolo, e os metros saem por ela (Fase 13.5)", () => {
    const cadastro = buildTechPack(input({ marker: { number: 1, widthMm: 1500, lengthMm: 2400, efficiency: 0.8 } }));
    const rolo = buildTechPack(input({ marker: { number: 2, widthMm: 1470, lengthMm: 2450, efficiency: 0.8, orderNumber: 7 } }));
    expect(rolo.consumption.marker).toEqual({ number: 2, widthMm: 1470, lengthMm: 2450, efficiency: 0.8, orderNumber: 7 });
    // Mesmo aproveitamento num tecido mais estreito: mais metros, o mesmo peso.
    const [a, b] = [cadastro.consumption.bySize.M!, rolo.consumption.bySize.M!];
    expect(b.meters! / a.meters!).toBeCloseTo(1500 / 1470, 2);
    expect(Math.abs((b.weightG ?? 0) - (a.weightG ?? 0))).toBeLessThanOrEqual(1);
    expect(rolo.consumptionStages!.nestingBaseMeters).toBe(rolo.consumption.bySize[rolo.pattern.baseSize]!.meters);
    expect(consumptionNote(rolo.consumption)).toMatch(/risco nº 2.*147 cm de largura \(o da OP nº 7\)/);
    // Na largura do cadastro, a origem não muda nada.
    const igual = buildTechPack(input({ marker: { number: 1, widthMm: 1500, lengthMm: 2400, efficiency: 0.8, orderNumber: 7 } }));
    expect(igual).toEqual(cadastro);
  });

  it("risco em outra largura, impossível ou sem largura no tecido: volta à estimativa", () => {
    const outra = buildTechPack(input({ marker: { number: 1, widthMm: 1600, lengthMm: 2000, efficiency: 0.9 } }));
    expect(outra.consumption.method).toBe("area");
    expect(outra.consumption.efficiency).toBe(ESTIMATED_EFFICIENCY);
    expect(outra.consumption.marker).toBeUndefined();
    expect(consumptionSource(outra.consumption)).toBe("estimativa");
    expect(consumptionNote(outra.consumption)).toMatch(/Estimativa.*80%/);
    expect(buildTechPack(input({ marker: { number: 1, widthMm: 1500, lengthMm: 2000, efficiency: 1.4 } })).consumption.method).toBe("area");
    expect(buildTechPack(input({ marker: { number: 1, widthMm: 1500, lengthMm: 0, efficiency: 0.8 } })).consumption.method).toBe("area");
    const semLargura = buildTechPack(input({ fabric: null, marker: { number: 1, widthMm: 1500, lengthMm: 2000, efficiency: 0.9 } }));
    expect(semLargura.consumption.method).toBe("area");
  });

  it("texto técnico entra na ficha quando há; em branco fica de fora (fichas antigas não têm)", () => {
    expect(buildTechPack(input({ technicalDescription: "  Tecido: sarja\nGrade: P M G  " })).technicalDescription).toBe("Tecido: sarja\nGrade: P M G");
    expect("technicalDescription" in buildTechPack(input({ technicalDescription: "   " }))).toBe(false);
    expect("technicalDescription" in buildTechPack(input())).toBe(false);
  });

  it("PDF com texto técnico longo quebra as linhas e passa de página sem erro", async () => {
    const longo = Array.from({ length: 120 }, (_, i) => `Linha ${i + 1}: costura francesa nas laterais, pesponto duplo a 1 cm da barra e acabamento em viés.`).join("\n");
    const bytes = await exportTechPackPdf(buildTechPack(input({ technicalDescription: longo })), { number: 3 });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it("a ficha nova leva o desenho técnico do molde; o PDF o desenha", async () => {
    // Sem posição na Prova, o desenho sai vazio e avisa quais partes ficaram de fora.
    const semPosicao = buildTechPack(input());
    expect(semPosicao.sketch?.views).toEqual([]);
    expect(semPosicao.sketch?.skipped.length).toBe(saia().pieces.length);
    const doc = saia();
    doc.pieces = doc.pieces.map((p, i) => ({ ...p, placement: { side: i === 0 ? "frente" : "costas", anchor: "cintura", offset: 0 } }));
    const data = buildTechPack(input({ pattern: { name: "Saia base", version: 3, document: doc } }));
    expect(data.sketch?.schema).toBe(1);
    expect(data.sketch!.views.map((v) => v.side)).toEqual(doc.pieces.length > 1 ? ["frente", "costas"] : ["frente"]);
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 4 }));
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    // Ficha antiga, sem desenho: o PDF sai igual.
    const { sketch: _sketch, ...old } = data;
    expect((await PDFDocument.load(await exportTechPackPdf(old))).getPageCount()).toBeGreaterThan(0);
  });

  it("ficha antiga (sem method nesting nem marker) continua lida como estimativa", () => {
    expect(consumptionSource({ method: "area" })).toBe("estimativa");
    expect(consumptionNote({ method: "area", efficiency: 0.8 })).toMatch(/80%/);
  });

  it("formata em português", () => {
    expect(meters(1.234)).toBe("1,23 m");
    expect(meters(null)).toBe("—");
    expect(money(123456)).toMatch(/R\$\s?1\.234,56/);
  });

  it("PDF abre num leitor e tem título; texto fora da fonte vira ? em vez de quebrar", async () => {
    const data = buildTechPack(input({ product: { reference: null, name: "Saia 🌸 base", status: "ideia", collection: null } }));
    const bytes = await exportTechPackPdf(data, { number: 2 });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(pdf.getTitle()).toBe("Ficha técnica - Saia ? base");
    expect(winAnsiSafe("Calça • 10% — ok ✓")).toBe("Calça • 10% — ok ?");
  });

  it("calcula custo industrial (costura, lavanderia, perda de corte) e inclui tabela de medidas e encolhimento no PDF", async () => {
    const data = buildTechPack(
      input({
        fabric: {
          name: "Meia malha 30/1",
          composition: "100% algodão",
          widthMm: 1600,
          weightGsm: 160,
          priceCents: 1280,
          pricePerKgCents: 5000,
          shrinkageWarpPct: 5,
          shrinkageWeftPct: 3,
        },
        operations: { sewingCents: 650, laundryCents: 200, wastePct: 5 },
        sizeChart: {
          name: "Feminino ABNT",
          sizes: ["P", "M", "G"],
          rows: [
            { name: "Cintura", bySizeMm: { P: 680, M: 720, G: 760 } },
            { name: "Quadril", bySizeMm: { P: 940, M: 980, G: 1020 } },
          ],
        },
      }),
    );
    const fabM = data.consumption.bySize.M!.fabricCents!;
    const matM = data.materialCentsBySize.M!;
    expect(data.operations?.totalCentsBySize.M).toBe(matM + Math.round((fabM * 5) / 100) + 650 + 200);
    expect(data.sizeChart?.rows.length).toBe(2);
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 5 }));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(sizeChartEstimateNote(data.sizeChart!)).toBeNull();
  });

  it("diz na ficha quais medidas da tabela são estimativa (tabela estendida)", async () => {
    const data = buildTechPack(
      input({
        sizeChart: {
          name: "Plus",
          sizes: ["54", "56", "58"],
          rows: [
            { name: "cintura", bySizeMm: { "54": 1065, "56": 1120, "58": 1175 }, estimatedSizes: ["56", "58"] },
            { name: "quadril", bySizeMm: { "54": 1280, "56": 1330 }, estimatedSizes: ["58"] },
          ],
        },
      }),
    );
    // O 58 do quadril não tem valor: não entra.
    expect(sizeChartEstimateNote(data.sizeChart!)).toBe(
      "Estimativa pelo passo dos tamanhos, não medida em corpo: cintura (56, 58). Confira antes de cortar.",
    );
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 1 }));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("inclui diário de provas, revisões do lacre e aviso de encolhimento ausente na ficha e no PDF", async () => {
    const data = buildTechPack(
      input({
        fabric: { name: "Viscose", composition: "100% viscose", widthMm: 1450, weightGsm: 130, priceCents: 2200 },
        fittings: [
          {
            number: 1,
            fittedOn: "2026-11-28",
            size: "M",
            result: "ajustar",
            notes: [{ label: "Folga", text: "Soltar 1 cm no quadril" }],
            note: "Refazer piloto",
          },
          {
            number: 2,
            fittedOn: "2026-11-29",
            size: "M",
            result: "aprovada",
            notes: [{ label: "Assentamento", text: "Caimento liso" }],
            note: null,
          },
        ],
        seals: [
          { revision: 1, action: "lacre", reason: null, createdAt: "2026-11-29T12:00:00Z" },
          { revision: 2, action: "destrave", reason: "Troca de zíper", createdAt: "2026-11-30T12:00:00Z" },
        ],
      }),
    );
    expect(data.fittings?.length).toBe(2);
    expect(data.seals?.length).toBe(2);
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 6 }));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("calcula estágio progressivo da ficha, reedição e comparativo de consumo em 3 estágios com alerta > 15%", () => {
    const data = buildTechPack(
      input({
        product: {
          reference: "REF-27",
          name: "Saia Reedição",
          status: "prova",
          collection: "Inverno 27",
          sealedAt: null,
          pilotConsumptionM: 1.42,
          reissuedFrom: { id: "orig-1", reference: "REF-26", name: "Saia Original", fabricChanged: true },
        },
        marker: { number: 2, widthMm: 1500, lengthMm: 1800, efficiency: 0.78 },
      }),
    );
    expect(data.stage).toBe("piloto");
    expect(data.product.reissuedFrom?.fabricChanged).toBe(true);
    expect(data.consumptionStages?.pilotMeters).toBe(1.42);
    expect(data.consumptionStages?.estimatedBaseMeters).toBeGreaterThan(0);
    expect(data.consumptionStages?.nestingBaseMeters).toBeGreaterThan(0);
    expect(data.consumptionStages?.nestingWastePct).toBeCloseTo(22, 1);
    expect(data.consumptionStages?.highWasteAlert).toBe(true);
  });

  it("exporta na ficha (PDF e XLSX) a origem de produção e os briefings de superfície/estampa e lavanderia", async () => {
    const data = buildTechPack(
      input({
        product: {
          reference: "REF-28",
          name: "Jaqueta Estonada",
          status: "aprovado",
          collection: "Inverno 27",
          sourcingMode: "private_label",
          surfaceBriefing: "Serigrafia localizada costas 25x30 cm",
          laundryBriefing: "Lavagem estonada enzimática 35 min",
        },
      }),
    );
    expect(data.product.sourcingMode).toBe("private_label");
    expect(data.product.surfaceBriefing).toContain("Serigrafia");
    expect(data.product.laundryBriefing).toContain("estonada");
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 7 }));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("calcula custo-minuto pela sequência operacional e dispara alerta Poka-Yoke quando o valor pago por peça está abaixo", async () => {
    const data = buildTechPack(
      input({
        operations: { sewingCents: 600, laundryCents: null, wastePct: null },
        minuteCostCents: 80,
        operationalSequence: [
          { order: 1, operation: "Fechar ombros e laterais", machine: "Overloque 4 fios (Ponto cadeia)", timeMinutes: 4.5, seamAllowanceCm: 1 },
          { order: 2, operation: "Bainha barra e mangas", machine: "Galoneira / Cobertura", timeMinutes: 3.5, seamAllowanceCm: 2, notes: "Agulha dupla" },
          { order: 3, operation: "Pregar etiqueta e travetar", machine: "Travete", timeMinutes: 2.0 },
        ],
      }),
    );
    // Total = 10 min × R$ 0,80/min = R$ 8,00 (800 centavos). Valor pago = R$ 6,00 (600 centavos) → alerta Poka-Yoke com déficit de R$ 2,00 (200 centavos).
    expect(data.operationalSequence?.length).toBe(3);
    expect(data.minuteCostSummary?.totalMinutes).toBe(10);
    expect(data.minuteCostSummary?.minuteCostCents).toBe(80);
    expect(data.minuteCostSummary?.calculatedSewingCents).toBe(800);
    expect(data.minuteCostSummary?.belowMinuteCostAlert).toBe(true);
    expect(data.minuteCostSummary?.deficitPerPieceCents).toBe(200);
    const pdf = await PDFDocument.load(await exportTechPackPdf(data, { number: 8 }));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("sem risco, vale o consumo da piloto: exato no tamanho-base, pela área nos outros (Fase 13.11)", async () => {
    const product = { ...input().product, pilotConsumptionM: 1.42 };
    const data = buildTechPack(input({ product }));
    const base = data.consumption.bySize[data.pattern.baseSize]!;
    expect(data.consumption.method).toBe("pilot");
    expect(data.consumption.marker).toBeUndefined();
    expect(base.meters).toBe(1.42);
    expect(base.fabricCents).toBe(Math.round(1.42 * 3990));
    expect(data.consumption.efficiency).toBeCloseTo(base.areaMm2 / 1420 / 1500, 3);
    for (const s of data.pattern.sizes) {
      const c = data.consumption.bySize[s]!;
      expect(c.meters).toBeCloseTo((1.42 * c.areaMm2) / base.areaMm2, 3);
    }
    expect(consumptionSource(data.consumption)).toBe("medido na piloto");
    expect(consumptionNote(data.consumption)).toMatch(/corte da piloto/);
    // Sem largura cadastrada, a piloto ainda diz os metros e o custo; o aproveitamento fica em branco.
    const semLargura = buildTechPack(input({ product, fabric: { name: "Sarja", composition: null, widthMm: null, weightGsm: null, priceCents: 3990 } }));
    expect(semLargura.consumption.bySize.M!.fabricCents).not.toBeNull();
    expect(semLargura.consumption.efficiency).toBeNull();
    expect((await PDFDocument.load(await exportTechPackPdf(semLargura, { number: 1 }))).getPageCount()).toBeGreaterThanOrEqual(1);
    // Com o risco, vale o do risco, e a piloto fica no comparativo.
    const marker = { number: 2, widthMm: 1500, lengthMm: 1800, efficiency: 0.82 };
    const comRisco = buildTechPack(input({ product, marker }));
    expect(comRisco.consumption).toEqual(buildTechPack(input({ marker })).consumption);
    expect(comRisco.consumptionStages?.pilotMeters).toBe(1.42);
  });

  it("sem valor de costura informado, o custo industrial usa o do minuto costurado (Fase 13.11)", () => {
    const seq = { minuteCostCents: 80, operationalSequence: [{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 10 }] };
    const sem = buildTechPack(input(seq));
    expect(sem.operations).toMatchObject({ sewingCents: 800, sewingFromMinutes: true });
    expect(sem.operations!.totalCentsBySize.M).toBe(sem.materialCentsBySize.M! + 800);
    expect(sem.minuteCostSummary?.belowMinuteCostAlert).toBe(false);
    const com = buildTechPack(input({ ...seq, operations: { sewingCents: 600 } }));
    expect(com.operations!.sewingCents).toBe(600);
    expect(com.operations).not.toHaveProperty("sewingFromMinutes");
  });

  it("alerta de desperdício pela referência da confecção (Fase 11.5)", () => {
    const marker = { number: 2, widthMm: 1500, lengthMm: 1800, efficiency: 0.82 };
    // 18% de perda: pela regra dos 15% é alerta; contra 80% de antes, não é.
    const sem = buildTechPack(input({ marker }));
    expect(sem.consumptionStages?.highWasteAlert).toBe(true);
    expect(sem.consumptionStages?.referenceEfficiency).toBeUndefined();
    expect(wasteAlertText(sem.consumptionStages)).toContain("acima do limite de 15%");
    const melhor = buildTechPack(input({ marker, referenceEfficiencyPct: 80 }));
    expect(melhor.consumptionStages?.highWasteAlert).toBe(false);
    expect(wasteAlertText(melhor.consumptionStages)).toBeNull();
    const pior = buildTechPack(input({ marker, referenceEfficiencyPct: 85 }));
    expect(pior.consumptionStages?.highWasteAlert).toBe(true);
    expect(pior.consumptionStages?.referenceEfficiency).toBe(0.85);
    expect(wasteAlertText(pior.consumptionStages)).toBe("o risco aproveitou 82,0% do tecido, abaixo dos 85,0% de antes da confecção (Resultados)");
  });

  describe("estágio da ficha (Fase 11.1)", () => {
    const colorway = (quantities: Record<string, number>): TechPackColorway => ({
      name: "Preto",
      colorHex: "#000000",
      mainFabric: null,
      lining: null,
      zipper: null,
      biasTape: null,
      thread: null,
      careWarnings: null,
      quantities,
    });
    const risco = { number: 1, widthMm: 1500, lengthMm: 1800, efficiency: 0.82 };

    it("em produção sem risco nem lacre fica em Piloto e diz o que falta", () => {
      const data = buildTechPack(input({ product: { reference: "PF-2703", name: "Saia midi base", status: "producao", collection: null, sealedAt: null } }));
      expect(data.stage).toBe("piloto");
      expect(data.stageMissing).toEqual([
        "o lacre da piloto",
        "o risco do encaixe na largura do tecido (ou o risco de uma OP)",
        "a grade de corte (uma variante de cor com quantidades)",
      ]);
    });

    it("definitiva só com lacre, risco na largura do tecido e grade de corte", () => {
      const product = { reference: "PF-2703", name: "Saia midi base", status: "producao", collection: null, sealedAt: "2026-12-10T12:00:00Z" };
      const full = buildTechPack(input({ product, marker: risco, colorways: [colorway({ P: 10, M: 20 })] }));
      expect(full.stage).toBe("definitiva");
      expect(full.stageMissing).toBeUndefined();
      // Risco noutra largura não vale.
      const otherWidth = buildTechPack(input({ product, marker: { ...risco, widthMm: 1400 }, colorways: [colorway({ M: 5 })] }));
      expect(otherWidth.stage).toBe("piloto");
      expect(otherWidth.stageMissing).toEqual(["o risco do encaixe na largura do tecido (ou o risco de uma OP)"]);
      // Variante sem quantidade não é grade.
      const noGrade = buildTechPack(input({ product, marker: risco, colorways: [colorway({ P: 0 })] }));
      expect(noGrade.stage).toBe("piloto");
      expect(noGrade.stageMissing).toEqual(["a grade de corte (uma variante de cor com quantidades)"]);
    });

    it("antes da prova é Desenvolvimento, sem lista do que falta", () => {
      for (const status of ["ideia", "modelagem"]) expect(techPackStageInfo({ status })).toEqual({ stage: "desenvolvimento", missing: [] });
      expect(techPackStageInfo({ status: "prova" }).stage).toBe("piloto");
      expect(techPackStageInfo({ status: "aprovado" }).stage).toBe("piloto");
      // Lacrado ainda em modelagem (reedição) é Piloto.
      expect(techPackStageInfo({ status: "modelagem", sealedAt: "2026-12-01" }).stage).toBe("piloto");
    });

    it("em Produção sem prova nem lacre diz que não há prova registrada (Fase 14.9)", () => {
      const info = techPackStageInfo({ status: "producao" });
      expect(info.unfitted).toBe(true);
      expect(techPackStageLabel(info.stage, info.unfitted)).toBe("Estágio 2 · Piloto (sem prova registrada)");
      expect(techPackStageInfo({ status: "producao", fitted: true }).unfitted).toBeUndefined();
      expect(techPackStageInfo({ status: "prova" }).unfitted).toBeUndefined();
      expect(techPackStageLabel("piloto")).toBe("Estágio 2 · Piloto");
      const product = { reference: null, name: "Blusa", status: "producao", collection: null, sealedAt: null };
      expect(buildTechPack(input({ product })).stageUnfitted).toBe(true);
    });

    it("prova física registrada leva a Piloto, mesmo com o status atrasado (Fase 13.6)", () => {
      expect(techPackStageInfo({ status: "modelagem", fitted: true }).stage).toBe("piloto");
      const product = { reference: null, name: "Saia", status: "modelagem", collection: null, sealedAt: null };
      const fitting = { number: 1, fittedOn: "2026-12-18", size: "M", result: "ajustar" as const, notes: [], note: null };
      const data = buildTechPack(input({ product, fittings: [fitting] }));
      expect(data.stage).toBe("piloto");
      expect(data.stageMissing).toContain("o lacre da piloto");
      expect(buildTechPack(input({ product, fittings: [] })).stage).toBe("desenvolvimento");
    });

    it("grade de corte e o texto do que falta", () => {
      expect(hasCutGrade(null)).toBe(false);
      expect(hasCutGrade([colorway({}), colorway({ G: 0 })])).toBe(false);
      expect(hasCutGrade([colorway({}), colorway({ G: 3 })])).toBe(true);
      expect(stageMissingText([])).toBeNull();
      expect(stageMissingText(["o lacre da piloto"])).toBe("Para virar definitiva, falta o lacre da piloto.");
      expect(stageMissingText(["a", "b", "c"])).toBe("Para virar definitiva, falta a, b e c.");
    });

    it("o PDF da ficha em Piloto sai com o que falta", async () => {
      const data = buildTechPack(input({ product: { reference: null, name: "Saia", status: "producao", collection: null, sealedAt: null } }));
      const bytes = await exportTechPackPdf(data, {});
      expect(bytes.byteLength).toBeGreaterThan(1000);
    });
  });
});

describe("encolhimento do molde na ficha (12.9)", () => {
  const denim = { id: "t1", name: "Denim", composition: null, widthMm: 1500, weightGsm: 400, priceCents: 3990, shrinkageWarpPct: 3, shrinkageWeftPct: 5 };
  const compensado = () => ({ ...saia(), shrinkage: { warpPct: 3, weftPct: 5, fabricId: "t1", appliedAt: "2026-12-17T12:00:00.000Z" } });

  it("molde compensado pelo % do tecido", () => {
    const d = buildTechPack(input({ fabric: denim, pattern: { name: "Saia", version: 1, document: compensado() } }));
    expect(d.patternShrinkage).toEqual({ applied: { warpPct: 3, weftPct: 5, appliedAt: "2026-12-17T12:00:00.000Z" }, matchesFabric: true });
    expect(patternShrinkageText(d)).toBe("Molde compensado pelo encolhimento: urdume 3%, trama 5% (o do tecido).");
  });

  it("molde compensado com outro % ou de outro tecido avisa", () => {
    const outroPct = buildTechPack(input({ fabric: { ...denim, shrinkageWeftPct: 6 }, pattern: { name: "Saia", version: 1, document: compensado() } }));
    expect(outroPct.patternShrinkage?.matchesFabric).toBe(false);
    expect(patternShrinkageText(outroPct)).toMatch(/diferente do tecido \(urdume 3%, trama 6%\)/);
    const outroTecido = buildTechPack(input({ fabric: { ...denim, id: "t2" }, pattern: { name: "Saia", version: 1, document: compensado() } }));
    expect(outroTecido.patternShrinkage?.matchesFabric).toBe(false);
  });

  it("molde sem compensação: avisa quando o tecido encolhe; sem % do tecido não confere", () => {
    const d = buildTechPack(input({ fabric: denim }));
    expect(d.patternShrinkage).toEqual({ applied: null, matchesFabric: false });
    expect(patternShrinkageText(d)).toMatch(/sem compensação.*urdume 3%, trama 5%.*Aplique/);
    const semPct = buildTechPack(input());
    expect(semPct.patternShrinkage).toEqual({ applied: null, matchesFabric: null });
    expect(patternShrinkageText(semPct)).toBe("Molde sem compensação de encolhimento.");
    const naoEncolhe = buildTechPack(input({ fabric: { ...denim, shrinkageWarpPct: 0, shrinkageWeftPct: 0 } }));
    expect(naoEncolhe.patternShrinkage?.matchesFabric).toBe(true);
  });

  it("fichas antigas não têm o campo; o PDF com o aviso abre", async () => {
    expect(patternShrinkageText({ fabric: null })).toBeNull();
    const bytes = await exportTechPackPdf(buildTechPack(input({ fabric: { ...denim, shrinkageWeftPct: 6 }, pattern: { name: "Saia", version: 1, document: compensado() } })), { number: 4 });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  });
});

describe("ficha com os dois blocos (12.10)", () => {
  // Bloco plus: o mesmo molde, com a grade G1–G2 (a ficha só olha os tamanhos e as peças).
  const plus = () => {
    const d = saia();
    return { ...d, sizes: [...d.sizes].map((s) => `${s}+`), baseSize: `${d.baseSize}+`, pieces: d.pieces.map((p) => ({ ...p, grading: Object.fromEntries(Object.entries(p.grading ?? {}).map(([pt, by]) => [pt, Object.fromEntries(Object.entries(by).map(([sz, v]) => [`${sz}+`, v]))])) })) };
  };

  it("junta as grades: o regular primeiro, cada tamanho do seu bloco", () => {
    const reg = saia();
    const d = buildTechPack(input({ block: { label: "plus", name: "Saia plus", version: 2, document: plus() } }));
    expect(d.pattern.sizes).toEqual([...reg.sizes, ...reg.sizes.map((s) => `${s}+`)]);
    expect(d.pattern.blocks?.map((b) => b.label)).toEqual(["regular", "plus"]);
    for (const s of d.pattern.sizes) expect(d.consumption.bySize[s]!.areaMm2).toBeGreaterThan(0);
    // O mesmo desenho nos dois blocos (a cópia): o tamanho base de cada um gasta igual.
    expect(d.consumption.bySize[`${reg.baseSize}+`]!.areaMm2).toBe(d.consumption.bySize[reg.baseSize]!.areaMm2);
    expect(d.pieces[0]!.bySize[`${reg.baseSize}+`]).toBeDefined();
    expect(techPackBlocksText(d.pattern.blocks)).toMatch(/^Bloco regular .* · Bloco plus .*\(Saia plus, v2, base /);
  });

  it("a ficha do plus põe o regular primeiro; bloco com tamanho repetido fica de fora", async () => {
    const d = buildTechPack(input({ pattern: { name: "Saia plus", version: 1, document: plus() }, block: { label: "regular", name: "Saia", version: 3, document: saia() } }));
    expect(d.pattern.sizes[0]).toBe(saia().sizes[0]);
    expect(d.pattern.blocks?.[0]).toMatchObject({ label: "regular", name: "Saia", version: 3 });
    const repetido = buildTechPack(input({ block: { label: "plus", name: "X", version: 1, document: saia() } }));
    expect(repetido.pattern.blocks).toBeUndefined();
    expect(repetido.pattern.sizes).toEqual(saia().sizes);
    const bytes = await exportTechPackPdf(d, { number: 5 });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  });
});
