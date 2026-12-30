import { describe, expect, it } from "vitest";
import type { DayLine } from "./owner-day";
import { ownerDayView } from "./owner-day-view";

const linhas = (n: number): DayLine[] =>
  Array.from({ length: n }, (_, i) => ({ key: `l${i}`, tone: "atraso", text: `Linha ${i}`, action: "Abrir", href: "/" }));

describe("a lista Hoje", () => {
  it("mostra até 7 linhas e guarda o resto, na mesma ordem", () => {
    const sete = ownerDayView({ lines: linhas(7), failed: [] }, true);
    expect(sete).toMatchObject({ kind: "lista", more: [], failed: null });
    const nove = ownerDayView({ lines: linhas(9), failed: [] }, true);
    expect(nove.kind === "lista" && [nove.shown.length, nove.more.map((l) => l.key)]).toEqual([7, ["l7", "l8"]]);
  });

  it("vazia: em dia para quem tem produto, e nada para quem ainda não começou", () => {
    expect(ownerDayView({ lines: [], failed: [] }, true)).toEqual({ kind: "em-dia" });
    expect(ownerDayView({ lines: [], failed: [] }, false)).toEqual({ kind: "nada" });
  });

  it("sem produto, a resposta da cliente a um molde ainda aparece", () => {
    expect(ownerDayView({ lines: linhas(1), failed: [] }, false).kind).toBe("lista");
  });

  it("falha de leitura nunca vira tudo em dia", () => {
    for (const temProduto of [true, false]) {
      expect(ownerDayView({ lines: [], failed: ["o cronograma", "o saldo das facções"] }, temProduto)).toEqual({
        kind: "lista",
        shown: [],
        more: [],
        failed: "Não foi possível carregar o cronograma e o saldo das facções. Atualize a página para tentar de novo.",
      });
    }
  });
});
