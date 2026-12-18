import { bodyMisses, createMannequin, MEASUREMENT_KEYS } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import {
  BODY_FIELD_NAME,
  BODY_GROUPS,
  bodyMeasurements,
  bodyMissText,
  bodySummary,
  bodyTypeOverrides,
  estimatedBody,
  estimatedKeys,
  estimatedLines,
  limbLevelName,
  naturalBelly,
  overrideCount,
  setBelly,
  setBodyOverride,
  setLimb,
  suggestedBelly,
} from "./body";

const TABELA = { altura: 1680, busto: 920, cintura: 740, quadril: 1000 };

describe("manequim ajustado na Prova", () => {
  it("a tela mostra cada medida do corpo uma vez", () => {
    const keys = BODY_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
    expect([...keys].sort()).toEqual([...MEASUREMENT_KEYS].sort());
    for (const k of MEASUREMENT_KEYS) expect(BODY_FIELD_NAME[k]).toBeTruthy();
  });

  it("trocar uma medida guarda o ajuste; voltar ao valor da tabela tira", () => {
    const { table } = bodyMeasurements(TABELA, {});
    const a = setBodyOverride({}, table, "altura", 1755.4);
    expect(a).toEqual({ altura: 1755 });
    expect(overrideCount(a)).toBe(1);
    expect(setBodyOverride(a, table, "altura", 1680)).toEqual({});
  });

  it("prende o valor aos limites do corpo e ignora o que não é número", () => {
    const { table } = bodyMeasurements(TABELA, {});
    expect(setBodyOverride({}, table, "punho", 5)).toEqual({ punho: 100 });
    expect(setBodyOverride({ coxa: 600 }, table, "coxa", Number.NaN)).toEqual({ coxa: 600 });
  });

  it("as medidas estimadas acompanham o ajuste, como no Worker", () => {
    const { table, values, estimated } = bodyMeasurements(TABELA, { quadril: 1100, coxa: 650 });
    expect(table.quadril).toBe(1000);
    expect(values.quadril).toBe(1100);
    expect(values.joelho).toBeCloseTo(1100 * 0.38, 9);
    expect(estimated).not.toContain("coxa");
    expect(estimated).toContain("joelho");
  });
});

describe("tipos de corpo e condições", () => {
  it("tipo de corpo multiplica a tabela e a pessoa vê os valores como medidas trocadas", () => {
    const { table } = bodyMeasurements(TABELA, {});
    const plus = bodyTypeOverrides(table, "plus");
    expect(plus.cintura).toBe(Math.round(740 * 1.32));
    expect(plus.altura).toBeUndefined();
    const magro = bodyTypeOverrides(table, "magro");
    expect(magro.busto).toBe(Math.round(920 * 0.9));
    // Nunca sai dos limites do corpo.
    const tiny = bodyMeasurements({ ...TABELA, punho: 100 }, {}).table;
    expect(bodyTypeOverrides(tiny, "magro").punho ?? 100).toBeGreaterThanOrEqual(100);
  });

  it("corte de membro: inteiro sai da lista; nomes dos pontos prontos e dos outros", () => {
    let c = setLimb({}, "leftArm", 1.5);
    expect(c).toEqual({ limbs: { leftArm: 1.5 } });
    expect(limbLevelName("leftArm", 1.5)).toBe("Abaixo do cotovelo");
    expect(limbLevelName("rightLeg", 0)).toBe("Sem a perna");
    expect(limbLevelName("rightLeg", 1.25)).toBe("25% da canela");
    c = setLimb(c, "leftArm", 3);
    expect(c).toEqual({});
    expect(setLimb({}, "rightLeg", -2)).toEqual({ limbs: { rightLeg: 0 } });
  });

  it("gestante: sugere uma barriga maior que a volta natural e respeita os limites", () => {
    const { values } = bodyMeasurements(TABELA, {});
    expect(suggestedBelly(values)).toBeGreaterThan(naturalBelly(values));
    expect(setBelly({}, 99999).belly).toBe(2200);
    expect(setBelly({ belly: 1000 }, null)).toEqual({});
  });

  it("resumo do painel", () => {
    expect(bodySummary({}, {})).toBe("pela tabela");
    expect(bodySummary({ altura: 1700 }, { belly: 1100, limbs: { leftArm: 0, rightLeg: 1 } })).toBe("1 medida trocada · gestante · 2 membros");
    expect(overrideCount({})).toBe(0);
  });
});

