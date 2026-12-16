import { describe, expect, it } from "vitest";
import {
  gradeText,
  orderDaysLate,
  orderSizes,
  productionReadiness,
  readGradeForm,
  readSizeCounts,
  remainingToSend,
  stageTimes,
  sumCounts,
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

  it("para produzir falta: cor, risco e OP (só avisa)", () => {
    expect(productionReadiness({ orders: 0, colorways: 0, markers: 0 })).toEqual([
      "a variante de cor (com a grade)",
      "o risco do encaixe",
      "a Ordem de Produção",
    ]);
    expect(productionReadiness({ orders: 1, colorways: 2, markers: 1 })).toEqual([]);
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
