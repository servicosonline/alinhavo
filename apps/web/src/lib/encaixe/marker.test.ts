import { describe, expect, it } from "vitest";
import { computeSpreadPlan, SPREAD_END_ALLOWANCE_MM } from "@alinhavo/export/cut-order-pdf";
import { checkMarkerInput, COMMON_GRADE_CURVES, computeMarkerSavings, findUnpairedSymmetricPieces, formatDemand, formatEfficiency, formatMeters, formatPerGarment, gradeCurveFor, markerReference, referenceVerdict, pliesForTargets, readMarkerInput, SPREAD_END_MM, spreadSummary, worseMarkerTips } from "./marker";

const sizes = ["P", "M", "G"];
const raw = (demand: Record<string, string>, width = "150", gap = "", oneWay = false) => ({ demand, width, gap, oneWay });

describe("readMarkerInput", () => {
  it("lê demanda, largura e folga em cm", () => {
    expect(readMarkerInput(sizes, raw({ P: "2", M: "3", G: "0" }, "152,5", "0,2", true), 3)).toEqual({
      input: { demand: { P: 2, M: 3 }, widthMm: 1525, gapMm: 2, oneWay: true },
    });
    expect(readMarkerInput(sizes, { demand: { P: "1" }, width: "150", gap: "0", rotationMode: "cross_grain" }, 3)).toEqual({
      input: { demand: { P: 1 }, widthMm: 1500, gapMm: 0, oneWay: false, rotationMode: "cross_grain" },
    });
  });

  it("recusa demanda vazia, quebrada ou grande demais", () => {
    expect(readMarkerInput(sizes, raw({ P: "0" }), 3)).toEqual({ error: expect.stringMatching(/pelo menos uma/) });
    expect(readMarkerInput(sizes, raw({ P: "1,5" }), 3)).toEqual({ error: expect.stringMatching(/tamanho P/) });
    expect(readMarkerInput(sizes, raw({ P: "201" }), 3)).toEqual({ error: expect.stringMatching(/0 a 200/) });
    expect(readMarkerInput(sizes, raw({ P: "150", M: "150" }), 3)).toEqual({ error: expect.stringMatching(/grande demais/) });
  });

  it("recusa largura e folga fora da faixa", () => {
    expect(readMarkerInput(sizes, raw({ P: "1" }, "5"), 3)).toEqual({ error: expect.stringMatching(/Largura/) });
    expect(readMarkerInput(sizes, raw({ P: "1" }, "abc"), 3)).toEqual({ error: expect.stringMatching(/Largura/) });
    expect(readMarkerInput(sizes, raw({ P: "1" }, "150", "9"), 3)).toEqual({ error: expect.stringMatching(/Folga/) });
  });
});

describe("checkMarkerInput", () => {
  it("aceita só o formato que a tela manda", () => {
    const ok = { demand: { P: 2 }, widthMm: 1500, gapMm: 0, oneWay: false };
    expect(checkMarkerInput(sizes, ok)).toEqual(ok);
    expect(checkMarkerInput(sizes, { ...ok, demand: { XG: 1 } })).toBeNull();
    expect(checkMarkerInput(sizes, { ...ok, demand: { P: 0 } })).toBeNull();
    expect(checkMarkerInput(sizes, { ...ok, demand: [] })).toBeNull();
    expect(checkMarkerInput(sizes, { ...ok, widthMm: 1500.5 })).toBeNull();
    expect(checkMarkerInput(sizes, { ...ok, gapMm: -1 })).toBeNull();
    expect(checkMarkerInput(sizes, { ...ok, oneWay: "sim" })).toBeNull();
    expect(checkMarkerInput(sizes, null)).toBeNull();
  });
});

describe("formatação", () => {
  it("mostra aproveitamento, metros e demanda em português", () => {
    expect(formatEfficiency(0.81234)).toBe("81,2%");
    expect(formatMeters(3148.6)).toBe("3,15 m");
    expect(formatPerGarment(3000, { P: 2, M: 4 })).toBe("0,50 m");
    expect(formatDemand(sizes, { G: 1, P: 2 })).toBe("P 2 · G 1");
  });
});

