import { describe, expect, it } from "vitest";
import { balanceText, contractorMoney, contractorSummaries, contractorTotals, lotFromRow, lotState, missingPieces, parsePercent, rateText, readSentQuantities, type ContractorLot } from "./contractors";

const TODAY = "2026-12-16";

const lot = (over: Partial<ContractorLot> & Pick<ContractorLot, "id" | "contractorId">): ContractorLot => ({
  status: "enviado",
  rateCents: 800,
  secondQualityPct: 0,
  sentQuantities: { M: 10 },
  returnedFirstQty: 0,
  returnedSecondQty: 0,
  lostQty: 0,
  dueOn: null,
  ...over,
});

describe("lotState", () => {
  it("peças com a facção, atraso e o que já é devido", () => {
    expect(lotState(lot({ id: "a", contractorId: "f", sentQuantities: { P: 10, M: 20 }, dueOn: "2026-12-10" }), TODAY)).toMatchObject({
      pendingQty: 30,
      late: true,
      daysLate: 6,
      earnedCents: 0,
    });
    // Vence hoje: ainda no prazo.
    expect(lotState(lot({ id: "b", contractorId: "f", dueOn: TODAY }), TODAY).late).toBe(false);
    // Parcial: só o que voltou conferido é devido.
    expect(lotState(lot({ id: "c", contractorId: "f", status: "parcial", returnedFirstQty: 4, dueOn: "2026-12-01" }), TODAY)).toMatchObject({
      pendingQty: 6,
      late: true,
      earnedCents: 3200,
    });
    // Concluída fecha a remessa; cancelada não conta nada.
    expect(lotState(lot({ id: "d", contractorId: "f", status: "concluido", returnedFirstQty: 9, dueOn: "2026-12-01" }), TODAY)).toMatchObject({
      pendingQty: 0,
      late: false,
      earnedCents: 7200,
    });
    expect(lotState(lot({ id: "e", contractorId: "f", status: "cancelado", returnedFirstQty: 9 }), TODAY)).toMatchObject({ pendingQty: 0, late: false, daysLate: 0, earnedCents: 0 });
  });

  it("com o recebimento confirmado, a peça que nunca chegou não fica com a facção (Fase 13.8)", () => {
    const l = lot({ id: "a", contractorId: "f", status: "parcial", sentQuantities: { P: 60, M: 60 }, receivedQuantities: { P: 60, M: 59 }, returnedFirstQty: 119, dueOn: "2026-12-01" });
    expect(lotState(l, TODAY)).toMatchObject({ pendingQty: 0, late: false, notArrivedQty: 1, notArrivedBySize: { M: 1 } });
    expect(lotState({ ...l, receivedQuantities: null }, TODAY)).toMatchObject({ pendingQty: 1, late: true, notArrivedQty: 0 });
    // Concluída não segura peça, mas a que não chegou continua dita; cancelada não diz nada.
    expect(lotState({ ...l, status: "concluido", returnedFirstQty: 100 }, TODAY)).toMatchObject({ pendingQty: 0, pendingBySize: {}, notArrivedQty: 1 });
    expect(lotState({ ...l, status: "cancelado" }, TODAY).notArrivedQty).toBe(0);
  });
});

describe("missingPieces (OP para Pronto)", () => {
  const l = (over: Partial<ContractorLot>) => ({ ...lot({ id: "a", contractorId: "f", sentQuantities: { P: 10, M: 20 }, ...over }), number: 3, contractorName: "Facção A" });

  it("diz o que está com a facção e o que não chegou, por romaneio e tamanho", () => {
    expect(
      missingPieces([l({ receivedQuantities: { P: 9, M: 20 }, returnedBySize: { P: { first: 9, second: 0, lost: 0 }, M: { first: 17, second: 0, lost: 1 } }, returnedFirstQty: 26, lostQty: 1 })], TODAY),
    ).toEqual(["Romaneio nº 3, Facção A: 2 peças (M 2) ainda com a facção.", "Romaneio nº 3, Facção A: 1 peça (P 1) que não chegou à facção."]);
    expect(missingPieces([l({ returnedFirstQty: 28 })], TODAY)).toEqual(["Romaneio nº 3, Facção A: 2 peças ainda com a facção."]);
  });

  it("nada a confirmar quando tudo voltou, a remessa fechou, foi cancelada ou não existe", () => {
    expect(missingPieces([l({ returnedFirstQty: 30 }), l({ status: "concluido" }), l({ status: "cancelado" })], TODAY)).toEqual([]);
    expect(missingPieces([], TODAY)).toEqual([]);
  });
});

