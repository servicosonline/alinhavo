import { describe, expect, it } from "vitest";
import {
  daysAtStage,
  gradeText,
  isOrderLate,
  isPilotMissing,
  laundryDaysLate,
  nextStageOf,
  orderDaysLate,
  orderGate,
  orderProductOptions,
  orderGrade,
  orderHasLaundry,
  orderSizes,
  productHasLaundry,
  productionReadiness,
  readGradeForm,
  readPilotOverride,
  readSizeCounts,
  remainingToSend,
  stagesFor,
  stageTimes,
  statusGate,
  sumCounts,
  reopenStage,
  type ProductionStage,
  daysText,
} from "./production";

describe("Ordem de Produção", () => {
  it("os tamanhos da grade lida do banco saem na ordem da grade, não na do jsonb", () => {
    expect(orderSizes({ G: 10, M: 20, P: 10 })).toEqual(["P", "M", "G"]);
    expect(orderSizes(["P", "M", "G"])).toEqual(["P", "M", "G"]);
    expect(orderSizes(null, { GG: 1, PP: 1, M: 1 })).toEqual(["PP", "M", "GG"]);
  });

  it("lê a grade do banco e escreve na ordem dos tamanhos", () => {
    const q = readSizeCounts({ G: 10, P: 10, M: 20, X: 0, Y: "a", "": 3 });
    expect(q).toEqual({ G: 10, P: 10, M: 20 });
    expect(sumCounts(q)).toBe(40);
    expect(gradeText(q, ["P", "M", "G"])).toBe("P 10 · M 20 · G 10");
    expect(Object.keys(q)).toEqual(["P", "M", "G"]);
    expect(gradeText(q)).toBe("P 10 · M 20 · G 10");
    expect(readSizeCounts(null)).toEqual({});
    expect(readSizeCounts([1, 2])).toEqual({});
  });

  it("atraso só da OP aberta com data passada (pela data de Brasília)", () => {
    expect(orderDaysLate({ stage: "faccao", dueOn: "2026-12-10" }, "2026-12-16")).toBe(6);
    expect(orderDaysLate({ stage: "faccao", dueOn: "2026-12-20" }, "2026-12-16")).toBe(0);
    expect(orderDaysLate({ stage: "pronto", dueOn: "2026-12-10" }, "2026-12-16")).toBe(0);
    expect(orderDaysLate({ stage: "cancelada", dueOn: "2026-12-10" }, "2026-12-16")).toBe(0);
    expect(orderDaysLate({ stage: "corte", dueOn: null }, "2026-12-16")).toBe(0);
  });

  it("o que falta mandar: pedido menos as remessas da OP, sem as canceladas, nunca negativo", () => {
    const left = remainingToSend({ P: 10, M: 20, G: 10 }, [
      { status: "enviado", sent: { P: 10, M: 5 } },
      { status: "cancelado", sent: { M: 15 } },
      { status: "concluido", sent: { G: 12 } },
    ]);
    expect(left).toEqual({ P: 0, M: 15, G: 0 });
  });

  it("tempo por etapa: cada entrada vale até a próxima; a última é a de agora", () => {
    const t = stageTimes([
      { orderId: "a", stage: "corte", enteredAt: "2026-12-01T12:00:00Z" },
      { orderId: "a", stage: "faccao", enteredAt: "2026-12-03T12:00:00Z" },
      { orderId: "a", stage: "pronto", enteredAt: "2026-12-13T12:00:00Z" },
      { orderId: "b", stage: "faccao", enteredAt: "2026-12-06T00:00:00Z" },
      { orderId: "b", stage: "corte", enteredAt: "2026-12-02T00:00:00Z" },
    ]);
    const by = Object.fromEntries(t.map((s) => [s.stage, s]));
    expect(by.corte).toEqual({ stage: "corte", doneCount: 2, avgDays: 3, currentCount: 0 });
    expect(by.faccao).toEqual({ stage: "faccao", doneCount: 1, avgDays: 10, currentCount: 1 });
    expect(by.costura).toEqual({ stage: "costura", doneCount: 0, avgDays: null, currentCount: 0 });
    expect(t.map((s) => s.stage)).toEqual(["corte", "costura", "faccao", "lavanderia", "acabamento"]);
  });

  it("para produzir falta: a piloto primeiro, depois cor, risco e OP", () => {
    const nada = { orders: 0, colorways: 0, markers: 0 };
    const tudo = { orders: 1, colorways: 2, markers: 1 };
    const propria = { sealed_at: null, sourcing_mode: "propria" as const };
    const lacrada = { ...propria, sealed_at: "2026-12-19T12:00:00Z" };
    expect(productionReadiness({ ...propria, ...nada })).toEqual([
      "a piloto lacrada",
      "a variante de cor (com a grade)",
      "o risco do encaixe",
      "a Ordem de Produção",
    ]);
    expect(productionReadiness({ ...lacrada, ...tudo })).toEqual([]);
    // Motivo só quando falta a piloto; o resto só confirma.
    expect(statusGate({ ...propria, ...tudo })).toEqual({ missing: ["a piloto lacrada"], needsReason: true });
    expect(statusGate({ ...lacrada, ...tudo, orders: 0 })).toEqual({ missing: ["a Ordem de Produção"], needsReason: false });
  });

  it("comprado pronto não precisa de piloto, cor, risco nem OP", () => {
    const pronto = { sealed_at: null, sourcing_mode: "private_label" as const, orders: 0, colorways: 0, markers: 0 };
    expect(isPilotMissing(pronto)).toBe(false);
    expect(statusGate(pronto)).toEqual({ missing: [], needsReason: false });
    expect(orderGate(pronto)).toEqual({ missing: [], needsReason: false });
  });

  it("criar OP confirma só sem a piloto, e não cobra a própria OP", () => {
    const p = { sourcing_mode: "propria" as const, colorways: 0, markers: 1 };
    expect(orderGate({ ...p, sealed_at: null })).toEqual({ missing: ["a piloto lacrada", "a variante de cor (com a grade)"], needsReason: true });
    expect(orderGate({ ...p, sealed_at: "2026-12-19T12:00:00Z" })).toEqual({ missing: [], needsReason: false });
  });

  it("a OP avisa que o produto passa para Produção, menos quando ele já está lá", () => {
    const base = { name: "Calça", reference: null, sealed_at: "2026-12-19T12:00:00Z", sourcing_mode: "propria" as const };
    const [aprovada, emProducao] = orderProductOptions(
      [
        { ...base, id: "a", status: "aprovado" },
        { ...base, id: "b", status: "producao" },
      ],
      [],
      [],
    );
    expect(aprovada!.toProduction).toBe(true);
    expect(emProducao!.toProduction).toBe(false);
  });

  it("lê a exceção da piloto e ignora o que não conhece", () => {
    expect(readPilotOverride({ numero: 3, falta: ["piloto", "risco", "toString", 1] })).toEqual({ orderNumber: 3, alsoMissing: ["o risco do encaixe"] });
    expect(readPilotOverride(null)).toEqual({ orderNumber: null, alsoMissing: [] });
  });

  it("lê a grade do formulário", () => {
    const fd = new FormData();
    fd.set("qty_P", "10");
    fd.set("qty_M", "20");
    fd.set("qty_G", "");
    expect(readGradeForm(fd, ["P", "M", "G"])).toEqual({ quantities: { P: 10, M: 20 }, total: 30 });
    fd.set("qty_G", "1,5");
    expect(readGradeForm(fd, ["P", "M", "G"])).toEqual({ error: "A quantidade do G precisa ser um número inteiro de 0 a 100 000." });
    const empty = new FormData();
    expect(readGradeForm(empty, ["P"])).toEqual({ error: "Informe pelo menos uma peça na grade." });
  });

  describe("a grade da OP sai do molde (Fase 20.3)", () => {
    const calca = { id: "c", name: "Calça", reference: null, status: "aprovado", sealed_at: null, sourcing_mode: "propria" as const };
    const grade = ["36", "38", "40", "42", "44", "46"];
    const option = (colorways: Parameters<typeof orderProductOptions>[1] = [], sizes: string[] | null = grade) =>
      orderProductOptions([calca], colorways, [], () => ({ sizes, unread: false }))[0]!;

    it("produto só com molde 36–46 abre 36–46, sem ficha, cor nem risco", () => {
      expect(orderGrade(option().sizes)).toEqual(grade);
    });

    it("a cor com parte dos tamanhos não esconde os outros do molde", () => {
      const o = option([{ id: "x", product_id: "c", name: "Azul", quantities: { "38": 10, "40": 5 } }]);
      expect(orderGrade(o.sizes, o.colorways[0]!.quantities)).toEqual(grade);
    });

    it("tamanho com peça fora do molde continua na lista, no fim; com zero, não", () => {
      expect(orderGrade(grade, { "48": 4, "34": 2, "50": 0 })).toEqual([...grade, "34", "48"]);
    });

    it("sem molde, vale o que há nas cores; sem nada, PP a GG", () => {
      const o = option([{ id: "x", product_id: "c", name: "Azul", quantities: { G: 1, P: 1 } }], null);
      expect(orderGrade(o.sizes)).toEqual(["P", "G"]);
      expect(orderGrade(option([], null).sizes)).toEqual(["PP", "P", "M", "G", "GG"]);
      expect(orderGrade(option([], null).sizes, { "36": 3 })).toEqual(["36"]);
    });
  });

  it("tamanhos da grade: a primeira fonte que tiver algum", () => {
    expect(orderSizes({}, null, { P: 1, M: 2 })).toEqual(["P", "M"]);
    expect(orderSizes(["36", "38"], { P: 1 })).toEqual(["36", "38"]);
    expect(orderSizes()).toEqual(["PP", "P", "M", "G", "GG"]);
  });
});

