import { describe, expect, it } from "vitest";
import {
  gradeText,
  isPilotMissing,
  orderDaysLate,
  orderGate,
  orderSizes,
  productionReadiness,
  readGradeForm,
  readPilotOverride,
  readSizeCounts,
  remainingToSend,
  stageTimes,
  statusGate,
  sumCounts,
  reopenStage,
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
    expect(t.map((s) => s.stage)).toEqual(["corte", "costura", "faccao", "acabamento"]);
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

  it("tamanhos da grade: a primeira fonte que tiver algum", () => {
    expect(orderSizes({}, null, { P: 1, M: 2 })).toEqual(["P", "M"]);
    expect(orderSizes(["36", "38"], { P: 1 })).toEqual(["36", "38"]);
    expect(orderSizes()).toEqual(["PP", "P", "M", "G", "GG"]);
  });
});

describe("reopenStage", () => {
  it("volta para a última etapa em que a OP andou", () => {
    expect(reopenStage([{ stage: "corte" }, { stage: "faccao" }, { stage: "acabamento" }, { stage: "pronto" }])).toBe("acabamento");
    expect(reopenStage([{ stage: "corte" }, { stage: "pronto" }, { stage: "cancelada" }])).toBe("corte");
    expect(reopenStage([])).toBe("corte");
  });
});
