import { continuationSegments, segmentLengths, validatePattern } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { samplePattern } from "../sample-pattern";
import { EXAMPLES, exampleDocument, examplePants } from "../examples";
import { applyProvaAdjustment, describeAdjustment, edgeTitle, localAdjustmentWorks } from "./adjustment";

describe("ajuste na Prova", () => {
  it("+4 cm na barra da frente, com a continuação sugerida, alonga as duas laterais por igual", () => {
    const doc = samplePattern();
    const barra = { piece: "frente", segment: 2 };
    const sugestao = continuationSegments(doc, barra);
    expect(sugestao).toEqual([{ piece: "costas", segment: 2 }]);

    const r = applyProvaAdjustment(doc, { edges: [barra, ...sugestao], mm: 40 });
    expect(r.skipped).toEqual([]);
    expect(validatePattern(r.doc)).toEqual([]);
    expect(r.message).toBe("Prova: +4 cm em Frente · barra e Costas · barra");
    const lateral = (d: typeof doc, i: number) => segmentLengths(d.pieces[i]!)[1]!;
    const crescFrente = lateral(r.doc, 0) - lateral(doc, 0);
    const crescCostas = lateral(r.doc, 1) - lateral(doc, 1);
    expect(crescFrente).toBeGreaterThan(39);
    expect(crescFrente).toBeCloseTo(crescCostas, 0); // a costura lateral continua fechando
    expect(doc).toEqual(samplePattern()); // o original não muda
  });

  it("separa o que não pôde ser movido e não repete segmento", () => {
    const doc = samplePattern();
    const r = applyProvaAdjustment(doc, {
      edges: [
        { piece: "frente", segment: 3 }, // dobra
        { piece: "frente", segment: 2 },
        { piece: "frente", segment: 2 },
      ],
      mm: -15,
    });
    expect(r.applied).toEqual([{ piece: "frente", segment: 2 }]);
    expect(r.skipped).toEqual([{ piece: "frente", segment: 3 }]);
    expect(r.message).toBe("Prova: −1,5 cm em Frente · barra");
  });

  it("nada aplicado: documento igual e sem descrição", () => {
    const doc = samplePattern();
    const r = applyProvaAdjustment(doc, { edges: [{ piece: "frente", segment: 3 }], mm: 30 });
    expect(r.doc).toBe(doc);
    expect(r.message).toBe("");
    expect(describeAdjustment(doc, [], 10)).toBe("");
  });
});

describe("nomes das bordas nos moldes de exemplo", () => {
  it("toda borda de todo exemplo ganha um nome (barra, gancho, cava…), sem 'segmento N'", () => {
    for (const ex of EXAMPLES) {
      const doc = exampleDocument(ex.id);
      // A peça interna não vai para a Prova: as bordas dela ficam pelo número.
      for (const piece of doc.pieces.filter((p) => !p.internal)) {
        piece.outline.forEach((_, segment) => {
          expect(edgeTitle(doc, { piece: piece.id, segment }), `${ex.id}/${piece.id}#${segment}`).not.toMatch(/segmento/);
        });
      }
    }
  });

  it("a calça de exemplo tem barra, gancho, entrepernas e lateral na frente", () => {
    const doc = exampleDocument("calca");
    const titles = doc.pieces[0]!.outline.map((_, segment) => edgeTitle(doc, { piece: doc.pieces[0]!.id, segment }));
    expect(titles.join(" | ")).toMatch(/cintura.*lateral.*barra.*entrepernas.*gancho/);
  });

  it("só na altura do joelho (Fase 10.5): a lateral da perna ganha um ponto, vira mais um trecho da lateral e a descrição diz onde", () => {
    const doc = examplePants();
    const names = (d: typeof doc, piece: string) => d.pieces.find((p) => p.id === piece)!.outline.map((_, i) => edgeTitle(d, { piece, segment: i }));
    // A lateral da frente tem dois trechos (quadril e perna); a perna é o segundo.
    const lateral = names(doc, doc.pieces[0]!.id).findIndex((n) => n.endsWith("· lateral, trecho 2 de 2"));
    expect(lateral).toBeGreaterThanOrEqual(0);
    const edge = { piece: doc.pieces[0]!.id, segment: lateral };
    const key = `${edge.piece}#${edge.segment}`;
    const r = applyProvaAdjustment(doc, { edges: [edge], mm: -10, at: new Map([[key, 0.5]]), place: "do joelho" });
    expect(r.skipped).toEqual([]);
    expect(validatePattern(r.doc)).toEqual([]);
    expect(r.message).toBe("Prova: −1 cm em Calça frente · lateral, trecho 2 de 2, só na altura do joelho");
    const after = names(r.doc, edge.piece);
    expect(after).toHaveLength(doc.pieces[0]!.outline.length + 1);
    expect(after.filter((n) => n.includes("· lateral, trecho")).length).toBe(3);
    expect(after).toContain("Calça frente · lateral, trecho 3 de 3");
    expect(names(r.doc, doc.pieces[1]!.id)).toContain("Calça costas · lateral, trecho 3 de 3");
    // A entrepernas dividida continua entrepernas nas duas metades (a de baixo não encosta no gancho).
    const entre = { piece: doc.pieces[0]!.id, segment: names(doc, doc.pieces[0]!.id).findIndex((n) => n.endsWith("· entrepernas")) };
    const r2 = applyProvaAdjustment(doc, { edges: [entre], mm: -10, at: new Map([[`${entre.piece}#${entre.segment}`, 0.5]]), place: "do joelho" });
    expect(r2.skipped).toEqual([]);
    expect(names(r2.doc, entre.piece).filter((n) => n.includes("entrepernas")).sort()).toEqual(["Calça frente · entrepernas, trecho 1 de 2", "Calça frente · entrepernas, trecho 2 de 2"]);
    expect(names(r2.doc, entre.piece).filter((n) => n.includes("lateral"))).toHaveLength(2);
    // A costura lateral virou duas, e a outra parte ganhou o ponto no mesmo lugar.
    expect(r.doc.seams.length).toBe(doc.seams.length + 1);
  });

  it("a tela só oferece o trecho quando dá certo em todas as bordas: o gancho e os cantos recusam", () => {
    const doc = examplePants();
    const [frente] = doc.pieces;
    const titles = frente!.outline.map((_, i) => edgeTitle(doc, { piece: frente!.id, segment: i }));
    const lateral = { piece: frente!.id, segment: titles.findIndex((n) => n.endsWith("lateral, trecho 2 de 2")) };
    const gancho = { piece: frente!.id, segment: titles.findIndex((n) => n.endsWith("· gancho")) };
    const k = (e: { piece: string; segment: number }) => `${e.piece}#${e.segment}`;
    expect(localAdjustmentWorks(doc, [lateral], new Map([[k(lateral), 0.5]]), -10)).toBe(true);
    expect(localAdjustmentWorks(doc, [lateral, gancho], new Map([[k(lateral), 0.5], [k(gancho), 0.5]]), -10)).toBe(false);
    // Junto da barra (o canto da lateral com a barra) não é trecho.
    expect(localAdjustmentWorks(doc, [lateral], new Map([[k(lateral), 0.995]]), -10)).toBe(false);
    const r = applyProvaAdjustment(doc, { edges: [gancho], mm: -10, at: new Map([[k(gancho), 0.5]]), place: "da coxa" });
    expect(r.applied).toEqual([]);
    expect(r.reasons.get(k(gancho))).toBe("gancho");
  });
});
