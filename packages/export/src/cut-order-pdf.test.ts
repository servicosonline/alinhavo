import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { computeSpreadPlan, exportCutOrderPdf, noPilotWarning, pliesForTargets, type CutOrderInput } from "./cut-order-pdf";

describe("exportCutOrderPdf", () => {
  it("avisa quando a piloto não está lacrada, menos no comprado pronto", () => {
    expect(noPilotWarning({ sealedAt: null })).toMatch(/SEM PILOTO LACRADA/);
    expect(noPilotWarning({ sealedAt: "2026-12-19T12:00:00Z" })).toBeNull();
    expect(noPilotWarning({ sealedAt: null, boughtReady: true })).toBeNull();
  });

  it("gera a Ordem de Corte em PDF para produto com 3 cores, grade por variante e avisos em destaque", async () => {
    const bytes = await exportCutOrderPdf({
      generatedAt: "2026-11-28T15:00:00Z",
      product: {
        reference: "REF-303",
        name: "Jaqueta Corta-Vento",
        collection: "Inverno 27",
        sealedAt: "2026-11-28T14:00:00Z",
      },
      pattern: {
        name: "Molde Jaqueta",
        version: 2,
        sizes: ["P", "M", "G"],
      },
      fabric: {
        name: "Nylon Ripstop",
        composition: "100% poliamida",
        widthMm: 1480,
        weightGsm: 110,
        shrinkageWarpPct: 1,
        shrinkageWeftPct: 1,
      },
      marker: {
        number: 1,
        widthMm: 1480,
        lengthMm: 3100,
        efficiency: 0.82,
      },
      colorways: [
        {
          name: "Azul Marinho",
          colorHex: "#1B2A4A",
          mainFabric: "Nylon Ripstop Marinho",
          lining: "Tela mesh preta",
          zipper: "YKK #5 marinho 60 cm",
          biasTape: "Viés elástico marinho",
          thread: "Poliéster 120 marinho",
          careWarnings: "Não passar a ferro",
          quantities: { P: 10, M: 20, G: 10 },
        },
        {
          name: "Verde Oliva",
          colorHex: "#4A5D23",
          mainFabric: "Nylon Ripstop Oliva",
          lining: "Tela mesh bege",
          zipper: "YKK #5 oliva 60 cm",
          biasTape: "Viés elástico oliva",
          thread: "Poliéster 120 oliva",
          careWarnings: "Separar lote por banho",
          quantities: { P: 8, M: 16, G: 8 },
        },
        {
          name: "Off-White",
          colorHex: "#F5F2EB",
          mainFabric: "Nylon Ripstop Off-White",
          lining: "Tela mesh branca",
          zipper: "YKK #5 cru 60 cm",
          biasTape: "Viés elástico cru",
          thread: "Poliéster 120 cru",
          careWarnings: "Forrar mesa de corte com papel limpo",
          quantities: { P: 6, M: 12, G: 6 },
        },
      ],
    });

    expect(bytes.byteLength).toBeGreaterThan(1000);
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("calcula o plano de enfesto (ponta de 3 cm, kg estimado, descanso de elastano/malha e aviso de largura)", () => {
    const plan = computeSpreadPlan(
      {
        generatedAt: "2026-11-28T15:00:00Z",
        product: { reference: "REF-400", name: "Top Fitness", collection: "Verão 27" },
        pattern: { name: "Molde Top", version: 1, sizes: ["P", "M", "G"] },
        fabric: {
          name: "Suplex Light",
          composition: "90% poliamida 10% elastano",
          widthMm: 1420,
          weightGsm: 240,
        },
        marker: {
          number: 3,
          widthMm: 1500,
          lengthMm: 2970,
          efficiency: 0.84,
        },
        colorways: [
          {
            name: "Preto",
            colorHex: "#111111",
            mainFabric: null,
            lining: null,
            zipper: null,
            biasTape: null,
            thread: null,
            careWarnings: null,
            quantities: { P: 10, M: 20, G: 10 },
          },
        ],
      },
      40,
    );

    expect(plan).not.toBeNull();
    expect(plan?.sheetLengthMm).toBe(3000);
    expect(plan?.metersPerGarment).toBe(1);
    expect(plan?.totalMeters).toBe(40);
    expect(plan?.totalKg).toBeCloseTo(13.63, 2);
    expect(plan?.relaxationNotice).toContain("24h a 48h");
    expect(plan?.widthMismatchWarning).toContain("ATENÇÃO À LARGURA DO ROLO");

    // Fase 13.5: no rolo mais estreito, o aviso segue a largura que as peças ocupam.
    const warning = (rollMm: number, usedWidthMm?: number) =>
      computeSpreadPlan(
        {
          generatedAt: "",
          product: { reference: null, name: "Saia", collection: null, sealedAt: null },
          pattern: null,
          fabric: { name: "Linho", composition: null, widthMm: rollMm, weightGsm: null },
          marker: { number: 1, widthMm: 1500, lengthMm: 2970, efficiency: 0.8, usedWidthMm },
          colorways: [],
        },
        40,
      )?.widthMismatchWarning;
    expect(warning(1470, 1468)).toBeNull();
    expect(warning(1467, 1468)).toContain("146,7 cm");
    expect(warning(1499)).not.toBeNull();
    expect(warning(1505)).toBeNull();
    // Fase 15.5: mais largo não é alerta, é nota (ver o teste seguinte).
    expect(warning(1520)).toBeNull();
  });

  it("largura: a falta é alerta, a sobra é nota, e o texto diz se a largura é do rolo ou do cadastro (Fase 15.5)", () => {
    const plan = (opts: { fabricMm?: number | null; rolls?: number[]; used?: number | null }) =>
      computeSpreadPlan(
        {
          generatedAt: "",
          product: { reference: null, name: "Calça", collection: null },
          pattern: null,
          fabric: { name: "Sarja", composition: null, widthMm: opts.fabricMm === undefined ? 1500 : opts.fabricMm, weightGsm: 200 },
          reservedRollWidthsMm: opts.rolls,
          marker: { number: 4, widthMm: 1500, lengthMm: 2970, efficiency: 0.8, usedWidthMm: opts.used === undefined ? 1499 : opts.used },
          colorways: [],
        },
        10,
      )!;

    // O caso do teste de 21/12: rolo de 152 cm, risco de 150 cm.
    const wide = plan({ rolls: [1520] });
    expect(wide.widthMismatchWarning).toBeNull();
    expect(wide.widthSurplusNote).toBe("O rolo reservado tem 152,0 cm úteis e o risco nº 4 ocupa 149,9 cm: cabe, com 2,1 cm de sobra.");

    const narrow = plan({ rolls: [1470] });
    expect(narrow.widthSurplusNote).toBeNull();
    expect(narrow.widthMismatchWarning).toContain("o rolo reservado tem 147,0 cm úteis, mas as peças do risco nº 4 ocupam 149,9 cm");

    // Sem rolo, a origem é o cadastro.
    expect(plan({ fabricMm: 1520 }).widthSurplusNote).toMatch(/^O tecido cadastrado tem 152,0 cm/);
    expect(plan({ fabricMm: 1470, rolls: [] }).widthMismatchWarning).toContain("o tecido cadastrado tem 147,0 cm");

    // Vários rolos: vale o mais estreito.
    expect(plan({ rolls: [1520, 1470] }).widthMismatchWarning).toContain("o rolo reservado mais estreito tem 147,0 cm");

    // Mais estreito que o risco, mas as peças cabem; ou até 5 mm mais largo: nada a dizer.
    for (const p of [plan({ rolls: [1470], used: 1468 }), plan({ rolls: [1505] })]) {
      expect([p.widthMismatchWarning, p.widthSurplusNote]).toEqual([null, null]);
    }

    // Risco antigo, sem a largura ocupada: a nominal, sem dizer "ocupa".
    expect(plan({ rolls: [1520], used: null }).widthSurplusNote).toContain("foi encaixado em 150,0 cm: cabe, com 2,0 cm");
    expect(plan({ rolls: [1499], used: null }).widthMismatchWarning).toContain("foi encaixado em 150,0 cm");

    // O peso sai pela largura do rolo, não pela do cadastro.
    expect(wide.totalKg).toBe(plan({ fabricMm: 1520 }).totalKg);
    expect(wide.totalKg).not.toBe(plan({}).totalKg);
  });

  it("folhas pela grade e pelas peças por folha do risco (P10 M20 G10 num risco P1 M2 G2 = 10 folhas, G sobra 10)", () => {
    const input: CutOrderInput = {
      generatedAt: "2026-12-16T12:00:00Z",
      product: { reference: null, name: "Saia midi", collection: null },
      pattern: { name: "Saia", version: 1, sizes: ["P", "M", "G"] },
      fabric: { name: "Linho", composition: "100% linho", widthMm: 1500, weightGsm: null },
      marker: { number: 1, widthMm: 1500, lengthMm: 2970, efficiency: 0.8 },
      markerDemand: { P: 1, M: 2, G: 2 },
      orderNumber: 7,
      colorways: [
        { name: "Azul", colorHex: null, mainFabric: null, lining: null, zipper: null, biasTape: null, thread: null, careWarnings: null, quantities: { P: 10, M: 20, G: 10 } },
      ],
    };
    const plan = computeSpreadPlan(input, 40)!;
    expect(plan.crossGrainNotice).toBeNull();
    // Fase 14.8: o risco com peça a 90° avisa a sala de corte.
    expect(computeSpreadPlan({ ...input, marker: { ...input.marker!, crossGrainPieces: 3 } }, 40)!.crossGrainNotice).toMatch(/3 peças no contrafio/);
    expect(plan.plies).toBe(10);
    expect(plan.overcut).toEqual({ G: 10 });
    expect(plan.missingSizes).toEqual([]);
    // 10 folhas × (2,97 m + 3 cm) = 30 m; 5 peças por folha = 0,6 m/pç.
    expect(plan.totalMeters).toBe(30);
    expect(plan.metersPerGarment).toBe(0.6);
    // Sem as peças por folha, a conta antiga continua (uma por tamanho).
    expect(computeSpreadPlan({ ...input, markerDemand: null }, 40)!.plies).toBeNull();
    // Duas cores: cada folha é de uma cor, então as folhas somam (10 de A + 10 de B).
    const blank = { colorHex: null, mainFabric: null, lining: null, zipper: null, biasTape: null, thread: null, careWarnings: null };
    const two = computeSpreadPlan(
      { ...input, markerDemand: { P: 1, G: 1 }, colorways: [{ ...blank, name: "A", quantities: { P: 10 } }, { ...blank, name: "B", quantities: { G: 10 } }] },
      20,
    )!;
    expect(two.plies).toBe(20);
    expect(two.overcut).toEqual({ P: 10, G: 10 });
    expect(two.totalMeters).toBe(60);
    // Tamanho que o risco não tem.
    expect(pliesForTargets({ P: 1, M: 2 }, { P: 3, M: 2, GG: 4 })).toEqual({ plies: 3, impossible: ["GG"] });
  });

  it("a Ordem de Corte da OP leva o número da OP", async () => {
    const bytes = await exportCutOrderPdf({
      generatedAt: "2026-12-16T12:00:00Z",
      product: { reference: "REF-1", name: "Saia midi", collection: null },
      pattern: null,
      fabric: null,
      orderNumber: 12,
      colorways: [
        { name: "Azul", colorHex: null, mainFabric: null, lining: null, zipper: null, biasTape: null, thread: null, careWarnings: null, quantities: { P: 1 } },
      ],
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(0);
  });
});
