import { describe, expect, it } from "vitest";
import { computeSpreadPlan, type CutOrderInput } from "@alinhavo/export/cut-order-pdf";
import { markerStaleness } from "./encaixe/marker-role";
import { freeRolls } from "./fabric-rolls";
import { orderMarkerLabel, orderSpread, orderStock, staleText, stockText, suggestMarker, type OrderMarker, type OrderRolls } from "./new-order";
import { readGrade, sumCounts } from "./production";

const marker = (number: number, over: Partial<OrderMarker> = {}): OrderMarker => ({
  id: `r${number}`,
  number,
  fabric_role: null,
  pattern_version: 3,
  width_mm: 1500,
  used_width_mm: 1480,
  lengthMm: 4213.7,
  demand: { P: 1, M: 2, G: 1 },
  stale: null,
  ...over,
});
const roll = (id: string, width_mm: number, meters: number, color: string | null = null) => ({ id, lot_code: id, width_mm, meters, color });
const rolls = (...free: ReturnType<typeof roll>[]): OrderRolls => ({ kind: "ok", free, registered: free.length });
const NO_ROLLS: OrderRolls = { kind: "ok", free: [], registered: 0 };
const order = { P: 10, M: 30, G: 12 };

describe("Risco sugerido (Fase 20.4)", () => {
  const pick = (markers: OrderMarker[], quantities: Record<string, number> = order, r: OrderRolls = NO_ROLLS) => suggestMarker({ markers, quantities, rolls: r });

  it("o mais novo dos que servem, com o porquê", () => {
    const s = pick([marker(4), marker(9), marker(7)], order, rolls(roll("a", 1500, 50), roll("b", 1400, 50)));
    expect(s.marker?.number).toBe(9);
    expect(s.why).toBe("É do tecido principal e da versão atual do molde, com todos os tamanhos do pedido. Cabe em 1 de 2 rolos livres. É o mais novo dos 3 que servem.");
  });

  it("um risco mais novo perde para o antigo quando é de forro, de versão velha, sem um tamanho ou largo demais", () => {
    const stock = rolls(roll("a", 1480, 50));
    for (const bad of [
      { fabric_role: "forro" },
      { fabric_role: "all" },
      { stale: "versao-antiga" as const },
      { stale: "outro-molde" as const },
      { stale: "outro-bloco" as const },
      { demand: { P: 1, M: 2 } },
      { used_width_mm: 1481 },
      { width_mm: 1600, used_width_mm: null },
    ])
      expect(pick([marker(4), marker(9, bad)], order, stock).marker?.number, JSON.stringify(bad)).toBe(4);
  });

  it("nenhum serve: diz o primeiro motivo", () => {
    expect(pick([])).toMatchObject({ marker: null, why: "Este produto ainda não tem risco do encaixe salvo." });
    expect(pick([marker(1, { fabric_role: "forro" })]).why).toContain("Nenhum risco salvo é só do tecido principal");
    expect(pick([marker(1, { stale: "versao-antiga", pattern_version: 2 })]).why).toContain("O risco nº 1 é da versão 2 do molde");
    expect(pick([marker(1, { stale: "sem-molde" })]).why).toContain("sem molde ligado");
    expect(pick([marker(1, { demand: { P: 1 } }), marker(2, { demand: { P: 1, M: 1 } })]).why).toContain("No nº 2, o mais novo, falta G.");
  });

  it("nenhum cabe nos rolos: leva o encaixe para a largura do rolo mais largo", () => {
    const s = pick([marker(5)], order, rolls(roll("a", 1400, 90), roll("b", 1470, 10)));
    expect(s).toEqual({ marker: null, why: "O risco nº 5 ocupa 148 cm, e o rolo livre mais largo tem 147 cm.", renestWidthMm: 1470 });
  });

  it("sem rolo para comparar, a largura não elimina, e a tela não diz que coube", () => {
    expect(pick([marker(5)]).why).toContain("Sem rolo livre para conferir a largura");
    const failed = pick([marker(5)], order, { kind: "erro" });
    expect(failed.marker?.number).toBe(5);
    expect(failed.why).toContain("A largura não foi conferida");
  });

  it("grade vazia já sugere, sem falar em tamanhos", () => {
    const s = pick([marker(5, { demand: { P: 1 } })], {});
    expect(s.marker?.number).toBe(5);
    expect(s.why).not.toContain("tamanhos");
  });

  it("a lista diz o que há de errado em cada risco", () => {
    expect(orderMarkerLabel(marker(5), order, NO_ROLLS)).toBe("Risco nº 5 · 148 cm");
    expect(orderMarkerLabel(marker(5, { stale: "versao-antiga", pattern_version: 1, demand: { P: 1 } }), order, rolls(roll("a", 1400, 9)))).toBe(
      "Risco nº 5 · 148 cm · molde versão 1, antiga · sem M, G · não cabe nos rolos livres",
    );
    expect(orderMarkerLabel(marker(5, { fabric_role: "forro" }), order, rolls(roll("a", 1400, 9)))).toBe("Risco nº 5 · forro · 150 cm");
  });

  it("cada motivo de risco velho tem a sua frase", () => {
    const row = { pattern_id: "m", pattern_version: 3, block_pattern_id: null as string | null, block_version: null as number | null };
    const pattern = { id: "m", current_version: 3 };
    expect(markerStaleness(row, pattern, null)).toBeNull();
    const cases = [
      markerStaleness(row, null, null),
      markerStaleness(row, { id: "x", current_version: 3 }, null),
      markerStaleness(row, { id: "m", current_version: 4 }, null),
      markerStaleness({ ...row, block_pattern_id: "b", block_version: 1 }, pattern, { current_version: 2 }),
    ];
    expect(cases).toEqual(["sem-molde", "outro-molde", "versao-antiga", "outro-bloco"]);
    expect(new Set(cases.map((stale) => staleText(marker(1, { stale })))).size).toBe(4);
  });
});