describe("lavanderia (Fase 13.9)", () => {
  const sem = { laundry_briefing: null, laundry_cents: null };

  it("vale com briefing ou custo; em branco e zero não contam", () => {
    expect(productHasLaundry(sem)).toBe(false);
    expect(productHasLaundry({ laundry_briefing: " \n ", laundry_cents: 0 })).toBe(false);
    expect(productHasLaundry({ ...sem, laundry_cents: 400 })).toBe(true);
    expect(productHasLaundry({ ...sem, laundry_briefing: "Estonada" })).toBe(true);
  });

  it("o jeans vai da facção para a lavanderia, e a blusa direto para o acabamento", () => {
    expect(nextStageOf("faccao", true)).toBe("lavanderia");
    expect(nextStageOf("lavanderia", true)).toBe("acabamento");
    expect(nextStageOf("faccao", false)).toBe("acabamento");
    expect(stagesFor(false)).not.toContain("lavanderia");
    expect(nextStageOf("pronto", true)).toBeNull();
    expect(nextStageOf("cancelada", true)).toBeNull();
  });

  it("a OP que está ou já esteve lá continua mostrando a etapa", () => {
    expect(orderHasLaundry(false, "corte", [{ stage: "corte" }])).toBe(false);
    expect(orderHasLaundry(false, "acabamento", [{ stage: "corte" }, { stage: "lavanderia" }, { stage: "acabamento" }])).toBe(true);
    expect(orderHasLaundry(false, "lavanderia", [])).toBe(true);
  });

  it("atraso só com a OP lá; o tempo soma as voltas e o de agora", () => {
    const late = (stage: ProductionStage, laundryDueOn: string | null) => laundryDaysLate({ stage, laundryDueOn }, "2027-01-10");
    expect(late("lavanderia", "2027-01-07")).toBe(3);
    expect(late("lavanderia", "2027-01-10")).toBe(0);
    expect(late("lavanderia", null)).toBe(0);
    expect(late("acabamento", "2027-01-07")).toBe(0);
    expect(isOrderLate({ daysLate: 0, laundryDaysLate: 3 })).toBe(true);
    expect(isOrderLate({ daysLate: 0, laundryDaysLate: 0 })).toBe(false);

    const at = (stage: ProductionStage, day: string) => ({ stage, enteredAt: `2027-01-${day}T12:00:00Z` });
    const events = [at("corte", "01"), at("lavanderia", "03"), at("acabamento", "07"), at("lavanderia", "09")];
    expect(daysAtStage(events, "lavanderia", new Date("2027-01-11T12:00:00Z"))).toBe(6);
    expect(daysAtStage(events, "faccao")).toBeNull();
  });
});

describe("reopenStage", () => {
  it("volta para a última etapa em que a OP andou", () => {
    expect(reopenStage([{ stage: "corte" }, { stage: "faccao" }, { stage: "acabamento" }, { stage: "pronto" }])).toBe("acabamento");
    expect(reopenStage([{ stage: "corte" }, { stage: "pronto" }, { stage: "cancelada" }])).toBe("corte");
    expect(reopenStage([])).toBe("corte");
  });
});

describe("daysText", () => {
  it("nunca diz 0 dias", () => {
    expect(daysText(0)).toBe("menos de 1 dia");
    expect(daysText(1)).toBe("1 dia");
    expect(daysText(3)).toBe("3 dias");
  });
});