describe("contractorSummaries (o Pronto quando da 11.7: três facções, produtos diferentes, conta à mão)", () => {
  const lots: ContractorLot[] = [
    // Facção A, 2ª escolha a 0%.
    lot({ id: "1", contractorId: "A", status: "concluido", rateCents: 800, sentQuantities: { P: 10, M: 20 }, returnedFirstQty: 28, returnedSecondQty: 1, lostQty: 1 }),
    lot({ id: "2", contractorId: "A", rateCents: 1000, sentQuantities: { P: 10, M: 20, G: 10 }, dueOn: "2026-12-10" }),
    // Facção B, 2ª escolha a 50% (combinada na remessa).
    lot({ id: "3", contractorId: "B", status: "concluido", rateCents: 850, secondQualityPct: 50, sentQuantities: { P: 20, M: 40, G: 20 }, returnedFirstQty: 76, returnedSecondQty: 3, lostQty: 1 }),
    lot({ id: "4", contractorId: "B", status: "parcial", rateCents: 900, secondQualityPct: 50, sentQuantities: { M: 20 }, returnedFirstQty: 10, dueOn: "2026-12-20" }),
    // Facção C: uma cancelada e uma em aberto sem prazo.
    lot({ id: "5", contractorId: "C", status: "cancelado", rateCents: 500, returnedFirstQty: 10 }),
    lot({ id: "6", contractorId: "C", rateCents: 700 }),
    // De uma facção que não está na lista (outra organização, por exemplo): fica de fora.
    lot({ id: "7", contractorId: "Z", rateCents: 9999, returnedFirstQty: 10 }),
  ];
  const payments = [
    { contractorId: "A", amountCents: 10000 },
    { contractorId: "B", amountCents: 65875 },
    { contractorId: "Z", amountCents: 1 },
  ];
  const s = contractorSummaries(["A", "B", "C"], lots, payments, TODAY);

  it("A: 28 × 8,00 devidos, 100,00 pagos; 40 peças atrasadas na segunda remessa", () => {
    expect(s.get("A")).toEqual({ piecesHeld: 40, openLots: 1, lateLots: 1, earnedCents: 22400, paidCents: 10000, balanceCents: 12400, unpricedLots: 0 });
  });

  it("B: 76 × 8,50 + 3 × 8,50 × 50% na primeira, 10 × 9,00 na segunda", () => {
    // 64.600 + 1.275 = 65.875 (pago) e 9.000 da parcial.
    expect(s.get("B")).toEqual({ piecesHeld: 10, openLots: 1, lateLots: 0, earnedCents: 74875, paidCents: 65875, balanceCents: 9000, unpricedLots: 0 });
  });

  it("C: a cancelada não deve nada; 10 peças com ela, sem prazo", () => {
    expect(s.get("C")).toEqual({ piecesHeld: 10, openLots: 1, lateLots: 0, earnedCents: 0, paidCents: 0, balanceCents: 0, unpricedLots: 0 });
  });

  it("o total é a soma das três", () => {
    expect(contractorTotals(s.values())).toEqual({ piecesHeld: 60, openLots: 3, lateLots: 1, earnedCents: 97275, paidCents: 75875, owedCents: 21400, advancedCents: 0, unpricedLots: 0 });
  });

  it("pagar a mais deixa o saldo negativo (adiantado), e o adiantado a uma não desconta a dívida com outra", () => {
    const m = contractorSummaries(["A", "B"], [lot({ id: "x", contractorId: "B", status: "concluido", returnedFirstQty: 10 })], [{ contractorId: "A", amountCents: 500 }], TODAY);
    expect(m.get("A")!.balanceCents).toBe(-500);
    expect(contractorTotals(m.values())).toMatchObject({ owedCents: 8000, advancedCents: 500 });
  });
});