describe("corpo estimado (12.15)", () => {
  const COMPLETA = Object.fromEntries(Object.entries(bodyMeasurements(TABELA, {}).table).map(([k, v]) => [BODY_FIELD_NAME[k as keyof typeof BODY_FIELD_NAME], v]));

  it("petite encurta o corpo e não mexe nas voltas; 60+ engrossa a cintura e afina a coxa", () => {
    const { table } = bodyMeasurements(COMPLETA, {});
    const petite = bodyTypeOverrides(table, "petite");
    expect(petite.altura).toBe(Math.round(1680 * 0.93));
    expect(petite.entrepernas!).toBeLessThan(table.entrepernas);
    for (const k of ["busto", "cintura", "quadril", "coxa", "braco", "joelho"] as const) expect(petite[k], k).toBeUndefined();
    const mais = bodyTypeOverrides(table, "60mais");
    expect(mais.cintura! / table.cintura).toBeGreaterThan(mais.quadril! / table.quadril);
    expect(mais.coxa!).toBeLessThan(table.coxa);
  });

  it("o manequim veste os dois tipos na medida pedida", () => {
    const { table } = bodyMeasurements(COMPLETA, {});
    for (const id of ["petite", "60mais"] as const) {
      const body = createMannequin(COMPLETA, "em-pe", bodyTypeOverrides(table, id));
      expect(bodyMisses(body.fit.reading.values, body.fit.obtained), id).toEqual([]);
      expect(body.fit.reading.rejected, id).toEqual([]);
    }
  });

  it("tabela completa e medida numa pessoa não é estimativa", () => {
    const e = estimatedBody(COMPLETA);
    expect(estimatedKeys(e)).toEqual([]);
    expect(estimatedLines(e)).toEqual([]);
  });

  it("separa a origem: proporção, tabela estendida e tipo de corpo", () => {
    const { table } = bodyMeasurements(TABELA, {});
    const petite = bodyTypeOverrides(table, "petite");
    const e = estimatedBody(TABELA, ["cintura", "Quadril", "comprimento da saia"], petite, petite);
    expect(e.type).toContain("altura");
    expect(e.table).toEqual(["cintura", "quadril"]);
    expect(e.proportion).toContain("coxa");
    expect(e.proportion).not.toContain("altura");
    expect(estimatedLines(e)).toHaveLength(3);
    // Cada medida num grupo só.
    expect(estimatedKeys(e)).toHaveLength(e.type.length + e.table.length + e.proportion.length);
  });

  it("a medida que a pessoa digitou por cima deixa de ser estimativa", () => {
    const { table } = bodyMeasurements(COMPLETA, {});
    const mais = bodyTypeOverrides(table, "60mais");
    const e = estimatedBody(COMPLETA, ["busto"], { ...mais, cintura: 812, busto: 930 }, mais);
    expect(estimatedKeys(e)).not.toContain("cintura");
    expect(estimatedKeys(e)).not.toContain("busto");
    expect(e.type).toContain("quadril");
  });

  it("busto e tórax na mesma tabela: vale a marca do último, o que o corpo veste", () => {
    expect(estimatedBody({ ...COMPLETA, "tórax": 960 }, ["tórax"]).table).toEqual(["busto"]);
    expect(estimatedBody({ ...COMPLETA, "tórax": 960 }, ["busto"]).table).toEqual([]);
  });

  it("diz a volta em que o corpo não chegou à medida", () => {
    const asked = { ...bodyMeasurements(TABELA, {}).table, cintura: 1200 };
    const misses = bodyMisses(asked, { busto: 921, cintura: 1118.94, quadril: 1000 });
    expect(bodyMissText(misses)).toBe("cintura saiu com 111,9 cm em vez de 120 cm");
  });
});
