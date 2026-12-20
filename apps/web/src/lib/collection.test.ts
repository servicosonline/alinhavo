import { describe, expect, it } from "vitest";
import {
  buildCollectionDossier,
  collectionPhase,
  daysLate,
  formatDay,
  isStatusBehindFitting,
  isHomologationStatus,
  isProductStatus,
  matchesProductFilter,
  milestoneState,
  readCollectionPhase,
  readDay,
  costCeilingExcessCents,
  isProductMixTier,
  parseMixTarget,
  readProductFilter,
  suggestedStatus,
  summarizeCollectionMix,
  todayInBrazil,
} from "./collection";

describe("cronograma", () => {
  it("situação da etapa pela data", () => {
    expect(milestoneState("2026-11-10", null, "2026-11-14")).toBe("atrasada");
    expect(milestoneState("2026-11-14", null, "2026-11-14")).toBe("proxima"); // no dia do prazo ainda não atrasou
    expect(milestoneState("2026-11-21", null, "2026-11-14")).toBe("proxima");
    expect(milestoneState("2026-11-22", null, "2026-11-14")).toBe("futura");
    expect(milestoneState("2026-11-10", "2026-11-12T10:00:00Z", "2026-11-14")).toBe("concluida");
  });

  it("dias de atraso", () => {
    expect(daysLate("2026-11-10", null, "2026-11-14")).toBe(4);
    expect(daysLate("2026-11-20", null, "2026-11-14")).toBe(0);
    expect(daysLate("2026-11-10", "2026-11-11", "2026-11-14")).toBe(0);
  });

  it("hoje no fuso de São Paulo, mesmo de madrugada em UTC", () => {
    expect(todayInBrazil(new Date("2026-11-15T02:00:00Z"))).toBe("2026-11-14");
    expect(todayInBrazil(new Date("2026-11-15T12:00:00Z"))).toBe("2026-11-15");
  });
});

describe("produto", () => {
  it("com a piloto lacrada, sugere aprovado só quando a cliente aprovou e o produto está antes disso", () => {
    expect(suggestedStatus("prova", "aprovado", false)).toBe("aprovado");
    expect(suggestedStatus("ideia", "aprovado", false)).toBe("aprovado");
    expect(suggestedStatus("aprovado", "aprovado", false)).toBeNull();
    expect(suggestedStatus("producao", "aprovado", false)).toBeNull();
    expect(suggestedStatus("prova", "ajustes", false)).toBeNull();
    expect(suggestedStatus("prova", null, false)).toBeNull();
  });

  it("sem a piloto lacrada, a aprovação no 3D manda para a prova, nunca para aprovado", () => {
    expect(suggestedStatus("ideia", "aprovado", true)).toBe("prova");
    expect(suggestedStatus("modelagem", "aprovado", true)).toBe("prova");
    expect(suggestedStatus("prova", "aprovado", true)).toBeNull();
    expect(suggestedStatus("modelagem", "ajustes", true)).toBeNull();
  });

  it("prova física registrada com o status antes da prova", () => {
    expect(isStatusBehindFitting("ideia", 1)).toBe(true);
    expect(isStatusBehindFitting("modelagem", 2)).toBe(true);
    expect(isStatusBehindFitting("modelagem", 0)).toBe(false);
    for (const s of ["prova", "aprovado", "producao"] as const) expect(isStatusBehindFitting(s, 1)).toBe(false);
  });

  it("status conhecido", () => {
    expect(isProductStatus("modelagem")).toBe(true);
    expect(isProductStatus("pronto")).toBe(false);
  });
});

describe("datas de formulário", () => {
  it("lê AAAA-MM-DD e recusa data impossível", () => {
    expect(readDay("2026-12-01")).toBe("2026-12-01");
    expect(readDay("")).toBeNull();
    expect(readDay("2026-02-30")).toBeUndefined();
    expect(readDay("01/12/2026")).toBeUndefined();
    expect(formatDay("2026-12-01")).toBe("01/12/2026");
    expect(formatDay(null)).toBe("");
  });
});

