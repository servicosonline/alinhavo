import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { computeSpreadPlan, exportCutOrderPdf } from "./cut-order-pdf";

describe("exportCutOrderPdf", () => {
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

  it("calcula o plano de enfesto (ponta de 3 cm, kg estimado, descanso de elastano/malha e Poka-Yoke de largura)", () => {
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
    expect(plan?.widthMismatchWarning).toContain("POKA-YOKE DE LARGURA DO ROLO");
  });
});
