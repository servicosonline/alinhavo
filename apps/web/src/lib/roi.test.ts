import { describe, expect, it } from "vitest";
import { lastMonths, monthKey, monthLabel, pilotsOutlier, pilotsOutlierText, roiFee, roiMonth, roiYearProjection, type RoiBaseline } from "./roi";

const base: RoiBaseline = {
  pilotsPerMonth: 8,
  fabricPerPilotMm: 1800,
  pricePerMeterCents: 3200,
  hoursPerPilot: 6,
  hourRateCents: 2500,
  monthlyFabricMm: 2_000_000,
  efficiencyPct: 78,
  goalMonthlyCents: 100_000,
};

describe("resultados do mês", () => {
  it("pilotos evitados = os de antes − os cortados; tecido e horas de cada um", () => {
    const r = roiMonth(base, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null });
    expect(r.pilotsAvoided).toBe(3);
    expect(r.fabricMm).toBe(5400);
    expect(r.hours).toBe(18);
    expect(r.pilotCents).toBe(Math.round(5.4 * 3200) + 18 * 2500); // R$ 172,80 + R$ 450
    expect(r.nestingCents).toBe(0);
  });

  it("encaixe: aproveitamento melhor que o de antes economiza tecido; pior não conta", () => {
    // Só o tecido cortado: 100 m a 80% gastariam 102,56 m com os 78% de antes. O tecido informado do mês não entra.
    const r = roiMonth(base, { pilotsCut: null, cutFabricMm: 100_000, avgEfficiency: 0.8 });
    expect(r.pilotsAvoided).toBeNull();
    expect(r.nestingFabricMm).toBeCloseTo(100_000 * (0.8 / 0.78 - 1));
    expect(r.nestingCents).toBe(Math.round(100 * (0.8 / 0.78 - 1) * 3200));
    expect(roiMonth({ ...base, monthlyFabricMm: 0 }, { pilotsCut: null, cutFabricMm: 100_000, avgEfficiency: 0.8 }).nestingCents).toBe(r.nestingCents);
    expect(roiMonth(base, { pilotsCut: null, cutFabricMm: 100_000, avgEfficiency: 0.7 }).nestingFabricMm).toBe(0);
    expect(roiMonth({ ...base, efficiencyPct: null }, { pilotsCut: null, cutFabricMm: 100_000, avgEfficiency: 0.8 }).nestingFabricMm).toBe(0);
  });

  it("cortou mais que antes: não vira economia negativa", () => {
    expect(roiMonth(base, { pilotsCut: 12, cutFabricMm: 0, avgEfficiency: null }).pilotsAvoided).toBe(0);
  });

  it("progresso até a meta; sem meta, sem progresso", () => {
    const r = roiMonth(base, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null });
    expect(r.goalProgress).toBeCloseTo(r.netCents / 100_000);
    expect(roiMonth({ ...base, goalMonthlyCents: null }, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null }).goalProgress).toBeNull();
  });

  it("meses", () => {
    expect(monthKey(new Date("2026-11-15T12:00:00Z"))).toBe("2026-11-01");
    expect(lastMonths(3, "2026-01-01")).toEqual(["2026-01-01", "2025-12-01", "2025-11-01"]);
    expect(monthLabel("2026-03-01")).toBe("março de 2026");
  });
});

describe("mensalidade", () => {
  it("a líquida desconta a mensalidade e a meta conta a líquida", () => {
    const r = roiMonth(base, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null, feeCents: 23_800 });
    expect(r.feeCents).toBe(23_800);
    expect(r.netCents).toBe(r.totalCents - 23_800);
    expect(r.paybackMultiple).toBeCloseTo(r.totalCents / 23_800);
    expect(r.goalProgress).toBeCloseTo(r.netCents / 100_000);
  });

  it("sem preço: líquida = bruta, sem retorno", () => {
    const r = roiMonth(base, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null, feeCents: null });
    expect(r.netCents).toBe(r.totalCents);
    expect(r.paybackMultiple).toBeNull();
  });

  it("economia menor que a mensalidade: líquida negativa, meta em 0", () => {
    const r = roiMonth(base, { pilotsCut: 8, cutFabricMm: 0, avgEfficiency: null, feeCents: 11_900 });
    expect(r.netCents).toBe(-11_900);
    expect(r.goalProgress).toBe(0);
  });
});