describe("ganho na mesa de corte e Poka-Yoke de peças pares", () => {
  it("calcula economia em metros e reais frente ao aproveitamento convencional de 80%", () => {
    const s = computeMarkerSavings(
      { lengthMm: 2000, efficiency: 0.88, demand: { P: 1, M: 2, G: 1 } },
      4000,
    );
    expect(s.baselineLengthMm).toBe(2200);
    expect(s.referenceEfficiency).toBe(0.8);
    expect(s.savedMeters).toBe(0.2);
    expect(s.savedCents).toBe(800);
    expect(s.savedPerGarmentCents).toBe(200);
  });

  it("alerta quando manga, punho ou perna estão cadastrados como 1x sem dobra e sem cortar par", () => {
    expect(
      findUnpairedSymmetricPieces([
        { id: "p1", name: "Frente", fold: 0 },
        { id: "p2", name: "Manga Longa" },
        { id: "p3", name: "Perna Direita", placement: { leg: "direita" } },
        { id: "p4", name: "Manga Curta", cutPair: true },
      ]),
    ).toEqual(["Manga Longa", "Perna Direita"]);
  });
});

describe("referenceVerdict (Fase 11.6)", () => {
  it("diz se o risco passa da referência e de onde ela vem", () => {
    expect(referenceVerdict(0.806, markerReference(null))).toEqual({ above: true, text: "Acima do aproveitamento de referência (80,0%, a média comum de mesa manual)." });
    expect(referenceVerdict(0.8, markerReference(80)).above).toBe(true);
    const below = referenceVerdict(0.806, markerReference(84));
    expect(below.above).toBe(false);
    expect(below.text).toBe("3,4 pontos abaixo do aproveitamento da mesa da confecção (84,0%).");
    expect(referenceVerdict(0.835, markerReference(84)).text).toBe("0,5 ponto abaixo do aproveitamento da mesa da confecção (84,0%).");
  });
});

describe("encaixe em metros e reais (Fase 11.5)", () => {
  const layout = { lengthMm: 2000, efficiency: 0.792, demand: { P: 1, M: 2, G: 1 }, widthMm: 1500 };

  it("referência: o aproveitamento de antes da confecção; sem ele, 80% geral", () => {
    expect(markerReference(82)).toEqual({ efficiency: 0.82, source: "org" });
    expect(markerReference(null)).toEqual({ efficiency: 0.8, source: "default" });
    expect(markerReference(0)).toEqual({ efficiency: 0.8, source: "default" });
    expect(markerReference(150)).toEqual({ efficiency: 0.8, source: "default" });
  });

  it("o mesmo risco melhora ou piora conforme a referência", () => {
    // 79,2% contra 80%: gasta mais; contra 75% de antes da confecção: economiza.
    expect(computeMarkerSavings(layout, 4000).savedMeters).toBeLessThan(0);
    const org = computeMarkerSavings(layout, 4000, 0.75);
    expect(org.baselineLengthMm).toBe(Math.round(2000 * (0.792 / 0.75)));
    expect(org.savedMeters).toBeGreaterThan(0);
  });

  it("enfesto: folhas × (risco + 3 cm), peso, peças e economia do enfesto inteiro", () => {
    expect(SPREAD_END_MM).toBe(SPREAD_END_ALLOWANCE_MM);
    const s = spreadSummary({ ...layout, efficiency: 0.88 }, { plies: 10, priceCentsPerMeter: 4000, weightGsm: 200, referenceEfficiency: 0.8 });
    expect(s.sheetLengthMm).toBe(2030);
    expect(s.totalMeters).toBe(20.3);
    expect(s.totalKg).toBe(Math.round(20.3 * 1.5 * 200 * 100 / 1000) / 100);
    expect(s.produced).toEqual({ P: 10, M: 20, G: 10 });
    expect(s.garments).toBe(40);
    // Por folha: 2200 − 2000 = 200 mm; 10 folhas = 2 m = R$ 80.
    expect(s.savedMeters).toBe(2);
    expect(s.savedCents).toBe(8000);
    expect(s.worseThanReference).toBe(false);
    expect(spreadSummary(layout, { plies: 10 }).worseThanReference).toBe(true);
    expect(spreadSummary(layout, { plies: 10 }).totalKg).toBeNull();
  });

  it("encaixe e Ordem de Corte dão as mesmas folhas, metros e peso para o mesmo risco e pedido", () => {
    const wanted = { P: 10, M: 30, G: 5 };
    const plies = pliesForTargets(layout.demand, wanted).plies;
    const enc = spreadSummary(layout, { plies, weightGsm: 200 });
    const op = computeSpreadPlan(
      {
        generatedAt: "",
        product: { reference: null, name: "Saia", collection: null },
        pattern: { name: "Saia", version: 1, sizes: ["P", "M", "G"] },
        fabric: { name: "Linho", composition: null, widthMm: layout.widthMm, weightGsm: 200 },
        marker: { number: 1, widthMm: layout.widthMm, lengthMm: layout.lengthMm, efficiency: layout.efficiency },
        markerDemand: layout.demand,
        colorways: [{ name: "Cru", colorHex: null, mainFabric: null, lining: null, zipper: null, biasTape: null, thread: null, careWarnings: null, quantities: wanted }],
      },
      45,
    )!;
    expect(op.plies).toBe(enc.plies);
    expect(op.sheetLengthMm).toBe(enc.sheetLengthMm);
    expect(op.totalMeters).toBe(enc.totalMeters);
    expect(op.totalKg).toBe(enc.totalKg);
  });

  it("folhas pelas peças que preciso: o tamanho que mais pede manda", () => {
    expect(pliesForTargets({ P: 1, M: 2, G: 1 }, { P: 10, M: 30, G: 5 })).toEqual({ plies: 15, impossible: [] });
    expect(pliesForTargets({ P: 1, M: 2 }, { P: 3, G: 4 })).toEqual({ plies: 3, impossible: ["G"] });
    expect(pliesForTargets({ P: 1 }, {})).toEqual({ plies: 0, impossible: [] });
  });

  it("risco pior que a referência diz o que tentar", () => {
    const twoWay = worseMarkerTips({ rotationMode: "two_way", garmentsPerPly: 4, sizesInMarker: 3 });
    expect(twoWay.some((t) => t.includes("90°"))).toBe(true);
    const oneWay = worseMarkerTips({ rotationMode: "one_way", garmentsPerPly: 2, sizesInMarker: 2 });
    expect(oneWay.some((t) => t.includes("dois sentidos"))).toBe(true);
    expect(oneWay.some((t) => t.includes("curva maior"))).toBe(true);
    expect(oneWay.some((t) => t.includes("90°"))).toBe(false);
  });
});