describe("abas e filtros das coleções", () => {
  it("fase: arquivada vence; entregue só com todos em produção; sem produto é em andamento", () => {
    expect(collectionPhase("2026-11-01T00:00:00Z", ["producao"])).toBe("arquivadas");
    expect(collectionPhase(null, ["producao", "producao"])).toBe("entregues");
    expect(collectionPhase(null, ["producao", "aprovado"])).toBe("andamento");
    expect(collectionPhase(null, [])).toBe("andamento");
    expect(readCollectionPhase("entregues")).toBe("entregues");
    expect(readCollectionPhase("x")).toBe("andamento");
  });

  it("filtro dos produtos: estágio, atrasados (entregue não atrasa) e valor estranho vira todos", () => {
    const today = "2026-11-17";
    expect(matchesProductFilter({ status: "prova", due_on: null }, "prova", today)).toBe(true);
    expect(matchesProductFilter({ status: "prova", due_on: null }, "ideia", today)).toBe(false);
    expect(matchesProductFilter({ status: "modelagem", due_on: "2026-11-10" }, "atrasados", today)).toBe(true);
    expect(matchesProductFilter({ status: "producao", due_on: "2026-11-10" }, "atrasados", today)).toBe(false);
    expect(readProductFilter("atrasados")).toBe("atrasados");
    expect(readProductFilter("aprovado")).toBe("aprovado");
    expect(readProductFilter("nada")).toBe("todos");
  });
});

describe("pirâmide de mix, preço-alvo e teto de custo", () => {
  it("valida a meta de mix da coleção (vazia ou somando 100%)", () => {
    expect(parseMixTarget("", "", "")).toEqual({ basicPct: null, elaboratePct: null, fashionPct: null });
    expect(parseMixTarget("50", "35", "15")).toEqual({ basicPct: 50, elaboratePct: 35, fashionPct: 15 });
    expect(parseMixTarget("50", "30", "10")).toBeUndefined();
    expect(parseMixTarget("50", "", "")).toBeUndefined();
    expect(isProductMixTier("basico")).toBe(true);
    expect(isProductMixTier("luxo")).toBe(false);
  });

  it("resume o mix realizado frente à meta e sinaliza excesso sobre o teto de custo", () => {
    const summary = summarizeCollectionMix(["basico", "basico", "elaborado", "fashion", null], {
      basicPct: 50,
      elaboratePct: 30,
      fashionPct: 20,
    });
    expect(summary.totalClassified).toBe(4);
    expect(summary.unclassified).toBe(1);
    expect(summary.byTier.basico).toEqual({ count: 2, actualPct: 50, targetPct: 50 });
    expect(summary.byTier.elaborado).toEqual({ count: 1, actualPct: 25, targetPct: 30 });
    expect(summary.byTier.fashion).toEqual({ count: 1, actualPct: 25, targetPct: 20 });

    expect(costCeilingExcessCents(4200, null, 4500)).toBeNull();
    expect(costCeilingExcessCents(4800, null, 4500)).toEqual({ ceilingCents: 4500, excessCents: 300 });
    expect(costCeilingExcessCents(4800, 5000, 4500)).toBeNull();
  });

  it("consolida o Dossiê da Coleção (banca, sourcing, lacres, carryover e mix ativo)", () => {
    expect(isHomologationStatus("aprovado")).toBe(true);
    expect(isHomologationStatus("outro")).toBe(false);

    const dossier = buildCollectionDossier(
      [
        {
          id: "1",
          reference: "BL-01",
          name: "Blusa Linho",
          status: "producao",
          mix_tier: "basico",
          sourcing_mode: "propria",
          sketch_board_decision: "aprovado",
          sealed_at: "2026-11-28T10:00:00Z",
          reissued_from_product_id: "0",
          target_price_cents: 19900,
          cost_ceiling_cents: null,
          industrial_cost_cents: 4200,
        },
        {
          id: "2",
          reference: "JA-02",
          name: "Jaqueta Concept",
          status: "prova",
          mix_tier: "fashion",
          sourcing_mode: "private_label",
          sketch_board_decision: "aprovado",
          sealed_at: null,
          reissued_from_product_id: null,
          target_price_cents: 39900,
          cost_ceiling_cents: null,
          industrial_cost_cents: 5200,
        },
        {
          id: "3",
          reference: "SA-03",
          name: "Saia Descartada",
          status: "ideia",
          mix_tier: "elaborado",
          sourcing_mode: "propria",
          sketch_board_decision: "descartado",
          sealed_at: null,
          reissued_from_product_id: null,
          target_price_cents: null,
          cost_ceiling_cents: null,
          industrial_cost_cents: null,
        },
      ],
      { basicPct: 50, elaboratePct: 30, fashionPct: 20 },
      4500,
    );

    expect(dossier.totalProducts).toBe(3);
    expect(dossier.activeProducts).toBe(2);
    expect(dossier.sketchBoard).toEqual({ pendente: 0, aprovado: 2, descartado: 1 });
    expect(dossier.sourcing).toEqual({ propria: 2, private_label: 1 });
    expect(dossier.sealedCount).toBe(1);
    expect(dossier.carryoverCount).toBe(1);
    expect(dossier.overCeilingCount).toBe(1);
    expect(dossier.avgTargetPriceCents).toBe(29900);
    expect(dossier.avgIndustrialCostCents).toBe(4700);
    expect(dossier.mix.totalClassified).toBe(2);
  });
});