describe("mensalidade da organização", () => {
  it("equipe pelo preço de cada papel no plano que vale agora", () => {
    const f = roiFee({ plan_id: "confeccao", status: "ativa" }, ["owner", "modelista", "estilista", "leitura"]);
    expect(f).toEqual({ plan: "confeccao", cents: 2 * 11_900 + 5_900, charging: true });
  });

  it("teste e cortesia: o valor de quando assinar, sem cobrança", () => {
    expect(roiFee({ plan_id: "modelista", status: "trial" }, ["owner"])).toEqual({ plan: "modelista", cents: 6_900, charging: false });
    expect(roiFee({ plan_id: "modelista", status: "cortesia" }, ["owner"]).charging).toBe(false);
  });

  it("vencido conta como Grátis (sem mensalidade)", () => {
    expect(roiFee({ plan_id: "confeccao", status: "vencida" }, ["owner", "admin"])).toEqual({ plan: "gratis", cents: 0, charging: false });
  });
});

describe("mês vazio e mensalidade em teste (Fase 11.3)", () => {
  it("mês sem pilotos nem risco é vazio; com qualquer um dos dois, não", () => {
    expect(roiMonth(base, { pilotsCut: null, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400 }).empty).toBe(true);
    expect(roiMonth(base, { pilotsCut: 3, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400 }).empty).toBe(false);
    expect(roiMonth(base, { pilotsCut: null, cutFabricMm: 100_000, avgEfficiency: 0.85, feeCents: 59_400 }).empty).toBe(false);
  });

  it("mensalidade não cobrada (teste, cortesia) aparece à parte e não sai da líquida", () => {
    const r = roiMonth(base, { pilotsCut: 8, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400, feeCharged: false });
    expect(r.feeCents).toBe(59_400);
    expect(r.feeDeducted).toBe(false);
    expect(r.netCents).toBe(r.totalCents);
    expect(r.paybackMultiple).toBeCloseTo(r.totalCents / 59_400, 6);
    const charged = roiMonth(base, { pilotsCut: 8, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400, feeCharged: true });
    expect(charged.feeDeducted).toBe(true);
    expect(charged.netCents).toBe(charged.totalCents - 59_400);
  });

  it("projeção pela média dos meses com dado; sem nenhum, sem projeção (nunca prejuízo de mês vazio)", () => {
    const vazio = roiMonth(base, { pilotsCut: null, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400, feeCharged: true });
    expect(vazio.netCents).toBe(-59_400);
    expect(roiYearProjection([vazio, vazio])).toBeNull();
    const a = roiMonth(base, { pilotsCut: 5, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400, feeCharged: true });
    const b = roiMonth(base, { pilotsCut: 2, cutFabricMm: 0, avgEfficiency: null, feeCents: 59_400, feeCharged: true });
    expect(roiYearProjection([vazio, a, b])).toBe(Math.round(((a.netCents + b.netCents) / 2) * 12));
  });
});

describe("pilotos fora do normal (Fase 14.5)", () => {
  it("acima de 3 vezes os de antes pede confirmação; sem os de antes, nada é estranho", () => {
    expect(pilotsOutlier(80, 6)).toBe(true);
    expect(pilotsOutlier(18, 6)).toBe(false);
    expect(pilotsOutlier(19, 6)).toBe(true);
    expect(pilotsOutlier(null, 6)).toBe(false);
    expect(pilotsOutlier(80, 0)).toBe(false);
    expect(pilotsOutlier(80, null)).toBe(false);
  });

  it("a pergunta diz o mês e o normal", () => {
    expect(pilotsOutlierText(80, 6, "2026-12-01")).toBe("80 pilotos em dezembro? Antes eram 6 por mês.");
  });
});