describe("valor a combinar (Fase 18.5)", () => {
  const lots = [
    lot({ id: "p", contractorId: "f", status: "concluido", returnedFirstQty: 10 }),
    lot({ id: "c", contractorId: "f", status: "concluido", returnedFirstQty: 10, rateCents: null }),
    lot({ id: "x", contractorId: "f", status: "cancelado", rateCents: null }),
  ];

  it("fica fora da soma, contado à parte, e nunca vira R$ 0,00", () => {
    expect(lotState(lots[1]!, TODAY).earnedCents).toBeNull();
    expect(lotState(lots[2]!, TODAY).earnedCents).toBe(0);
    const s = contractorSummaries(["f"], lots, [], TODAY).get("f")!;
    expect(s).toMatchObject({ earnedCents: 8000, balanceCents: 8000, unpricedLots: 1 });
    expect(contractorTotals([s]).unpricedLots).toBe(1);
    expect(rateText(null)).toBe("a combinar");
    expect(balanceText(0, 1)).toBe("a combinar");
    expect(balanceText(8000, 1).replace(/\s/g, " ")).toBe("R$ 80,00 + a combinar");
    expect(balanceText(0).replace(/\s/g, " ")).toBe("R$ 0,00");
  });

  it("o mesmo saldo em Facções e na OP", () => {
    const payments = [{ contractorId: "f", lotId: "p", amountCents: 3000 }];
    const money = contractorMoney(["f"], lots, payments, TODAY);
    expect(money.balances.get("f")).toEqual({ cents: 5000, unpricedLots: 1 });
    expect(contractorSummaries(["f"], lots, payments, TODAY).get("f")!.balanceCents).toBe(5000);
  });

  it("a linha do banco sem valor continua sem valor", () => {
    const row = { id: "x", contractor_id: "f", status: "enviado" as const, rate_cents: null, second_quality_pct: 0, sent_quantities: {}, returned_first_qty: 0, returned_second_qty: 0, lost_qty: 0, due_on: null };
    expect(lotFromRow(row).rateCents).toBeNull();
  });
});

describe("leitura", () => {
  it("lê a linha do banco com tolerância", () => {
    expect(readSentQuantities({ P: "10", M: 0, G: -2, GG: "x" })).toEqual({ P: 10 });
    expect(readSentQuantities(null)).toEqual({});
    expect(
      lotFromRow({
        id: "x",
        contractor_id: "A",
        status: "enviado",
        rate_cents: 800,
        second_quality_pct: "12.50",
        sent_quantities: { M: 5 },
        returned_first_qty: 0,
        returned_second_qty: 0,
        lost_qty: 0,
        due_on: null,
      }).secondQualityPct,
    ).toBe(12.5);
  });

  it("porcentagem digitada", () => {
    expect(parsePercent("50")).toBe(50);
    expect(parsePercent("12,5%")).toBe(12.5);
    expect(parsePercent("")).toBe(0);
    expect(parsePercent("101")).toBeUndefined();
    expect(parsePercent("-1")).toBeUndefined();
    expect(parsePercent("abc")).toBeUndefined();
  });
});

describe("contractorMoney (a OP)", () => {
  const lots = [
    lot({ id: "a", contractorId: "f", status: "concluido", returnedFirstQty: 10 }),
    lot({ id: "b", contractorId: "f", status: "parcial", returnedFirstQty: 5 }),
  ];
  const payments = [
    { contractorId: "f", lotId: "a", amountCents: 3000 },
    { contractorId: "f", lotId: "a", amountCents: 2000 },
    // Sem remessa: não aparece em nenhuma linha, mas desconta o saldo.
    { contractorId: "f", lotId: null, amountCents: 1000 },
  ];

  it("pago por remessa e o mesmo saldo de Facções", () => {
    const money = contractorMoney(["f"], lots, payments, TODAY);
    expect(money.paidByLot.get("a")).toBe(5000);
    expect(money.paidByLot.get("b")).toBeUndefined();
    expect(money.balances.get("f")).toEqual({ cents: 12000 - 6000, unpricedLots: 0 });
    expect(money.balances.get("f")!.cents).toBe(contractorSummaries(["f"], lots, payments, TODAY).get("f")!.balanceCents);
  });

  it("pagamento a mais aparece como adiantado", () => {
    expect(balanceText(-500).replace(/\s/g, " ")).toBe("R$ 5,00 adiantado");
    expect(balanceText(500).replace(/\s/g, " ")).toBe("R$ 5,00");
  });
});
