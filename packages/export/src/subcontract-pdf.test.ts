import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { exportSubcontractNotePdf, summarizeSubcontractLot, type SubcontractNoteInput } from "./subcontract-pdf";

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
      },
    };
    const bytes = await exportSubcontractNotePdf(input);
    expect(bytes.byteLength).toBeGreaterThan(500);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});
