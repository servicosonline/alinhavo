import { describe, expect, it } from "vitest";
import { checkMarkerInput, computeMarkerSavings, findUnpairedSymmetricPieces, formatDemand, formatEfficiency, formatMeters, formatPerGarment, readMarkerInput } from "./marker";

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
    expect(s.baseline80LengthMm).toBe(2200);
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
