import { describe, expect, it } from "vitest";
import { EXTEND_MAX, extendSizeChart, parseSizes, suggestNextSizes, type ChartExtension, type ChartValues } from "./size-chart-extend";

const ok = (r: ReturnType<typeof extendSizeChart>): ChartExtension => {
  if ("error" in r) throw new Error(r.error);
  return r;
};
const erro = (r: ReturnType<typeof extendSizeChart>) => ("error" in r ? r.error : null);

const NUM: ChartValues = {
  cintura: { "50": 960, "52": 1010, "54": 1065 },
  quadril: { "50": 1180, "52": 1230, "54": 1280 },
  altura: { "50": 1650, "52": 1650, "54": 1650 },
};

describe("estender a tabela de medidas", () => {
  it("continua o passo dos dois últimos tamanhos, e não o da tabela inteira", () => {
    const r = ok(extendSizeChart(["50", "52", "54"], NUM, ["56", "58"]));
    expect(r.from).toEqual(["52", "54"]);
    expect(r.rows.map((x) => [x.name, x.stepMm, x.bySize])).toEqual([
      ["cintura", 55, { "56": 1120, "58": 1175 }],
      ["quadril", 50, { "56": 1330, "58": 1380 }],
      ["altura", 0, { "56": 1650, "58": 1650 }],
    ]);
    expect(r.warnings).toEqual([]);
  });

  it("numeração que pula: o passo vale pelo número, não pela posição", () => {
    const r = ok(extendSizeChart(["44", "48"], { cintura: { "44": 800, "48": 900 } }, ["50", "54"]));
    expect(r.rows[0]!.bySize).toEqual({ "50": 950, "54": 1050 });
  });

  it("em letras, um passo por tamanho", () => {
    const r = ok(extendSizeChart(["G", "GG"], { busto: { G: 1000, GG: 1060 } }, ["G1", "G2"]));
    expect(r.rows[0]!.bySize).toEqual({ G1: 1120, G2: 1180 });
  });

  it("estender em duas vezes dá o mesmo que numa só", () => {
    const uma = ok(extendSizeChart(["52", "54"], NUM, ["56", "58"]));
    const a = ok(extendSizeChart(["52", "54"], NUM, ["56"]));
    const juntos: ChartValues = Object.fromEntries(Object.entries(NUM).map(([n, v]) => [n, { ...v, ...a.rows.find((r) => r.name === n)!.bySize }]));
    const b = ok(extendSizeChart(["52", "54", "56"], juntos, ["58"]));
    for (const r of uma.rows) expect(b.rows.find((x) => x.name === r.name)!.bySize["58"]).toBe(r.bySize["58"]);
  });

  it("medida sem valor num dos dois últimos fica vazia, com aviso; nada é inventado", () => {
    const r = ok(extendSizeChart(["52", "54"], { ...NUM, coxa: { "52": 700 } }, ["56"]));
    expect(r.skipped).toEqual(["coxa"]);
    expect(r.rows.some((x) => x.name === "coxa")).toBe(false);
    expect(r.warnings.join()).toContain("coxa");
  });

  it("avisa quando o passo é do regular e o tamanho novo é plus", () => {
    const r = ok(extendSizeChart(["40", "42", "44"], { cintura: { "42": 800, "44": 840 } }, ["46", "48", "50"]));
    expect(r.warnings.join()).toContain("faixa regular");
  });

  it("valor impossível fica vazio e valor fora do corpo da Prova é avisado", () => {
    const r = ok(extendSizeChart(["52", "54"], { folga: { "52": 100, "54": 40 }, cintura: { "52": 1500, "54": 1700 } }, ["56"]));
    expect(r.rows.find((x) => x.name === "folga")!.bySize).toEqual({});
    expect(r.warnings.join()).toContain("folga no 56");
    expect(r.warnings.join()).toContain("cintura no 56");
  });

  it("recusa com o motivo", () => {
    expect(erro(extendSizeChart(["54"], NUM, ["56"]))).toContain("dois tamanhos");
    expect(erro(extendSizeChart(["52", "54"], NUM, []))).toContain("Digite");
    expect(erro(extendSizeChart(["52", "54"], NUM, ["54"]))).toContain("já está");
    expect(erro(extendSizeChart(["52", "54"], NUM, ["50"]))).toContain("depois do 54");
    expect(erro(extendSizeChart(["52", "54"], NUM, ["58", "56"]))).toContain("crescente");
    expect(erro(extendSizeChart(["52", "54"], {}, ["56"]))).toContain("Preencha");
    const muitos = Array.from({ length: EXTEND_MAX + 1 }, (_, i) => String(56 + i * 2));
    expect(erro(extendSizeChart(["52", "54"], NUM, muitos))).toContain(String(EXTEND_MAX));
  });

  it("sugere os próximos números; em letras não adivinha", () => {
    expect(suggestNextSizes(["50", "52", "54"])).toEqual(["56", "58", "60"]);
    expect(suggestNextSizes(["G", "GG"])).toEqual([]);
    expect(suggestNextSizes(["54"])).toEqual([]);
    expect(parseSizes("g1, G2; g1  g3")).toEqual(["G1", "G2", "G3"]);
  });
});
