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
      highLossAlert: true,
    });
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