describe("curvas da grade (Fase 11.2)", () => {
  const curve = (id: string) => COMMON_GRADE_CURVES.find((c) => c.id === id)!;
  const grades: Record<number, string[]> = {
    1: ["U"],
    2: ["P", "G"],
    3: ["P", "M", "G"],
    4: ["PP", "P", "M", "G"],
    6: ["PP", "P", "M", "G", "GG", "XG"],
    8: ["34", "36", "38", "40", "42", "44", "46", "48"],
  };

  it("a curva 1-2 se adapta à grade: pontas 1, meio 2", () => {
    const expected: Record<number, string> = {
      3: "Curva 1-2-1",
      4: "Curva 1-2-2-1",
      6: "Curva 1-2-2-2-2-1",
      8: "Curva 1-2-2-2-2-2-2-1",
    };
    for (const [n, label] of Object.entries(expected)) {
      const r = gradeCurveFor(curve("curva-1-2"), grades[Number(n)]!);
      expect(r).toMatchObject({ ok: true, label });
    }
    const pmg = gradeCurveFor(curve("curva-1-2"), grades[3]!);
    expect(pmg.ok && pmg.summary).toBe("P 1 · M 2 · G 1");
  });

  it("nenhum tamanho da grade fica sem peça, em nenhuma curva", () => {
    for (const sizes of Object.values(grades)) {
      for (const c of COMMON_GRADE_CURVES) {
        const r = gradeCurveFor(c, sizes);
        if (!r.ok) continue;
        expect(Object.keys(r.demand)).toEqual(sizes);
        for (const s of sizes) expect(r.demand[s]).toBeGreaterThan(0);
      }
    }
  });

  it("com menos de 3 tamanhos, a curva fica desligada e diz por quê; 1 por tamanho sempre vale", () => {
    for (const n of [1, 2]) {
      const r = gradeCurveFor(curve("curva-2-4"), grades[n]!);
      expect(r.ok).toBe(false);
      expect(!r.ok && r.reason).toContain(`esta grade tem ${n}`);
      expect(gradeCurveFor(curve("um-por-tamanho"), grades[n]!).ok).toBe(true);
    }
    const g8 = gradeCurveFor(curve("curva-2-4"), grades[8]!);
    expect(g8.ok && g8.demand).toEqual({ "34": 2, "36": 4, "38": 4, "40": 4, "42": 4, "44": 4, "46": 4, "48": 2 });
  });
});