describe("Enfesto da prévia = Ordem de Corte da OP", () => {
  // Como a página da OP monta a Ordem de Corte: uma cor, com a grade gravada.
  const cutOrder = (m: OrderMarker, quantities: Record<string, number>): CutOrderInput => ({
    generatedAt: "",
    product: { reference: null, name: "Calça", collection: null, sealedAt: null, boughtReady: false },
    pattern: { name: "Calça", version: 3, sizes: Object.keys(quantities) },
    fabric: { name: "Sarja", composition: null, widthMm: 1500, weightGsm: null, selvageMm: null, shrinkageWarpPct: null, shrinkageWeftPct: null },
    marker: { number: m.number, widthMm: m.width_mm, usedWidthMm: m.used_width_mm, lengthMm: m.lengthMm, efficiency: 0.8, crossGrainPieces: 0 },
    markerDemand: m.demand,
    reservedRollWidthsMm: [],
    orderNumber: 1,
    colorways: [
      { name: "Azul", colorHex: null, mainFabric: null, lining: null, zipper: null, biasTape: null, thread: null, careWarnings: null, quantities },
    ],
  });

  it.each([
    [{ P: 10, M: 20, G: 10 }],
    [{ P: 10, M: 31, G: 12 }],
    [{ P: 1 }],
    [{ P: 7, M: 3, G: 44 }],
    [{ P: 10, GG: 6 }],
  ])("folhas, metros, sobra e tamanhos que faltam iguais: %j", (quantities) => {
    for (const m of [marker(1), marker(2, { lengthMm: 6051.25, demand: { P: 2, M: 1, G: 3 } }), marker(3, { lengthMm: 987.654 })]) {
      const plan = computeSpreadPlan(cutOrder(m, quantities), sumCounts(quantities))!;
      const mine = orderSpread(m, quantities);
      expect(mine).toEqual({
        plies: plan.plies,
        meters: plan.totalMeters,
        sheetLengthMm: plan.sheetLengthMm,
        overcut: plan.overcut,
        missingSizes: plan.missingSizes,
      });
    }
  });

  it("um caso feito à mão: 15 folhas de 4,2437 m", () => {
    expect(orderSpread(marker(1), { P: 10, M: 30, G: 12 })).toMatchObject({ plies: 15, meters: 63.66, overcut: { P: 5, G: 3 }, missingSizes: [] });
  });

  it("a grade da tela é lida como no servidor: inválida não vira número", () => {
    const read = (v: string) => readGrade(() => v, ["P"]);
    expect(read("12")).toEqual({ quantities: { P: 12 }, total: 12 });
    expect(read("")).toEqual({ quantities: {}, total: 0 });
    for (const bad of ["1.5", "-3", "abc", "100001"]) expect(read(bad)).toHaveProperty("error");
  });
});

