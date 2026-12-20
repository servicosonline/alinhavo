import { describe, expect, it } from "vitest";
import { roiMonth, type RoiBaseline } from "./roi";
import { cutSummary, roiForecast, roiOrders, savedFabricMm, type RoiOrderRow } from "./roi-cuts";

const baseline: RoiBaseline = {
  pilotsPerMonth: 8,
  fabricPerPilotMm: 1800,
  pricePerMeterCents: 3200,
  hoursPerPilot: 6,
  hourRateCents: 2500,
  monthlyFabricMm: 2_000_000,
  efficiencyPct: 78,
  goalMonthlyCents: null,
};

const ev = (stage: string, day: string) => ({ stage, entered_at: `${day}T12:00:00.000Z` });

/** Calça: risco de 2,97 m com P1 M2 G1; a grade pede 20 folhas de 3,00 m = 60 m. */
const calca = (over: Partial<RoiOrderRow> = {}): RoiOrderRow => ({
  id: "op1",
  number: 1,
  label: "Calça",
  stage: "costura",
  quantities: { P: 20, M: 40, G: 20 },
  marker: { number: 4, length_mm: 2970, efficiency: 0.84, demand: { P: 1, M: 2, G: 1 }, fabric_role: null },
  events: [ev("corte", "2026-12-10"), ev("costura", "2026-12-12")],
  rolls: [],
  ...over,
});
const one = (over: Partial<RoiOrderRow> = {}) => roiOrders([calca(over)])[0];

describe("o que foi cortado nas OPs", () => {
  it("sem rolos, os metros do enfesto; com a baixa, os confirmados", () => {
    expect(one()).toMatchObject({ fabricMm: 60_000, source: "enfesto", efficiency: 0.84, skipped: null, cutAt: "2026-12-12T12:00:00.000Z" });
    const rolls = [
      { used_m: "40.50", confirmed_at: "2026-12-12T13:00:00Z" },
      { used_m: 22, confirmed_at: "2026-12-12T13:05:00Z" },
      { used_m: null, confirmed_at: null },
    ];
    expect(one({ rolls })).toMatchObject({ fabricMm: 62_500, source: "rolos" });
  });

  it("no corte ainda não foi cortado, a não ser que os metros dos rolos já tenham sido confirmados", () => {
    const waiting = { stage: "corte", events: [ev("corte", "2026-12-10")] };
    expect(one(waiting)!.cutAt).toBeNull();
    expect(one({ ...waiting, rolls: [{ used_m: 30, confirmed_at: "2026-12-11T10:00:00Z" }] })!.cutAt).toBe("2026-12-11T10:00:00Z");
  });

  it("vale a última saída do corte, e a baixa tardia não muda o mês", () => {
    const events = [ev("corte", "2026-11-20"), ev("costura", "2026-11-21"), ev("corte", "2026-11-22"), ev("lavanderia", "2026-12-02"), ev("pronto", "2026-12-15")];
    expect(one({ stage: "pronto", events })!.cutAt).toBe("2026-12-02T12:00:00.000Z");
    expect(one({ stage: "corte", events: events.slice(0, 3) })!.cutAt).toBeNull();
    expect(one({ rolls: [{ used_m: 60, confirmed_at: "2027-01-04T10:00:00Z" }] })!.cutAt).toBe("2026-12-12T12:00:00.000Z");
    // OP que já nasceu na facção.
    expect(one({ stage: "faccao", events: [ev("faccao", "2026-12-05")] })!.cutAt).toBe("2026-12-05T12:00:00.000Z");
  });

  it("cancelada não entra; sem risco ou com risco de forro aparece fora da conta", () => {
    expect(roiOrders([calca({ stage: "cancelada", rolls: [{ used_m: 60, confirmed_at: "2026-12-12T13:00:00Z" }] })])).toEqual([]);
    expect(one({ marker: null })).toMatchObject({ efficiency: null, skipped: "sem risco na OP" });
    expect(one({ marker: { ...calca().marker!, fabric_role: "forro" } })).toMatchObject({ efficiency: null, skipped: "o risco não é só do tecido principal" });
    expect(one({ quantities: { XG: 10 } })).toMatchObject({ fabricMm: null, skipped: "o risco não tem os tamanhos da OP" });
    expect(cutSummary(roiOrders([calca({ marker: null, rolls: [{ used_m: 60, confirmed_at: "2026-12-12T13:00:00Z" }] })]))).toEqual({ fabricMm: 0, avgEfficiency: null });
  });

  it("pesa os riscos pelos metros, e a soma das OPs é a conta do mês", () => {
    const small = calca({ id: "op2", number: 2, quantities: { M: 4 }, marker: { ...calca().marker!, efficiency: 0.6 } }); // 2 folhas = 6 m
    const orders = roiOrders([calca(), small]);
    const s = cutSummary(orders);
    expect(s.fabricMm).toBe(66_000);
    expect(s.avgEfficiency).toBeCloseTo((60 * 0.84 + 6 * 0.6) / 66, 10);
    const each = orders.reduce((t, o) => t + savedFabricMm(o.fabricMm!, o.efficiency!, 78), 0);
    expect(roiMonth(baseline, { pilotsCut: null, cutFabricMm: s.fabricMm, avgEfficiency: s.avgEfficiency }).nestingFabricMm).toBeCloseTo(each, 6);
  });

  it("dezembro mostra a economia da calça mesmo com o risco de teste da blusa salvo", () => {
    const orders = roiOrders([calca()]);
    const s = cutSummary(orders);
    const month = roiMonth(baseline, { pilotsCut: null, cutFabricMm: s.fabricMm, avgEfficiency: s.avgEfficiency });
    expect(month.empty).toBe(false);
    expect(month.nestingCents).toBe(Math.round(60 * (0.84 / 0.78 - 1) * 3200)); // R$ 147,69
    const blusa = { product_id: "blusa", number: 1, efficiency: 0.682, fabric_role: null };
    expect(roiForecast(baseline, orders, [blusa])).toBeNull();
  });
});

describe("economia prevista, ainda não cortada", () => {
  const marker = (product_id: string, number: number, efficiency: number, fabric_role: string | null = null) => ({ product_id, number, efficiency, fabric_role });

  it("as OPs no corte, pelos metros do enfesto; as já cortadas não", () => {
    const waiting = calca({ id: "op2", number: 2, stage: "corte", events: [ev("corte", "2026-12-18")] });
    expect(roiForecast(baseline, roiOrders([calca(), waiting]), [marker("x", 1, 0.9)])).toEqual({
      fabricMm: savedFabricMm(60_000, 0.84, 78),
      cents: Math.round(60 * (0.84 / 0.78 - 1) * 3200),
      basis: "ops",
      count: 1,
    });
  });

  it("sem OP (teste grátis): o risco mais novo de cada produto, no tecido do mês", () => {
    const f = roiForecast(baseline, [], [marker("a", 1, 0.5), marker("a", 2, 0.84), marker("b", 1, 0.8), marker("b", 2, 0.95, "forro")])!;
    expect(f).toMatchObject({ basis: "riscos", count: 2 });
    expect(f.fabricMm).toBeCloseTo(2_000_000 * (1 - 0.78 / 0.82), 3);
  });

  it("sem economia a prever, nada aparece", () => {
    expect(roiForecast(baseline, [], [marker("a", 1, 0.7)])).toBeNull();
    expect(roiForecast({ ...baseline, efficiencyPct: null }, [], [marker("a", 1, 0.9)])).toBeNull();
    expect(roiForecast(baseline, [], [])).toBeNull();
  });
});
