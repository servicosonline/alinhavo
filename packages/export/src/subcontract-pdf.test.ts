import { PDFDocument, PDFPage } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { exportSubcontractNotePdf, minuteCostCheck, summarizeSubcontractLot, type SubcontractNoteInput } from "./subcontract-pdf";

describe("subcontract-pdf", () => {
  it("calcula resumo de remessa, retorno de 1ª/2ª escolha, percentual de perda e valor líquido a pagar", () => {
    const summary = summarizeSubcontractLot({
      rateCents: 850,
      sentQuantities: { P: 20, M: 40, G: 20 },
      returnedFirstQty: 76,
      returnedSecondQty: 3,
      lostQty: 1,
    });
    expect(summary).toEqual({
      sentTotal: 80,
      accountedTotal: 80,
      pendingQty: 0,
      pendingBySize: null,
      notArrivedQty: 0,
      notArrivedBySize: {},
      lossPct: 5,
      secondQualityPct: 3.8,
      grossPayableCents: 68000,
      netPayableCents: 64600,
      secondPayableCents: 0,
      highLossAlert: true,
      calculatedMinuteCostCents: null,
      belowMinuteCostAlert: false,
      minuteCostDeficitPerPieceCents: 0,
    });
  });

  it("paga a 2ª escolha pela % combinada com a facção (Fase 11.7), arredondando ao centavo", () => {
    const lot = { rateCents: 850, sentQuantities: { P: 20, M: 40, G: 20 }, returnedFirstQty: 76, returnedSecondQty: 3, lostQty: 1 };
    // 3 × 8,50 × 50% = 12,75
    expect(summarizeSubcontractLot({ ...lot, secondQualityPct: 50 })).toMatchObject({ secondPayableCents: 1275, netPayableCents: 64600 + 1275 });
    // 3 × 8,50 × 33% = 8,415 → 8,42
    expect(summarizeSubcontractLot({ ...lot, secondQualityPct: 33 }).secondPayableCents).toBe(842);
    // Fora de 0–100 fica no limite.
    expect(summarizeSubcontractLot({ ...lot, secondQualityPct: 150 }).secondPayableCents).toBe(2550);
    expect(summarizeSubcontractLot({ ...lot, secondQualityPct: -5 }).secondPayableCents).toBe(0);
  });

  it("dispara alerta quando o valor pago por peça na facção é inferior ao custo-minuto da sequência operacional", () => {
    const summary = summarizeSubcontractLot(
      {
        rateCents: 650,
        sentQuantities: { P: 10, M: 20 },
        returnedFirstQty: 30,
        returnedSecondQty: 0,
        lostQty: 0,
      },
      { totalSewingMinutes: 10, minuteCostCents: 80 },
    );
    expect(summary.calculatedMinuteCostCents).toBe(800);
    expect(summary.belowMinuteCostAlert).toBe(true);
    expect(summary.minuteCostDeficitPerPieceCents).toBe(150);
  });

  describe("onde está cada peça (Fase 13.8)", () => {
    const sent = { P: 30, M: 60, G: 30 };
    const base = { rateCents: 900, sentQuantities: sent, returnedFirstQty: 0, returnedSecondQty: 0, lostQty: 0 };
    const back = { P: { first: 28, second: 2, lost: 0 }, M: { first: 55, second: 3, lost: 1 }, G: { first: 28, second: 1, lost: 1 } };

    it("o lote de 120: 1 M não chegou, e nada ficou com a facção; a conta a pagar não muda", () => {
      const s = summarizeSubcontractLot({ ...base, returnedFirstQty: 111, returnedSecondQty: 6, lostQty: 2, receivedQuantities: { P: 30, M: 59, G: 30 }, returnedBySize: back });
      expect(s).toMatchObject({ pendingQty: 0, pendingBySize: {}, notArrivedQty: 1, notArrivedBySize: { M: 1 }, netPayableCents: 99900 });
    });

    it("sem recebimento confirmado, conta pelo enviado e diz de qual tamanho falta", () => {
      const s = summarizeSubcontractLot({ ...base, returnedFirstQty: 111, returnedSecondQty: 6, lostQty: 2, returnedBySize: back });
      expect(s).toMatchObject({ pendingQty: 1, pendingBySize: { M: 1 }, notArrivedQty: 0 });
    });

    it("antes do retorno, o que chegou está com ela; zero recebido conta como zero", () => {
      expect(summarizeSubcontractLot({ ...base, receivedQuantities: { P: 0, M: 60, G: 30 } })).toMatchObject({
        pendingQty: 90,
        pendingBySize: { M: 60, G: 30 },
        notArrivedBySize: { P: 30 },
      });
    });

    it("romaneio só com os totais: o número vale, sem inventar o tamanho", () => {
      const received = { P: 30, M: 59, G: 30 };
      expect(summarizeSubcontractLot({ ...base, returnedFirstQty: 100, receivedQuantities: received })).toMatchObject({
        pendingQty: 19,
        pendingBySize: null,
        notArrivedBySize: { M: 1 },
      });
      // Voltou mais do que ela contou: a peça tinha chegado.
      expect(summarizeSubcontractLot({ ...base, returnedFirstQty: 120, receivedQuantities: received })).toMatchObject({ pendingQty: 0, notArrivedQty: 0, notArrivedBySize: null });
    });

    it("a peça que voltou num tamanho não cobre a que falta em outro", () => {
      const s = summarizeSubcontractLot({
        ...base,
        sentQuantities: { P: 10, M: 10 },
        returnedFirstQty: 10,
        receivedQuantities: { P: 8, M: 10 },
        returnedBySize: { P: { first: 10, second: 0, lost: 0 } },
      });
      expect(s).toMatchObject({ pendingQty: 10, pendingBySize: { M: 10 }, notArrivedQty: 0 });
    });
  });

  it("custo-minuto: quanto o valor por peça fica abaixo", () => {
    expect(minuteCostCheck(900, { totalSewingMinutes: 24, minuteCostCents: 41 })).toEqual({ calculatedCents: 984, deficitCents: 84 });
    expect(minuteCostCheck(984, { totalSewingMinutes: 24, minuteCostCents: 41 }).deficitCents).toBe(0);
    expect(minuteCostCheck(1, { totalSewingMinutes: 24, minuteCostCents: null })).toEqual({ calculatedCents: null, deficitCents: 0 });
  });

  it("gera PDF válido do Romaneio de Facção", async () => {
    const input: SubcontractNoteInput = {
      generatedAt: "2026-12-19T12:00:00.000Z",
      product: {
        reference: "REF-101",
        name: "Camisa Polo Piquet",
        collection: "Verão 2027",
      },
      sizes: ["P", "M", "G"],
      lot: {
        number: 1,
        contractorName: "Facção Costura Certa",
        contractorContact: "(47) 99999-1111",
        colorwayName: "Azul Marinho",
        sentOn: "2026-12-10",
        dueOn: "2026-12-20",
        returnedOn: "2026-12-19",
        status: "concluido",
        rateCents: 850,
        sentQuantities: { P: 20, M: 40, G: 20 },
        returnedFirstQty: 76,
        returnedSecondQty: 3,
        lostQty: 1,
        seamNotes: "Overloque 4 fios + galoneira na barra com 2 cm",
        returnNotes: "3 peças com ponto pulado na gola",
        receivedQuantities: { P: 20, M: 40, G: 20 },
        returnedBySize: { P: { first: 20, second: 0, lost: 0 }, M: { first: 36, second: 3, lost: 1 }, G: { first: 20, second: 0, lost: 0 } },
      },
    };
    const bytes = await exportSubcontractNotePdf(input);
    expect(bytes.byteLength).toBeGreaterThan(500);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("valor a combinar ou oculto nunca sai como R$ 0,00 (Fase 18.5)", async () => {
    const lot = { rateCents: null, sentQuantities: { M: 10 }, returnedFirstQty: 9, returnedSecondQty: 1, lostQty: 0 };
    expect(summarizeSubcontractLot({ ...lot, secondQualityPct: 50 })).toMatchObject({ grossPayableCents: null, netPayableCents: null, secondPayableCents: null });
    const input: SubcontractNoteInput = {
      generatedAt: "2026-12-30T12:00:00.000Z",
      product: { reference: null, name: "Saia", collection: null },
      sizes: ["M"],
      totalSewingMinutes: 24,
      minuteCostCents: 41,
      lot: { number: 1, contractorName: "Maria", contractorContact: null, colorwayName: null, sentOn: "2026-12-30", dueOn: null, returnedOn: null, status: "parcial", seamNotes: null, returnNotes: null, ...lot },
    };
    const textOf = async (i: SubcontractNoteInput) => {
      const spy = vi.spyOn(PDFPage.prototype, "drawText");
      await exportSubcontractNotePdf(i);
      const text = spy.mock.calls.map(([t]) => t).join("\n");
      spy.mockRestore();
      return text;
    };
    const toAgree = await textOf(input);
    expect(toAgree).toContain("Valor acordado por peca (1a qualidade): a combinar");
    expect(toAgree).toContain("VALOR LIQUIDO A PAGAR: a combinar");
    // O custo pelo minuto é só referência; nenhum valor sai zerado.
    expect(toAgree).not.toContain("R$ 0,00");
    const hidden = await textOf({ ...input, hideValues: true });
    expect(hidden).toContain("GRADE REMETIDA");
    expect(hidden).not.toMatch(/R\$|VALOR|Valor|APURACAO/);
  });
});
