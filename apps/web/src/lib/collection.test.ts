import { describe, expect, it } from "vitest";
import {
  activeProducts,
  buildCollectionDossier,
  collectionPhase,
  daysLate,
  formatDay,
  isStatusBehindFitting,
  isHomologationStatus,
  isProductStatus,
  matchesProductFilter,
  milestoneState,
  normalizeColorPalette,
  readCollectionPhase,
  readDay,
  readHexColor,
  costCeilingExcessCents,
  isProductMixTier,
  parseMixTarget,
  readProductFilter,
  suggestedStatus,
  summarizeCollectionMix,
  todayInBrazil,
} from "./collection";
import { NO_PACK_COST, type PackCost } from "./pack-cost";

const full = (cents: number): PackCost => ({ cents, complete: true, missing: [] });
const partial = (cents: number, ...missing: string[]): PackCost => ({ cents, complete: false, missing });

describe("código de cor", () => {
  it("lê os jeitos comuns de escrever o HEX", () => {
    for (const raw of ["#C85A32", "c85a32", " #c85a32 ", "0xC85A32", "#C85A32FF", "#C85A32 (aprox.)", "HEX: #c85a32"]) expect(readHexColor(raw)).toBe("#C85A32");
    expect(readHexColor("#fa0")).toBe("#FFAA00");
  });
  it("não reconhecido é nulo, e a cartela deixa a cor vazia em vez de inventar uma", () => {
    for (const raw of ["", "azul", "#12", "#C85A3", "#C85A32G", "16-1529 TCX", null, 123456]) expect(readHexColor(raw)).toBeNull();
    expect(normalizeColorPalette([{ name: "Areia", hex: "E6DCCF" }, { name: "Musgo", hex: "verde" }])).toEqual([
      { name: "Areia", hex: "#E6DCCF", pantone: null },
      { name: "Musgo", hex: "", pantone: null },
    ]);
  });
});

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
    const onBoard = { sketch_board_decision: "pendente" } as const;
    expect(matchesProductFilter({ status: "prova", due_on: null, ...onBoard }, "prova", today)).toBe(true);
    expect(matchesProductFilter({ status: "prova", due_on: null, ...onBoard }, "ideia", today)).toBe(false);
    expect(matchesProductFilter({ status: "modelagem", due_on: "2026-11-10", ...onBoard }, "atrasados", today)).toBe(true);
    expect(matchesProductFilter({ status: "producao", due_on: "2026-11-10", ...onBoard }, "atrasados", today)).toBe(false);
    expect(matchesProductFilter({ status: "prova", due_on: null, ...onBoard }, "descartados", today)).toBe(false);
    expect(readProductFilter("atrasados")).toBe("atrasados");
    expect(readProductFilter("aprovado")).toBe("aprovado");
    expect(readProductFilter("descartados")).toBe("descartados");
    expect(readProductFilter("nada")).toBe("todos");
  });

  it("o descartado na banca só aparece no filtro dele (Fase 13.10)", () => {
    const p = { status: "modelagem", due_on: "2026-11-10", sketch_board_decision: "descartado" } as const;
    for (const f of ["todos", "modelagem", "atrasados"] as const) expect(matchesProductFilter(p, f, "2026-11-17")).toBe(false);
    expect(matchesProductFilter(p, "descartados", "2026-11-17")).toBe(true);
  });

  it("o descartado não segura a coleção em andamento, e só descartados não a entregam", () => {
    const phase = (products: { status: "ideia" | "producao"; sketch_board_decision: "aprovado" | "descartado" }[]) =>
      collectionPhase(null, activeProducts(products).map((p) => p.status));
    expect(phase([{ status: "producao", sketch_board_decision: "aprovado" }, { status: "ideia", sketch_board_decision: "descartado" }])).toBe("entregues");
    expect(phase([{ status: "producao", sketch_board_decision: "descartado" }])).toBe("andamento");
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
          cost: full(4200),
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
          cost: full(5200),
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
          cost: NO_PACK_COST,
        },
      ],
      { basicPct: 50, elaboratePct: 30, fashionPct: 20 },
      4500,
    );

    expect(dossier.totalProducts).toBe(3);
    expect(dossier.activeProducts).toBe(2);
    expect(dossier.sketchBoard).toEqual({ pendente: 0, aprovado: 2, descartado: 1 });
    expect(dossier.sourcing).toEqual({ propria: 1, private_label: 1 });
    expect(dossier.statusCounts).toEqual({ ideia: 0, modelagem: 0, prova: 1, aprovado: 0, producao: 1 });
    expect(dossier.sealedCount).toBe(1);
    expect(dossier.carryoverCount).toBe(1);
    expect(dossier.overCeilingCount).toBe(1);
    // A compra pronta (JA-02) fica fora da média de custo (Fase 15.1).
    expect(dossier.avgTargetPriceCents).toBe(19900);
    expect(dossier.avgIndustrialCostCents).toBe(4200);
    expect(dossier.priced).toEqual({
      count: 1,
      of: 2,
      missing: [{ id: "2", reference: "JA-02", name: "Jaqueta Concept", lacks: ["compra pronta, sem custo de produção"], costToFill: false }],
    });
    expect(dossier.ceiling).toEqual({ of: 2, within: 1, unknown: 0 });
    expect(dossier.mix.totalClassified).toBe(2);
  });

  it("o Dossiê compara custo e alvo dos mesmos produtos e lista o que falta (Fase 14.6)", () => {
    const base = {
      status: "aprovado",
      mix_tier: null,
      sourcing_mode: "propria",
      sketch_board_decision: "aprovado",
      sealed_at: null,
      reissued_from_product_id: null,
      cost_ceiling_cents: null,
    } as const;
    // Como a Raiz Inverno do teste de 20/12: a calça com custo e alvo, a blusa só com o alvo.
    const products = [
      { ...base, id: "1", reference: "CA-01", name: "Calça", target_price_cents: 22990, cost: full(6363) },
      { ...base, id: "2", reference: "BL-02", name: "Blusa", target_price_cents: 15990, cost: NO_PACK_COST },
      { ...base, id: "3", reference: null, name: "Vestido", target_price_cents: null, cost: full(5000) },
      { ...base, id: "4", reference: null, name: "Saia", target_price_cents: null, cost: NO_PACK_COST },
    ] as const;
    const dossier = buildCollectionDossier(products, { basicPct: null, elaboratePct: null, fashionPct: null }, null);
    expect(dossier.avgIndustrialCostCents).toBe(6363);
    expect(dossier.avgTargetPriceCents).toBe(22990);
    expect(dossier.priced).toEqual({
      count: 1,
      of: 4,
      missing: [
        { id: "2", reference: "BL-02", name: "Blusa", lacks: ["sem ficha"], costToFill: true },
        { id: "3", reference: null, name: "Vestido", lacks: ["sem preço-alvo"], costToFill: false },
        { id: "4", reference: null, name: "Saia", lacks: ["sem ficha", "sem preço-alvo"], costToFill: true },
      ],
    });

    const none = buildCollectionDossier(products.slice(1, 2), { basicPct: null, elaboratePct: null, fashionPct: null }, null);
    expect(none.avgIndustrialCostCents).toBeNull();
    expect(none.avgTargetPriceCents).toBeNull();
    expect(none.priced.count).toBe(0);
  });

  it("custo incompleto não entra na média nem conta como dentro do teto (Fase 15.1)", () => {
    const base = {
      status: "producao",
      mix_tier: null,
      sourcing_mode: "propria",
      sketch_board_decision: "aprovado",
      sealed_at: null,
      reissued_from_product_id: null,
      cost_ceiling_cents: null,
    } as const;
    const noMix = { basicPct: null, elaboratePct: null, fashionPct: null };
    // Como a Raiz Primavera do teste de 21/12: a blusa só tem o tecido na ficha.
    const products = [
      { ...base, id: "1", reference: "RP27-01", name: "Calça", target_price_cents: 22990, cost: full(6493) },
      { ...base, id: "2", reference: "RP27-02", name: "Blusa", target_price_cents: 15990, cost: partial(2422, "sem costura") },
    ];
    const d = buildCollectionDossier(products, noMix, 7000);
    expect(d.avgIndustrialCostCents).toBe(6493);
    expect(d.avgTargetPriceCents).toBe(22990);
    expect(d.priced).toEqual({
      count: 1,
      of: 2,
      missing: [{ id: "2", reference: "RP27-02", name: "Blusa", lacks: ["sem costura"], costToFill: true }],
    });
    expect(d.overCeilingCount).toBe(0);
    expect(d.ceiling).toEqual({ of: 2, within: 1, unknown: 1 });

    // Só o tecido já passa do teto: o alerta continua.
    const low = buildCollectionDossier(products, noMix, 2000);
    expect(low.overCeilingCount).toBe(2);
    expect(low.ceiling).toEqual({ of: 2, within: 0, unknown: 0 });

    // Sem teto da coleção, conta só quem tem o próprio; sem nenhum, não há o que dizer.
    expect(buildCollectionDossier(products, noMix, null).ceiling.of).toBe(0);
    expect(buildCollectionDossier([{ ...products[0]!, cost_ceiling_cents: 6000 }, products[1]!], noMix, null).ceiling.of).toBe(1);
  });

  it("o alto da página e o Dossiê dão o mesmo mix, e o descartado sai de toda a conta (Fase 13.10)", () => {
    const base = {
      reference: null,
      status: "producao",
      sourcing_mode: "propria",
      sealed_at: null,
      reissued_from_product_id: null,
      target_price_cents: 10000,
      cost_ceiling_cents: null,
      cost: full(4000),
    } as const;
    // Como a Raiz Outono 2027: a calça, a blusa e o vestido descartado, que tinha tudo para pesar na conta.
    const products = [
      { ...base, id: "1", name: "Calça", mix_tier: "basico", sketch_board_decision: "aprovado" },
      { ...base, id: "2", name: "Blusa", mix_tier: "elaborado", sketch_board_decision: "aprovado" },
      {
        ...base,
        id: "3",
        name: "Vestido",
        mix_tier: "fashion",
        sketch_board_decision: "descartado",
        sealed_at: "2026-12-01T10:00:00Z",
        reissued_from_product_id: "0",
        target_price_cents: 90000,
        cost: full(9000),
      },
    ] as const;
    const target = { basicPct: 50, elaboratePct: 30, fashionPct: 20 };
    const top = summarizeCollectionMix(activeProducts(products).map((p) => p.mix_tier), target);
    const dossier = buildCollectionDossier(products, target, 4500);
    expect([top.byTier.basico.actualPct, top.byTier.elaborado.actualPct, top.byTier.fashion.actualPct]).toEqual([50, 50, 0]);
    expect(dossier.mix).toEqual(top);
    expect(dossier).toMatchObject({
      totalProducts: 3,
      activeProducts: 2,
      sealedCount: 0,
      carryoverCount: 0,
      overCeilingCount: 0,
      avgTargetPriceCents: 10000,
      avgIndustrialCostCents: 4000,
    });
  });
});