describe("Tecido em rolos", () => {
  it("soma só o rolo livre que comporta o risco: reservado e estreito ficam de fora", () => {
    const all = [roll("livre", 1500, 50), roll("exato", 1480, 20.5), roll("estreito", 1479, 300), roll("reservado", 1500, 300), roll("vazio", 1500, 0)];
    const r: OrderRolls = { kind: "ok", registered: all.length, free: freeRolls(all, new Set(["reservado"])) };
    expect(orderStock(marker(1), 84.5, r)).toMatchObject({ kind: "ok", available: 70.5, missing: 14, rolls: 2 });
  });

  it("falta, basta e a conta exata", () => {
    const say = (meters: number) => stockText(orderStock(marker(1), meters, rolls(roll("a", 1500, 120))), meters, "Azul");
    expect(say(134)).toEqual({ text: "Você tem 120 m em rolos que servem. Faltam 14 m.", detail: null, alert: true });
    expect(say(120)).toEqual({ text: "Tem tecido: 120 m em rolos que servem.", detail: null, alert: false });
    expect(say(120.01).text).toContain("Faltam 0,01 m");
  });

  it("rolo de outra cor nunca vira \"Tem tecido\"", () => {
    const stock = orderStock(marker(1), 60, rolls(roll("a", 1500, 80, "Preto"), roll("b", 1500, 20), roll("c", 1500, 10, " Preto ")));
    const red = stockText(stock, 60, "Vermelho");
    expect(red.text).toBe("Você tem 110 m em rolos que servem.");
    expect(red.detail).toBe("Confira a cor dos rolos: 90 m Preto e 20 m sem cor anotada.");
    expect(stockText(orderStock(marker(1), 60, rolls(roll("a", 1500, 80, "PRETO"))), 60, "Preto")).toMatchObject({ detail: null, text: expect.stringContaining("Tem tecido") });
    // OP sem cor, rolo com cor: também confere.
    expect(stockText(orderStock(marker(1), 60, rolls(roll("a", 1500, 80, "Preto"))), 60, null).detail).toContain("Confira a cor");
  });

  it("risco sem um dos tamanhos: os metros são parciais, nunca \"Tem tecido\"", () => {
    expect(stockText(orderStock(marker(1), 10, rolls(roll("a", 1500, 80))), 10, null, true).text).not.toContain("Tem tecido");
  });

  it("sem tecido, sem cadastro, tudo reservado, estreito e leitura que falhou são coisas diferentes", () => {
    const say = (r: OrderRolls) => stockText(orderStock(marker(1), 60, r), 60, null);
    expect(say({ kind: "sem-tecido" }).text).toContain("sem tecido ligado");
    expect(say(NO_ROLLS)).toMatchObject({ text: "Nenhum rolo deste tecido cadastrado. O enfesto pede 60 m.", alert: false });
    expect(say({ kind: "ok", free: [], registered: 3 })).toMatchObject({ text: expect.stringContaining("Faltam 60 m"), alert: true });
    expect(say(rolls(roll("a", 1400, 500)))).toMatchObject({ text: expect.stringContaining("o rolo mais largo tem 140 cm. Faltam 60 m"), alert: true });
    expect(say({ kind: "erro" }).text).toContain("Não foi possível conferir");
  });
});
